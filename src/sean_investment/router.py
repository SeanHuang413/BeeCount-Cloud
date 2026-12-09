import hashlib
from datetime import datetime, timezone
from uuid import uuid4

from fastapi import APIRouter, Depends, HTTPException, Query
from sqlalchemy import func, select
from sqlalchemy.orm import Session

from ..database import get_db
from ..deps import get_current_user, require_scopes
from ..models import User
from ..sean_finance.assets import observation_zone
from ..security import SCOPE_WEB_READ, SCOPE_WEB_WRITE
from . import service as svc
from .calculations import calculate
from .extensions import router as extensions_router
from .kinds import InvestmentKind
from .models import InvestmentAccount, InvestmentPosition, InvestmentTrade
from .pricing import validate_price_date
from .schemas import (
    CashBasis,
    GoalsUpdate,
    LinkAccount,
    PositionDetails,
    PositionUpdate,
    TradeDelete,
    TradeDetails,
    TradeUpdate,
)

router = APIRouter(prefix="/sean-investments")
router.include_router(extensions_router)
READ = Depends(require_scopes(SCOPE_WEB_READ))
WRITE = Depends(require_scopes(SCOPE_WEB_WRITE))


@router.get("", dependencies=[READ])
def overview(user: User = Depends(get_current_user), db: Session = Depends(get_db)):
    return svc.workspace(db, user)


@router.post("/accounts", dependencies=[WRITE])
def link_account(body: LinkAccount, user: User = Depends(get_current_user), db: Session = Depends(get_db)):
    action = "link"
    previous = svc.replay(db, user, action, body)
    if previous:
        return previous
    source = next((row for row in svc.sources(db, user) if row["id"] == body.account_id), None)
    if source is None:
        raise HTTPException(404, "请选择你已有的投资账户，或先在原账户中维护账户类型")
    row = db.scalar(select(InvestmentAccount).where(InvestmentAccount.user_id == user.id,
                                                   InvestmentAccount.account_id == body.account_id))
    if row is None:
        row = InvestmentAccount(id=str(uuid4()), user_id=user.id, account_id=body.account_id,
                                account_name=source["name"], currency=(source.get("currency") or "CNY").upper(),
                                revision=1, created_at=svc.now())
        db.add(row)
        db.flush()
    return svc.finish(db, user, action, body, row.id, svc.account_record(row))


@router.put("/accounts/{link_id}/cash-basis", dependencies=[WRITE])
def cash_basis(link_id: str, body: CashBasis, user: User = Depends(get_current_user), db: Session = Depends(get_db)):
    action = "cash_basis:" + link_id
    previous = svc.replay(db, user, action, body)
    if previous:
        return previous
    row = svc.get_owned(db, user, InvestmentAccount, link_id)
    svc.revision(row, body.revision)
    svc.account_source(db, user, row)
    if body.as_of and (body.as_of.tzinfo is None or body.as_of.astimezone(timezone.utc) > svc.now()):
        raise HTTPException(422, "现金核对时间必须有时区，且不能晚于现在")
    before = svc.account_record(row)
    row.cash_basis, row.cash_basis_at = body.amount, (body.as_of or svc.now()) if body.amount is not None else None
    row.revision += 1
    return svc.finish(db, user, action, body, row.id, svc.account_record(row), before)


def apply_position(db, user, row, body):
    name, code = body.name.strip(), body.code.strip().upper()
    kind = svc.resolve_kind(db, user, body.kind)
    if not name:
        raise HTTPException(422, "投资名称不能为空")
    if (body.current_price is None) != (body.price_date is None):
        raise HTTPException(422, "现价与价格日期需要一起填写或一起清空")
    if body.price_date and body.price_date > svc.now().astimezone(observation_zone()).date():
        raise HTTPException(422, "价格日期不能在未来")
    validate_price_date(db, user, row.id, body.price_date)
    identity = hashlib.sha256(f"{kind}:{'code:' + code if code else 'name:' + name.casefold()}".encode()).hexdigest()
    duplicate = db.scalar(select(InvestmentPosition.id).where(
        InvestmentPosition.account_link_id == body.account_link_id, InvestmentPosition.identity_key == identity,
        InvestmentPosition.id != row.id,
    ))
    if duplicate:
        raise HTTPException(409, "此账户已有该投资品种，请在已有持仓下追加交易")
    label = body.label.strip()
    labels = db.scalars(select(InvestmentPosition.label).where(InvestmentPosition.user_id == user.id))
    label = next((existing for existing in labels if existing and existing.casefold() == label.casefold()), label)
    row.name, row.code, row.kind, row.label = name, code, kind, label
    row.identity_key, row.current_price, row.price_date = identity, body.current_price, body.price_date
    for field in ("target_amount", "target_quantity"):
        if field in body.model_fields_set:
            setattr(row, field, getattr(body, field))


