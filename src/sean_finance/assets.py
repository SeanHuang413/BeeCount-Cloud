"""Read-only account reconstruction and immutable, timestamped observations."""
from datetime import datetime, timedelta, timezone
from decimal import Decimal
from uuid import uuid4
from zoneinfo import ZoneInfo, ZoneInfoNotFoundError

from fastapi import HTTPException
from sqlalchemy import select
from sqlalchemy.orm import Session
from tzlocal import get_localzone

from ..config import get_settings
from ..models import (
    ExchangeRateCache,
    ReadTxProjection,
    User,
    UserExchangeRateProjection,
    UserProfile,
)
from ..routers.read._shared import _visible_workspace_ledgers
from ..routers.read.workspace import list_workspace_accounts
from ..time_utils import as_utc
from .models import AssetCapture


def money(value) -> float:
    return float(Decimal(str(value or 0)).quantize(Decimal("0.01")))


def observation_zone():
    name = get_settings().cloud_timezone or get_settings().scheduler_timezone or str(get_localzone())
    try:
        return ZoneInfo(name)
    except (ZoneInfoNotFoundError, ValueError):
        return timezone.utc


def account_rows(db: Session, user: User) -> list[dict]:
    result: list[dict] = []
    while True:
        page = list_workspace_accounts(
            current_user=user, db=db, ledger_id=None, user_id=None,
            q=None, offset=len(result), limit=5000,
        )
        result.extend(row.model_dump(mode="json") for row in page)
        if len(page) < 5000:
            return result


def conversion(db: Session, user: User, accounts: list[dict]) -> tuple[str, dict[str, float]]:
    currencies = {(row.get("currency") or "CNY").upper() for row in accounts}
    base = (db.scalar(select(UserProfile.primary_currency).where(UserProfile.user_id == user.id)) or "").upper()
    if not base and len(currencies) == 1:
        base = next(iter(currencies))
    rates: dict[str, float] = {base: 1.0} if base else {}
    payload = db.scalar(select(ExchangeRateCache.payload_json).where(ExchangeRateCache.base_currency == base))
    for quote, raw in (payload.items() if isinstance(payload, dict) else []):
        try:
            rate = float(raw)
            if rate > 0:
                rates[quote.upper()] = 1 / rate
        except (TypeError, ValueError):
            continue
    for row in db.scalars(select(UserExchangeRateProjection).where(
        UserExchangeRateProjection.user_id == user.id, UserExchangeRateProjection.base_currency == base,
    )):
        if float(row.rate) > 0:
            rates[row.quote_currency.upper()] = float(row.rate)
    return base, rates


def totals(accounts: list[dict], balances: dict[str, float], rates: dict[str, float]) -> dict:
    assets, liabilities = 0.0, 0.0
    for row in accounts:
        rate = rates.get((row.get("currency") or "CNY").upper())
        if rate is None:
            continue
        balance = balances.get(row["id"], 0) * rate
        if row.get("account_type") in {"credit_card", "loan"} and balance <= 0:
            liabilities += balance
        else:
            assets += balance
    return {"assets": money(assets), "liabilities": money(liabilities), "net_worth": money(assets + liabilities)}


def capture(db: Session, user: User, key: str, now: datetime | None = None) -> AssetCapture:
    existing = db.scalar(select(AssetCapture).where(AssetCapture.user_id == user.id, AssetCapture.capture_key == key))
    if existing:
        return existing
    now = now or datetime.now(timezone.utc)
    zone = observation_zone()
    accounts = [a for a in account_rows(db, user) if not a.get("exclude_from_total")]
    base, rates = conversion(db, user, accounts)
    missing = sorted({(a.get("currency") or "CNY").upper() for a in accounts} - rates.keys())
    row = AssetCapture(
        id=str(uuid4()), user_id=user.id, capture_key=key,
        month=now.astimezone(zone).strftime("%Y-%m"), captured_at=now, timezone=str(zone),
        payload={"currency": base, "accounts": accounts, "rates": rates, "missing_currencies": missing,
                 "totals": totals(accounts, {a["id"]: a["balance"] for a in accounts}, rates)},
    )
    db.add(row)
    db.flush()
    return row


