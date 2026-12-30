"""Month-end statements from immutable account observations, isolated per user."""
from calendar import monthrange
from collections import defaultdict
from datetime import datetime, timedelta, timezone
from decimal import Decimal
from uuid import uuid4
from zoneinfo import ZoneInfo

from fastapi import APIRouter, Depends
from sqlalchemy import select
from sqlalchemy.orm import Session

from ..database import get_db
from ..deps import get_current_user, require_scopes
from ..models import ReadTxProjection, User
from ..money import round_currency_amount
from ..routers.read._shared import _visible_workspace_ledgers
from ..security import SCOPE_WEB_READ, SCOPE_WEB_WRITE
from ..time_utils import as_utc
from .assets import account_rows, conversion, money, observation_zone, totals
from .locking import lock_user
from .models import AssetCapture, TermDeposit
from .sheet_history import EST, classify_accounts, history, investment_links, listing, signature

router = APIRouter(prefix="/balance-sheets")
PREFIX = "statement:"


def boundary(local: datetime) -> datetime:
    return local.replace(day=1, hour=0, minute=0, second=0, microsecond=0)


def movements(db, user, start, end=None):
    """Same account effects as workspace balances, including both transfer legs."""
    ledgers = _visible_workspace_ledgers(db, current_user=user, is_admin=False, ledger_id=None, user_id=None)
    tx = ReadTxProjection
    query = select(tx.tx_type, tx.amount, tx.account_sync_id, tx.from_account_sync_id,
                   tx.to_account_sync_id).where(tx.ledger_id.in_([ledger.id for ledger in ledgers if ledger.user_id == user.id]),
                                                tx.happened_at >= start.astimezone(timezone.utc))
    if end:
        query = query.where(tx.happened_at < end.astimezone(timezone.utc))
    changes: defaultdict[str, Decimal] = defaultdict(Decimal)
    for kind, amount, account, source, target in db.execute(query):
        value = Decimal(str(amount or 0))
        if kind == "transfer":
            changes[source] -= value
            changes[target] += value
        elif kind in {"income", "expense"}:
            changes[account] += value if kind == "income" else -value
    return changes


def observe(db, user, local, *, live=False):
    accounts = account_rows(db, user)
    base, rates = conversion(db, user, [a for a in accounts if not a.get("exclude_from_total")])
    terms: defaultdict[tuple[str, str], Decimal] = defaultdict(Decimal)
    for deposit in db.scalars(select(TermDeposit).where(
        TermDeposit.user_id == user.id, TermDeposit.status == "active",
        TermDeposit.start_date <= local.date(),
    )):
        terms[(deposit.account_id, deposit.currency.upper())] += deposit.principal
    # Workspace balances also include future-dated entries. Strip the whole
    # observation day and later entries; replay just this day at finalization.
    day = local.replace(hour=0, minute=0, second=0, microsecond=0)
    changes = {} if live else movements(db, user, day)
    rows = []
    for a in accounts:
        currency = (a.get("currency") or "CNY").upper()
        if a.get("exclude_from_total"):
            terms.pop((a["id"], currency), None)
            continue
        rows.append({
            "id": a["id"], "name": a["name"], "currency": currency, "account_type": a["account_type"],
            "bank_name": a.get("bank_name"), "card_last_four": a.get("card_last_four"),
            "opening": str(Decimal(str(a["balance"])) - changes.get(a["id"], 0)),
            "principal": float(terms.pop((a["id"], currency), 0)),
        })
    rows = classify_accounts(rows, investment_links(db, user))
    return {"accounts": rows, "currency": base, "rates": rates, "unmatched": bool(terms)}


def close_due(db, user, local):
    if local.day != monthrange(local.year, local.month)[1] or local.hour != 23 or local.minute < 58:
        return
    month = local.strftime("%Y-%m")
    key = "closing:" + month + local.strftime(":%M")
    if not db.scalar(select(AssetCapture.id).where(AssetCapture.user_id == user.id, AssetCapture.capture_key == key)):
        snapshot = observe(db, user, local)
        start = local.replace(hour=0, minute=0, second=0, microsecond=0)
        snapshot["observed_changes"] = {
            k: str(v) for k, v in movements(db, user, start, start + timedelta(days=1)).items() if k
        }
        db.add(AssetCapture(id=str(uuid4()), user_id=user.id, capture_key=key, month=month,
                            captured_at=local.astimezone(timezone.utc), timezone=str(local.tzinfo),
                            payload=snapshot))