@router.post("/positions", dependencies=[WRITE])
def create_position(body: PositionDetails, user: User = Depends(get_current_user), db: Session = Depends(get_db)):
    action = "position_create"
    previous = svc.replay(db, user, action, body)
    if previous:
        return previous
    link = svc.get_owned(db, user, InvestmentAccount, body.account_link_id)
    svc.account_source(db, user, link)
    row = InvestmentPosition(id=str(uuid4()), user_id=user.id, account_link_id=link.id, revision=1, created_at=svc.now())
    apply_position(db, user, row, body)
    db.add(row)
    db.flush()
    return svc.finish(db, user, action, body, row.id, svc.position_record(row))


@router.put("/positions/{position_id}", dependencies=[WRITE])
def update_position(position_id: str, body: PositionUpdate, user: User = Depends(get_current_user), db: Session = Depends(get_db)):
    action = "position_update:" + position_id
    previous = svc.replay(db, user, action, body)
    if previous:
        return previous
    row = svc.get_owned(db, user, InvestmentPosition, position_id)
    svc.revision(row, body.revision)
    if body.account_link_id != row.account_link_id:
        raise HTTPException(422, "持仓关联账户不能改动，请在正确账户下单独登记交易")
    svc.account_source(db, user, svc.get_owned(db, user, InvestmentAccount, row.account_link_id))
    before = svc.position_record(row)
    apply_position(db, user, row, body)
    calculate(svc.position_trades(db, user, row.id), row.current_price)
    row.revision += 1
    return svc.finish(db, user, action, body, row.id, svc.position_record(row), before)


@router.put("/positions/{position_id}/goals", dependencies=[WRITE])
def update_goals(position_id: str, body: GoalsUpdate, user: User = Depends(get_current_user), db: Session = Depends(get_db)):
    action = "goals_update:" + position_id
    previous = svc.replay(db, user, action, body)
    if previous:
        return previous
    row = svc.get_owned(db, user, InvestmentPosition, position_id)
    svc.revision(row, body.revision)
    svc.account_source(db, user, svc.get_owned(db, user, InvestmentAccount, row.account_link_id))
    before = svc.position_record(row)
    for field in ("target_amount", "target_quantity"):
        if field in body.model_fields_set:
            setattr(row, field, getattr(body, field))
    row.revision += 1
    return svc.finish(db, user, action, body, row.id, svc.position_record(row), before)


def apply_trade(row, body):
    if body.happened_at.tzinfo is None or body.happened_at.astimezone(timezone.utc) > svc.now():
        raise HTTPException(422, "成交时间需要包含时区，且不能在未来")
    if body.action in {"bonus", "split"}:
        if body.quantity <= 0 or body.unit_price or body.fee or body.cash_amount:
            raise HTTPException(422, "送股填写增加份额，拆合股填写变动后总份额；均不填写价格、费用或现金")
    elif body.action == "reinvest":
        if body.quantity <= 0 or body.unit_price or body.cash_amount <= body.fee:
            raise HTTPException(422, "红利再投填写新增份额和分红总额，扣费须小于分红，不填写成交单价")
    elif body.action in {"buy", "sell", "rights"}:
        if body.action in {"buy", "rights"} and "unit_price" not in body.model_fields_set:
            raise HTTPException(422, "请填写买入单价，可填写 0")
        if body.quantity <= 0 or body.cash_amount != 0:
            raise HTTPException(422, "买卖须填写正数数量，单价可为 0；现金金额由价格乘数量计算")
    elif body.quantity or body.unit_price or body.cash_amount <= 0 or (body.action == "fee" and body.fee):
        raise HTTPException(422, "分红和独立费用只填写正数现金金额，分红可填写扣费")
    row.action, row.happened_at = body.action, body.happened_at.astimezone(timezone.utc)
    row.quantity, row.unit_price, row.fee, row.cash_amount, row.note = body.quantity, body.unit_price, body.fee, body.cash_amount, body.note


def invalidate_pre_adjustment_price(position, row):
    if row.action in {"bonus", "split"} and position.price_date and (
        position.price_date <= row.happened_at.astimezone(observation_zone()).date()
    ):
        position.current_price, position.price_date = None, None
        position.revision += 1


