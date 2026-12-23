"""Private analysis overlays. Only read official ledger projections."""
from datetime import datetime, timedelta, timezone
from decimal import ROUND_HALF_UP, Decimal
from typing import Literal
from uuid import uuid4

from fastapi import APIRouter, Depends, HTTPException, Query
from pydantic import BaseModel, Field
from sqlalchemy import JSON, ForeignKey, String, select
from sqlalchemy.orm import Mapped, Session, mapped_column

from ..database import Base, get_db
from ..deps import get_current_user, require_scopes
from ..ledger_access import require_accessible_ledger_by_external_id
from ..models import Ledger, ReadTxProjection, User
from ..routers.read._shared import _is_ledger_deleted
from ..routers.read.ledgers import list_budgets
from ..security import SCOPE_WEB_READ, SCOPE_WEB_WRITE
from ..time_utils import as_utc
from .locking import lock_user

router = APIRouter(prefix="/budget-analysis")


class Allocation(Base):
    __tablename__ = "sean_budget_offset_allocations"
    user_id: Mapped[str] = mapped_column(ForeignKey("users.id", ondelete="CASCADE"), primary_key=True)
    ledger_id: Mapped[str] = mapped_column(ForeignKey("ledgers.id", ondelete="CASCADE"), primary_key=True, index=True)
    source: Mapped[str] = mapped_column(String(255), primary_key=True)
    revision: Mapped[str] = mapped_column(String(36))
    data: Mapped[dict] = mapped_column(JSON)


class Part(BaseModel):
    category: str = Field(min_length=1, max_length=255)
    value: int = Field(default=0, strict=True, ge=0, le=10**14)


class Edit(BaseModel):
    ledger_id: str
    kind: Literal["allocation"]
    source: str = Field(min_length=1, max_length=255)
    revision: str = ""
    remove: bool = False
    month: str | None = Field(default=None, pattern=r"^\d{4}-(0[1-9]|1[0-2])$")
    parts: list[Part] = Field(default_factory=list, max_length=100)
    offset: int = Field(default=0, ge=-840, le=840)
    amount: int | None = None


def access(db: Session, user: User, key: str, write: bool = False) -> Ledger:
    ledger, _ = require_accessible_ledger_by_external_id(
        db, user_id=user.id, ledger_external_id=key, roles={"owner", "editor"} if write else None)
    if _is_ledger_deleted(db, ledger_id=ledger.id):
        raise HTTPException(404, "账本不可用")
    return ledger


def receipt(tx: ReadTxProjection | None, ledger: Ledger) -> int:
    if not tx or tx.tx_type != "income" or as_utc(tx.happened_at) > datetime.now(timezone.utc):
        return 0
    if tx.native_amount is None and (tx.currency_code or ledger.currency or "CNY").upper() != (ledger.currency or "CNY").upper():
        return 0
    amount = tx.native_amount if tx.native_amount is not None else tx.amount
    return int((abs(Decimal(str(amount))) * 100).quantize(Decimal(1), rounding=ROUND_HALF_UP))


def records(db: Session, user: User, ledger: Ledger, start: str, end: str,
            received_from: datetime | None, received_to: datetime | None) -> list[dict]:
    def ordinal(value: str) -> int:
        return int(value[:4]) * 12 + int(value[5:])

    if not 0 <= ordinal(end) - ordinal(start) < 12:
        raise HTTPException(422, "请选择不超过 12 个月的范围")
    criteria = Allocation.data["month"].as_string().between(start, end)
    # Include assignments to other months for receipts in this month's income picker.
    if received_from is not None or received_to is not None:
        if (not received_from or not received_to or start != end
                or not timedelta(0) < as_utc(received_to) - as_utc(received_from) <= timedelta(days=32)):
            raise HTTPException(422, "请选择一个到账月份")
        incoming = select(ReadTxProjection.sync_id).where(
            ReadTxProjection.ledger_id == ledger.id, ReadTxProjection.tx_type == "income",
            ReadTxProjection.happened_at >= as_utc(received_from),
            ReadTxProjection.happened_at < as_utc(received_to))
        criteria = criteria | Allocation.source.in_(incoming)
    rows = db.execute(select(Allocation, ReadTxProjection).outerjoin(ReadTxProjection, (
        (ReadTxProjection.ledger_id == Allocation.ledger_id) &
        (ReadTxProjection.sync_id == Allocation.source)
    )).where(Allocation.user_id == user.id, Allocation.ledger_id == ledger.id, criteria))
    result = []
    for row, tx in rows:
        valid = (row.data["currency"] == ledger.currency and row.data["day"] == ledger.month_start_day
                 and tx is not None and tx.source_change_id == row.data["change"]
                 and receipt(tx, ledger) == row.data["amount"])
        result.append(dict(kind="allocation", source=row.source, revision=row.revision, valid=valid, **row.data))
    return result


MONTH = r"^[0-9]{4}-(0[1-9]|1[0-2])$"


@router.get("", dependencies=[Depends(require_scopes(SCOPE_WEB_READ))])
def read(ledger_id: str, start: str = Query(pattern=MONTH), end: str = Query(pattern=MONTH),
         received_from: datetime | None = None, received_to: datetime | None = None,
         user: User = Depends(get_current_user), db: Session = Depends(get_db)) -> list[dict]:
    return records(db, user, access(db, user, ledger_id), start, end, received_from, received_to)


@router.post("", dependencies=[Depends(require_scopes(SCOPE_WEB_WRITE))])
def save(body: Edit, user: User = Depends(get_current_user), db: Session = Depends(get_db)) -> dict:
    lock_user(db, user)
    ledger = access(db, user, body.ledger_id, True)
    row = db.get(Allocation, (user.id, ledger.id, body.source))
    if (row.revision if row else "") != body.revision:
        raise HTTPException(409, "记录已更新，请刷新后重试")
    if body.remove:
        if row:
            db.delete(row)
    else:
        data = validate_edit(db, user, ledger, body)
        if not row:
            row = Allocation(user_id=user.id, ledger_id=ledger.id, source=body.source)
            db.add(row)
        row.revision = str(uuid4())
        row.data = data
    db.commit()
    return {"ok": True}


def validate_edit(db: Session, user: User, ledger: Ledger, body: Edit) -> dict:
    today = datetime.now(timezone(timedelta(minutes=body.offset)))
    current = (today.replace(day=1) - timedelta(days=int(today.day < ledger.month_start_day))).strftime("%Y-%m")
    budgets = [b for b in list_budgets(body.ledger_id, current_user=user, db=db)
               if b.enabled and b.period == "monthly"]
    data = dict(currency=ledger.currency, day=ledger.month_start_day, saved=today.isoformat())
    targets = {p.category for p in body.parts}
    available = {b.category_id for b in budgets if b.type == "category"}
    if not targets or len(targets) != len(body.parts) or not targets <= available:
        raise HTTPException(422, "请选取不重复的有效分类预算")
    total = sum(p.value for p in body.parts)
    parts = [p.model_dump() for p in body.parts]
    tx = db.get(ReadTxProjection, (ledger.id, body.source))
    amount = receipt(tx, ledger)
    if not tx or body.amount != amount or not amount or total > amount:
        raise HTTPException(409, "收入已变化或分配超额，请刷新后核对")
    if not body.month or body.month > current or any(not p.value for p in body.parts):
        raise HTTPException(422, "请核对归属月份及分配金额")
    return dict(**data, month=body.month, amount=amount, change=tx.source_change_id,
                parts=parts, received=as_utc(tx.happened_at).isoformat())
