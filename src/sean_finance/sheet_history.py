"""Read-only ledger history and independent, reversible statement estimates."""

import hashlib
import json
from collections import defaultdict
from datetime import datetime, timezone
from decimal import Decimal
from typing import Literal
from uuid import uuid4

from fastapi import APIRouter, Depends, HTTPException
from pydantic import BaseModel, Field
from sqlalchemy import func, select
from sqlalchemy.orm import Session

from ..database import get_db
from ..deps import get_current_user, require_scopes
from ..models import ReadTxProjection as Tx
from ..models import SyncChange, User, UserAccountProjection
from ..routers.read._shared import _visible_workspace_ledgers
from ..sean_investment.models import InvestmentAccount
from ..security import SCOPE_WEB_WRITE
from ..time_utils import as_utc
from .assets import conversion, money, observation_zone
from .locking import lock_user
from .models import AssetCapture, TermDeposit

router = APIRouter(prefix="/balance-sheets")
EST = "estimate:"
MONTH = r"^[1-9][0-9]{3}-(0[1-9]|1[0-2])$"


class Operation(BaseModel):
    mode: Literal["fill", "range", "adjust", "restore"]
    start: str | None = Field(None, pattern=MONTH)
    end: str | None = Field(None, pattern=MONTH)
    confirm: str | None = Field(None, min_length=64, max_length=64)


def digest(value):
    return hashlib.sha256(json.dumps(value, sort_keys=True, default=str).encode()).hexdigest()


def investment_links(db, user):
    return {
        (key, currency.upper())
        for key, currency in db.execute(
            select(InvestmentAccount.account_id, InvestmentAccount.currency).where(
                InvestmentAccount.user_id == user.id
            )
        )
    }


def classify_accounts(accounts, links):
    return [
        dict(a, account_type="investment")
        if a.get("account_type") in (None, "", "other")
        and not a.get("principal")
        and (a["id"], a["currency"]) in links
        else a
        for a in accounts
    ]


def display_payload(row, links):
    data = row.payload
    if not row.capture_key.startswith(EST) or not links:
        return data
    accounts = classify_accounts(data.get("accounts", []), links)
    if accounts == data.get("accounts"):
        return data
    # Only reclassify estimates. Use stored rates and balances, never today's holdings.
    values = data.get("values")
    if values:
        investment = sum(
            (Decimal(str(a["balance"])) * Decimal(str(a["rate"]))
             for a in accounts if a["account_type"] == "investment"),
            Decimal(0),
        )
        amount = money(investment)
        other = values["other"]
        if other is not None:
            other = money(Decimal(str(other)) + Decimal(str(values["investment"])) - Decimal(str(amount)))
        values = dict(values, investment=amount, other=other)
    return dict(data, accounts=accounts, values=values)


def records(db, user):
    originals: dict[str, AssetCapture] = {}
    estimates: dict[str, AssetCapture] = {}
    for row in db.scalars(
        select(AssetCapture).where(
            AssetCapture.user_id == user.id,
            AssetCapture.capture_key.startswith("statement:")
            | AssetCapture.capture_key.startswith(EST),
        )
    ):
        target = estimates if row.capture_key.startswith(EST) else originals
        target[row.month] = row
    return originals, estimates


def visible(originals, estimates):
    # A later automatic archive supersedes a gap fill, never an explicit correction.
    return {
        **originals,
        **{m: r for m, r in estimates.items() if m not in originals or r.payload.get("correction")},
    }


