import hashlib
import json
import re
from datetime import datetime, timezone
from decimal import Decimal
from uuid import uuid4

from fastapi import HTTPException
from sqlalchemy import select
from sqlalchemy.orm import Session

from ..models import ReadTxProjection, User
from ..routers.read._shared import _visible_workspace_ledgers
from ..sean_finance.assets import account_rows
from ..sean_finance.locking import lock_user
from ..time_utils import as_utc
from .calculations import calculate, money
from .models import InvestmentAccount, InvestmentOperation, InvestmentPosition, InvestmentTrade


def now():
    return datetime.now(timezone.utc)


def eligible(row: dict) -> bool:
    kind = row.get("account_type")
    return kind == "investment" or (kind in {None, "", "other"} and bool(re.search(
        r"投资|证券|股票|基金|券商|invest|broker", row.get("name") or "", re.I,
    )))


def sources(db: Session, user: User):
    return [row for row in account_rows(db, user) if eligible(row)]


def get_owned(db: Session, user: User, model, row_id: str):
    row = db.get(model, row_id)
    if row is None or row.user_id != user.id:
        raise HTTPException(404, "投资记录不存在")
    return row


def account_source(db: Session, user: User, link: InvestmentAccount) -> dict:
    source = next((row for row in sources(db, user) if row["id"] == link.account_id), None)
    if source is None or (source.get("currency") or "CNY").upper() != link.currency:
        raise HTTPException(409, "原投资账户已删除、改变类型或币种，请先核对账户资料")
    return source


def fingerprint(action: str, body) -> str:
    return hashlib.sha256(json.dumps({"action": action, **body.model_dump(mode="json")},
                                    sort_keys=True, ensure_ascii=False).encode()).hexdigest()


def replay(db: Session, user: User, action: str, body) -> dict | None:
    lock_user(db, user)
    previous = db.scalar(select(InvestmentOperation).where(
        InvestmentOperation.user_id == user.id, InvestmentOperation.request_id == body.request_id,
    ))
    if previous:
        if previous.request_hash != fingerprint(action, body):
            raise HTTPException(409, "重复请求内容已改变，请刷新后重试")
        return previous.response
    return None


def finish(db: Session, user: User, action: str, body, entity_id: str, response: dict, before: dict | None = None):
    db.add(InvestmentOperation(id=str(uuid4()), user_id=user.id, request_id=body.request_id,
                               request_hash=fingerprint(action, body), action=action.split(":")[0],
                               entity_id=entity_id, response=response, before=before, created_at=now()))
    db.commit()
    return response


def revision(row, expected: int):
    if row.revision != expected:
        raise HTTPException(409, "记录已被修改，请刷新后重试")


def resolve_kind(db: Session, user: User, kind: str) -> str:
    existing = db.scalars(select(InvestmentPosition.kind).where(InvestmentPosition.user_id == user.id)
                          .order_by(InvestmentPosition.created_at, InvestmentPosition.id))
    return next((name for name in existing if name.casefold() == kind.casefold()), kind)


def account_record(row: InvestmentAccount):
    return {"id": row.id, "account_id": row.account_id, "name": row.account_name, "currency": row.currency,
            "cash_basis": float(row.cash_basis) if row.cash_basis is not None else None,
            "cash_basis_at": as_utc(row.cash_basis_at).isoformat() if row.cash_basis_at else None,
            "revision": row.revision}


def position_record(row: InvestmentPosition):
    return {"id": row.id, "account_link_id": row.account_link_id, "name": row.name, "code": row.code,
            "kind": row.kind, "label": row.label, "current_price": float(row.current_price) if row.current_price is not None else None,
            "price_date": row.price_date.isoformat() if row.price_date else None, "revision": row.revision,
            "target_amount": float(row.target_amount) if row.target_amount is not None else None,
            "target_quantity": float(row.target_quantity) if row.target_quantity is not None else None}


def trade_record(row: InvestmentTrade):
    return {"id": row.id, "position_id": row.position_id, "action": row.action,
            "happened_at": as_utc(row.happened_at).isoformat(), "quantity": float(row.quantity),
            "unit_price": float(row.unit_price), "fee": float(row.fee), "cash_amount": float(row.cash_amount),
            "note": row.note, "revision": row.revision, "deleted": row.deleted}


def position_trades(db: Session, user: User, position_id: str):
    return list(db.scalars(select(InvestmentTrade).where(
        InvestmentTrade.user_id == user.id, InvestmentTrade.position_id == position_id, InvestmentTrade.deleted.is_(False),
    )))