def capture_json(row: AssetCapture) -> dict:
    return {"id": row.id, "month": row.month, "captured_at": as_utc(row.captured_at).isoformat(),
            "timezone": row.timezone, **row.payload}


def month_trace(db: Session, user: User, month: str, offset: int) -> dict:
    zone = timezone(timedelta(minutes=offset))
    try:
        start = datetime.strptime(month, "%Y-%m").replace(tzinfo=zone)
    except ValueError as exc:
        raise HTTPException(422, "Invalid month") from exc
    now = datetime.now(timezone.utc)
    if start > now:
        raise HTTPException(422, "Future months are unavailable")
    end = (start.replace(day=28) + timedelta(days=4)).replace(day=1)
    end = min(end, now)
    rows = account_rows(db, user)
    excluded = {a["id"] for a in rows if a.get("exclude_from_total")}
    accounts = [a for a in rows if a["id"] not in excluded]
    base, rates = conversion(db, user, accounts)
    ledgers = _visible_workspace_ledgers(
        db, current_user=user, is_admin=False, ledger_id=None, user_id=None,
    )
    ledgers = [row for row in ledgers if row.user_id == user.id]
    ledger_ids = [row.id for row in ledgers]
    ledger_currencies = {row.id: row.currency or "CNY" for row in ledgers}
    opening = {a["id"]: float(a["initial_balance"] or 0) for a in accounts}
    increases = dict.fromkeys(opening, 0.0)
    decreases = dict.fromkeys(opening, 0.0)
    events: list[dict] = []
    event_count, unmatched = 0, 0
    for tx in db.scalars(select(ReadTxProjection).where(
        ReadTxProjection.ledger_id.in_(ledger_ids), ReadTxProjection.happened_at < end.astimezone(timezone.utc),
    ).order_by(ReadTxProjection.happened_at, ReadTxProjection.sync_id)):
        changes: list[tuple[str | None, float]] = []
        amount = float(tx.amount or 0)
        if tx.tx_type in {"income", "expense"}:
            changes.append((tx.account_sync_id, amount if tx.tx_type == "income" else -amount))
        elif tx.tx_type == "transfer":
            changes.extend([(tx.from_account_sync_id, -amount), (tx.to_account_sync_id, amount)])
        changes = [(key, delta) for key, delta in changes if key not in excluded]
        if not changes:
            continue
        within = as_utc(tx.happened_at) >= start
        for account, delta in changes:
            if account not in opening:
                if within:
                    unmatched += 1
                continue
            if not within:
                opening[account] += delta
            elif delta >= 0:
                increases[account] += delta
            else:
                decreases[account] -= delta
        if within:
            event_count += 1
            if len(events) < 500:
                events.append({"id": tx.sync_id, "ledger_id": tx.ledger_id, "type": tx.tx_type,
                               "amount": amount, "currency": tx.currency_code or ledger_currencies[tx.ledger_id],
                               "note": tx.note or tx.category_name or "未命名交易",
                               "happened_at": as_utc(tx.happened_at).isoformat()})
    closing = {key: opening[key] + increases[key] - decreases[key] for key in opening}
    rows = [{"id": a["id"], "name": a["name"], "currency": a.get("currency") or "CNY",
             "opening": money(opening[a["id"]]), "increase": money(increases[a["id"]]),
             "decrease": money(decreases[a["id"]]), "closing": money(closing[a["id"]])} for a in accounts]
    def converted(values):
        return money(sum(values[a["id"]] * rates.get((a.get("currency") or "CNY").upper(), 0) for a in accounts))
    return {"month": month, "currency": base, "opening": totals(accounts, opening, rates),
            "closing": totals(accounts, closing, rates), "increase": converted(increases),
            "decrease": converted(decreases), "accounts": rows, "events": events,
            "event_count": event_count, "events_truncated": event_count > len(events),
            "unmatched_effects": unmatched,
            "as_of": (end - timedelta(microseconds=1) if end < now else end).isoformat(),
            "missing_currencies": sorted({a["currency"].upper() for a in rows} - rates.keys())}