def history(db, user, now, replay=False):
    ledgers = _visible_workspace_ledgers(
        db, current_user=user, is_admin=False, ledger_id=None, user_id=None
    )
    ids = [ledger.id for ledger in ledgers if ledger.user_id == user.id]
    months = {}
    changes: defaultdict[str, defaultdict[str, Decimal]] = defaultdict(lambda: defaultdict(Decimal))
    starts: dict[str, str] = {}
    first = None
    query = (
        select(
            Tx.happened_at,
            Tx.ledger_id,
            Tx.sync_id,
            Tx.tx_type,
            Tx.amount,
            Tx.account_sync_id,
            Tx.from_account_sync_id,
            Tx.to_account_sync_id,
        )
        .where(
            Tx.ledger_id.in_(ids),
            Tx.happened_at
            < now.replace(day=1, hour=0, minute=0, second=0, microsecond=0).astimezone(
                timezone.utc
            ),
        )
        .order_by(Tx.happened_at, Tx.ledger_id, Tx.sync_id)
    )
    fingerprint = hashlib.sha256()
    for row in db.execute(query.execution_options(yield_per=1000)):
        stamp, _, _, kind, amount, account, source, target = row
        local = as_utc(stamp).astimezone(now.tzinfo)
        first = first or local.date().isoformat()
        month = local.strftime("%Y-%m")
        fingerprint.update(repr(tuple(row)).encode())
        months[month] = fingerprint.hexdigest()
        if replay:
            value = Decimal(str(amount or 0))
            legs = (
                [(source, -value), (target, value)]
                if kind == "transfer"
                else [(account, value if kind == "income" else -value)]
            )
            for key, delta in legs:
                if key and kind in ("income", "expense", "transfer"):
                    starts.setdefault(key, month)
                    changes[month][key] += delta
    return first, months, changes, starts


def signature(months, month):
    return months.get(max((m for m in months if m <= month), default=""), "")


def listing(db, user, now):
    originals, estimates = records(db, user)
    rows = visible(originals, estimates)
    first, months, _, _ = history(db, user, now)
    stale = [
        m
        for m, row in rows.items()
        if "fingerprint" in row.payload and row.payload["fingerprint"] != signature(months, m)
    ]
    # Supply display metadata for legacy snapshots without changing their JSON.
    links = investment_links(db, user)
    result = [display_payload(rows[m], links) for m in sorted(rows, reverse=True)]
    if any("bank_name" not in a for r in result for a in r.get("accounts", [])):
        account = UserAccountProjection
        brands = {
            (key, name): bank
            for key, name, bank in db.execute(
                select(account.sync_id, account.name, account.bank_name).where(
                    account.user_id == user.id
                )
            )
        }
        result = [
            dict(
                r,
                accounts=[
                    a if "bank_name" in a else dict(a, bank_name=brands.get((a["id"], a["name"])))
                    for a in r.get("accounts", [])
                ],
            )
            for r in result
        ]
    return dict(first=first, stale=sorted(stale), rows=result)


def replay_rows(db, user, now, targets, changes, starts):
    from .balance_sheets import statement

    # Earliest known evidence of an account, including imported transactions.
    for key, stamp in db.execute(
        select(SyncChange.entity_sync_id, func.min(SyncChange.updated_at))
        .where(
            SyncChange.user_id == user.id,
            SyncChange.entity_type == "account",
        )
        .group_by(SyncChange.entity_sync_id)
    ):
        month = as_utc(stamp).astimezone(now.tzinfo).strftime("%Y-%m")
        starts[key] = min(month, starts.get(key, month))
    accounts = list(
        db.scalars(
            select(UserAccountProjection)
            .where(
                UserAccountProjection.user_id == user.id,
                UserAccountProjection.exclude_from_total.is_(False),
            )
            .order_by(UserAccountProjection.sync_id)
        )
    )
    base, rates = conversion(db, user, [{"currency": a.currency} for a in accounts])
    links = investment_links(db, user)
    deposits = list(db.scalars(select(TermDeposit).where(TermDeposit.user_id == user.id)))
    included = {a.sync_id for a in accounts}
    for d in deposits:
        if d.status != "cancelled" and d.account_id in included:
            month = d.start_date.isoformat()[:7]
            starts[d.account_id] = min(month, starts.get(d.account_id, month))
    balances: defaultdict[str, Decimal] = defaultdict(Decimal)
    for month in sorted(set(changes) | targets):
        for key, delta in changes[month].items():
            balances[key] += delta
        if month not in targets:
            continue
        terms: defaultdict[tuple[str, str], Decimal] = defaultdict(Decimal)
        for d in deposits:
            if d.account_id not in included or d.status == "cancelled":
                continue
            if d.start_date.isoformat()[:7] > month:
                continue
            if d.status != "active":
                closed = (
                    d.maturity_date.isoformat()[:7]
                    if d.status == "renewed"
                    else as_utc(d.updated_at).astimezone(now.tzinfo).strftime("%Y-%m")
                )
                if month >= closed:
                    continue
            terms[d.account_id, d.currency.upper()] += d.principal
        rows = []
        for a in accounts:
            code = (a.currency or "CNY").upper()
            if starts.get(a.sync_id, "9999-12") > month:
                continue
            rows.append(
                dict(
                    id=a.sync_id,
                    name=a.name or a.sync_id,
                    currency=code,
                    account_type=a.account_type,
                    bank_name=a.bank_name,
                    card_last_four=a.card_last_four,
                    opening=str(a.initial_balance or 0),
                    principal=float(terms.pop((a.sync_id, code), 0)),
                )
            )
        data = statement(
            dict(accounts=classify_accounts(rows, links), currency=base, rates=rates, unmatched=bool(terms)),
            balances,
        )
        data["warnings"].append(
            "按现有期初余额及首次同步或流水月份推算，未见记录的账户不计入。外币使用当前汇率，投资按账面余额，历史存单可能不完整。"
        )
        yield month, data


