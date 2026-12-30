"""Private card plans. Never write to accounts or sync events."""
from typing import Annotated, Literal
from uuid import uuid4

from fastapi import APIRouter, Depends, HTTPException
from pydantic import BaseModel, ConfigDict, Field, model_validator
from sqlalchemy import JSON, ForeignKey, String, select
from sqlalchemy.orm import Mapped, Session, mapped_column

from ..database import Base, get_db
from ..deps import get_current_user, require_scopes
from ..models import User, UserAccountProjection
from ..security import SCOPE_WEB_READ, SCOPE_WEB_WRITE
from .locking import lock_user

router = APIRouter(prefix="/card-plans")
MONTH = r"^(19|20|21)[0-9]{2}-(0[1-9]|1[0-2])$"


class CardPlans(Base):
    __tablename__ = "sean_card_plans"
    user_id: Mapped[str] = mapped_column(ForeignKey("users.id", ondelete="CASCADE"), primary_key=True)
    account: Mapped[str] = mapped_column(String(255), primary_key=True)
    revision: Mapped[str] = mapped_column(String(36))
    data: Mapped[dict] = mapped_column(JSON)


class Plan(BaseModel):
    model_config = ConfigDict(extra="forbid", strict=True, str_strip_whitespace=True)
    name: str = Field(min_length=1, max_length=60)
    start: str = Field(pattern=MONTH)
    terms: int = Field(ge=1, le=600)
    paid: int = Field(ge=0)
    method: Literal["annuity", "equal", "interest", "flat", "free", "fixed"]
    basis: Literal["rate", "payment", "total", "fee"]
    principal: int = Field(ge=0, le=10**11)
    value: int = Field(ge=0, le=10**13)
    upfront: int = Field(ge=0, le=10**11)
    low: float | None = Field(None, ge=0, le=1000)
    high: float | None = Field(None, ge=0, le=1000)

    @model_validator(mode="after")
    def check(self):
        if self.paid > self.terms:
            raise ValueError("invalid progress")
        if (self.low is None) != (self.high is None) or (self.low is not None and self.high is not None and self.low >= self.high):
            raise ValueError("invalid reference range")
        if self.method == "fixed":
            if self.basis != "payment" or not 0 < self.value <= 10**11 or self.principal or self.upfront:
                raise ValueError("invalid payment")
            return self
        if self.principal < self.terms or self.upfront >= self.principal:
            raise ValueError("invalid principal")
        if self.basis == "rate" and self.value > 1000000:
            raise ValueError("invalid rate")
        if self.method == "free" and (self.value or self.basis != "rate"):
            raise ValueError("invalid interest")
        if self.basis == "fee" and self.method != "flat":
            raise ValueError("invalid fee")
        if self.basis == "payment" and (self.method not in ("annuity", "flat") or self.value * self.terms < self.principal):
            raise ValueError("invalid monthly amount")
        if self.basis == "total" and self.value < self.principal:
            raise ValueError("invalid total")
        return self


MonthlyAmounts = dict[Annotated[str, Field(pattern=MONTH)], Annotated[int, Field(ge=0, le=10**11)]]


class Edit(BaseModel):
    model_config = ConfigDict(extra="forbid", strict=True)
    account: str = Field(min_length=1, max_length=255)
    currency: str = Field(max_length=16)
    revision: str = Field(max_length=36)
    due_day: int | None = Field(None, ge=1, le=31)
    mode: Literal["loan", "mixed", "manual", "normal"]
    month: str = Field(pattern=MONTH)
    ordinary: int | None = Field(None, ge=0, le=10**11)
    plans: list[Plan] = Field(max_length=30)
    corrections: MonthlyAmounts = Field(default_factory=dict, max_length=600)
    ordinary_history: MonthlyAmounts = Field(default_factory=dict, max_length=600)


@router.get("", dependencies=[Depends(require_scopes(SCOPE_WEB_READ))])
def read(user: User = Depends(get_current_user), db: Session = Depends(get_db)):
    cards = select(UserAccountProjection.sync_id).where(
        UserAccountProjection.user_id == user.id, UserAccountProjection.account_type.in_(("credit_card", "loan"))
    )
    rows = db.scalars(select(CardPlans).where(CardPlans.user_id == user.id, CardPlans.account.in_(cards)))
    return [dict(**row.data, account=row.account, revision=row.revision) for row in rows]


@router.post("", dependencies=[Depends(require_scopes(SCOPE_WEB_WRITE))])
def save(body: Edit, user: User = Depends(get_current_user), db: Session = Depends(get_db)):
    lock_user(db, user)
    key = (user.id, body.account)
    card = db.get(UserAccountProjection, key)
    if not card or card.account_type not in ("credit_card", "loan"):
        raise HTTPException(404, "信用卡或贷款不存在")
    row = db.get(CardPlans, key)
    if (row.revision if row else "") != body.revision:
        raise HTTPException(409, "配置已变更，请刷新")
    if body.mode == "normal":
        if row:
            db.delete(row)
        db.commit()
        return None
    if body.currency != (card.currency or "").strip().upper():
        raise HTTPException(409, "账户币种已变更")
    if body.mode == "manual":
        if body.ordinary is None or body.plans:
            raise HTTPException(422, "请指定应还金额")
    elif not body.plans:
        raise HTTPException(422, "请添加计划")
    if not row:
        row = CardPlans(user_id=user.id, account=body.account)
        db.add(row)
    if row.data and "due_day" not in body.model_fields_set:
        body.due_day = row.data.get("due_day")
    # Keep past ordinary amounts separate from the derived transfer totals.
    history = dict((row.data or {}).get("ordinary_history", {}))
    if row.data and row.data["mode"] == "mixed" and row.data["ordinary"] is not None:
        history[row.data["month"]] = row.data["ordinary"]
    if body.mode == "mixed" and body.ordinary is not None:
        history[body.month] = body.ordinary
    body.ordinary_history = {month: history[month] for month in sorted(history)[-600:]}
    row.data = body.model_dump(exclude={"account", "revision"})
    row.revision = str(uuid4())
    result = body.model_copy(update={"revision": row.revision})
    db.commit()
    return result
