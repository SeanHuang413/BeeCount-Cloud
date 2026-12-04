"""Compare immutable posting receipts with the current official transactions."""
from sqlalchemy import select
from sqlalchemy.orm import Session

from ..models import Ledger, ReadTxProjection, User
from ..routers.read._shared import _is_ledger_deleted
from ..time_utils import as_utc
from .assets import observation_zone
from .models import TermDepositEvent
from .term_validation import cents


def income_reviews(db: Session, user: User, events: list[TermDepositEvent]) -> dict[str, dict]:
    linked = [e for e in events if isinstance(e.payload.get("interest_income"), dict)]
    if not linked:
        return {}
    names = {e.payload["interest_income"]["ledger_id"] for e in linked}
    ledgers = {row.external_id: row for row in db.scalars(select(Ledger).where(
        Ledger.user_id == user.id, Ledger.external_id.in_(names),
    ))}
    available = {key: row for key, row in ledgers.items() if not _is_ledger_deleted(db, ledger_id=row.id)}
    ids = list({e.payload["interest_income"]["transaction_id"] for e in linked})
    transactions = {}
    for offset in range(0, len(ids), 400):
        for transaction in db.scalars(select(ReadTxProjection).where(
            ReadTxProjection.ledger_id.in_([row.id for row in available.values()]),
            ReadTxProjection.sync_id.in_(ids[offset:offset + 400]),
        )):
            transactions[(transaction.ledger_id, transaction.sync_id)] = transaction
    result = {}
    for event in linked:
        receipt = event.payload["interest_income"]
        ledger = available.get(receipt["ledger_id"])
        tx = transactions.get((ledger.id, receipt["transaction_id"])) if ledger else None
        reasons = []
        if ledger is None:
            status, reasons = "unavailable", ["利息收入所在账本已删除或不可用"]
        elif tx is None:
            status, reasons = "deleted", ["关联的利息收入已删除"]
        else:
            if tx.tx_type != "income":
                reasons.append("利息交易已不再是收入")
            if cents(tx.amount) != cents(receipt["amount"]):
                reasons.append("利息收入金额已修改")
            if (tx.currency_code or ledger.currency or "CNY").upper() != receipt["currency"].upper():
                reasons.append("利息收入币种已修改")
            if tx.account_sync_id != event.payload["after"]["account_id"]:
                reasons.append("利息收入账户已修改")
            # New receipts retain the original local date independently of later timezone changes.
            zone = receipt.get("timezone")
            if zone:
                from zoneinfo import ZoneInfo

                tx_date = as_utc(tx.happened_at).astimezone(ZoneInfo(zone)).date().isoformat()
            else:
                tx_date = as_utc(tx.happened_at).astimezone(observation_zone()).date().isoformat()
            if tx_date != receipt["date"]:
                reasons.append("利息到账日期已修改")
            if "native_amount" in receipt and (
                tx.native_amount is None or cents(tx.native_amount) != cents(receipt["native_amount"])
            ):
                reasons.append("利息折合本位币金额已修改")
            if "category_id" in receipt and tx.category_sync_id != receipt["category_id"]:
                reasons.append("利息收入分类已修改")
            status = "modified" if reasons else "matched"
        result[event.id] = {"status": status, "reasons": reasons}
    return result