@router.post("/history", dependencies=[Depends(require_scopes(SCOPE_WEB_WRITE))])
def operate(op: Operation, user: User = Depends(get_current_user), db: Session = Depends(get_db)):
    if op.confirm:
        lock_user(db, user)
    now = datetime.now(timezone.utc).astimezone(observation_zone())
    current = now.strftime("%Y-%m")
    originals, estimates = records(db, user)
    old = visible(originals, estimates)
    first, months, changes, starts = history(db, user, now, True)
    start, end = op.start, op.end or op.start
    if op.mode == "fill":
        targets = set()
        m = first[:7] if first else current
        while m < current:
            if m not in old:
                targets.add(m)
            y, n = map(int, m.split("-"))
            m = f"{y + n // 12:04}-{n % 12 + 1:02}"
    elif not start or not end or not start <= end < current:
        raise HTTPException(422, "请选择已结束的月份")
    elif op.mode == "range":
        targets = {m for m in old if start <= m <= end and m not in originals}
    else:
        if start not in originals or (op.mode == "restore" and old[start] is originals[start]):
            raise HTTPException(409, "归档状态已变化")
        targets = {start}
    new: dict[str, dict] = (
        {m: originals[m].payload for m in targets}
        if op.mode == "restore"
        else dict(replay_rows(db, user, now, targets, changes, starts))
    )
    for m, data in new.items():
        if op.mode != "restore":
            data.update(
                month=m,
                timezone=str(now.tzinfo),
                fingerprint=signature(months, m),
                source="fill" if op.mode == "fill" else "manual",
                correction=m in originals,
            )
    links = investment_links(db, user)
    before = {m: display_payload(old[m], links) if m in old else None for m in sorted(new)}
    version = digest([user.id, op.mode, before, new])
    if op.confirm:
        if version != op.confirm:
            raise HTTPException(409, "数据已变化，请重新预览")
        for m, data in new.items():
            if op.mode == "restore":
                db.delete(estimates[m])
                continue
            row = estimates.get(m)
            if row is None:
                row = AssetCapture(id=str(uuid4()), user_id=user.id, month=m, capture_key=EST + m)
                db.add(row)
            row.timezone = str(now.tzinfo)
            row.captured_at = now.astimezone(timezone.utc)
            row.payload = dict(data, observed_at=now.isoformat(), archived_at=now.isoformat())
        db.commit()

    def summary(data):
        return {k: data[k] for k in ("values", "currency", "warnings")} if data else None

    return dict(
        version=version,
        first=first,
        current=current,
        existing=len(old),
        rows=[dict(month=m, before=summary(before[m]), after=summary(new[m])) for m in before],
    )
