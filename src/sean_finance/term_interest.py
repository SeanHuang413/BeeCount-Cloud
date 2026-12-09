"""Post confirmed deposit interest through the official transaction writer."""
from collections.abc import Callable
from datetime import datetime, time, timezone

from fastapi import HTTPException, Request
from sqlalchemy.orm import Session

from ..models import User, UserCategoryProjection
from ..routers.write._shared import (
    _commit_create_tx_fast,
    _load_ledger_for_write,
    _payload_with_actor,
)
from ..schemas import WriteCommitMeta, WriteTransactionCreateRequest
from .assets import observation_zone
from .models import TermDeposit
from .term_schemas import InterestSettlement


def creates_income(body) -> bool:
    return body.actual_interest > 0 and body.interest_action == "create_income" and not body.interest_in_balance_confirmed


async def settle_interest(*, request: Request, db: Session, user: User, row: TermDeposit,
                          body: InterestSettlement, account: dict | None, persist: Callable) -> dict:
    local_date = body.interest_date or datetime.now(timezone.utc).astimezone(observation_zone()).date()
    if body.actual_interest > 0 and (
        local_date < row.start_date or local_date > datetime.now(timezone.utc).astimezone(observation_zone()).date()
    ):
        raise HTTPException(422, "利息到账日须介于起息日与今天之间")
    if not creates_income(body):
        return persist(None)
    if not body.ledger_id or not account:
        raise HTTPException(422, "自动记利息需要选择本人拥有的账本及有效的银行账户")
    ledger, _ = _load_ledger_for_write(db, user_id=user.id, ledger_external_id=body.ledger_id, roles={"owner"})
    if (account.get("currency") or "CNY").upper() != row.currency:
        raise HTTPException(409, "账户币种已改变，请先核对")
    category = None
    if body.interest_category_id:
        category = db.get(UserCategoryProjection, (user.id, body.interest_category_id))
        if category is None or category.kind != "income":
            raise HTTPException(422, "请选择现有的收入分类")
    local_date = body.interest_date or datetime.now(timezone.utc).astimezone(observation_zone()).date()
    if local_date < row.start_date or local_date > datetime.now(timezone.utc).astimezone(observation_zone()).date():
        raise HTTPException(422, "利息到账日须介于起息日与今天之间")
    if (ledger.currency or "CNY").upper() == row.currency:
        native = body.actual_interest
    elif body.interest_native_amount is not None:
        native = body.interest_native_amount
    else:
        raise HTTPException(422, "外币利息需要填写折合账本本位币金额")
    tx = WriteTransactionCreateRequest(
        base_change_id=0, tx_type="income", amount=float(body.actual_interest),
        happened_at=datetime.combine(local_date, time(12), tzinfo=observation_zone()),
        note=f"定期利息 · {row.title}", account_id=row.account_id, account_name=account["name"],
        category_id=category.sync_id if category else None, category_name=category.name if category else None,
        category_kind="income", currency_code=row.currency, native_amount=float(native),
    )
    result = []

    def before_commit(meta: WriteCommitMeta):
        result.append(persist({"transaction_id": meta.entity_id, "ledger_id": ledger.external_id,
                               "amount": str(body.actual_interest), "currency": row.currency,
                               "date": local_date.isoformat(), "timezone": str(observation_zone()),
                               "native_amount": str(native), "category_id": category.sync_id if category else None,
                               "category_name": category.name if category else None}))

    await _commit_create_tx_fast(
        request=request, db=db, current_user=user, ledger=ledger, base_change_id=0,
        request_payload=tx.model_dump(mode="json"), idempotency_key=None, device_id="sean-term-interest",
        audit_action="sean_term_interest", mutate_payload=_payload_with_actor(tx.model_dump(mode="json"), user, ledger=ledger),
        before_commit=before_commit,
    )
    return result[0]