def workspace(db: Session, user: User) -> dict:
    source_rows = sources(db, user)
    by_source = {row["id"]: row for row in source_rows}
    links = list(db.scalars(select(InvestmentAccount).where(InvestmentAccount.user_id == user.id)))
    positions = list(db.scalars(select(InvestmentPosition).where(InvestmentPosition.user_id == user.id)
                               .order_by(InvestmentPosition.created_at, InvestmentPosition.id)))
    trades = list(db.scalars(select(InvestmentTrade).where(InvestmentTrade.user_id == user.id,
                                                          InvestmentTrade.deleted.is_(False))))
    grouped: dict[str, list] = {}
    for trade in trades:
        grouped.setdefault(trade.position_id, []).append(trade)
    account_ids = [link.account_id for link in links]
    ledgers = _visible_workspace_ledgers(db, current_user=user, is_admin=False, ledger_id=None, user_id=None)
    currencies = {row.id: (row.currency or "CNY").upper() for row in ledgers if row.user_id == user.id}
    transfers = list(db.scalars(select(ReadTxProjection).where(
        ReadTxProjection.ledger_id.in_(currencies), ReadTxProjection.tx_type == "transfer",
        (ReadTxProjection.from_account_sync_id.in_(account_ids)) | (ReadTxProjection.to_account_sync_id.in_(account_ids)),
    ))) if account_ids else []
    position_data, account_data = [], []
    for link in links:
        source = by_source.get(link.account_id)
        review = not source or (source.get("currency") or "CNY").upper() != link.currency
        holding_cost, realized, dividends, extra_fees, buys, known_market = (Decimal(0) for _ in range(6))
        missing = 0
        cash = link.cash_basis
        for position in (p for p in positions if p.account_link_id == link.id):
            result = calculate(grouped.get(position.id, []), position.current_price, position.target_amount, position.target_quantity)
            flows = result.pop("cash_flows")
            if cash is not None and link.cash_basis_at:
                cash += sum((amount for when, amount in flows if when > as_utc(link.cash_basis_at)), Decimal(0))
            holding_cost += money(result["holding_cost"])
            realized += money(result["realized_gain"])
            dividends += money(result["dividends"])
            extra_fees += money(result["extra_fees"])
            buys += money(result["buy_outflow"])
            if result["market_value"] is None:
                missing += 1
            else:
                known_market += money(result["market_value"])
            position_data.append({**position_record(position), **result, "currency": link.currency,
                                  "account_name": source["name"] if source else link.account_name,
                                  "trade_count": len(grouped.get(position.id, [])), "review_required": bool(review)})
        incoming, outgoing = Decimal(0), Decimal(0)
        ignored, cash_issues = 0, 0
        for transfer in transfers:
            if transfer.from_account_sync_id != link.account_id and transfer.to_account_sync_id != link.account_id:
                continue
            if as_utc(transfer.happened_at) > now():
                ignored += 1
                continue
            if (transfer.currency_code or currencies[transfer.ledger_id]).upper() != link.currency:
                ignored += 1
                if link.cash_basis_at and as_utc(transfer.happened_at) > as_utc(link.cash_basis_at):
                    cash_issues += 1
                continue
            if transfer.from_account_sync_id == transfer.to_account_sync_id:
                continue
            amount = money(transfer.amount)
            delta = (amount if transfer.to_account_sync_id == link.account_id else Decimal(0)) - (
                amount if transfer.from_account_sync_id == link.account_id else Decimal(0))
            incoming += amount if transfer.to_account_sync_id == link.account_id else Decimal(0)
            outgoing += amount if transfer.from_account_sync_id == link.account_id else Decimal(0)
            if cash is not None and link.cash_basis_at and as_utc(transfer.happened_at) > as_utc(link.cash_basis_at):
                cash += delta
        reliable_cash = cash if not review and not cash_issues else None
        market = None if missing else known_market
        calculated = reliable_cash + market if reliable_cash is not None and market is not None else None
        recorded = money(source["balance"]) if source and not review else None
        unrealized = market - holding_cost if market is not None else None
        account_data.append({**account_record(link), "name": source["name"] if source else link.account_name,
                             "review_required": bool(review), "recorded_total": float(recorded) if recorded is not None else None,
                             "cash": float(reliable_cash) if reliable_cash is not None else None,
                             "missing_prices": missing, "market_value": float(market) if market is not None else None,
                             "holding_cost": float(holding_cost), "buy_outflow": float(buys), "realized_gain": float(realized),
                             "unrealized_gain": float(unrealized) if unrealized is not None else None,
                             "dividends": float(dividends), "extra_fees": float(extra_fees),
                             "total_gain": float(unrealized + realized + dividends - extra_fees) if unrealized is not None else None,
                             "calculated_total": float(calculated) if calculated is not None else None,
                             "difference": float(calculated - recorded) if calculated is not None and recorded is not None else None,
                             "transfer_in": float(incoming), "transfer_out": float(outgoing), "ignored_transfers": ignored,
                             "cash_review_required": bool(cash_issues)})
    return {"accounts": account_data, "positions": position_data,
            "sources": [{"id": row["id"], "name": row["name"], "currency": row.get("currency") or "CNY"} for row in source_rows],
            "labels": sorted({p.label for p in positions if p.label}), "trade_count": len(trades), "as_of": now().isoformat()}