def statement(payload, changes=None):
    base, rates = payload["currency"], payload["rates"]
    warnings = []
    accounts = []
    missing = set()
    groups: defaultdict[str, Decimal] = defaultdict(Decimal)
    unknown_term = changes is None or payload.get("unmatched")
    for a in payload["accounts"]:
        code = (a.get("currency") or "CNY").upper()
        balance = a["balance"] if changes is None else round_currency_amount(
            float(Decimal(a["opening"]) + changes.get(a["id"], 0)), code)
        kind = a.get("account_type")
        rate = rates.get(code)
        principal = a.get("principal")
        row = {"id": a["id"], "name": a["name"], "currency": code, "balance": balance,
               "rate": rate, "principal": principal, "account_type": kind}
        if "bank_name" in a:
            row.update(bank_name=a["bank_name"], card_last_four=a.get("card_last_four"))
        accounts.append(row)
        if not rate or rate <= 0:
            missing.add(code)
            continue
        if kind in {"loan", "credit_card"} and balance <= 0:
            continue
        # Standalone deposits are already counted at their official balance.
        if kind == "deposit":
            groups["term"] += Decimal(str(balance)) * Decimal(str(rate))
            continue
        if principal and principal > balance:
            unknown_term = True
            warnings.append(f"{a['name']} 的定期本金超过账户余额")
        group = ("investment" if kind == "investment" else
                 "liquid" if kind in {"cash", "bank_card", "alipay", "wechat"} or principal else "other")
        fx = Decimal(str(rate))
        term = Decimal(str(principal or 0))
        groups[group] += (Decimal(str(balance)) - term) * fx
        groups["term"] += term * fx
    if missing:
        warnings.append("缺少汇率：" + "、".join(sorted(missing)))
    if not base:
        warnings.append("未确定本位币")
    if not accounts:
        warnings.append("没有可用账户")
    if changes is None:
        warnings.append("历史快照仅反映采集时点，缺少定期本金，未核对午夜前差额")
    if payload.get("unmatched"):
        warnings.append("存单关联账户或币种无法匹配")
    values = None
    if accounts and base and not missing:
        sums = totals(accounts, {a["id"]: a["balance"] for a in accounts}, rates)
        assets, debt = sums["assets"], -sums["liabilities"]
        values = {"assets": assets, "debt": debt, "net": sums["net_worth"],
                  "ratio": round(debt * 100 / assets, 2) if assets > 0 else None,
                  "investment": money(groups["investment"]),
                  "liquid": None if unknown_term else money(groups["liquid"]),
                  "term": None if unknown_term else money(groups["term"]),
                  "other": None if unknown_term else money(groups["other"])}
    return {"currency": base, "accounts": accounts, "values": values, "warnings": warnings}


def archive(db: Session, user: User, local: datetime) -> int:
    cutoff = boundary(local)
    if local < cutoff + timedelta(minutes=5):
        cutoff = boundary(cutoff - timedelta(days=1))
    # Read only candidate identifiers. Never load every daily account payload.
    known = set(db.scalars(select(AssetCapture.month).where(
        AssetCapture.user_id == user.id, AssetCapture.capture_key.startswith(PREFIX))))
    candidates = {}
    for row in db.execute(select(AssetCapture.id, AssetCapture.month, AssetCapture.captured_at,
                                 AssetCapture.timezone, AssetCapture.capture_key).where(
        AssetCapture.user_id == user.id, AssetCapture.month < cutoff.strftime("%Y-%m"),
        ~AssetCapture.capture_key.startswith(PREFIX), ~AssetCapture.capture_key.startswith(EST),
    ).order_by(AssetCapture.captured_at.desc(), AssetCapture.id.desc())):
        if row.month in known:
            continue
        stamp = as_utc(row.captured_at).astimezone(ZoneInfo(row.timezone))
        if (stamp.strftime("%Y-%m") == row.month and stamp.day == monthrange(stamp.year, stamp.month)[1]
                and stamp.hour == 23 and stamp.minute >= 55):
            if row.month not in candidates or row.capture_key.startswith("closing:"):
                candidates[row.month] = (row.id, stamp)
                if row.capture_key.startswith("closing:"):
                    known.add(row.month)
    if candidates:
        _, months, _, _ = history(db, user, local)
    for month, (source_id, stamp) in candidates.items():
        source = db.get(AssetCapture, source_id)
        if source is None:
            raise RuntimeError("Missing month-end observation")
        changes = None
        delayed = False
        if source.capture_key.startswith("closing:"):
            day = stamp.replace(hour=0, minute=0, second=0, microsecond=0)
            delayed = local >= day + timedelta(days=2)
            if delayed:
                changes = {k: Decimal(v) for k, v in source.payload["observed_changes"].items()}
            else:
                changes = movements(db, user, day, day + timedelta(days=1))
        data = statement(source.payload, changes)
        if delayed:
            data["warnings"].append("延迟补档，采用月末原始快照，采集后至午夜的变动待核对")
        data.update(fingerprint=signature(months, month), month=month, observed_at=stamp.isoformat(), timezone=source.timezone,
                    archived_at=local.isoformat())
        db.add(AssetCapture(id=str(uuid4()), user_id=user.id, capture_key=PREFIX + month, month=month,
                            captured_at=source.captured_at, timezone=source.timezone, payload=data))
    db.flush()
    return len(candidates)


@router.get("", dependencies=[Depends(require_scopes(SCOPE_WEB_READ))])
def read_sheets(user: User = Depends(get_current_user), db: Session = Depends(get_db)):
    now = datetime.now(timezone.utc).astimezone(observation_zone())
    return {"timezone": str(now.tzinfo), "month": now.strftime("%Y-%m"), **listing(db, user, now)}


@router.post("/check", dependencies=[Depends(require_scopes(SCOPE_WEB_WRITE))])
def check_sheets(user: User = Depends(get_current_user), db: Session = Depends(get_db)):
    lock_user(db, user)
    now = datetime.now(timezone.utc).astimezone(observation_zone())
    count = archive(db, user, now)
    db.commit()
    return {"created": count}


@router.get("/preview", dependencies=[Depends(require_scopes(SCOPE_WEB_READ))])
def preview(user: User = Depends(get_current_user), db: Session = Depends(get_db)):
    now = datetime.now(timezone.utc).astimezone(observation_zone())
    return {**statement(observe(db, user, now, live=True), {}),
            "month": now.strftime("%Y-%m"), "observed_at": now.isoformat(),
            "timezone": str(now.tzinfo), "archived_at": None}