@router.post("/trades", dependencies=[WRITE])
def create_trade(body: TradeDetails, user: User = Depends(get_current_user), db: Session = Depends(get_db)):
    action = "trade_create"
    previous = svc.replay(db, user, action, body)
    if previous:
        return previous
    if body.position_id and body.new_position:
        raise HTTPException(422, "请选择已有品种或新增品种中的一种")
    if body.new_position:
        link = svc.get_owned(db, user, InvestmentAccount, body.new_position.account_link_id)
        svc.account_source(db, user, link)
        position = InvestmentPosition(id=str(uuid4()), user_id=user.id, account_link_id=link.id, revision=1, created_at=svc.now())
        apply_position(db, user, position, body.new_position)
        db.add(position)
        db.flush()
    elif body.position_id:
        position = svc.get_owned(db, user, InvestmentPosition, body.position_id)
    else:
        raise HTTPException(422, "请选择投资品种，或填写新增品种资料")
    svc.account_source(db, user, svc.get_owned(db, user, InvestmentAccount, position.account_link_id))
    row = InvestmentTrade(id=str(uuid4()), user_id=user.id, position_id=position.id, deleted=False, revision=1, created_at=svc.now())
    apply_trade(row, body)
    history = svc.position_trades(db, user, position.id)
    calculate([*history, row], position.current_price)
    invalidate_pre_adjustment_price(position, row)
    db.add(row)
    db.flush()
    return svc.finish(db, user, action, body, row.id, svc.trade_record(row))


@router.put("/trades/{trade_id}", dependencies=[WRITE])
def update_trade(trade_id: str, body: TradeUpdate, user: User = Depends(get_current_user), db: Session = Depends(get_db)):
    action = "trade_update:" + trade_id
    previous = svc.replay(db, user, action, body)
    if previous:
        return previous
    row = svc.get_owned(db, user, InvestmentTrade, trade_id)
    svc.revision(row, body.revision)
    if row.deleted or body.position_id != row.position_id or body.new_position:
        raise HTTPException(409, "交易已删除或关联持仓发生改变，请刷新后重试")
    position = svc.get_owned(db, user, InvestmentPosition, row.position_id)
    svc.account_source(db, user, svc.get_owned(db, user, InvestmentAccount, position.account_link_id))
    before = svc.trade_record(row)
    apply_trade(row, body)
    calculate(svc.position_trades(db, user, position.id), position.current_price)
    invalidate_pre_adjustment_price(position, row)
    row.revision += 1
    return svc.finish(db, user, action, body, row.id, svc.trade_record(row), before)


@router.delete("/trades/{trade_id}", dependencies=[WRITE])
def delete_trade(trade_id: str, body: TradeDelete, user: User = Depends(get_current_user), db: Session = Depends(get_db)):
    action = "trade_delete:" + trade_id
    previous = svc.replay(db, user, action, body)
    if previous:
        return previous
    row = svc.get_owned(db, user, InvestmentTrade, trade_id)
    svc.revision(row, body.revision)
    if row.deleted:
        raise HTTPException(409, "交易已删除")
    position = svc.get_owned(db, user, InvestmentPosition, row.position_id)
    before = svc.trade_record(row)
    row.deleted = True
    calculate(svc.position_trades(db, user, position.id), position.current_price)
    row.revision += 1
    return svc.finish(db, user, action, body, row.id, svc.trade_record(row), before)


@router.get("/trades", dependencies=[READ])
def list_trades(account_link_id: str | None = None, position_id: str | None = None, label: str | None = None,
                kind: InvestmentKind | None = None,
                date_from: datetime | None = None, date_to: datetime | None = None,
                offset: int = Query(default=0, ge=0), limit: int = Query(default=100, ge=1, le=200),
                user: User = Depends(get_current_user), db: Session = Depends(get_db)):
    if any(value is not None and value.tzinfo is None for value in (date_from, date_to)):
        raise HTTPException(422, "查询日期需要包含时区")
    if date_from and date_to and date_from >= date_to:
        raise HTTPException(422, "结束日期不能早于开始日期")
    query = select(InvestmentTrade).join(InvestmentPosition, InvestmentTrade.position_id == InvestmentPosition.id).where(
        InvestmentTrade.user_id == user.id, InvestmentTrade.deleted.is_(False),
    )
    if account_link_id:
        svc.get_owned(db, user, InvestmentAccount, account_link_id)
        query = query.where(InvestmentPosition.account_link_id == account_link_id)
    if position_id:
        svc.get_owned(db, user, InvestmentPosition, position_id)
        query = query.where(InvestmentTrade.position_id == position_id)
    if label is not None:
        query = query.where(InvestmentPosition.label == label)
    if kind is not None:
        query = query.where(InvestmentPosition.kind == svc.resolve_kind(db, user, kind))
    if date_from:
        query = query.where(InvestmentTrade.happened_at >= date_from.astimezone(timezone.utc))
    if date_to:
        query = query.where(InvestmentTrade.happened_at < date_to.astimezone(timezone.utc))
    count = db.scalar(select(func.count()).select_from(query.subquery()))
    rows = db.scalars(query.order_by(InvestmentTrade.happened_at.desc(), InvestmentTrade.created_at.desc(), InvestmentTrade.id)
                      .offset(offset).limit(limit))
    return {"items": [svc.trade_record(row) for row in rows], "total": count, "offset": offset, "limit": limit}
