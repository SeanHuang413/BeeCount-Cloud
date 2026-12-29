import hashlib
import json
import re
from datetime import date, datetime, timezone
from decimal import ROUND_HALF_UP, Decimal
from uuid import uuid4

from fastapi import APIRouter, Depends, HTTPException, Request
from sqlalchemy import func, select
from sqlalchemy.orm import Session, selectinload

from ..concurrency import lock_sync_writer
from ..database import get_db
from ..deps import get_current_user, require_scopes
from ..models import User
from ..security import SCOPE_WEB_READ, SCOPE_WEB_WRITE
from ..time_utils import as_utc
from .assets import account_rows, observation_zone
from .locking import lock_user
from .models import TermDeposit, TermDepositEvent, TermDepositLabelAssignment
from .term_income_review import income_reviews
from .term_interest import creates_income, settle_interest
from .term_labels import assign_label, list_labels
from .term_labels import router as label_router
from .term_schemas import TermClose, TermDetails, TermRenew, TermUpdate
from .term_validation import cents, maturity, needs_interest_confirmation

router = APIRouter(prefix="/term-deposits")
READ = Depends(require_scopes(SCOPE_WEB_READ))
WRITE = Depends(require_scopes(SCOPE_WEB_WRITE))
router.include_router(label_router)


def today() -> date:
    return datetime.now(timezone.utc).astimezone(observation_zone()).date()


def eligible(account: dict) -> bool:
    name = account.get("name") or ""
    if account.get("account_type") in {
        "deposit", "receivable", "cash", "credit_card", "loan", "investment", "real_estate", "vehicle", "insurance", "social_fund", "alipay", "wechat",
    } or re.search(r"信用卡|贷款|credit", name, re.I):
        return False
    return bool(account.get("bank_name") or account.get("account_type") == "bank_card"
                or re.search(r"银行|储蓄|存款|bank", name, re.I))


def accounts(db: Session, user: User) -> list[dict]:
    return [row for row in account_rows(db, user) if eligible(row)]


def source(db: Session, user: User, account_id: str) -> dict:
    row = next((a for a in accounts(db, user) if a["id"] == account_id), None)
    if row is None:
        raise HTTPException(404, "请选择你现有的银行储蓄账户；原账户可能已删除或改变类型")
    return row


def estimate(row: TermDeposit) -> Decimal:
    if row.interest_override is not None:
        return row.interest_override
    return (row.principal * row.annual_rate * row.term_months / Decimal(1200)).quantize(
        Decimal("0.01"), rounding=ROUND_HALF_UP,
    )


def record(row: TermDeposit) -> dict:
    unconfirmed = needs_interest_confirmation(row)
    label = row.label_assignment.label if row.label_assignment else None
    return {"id": row.id, "account_id": row.account_id, "account_name": row.account_name,
            "bank_name": row.bank_name, "currency": row.currency, "title": row.title,
            "principal": float(row.principal), "annual_rate": float(row.annual_rate),
            "term_months": row.term_months, "start_date": row.start_date.isoformat(),
            "maturity_date": row.maturity_date.isoformat(), "status": row.status,
            "revision": row.revision, "parent_id": row.parent_id, "note": row.note,
            "label_id": label.id if label else None, "label_name": label.name if label else None,
            "created_at": as_utc(row.created_at).isoformat(),
            "interest_override": float(row.interest_override) if row.interest_override is not None else None,
            "expected_interest": None if unconfirmed else float(estimate(row)),
            "expected_total": None if unconfirmed else float(row.principal + estimate(row)),
            "interest_confirmation_required": unconfirmed,
            "due": row.status == "active" and row.maturity_date <= today(),
            "days_remaining": (row.maturity_date - today()).days}


def get_deposit(db: Session, user: User, deposit_id: str) -> TermDeposit:
    row = db.scalar(select(TermDeposit).where(TermDeposit.id == deposit_id, TermDeposit.user_id == user.id))
    if row is None:
        raise HTTPException(404, "存单不存在")
    return row


def check_revision(row: TermDeposit, revision: int):
    if row.status != "active" or row.revision != revision:
        raise HTTPException(409, "存单已被修改或结束，请刷新后再操作")


def capacity(db: Session, user: User, account: dict, principal: Decimal, exclude: str | None = None):
    currency = (account.get("currency") or "CNY").upper()
    mismatched = db.scalar(select(TermDeposit.id).where(
        TermDeposit.user_id == user.id, TermDeposit.account_id == account["id"],
        TermDeposit.status == "active", TermDeposit.currency != currency,
    ).limit(1))
    if mismatched:
        raise HTTPException(409, "账户币种与已有存单不一致，请先核对并处理原存单")
    query = select(func.sum(TermDeposit.principal)).where(
        TermDeposit.user_id == user.id, TermDeposit.account_id == account["id"], TermDeposit.status == "active",
    )
    if exclude:
        query = query.where(TermDeposit.id != exclude)
    used = db.scalar(query) or Decimal(0)
    if cents(used + principal) > cents(account["balance"]):
        raise HTTPException(409, "存续定期本金超过账户总余额，请先核对余额、已记利息和其他存单")


def fingerprint(action: str, body) -> str:
    raw = json.dumps({"action": action, **body.model_dump(mode="json")}, sort_keys=True, ensure_ascii=False)
    return hashlib.sha256(raw.encode()).hexdigest()


def replay(db: Session, user: User, body, action: str) -> dict | None:
    lock_sync_writer(db)
    lock_user(db, user)
    event = db.scalar(select(TermDepositEvent).where(
        TermDepositEvent.user_id == user.id, TermDepositEvent.request_id == body.request_id,
    ))
    if event:
        if event.request_hash != fingerprint(action, body):
            raise HTTPException(409, "重复请求的内容发生改变，请刷新后重新提交")
        return event.payload["after"]
    return None


def finish(db: Session, user: User, body, action: str, row: TermDeposit, before: dict | None = None,
           extra: dict | None = None, *, commit: bool = True) -> dict:
    result = record(row)
    if extra and "actual_interest" in extra:
        extra = {**extra, "interest_date": (body.interest_date or today()).isoformat(),
                 "interest_action": body.interest_action}
    db.add(TermDepositEvent(id=str(uuid4()), user_id=user.id, deposit_id=row.id,
                           request_id=body.request_id, request_hash=fingerprint(action, body), action=action.split(":")[0],
                           payload={"before": before, "after": result, **(extra or {})},
                           created_at=datetime.now(timezone.utc)))
    if commit:
        db.commit()
    else:
        db.flush()
    return result


def apply_details(row: TermDeposit, body, account: dict):
    end = body.maturity_date or maturity(body.start_date, body.term_months)
    if end <= body.start_date or body.start_date > today():
        raise HTTPException(422, "到期日必须晚于起息日，尚未开始的定期请到账后再登记")
    if end != maturity(body.start_date, body.term_months) and body.interest_override is None:
        raise HTTPException(422, "到期日与所选存期不一致，请填写银行确认的预计利息或恢复自动到期日")
    row.account_id, row.account_name = account["id"], account["name"]
    row.bank_name = account.get("bank_name") or account["name"]
    row.currency = (account.get("currency") or "CNY").upper()
    row.title, row.annual_rate, row.term_months = body.title.strip(), body.annual_rate, body.term_months
    if not row.title:
        raise HTTPException(422, "存单名称不能为空")
    row.start_date, row.maturity_date = body.start_date, end
    row.interest_override, row.note = body.interest_override, body.note
    row.updated_at = datetime.now(timezone.utc)


@router.get("", dependencies=[READ])
def list_deposits(user: User = Depends(get_current_user), db: Session = Depends(get_db)) -> dict:
    sources = accounts(db, user)
    by_id = {a["id"]: a for a in sources}
    rows = list(db.scalars(select(TermDeposit).where(TermDeposit.user_id == user.id)
                           .options(selectinload(TermDeposit.label_assignment).selectinload(TermDepositLabelAssignment.label))
                           .order_by(TermDeposit.maturity_date, TermDeposit.created_at)))
    history = list(db.scalars(select(TermDepositEvent).where(TermDepositEvent.user_id == user.id)))
    reviews = income_reviews(db, user, history)
    income_issues: dict[str, list[str]] = {}
    for event in history:
        review = reviews.get(event.id)
        if review and review["status"] != "matched":
            for affected in {event.deposit_id, event.payload.get("old_deposit_id")} - {None}:
                if affected is not None:
                    income_issues.setdefault(affected, []).extend(review["reasons"])
    allocated: dict[str, Decimal] = {}
    mismatched: set[str] = set()
    for row in rows:
        if row.status == "active":
            account = by_id.get(row.account_id)
            if account and (account.get("currency") or "CNY").upper() != row.currency:
                mismatched.add(row.account_id)
                continue
            allocated[row.account_id] = allocated.get(row.account_id, Decimal(0)) + row.principal
    items = []
    for row in rows:
        account = by_id.get(row.account_id)
        valid = bool(account and (account.get("currency") or "CNY").upper() == row.currency)
        result = record(row)
        reasons = []
        if not valid:
            reasons.append("关联账户已删除、改变类型或币种")
        if account and allocated.get(row.account_id, Decimal(0)) > cents(account["balance"]):
            reasons.append("账户余额小于登记的存续定期本金")
        result["account_review_required"] = bool(reasons)
        if result["interest_confirmation_required"]:
            reasons.append("到期日与存期不一致，预计利息待银行确认")
        result["income_review_required"] = row.id in income_issues
        result["review_reasons"] = list(dict.fromkeys(reasons + income_issues.get(row.id, [])))
        result["review_required"] = bool(result["review_reasons"])
        items.append(result)
    return {"items": items, "labels": list_labels(db, user), "accounts": [{"id": a["id"], "name": a["name"],
            "bank_name": a.get("bank_name") or a["name"], "currency": a.get("currency") or "CNY",
            "balance": float(cents(a["balance"])), "term_principal": float(allocated.get(a["id"], Decimal(0))),
            "review_required": a["id"] in mismatched,
            "cash_balance": None if a["id"] in mismatched else float(cents(
                cents(a["balance"]) - allocated.get(a["id"], Decimal(0))))} for a in sources],
            "as_of": datetime.now(timezone.utc).isoformat()}


@router.post("", dependencies=[WRITE])
def create_deposit(body: TermDetails, user: User = Depends(get_current_user), db: Session = Depends(get_db)) -> dict:
    previous = replay(db, user, body, "create")
    if previous:
        return previous
    account = source(db, user, body.account_id)
    capacity(db, user, account, body.principal)
    row = TermDeposit(id=str(uuid4()), user_id=user.id, principal=body.principal,
                      status="active", revision=1, created_at=datetime.now(timezone.utc))
    apply_details(row, body, account)
    assign_label(db, user, row, body.label_id)
    db.add(row)
    db.flush()
    return finish(db, user, body, "create", row)


@router.put("/{deposit_id}", dependencies=[WRITE])
def update_deposit(deposit_id: str, body: TermUpdate, user: User = Depends(get_current_user),
                   db: Session = Depends(get_db)) -> dict:
    action = "update:" + deposit_id
    previous = replay(db, user, body, action)
    if previous:
        return previous
    row = get_deposit(db, user, deposit_id)
    check_revision(row, body.revision)
    before = record(row)
    account = source(db, user, body.account_id)
    if row.currency != (account.get("currency") or "CNY").upper():
        raise HTTPException(409, "不能把原存单改为另一币种，请核对后重新登记")
    capacity(db, user, account, body.principal, row.id)
    row.principal = body.principal
    apply_details(row, body, account)
    if "label_id" in body.model_fields_set:
        assign_label(db, user, row, body.label_id)
    row.revision += 1
    return finish(db, user, body, action, row, before)


@router.post("/{deposit_id}/renew", dependencies=[WRITE])
async def renew_deposit(deposit_id: str, body: TermRenew, request: Request, user: User = Depends(get_current_user),
                  db: Session = Depends(get_db)) -> dict:
    action = "renew:" + deposit_id
    previous = replay(db, user, body, action)
    if previous:
        return previous
    old = get_deposit(db, user, deposit_id)
    check_revision(old, body.revision)
    if old.maturity_date > today() or body.start_date < old.maturity_date:
        raise HTTPException(409, "尚未到期，或新起息日早于原到期日")
    if body.roll_interest > body.actual_interest:
        raise HTTPException(422, "转存利息不能超过实际利息")
    account = source(db, user, old.account_id)
    if (account.get("currency") or "CNY").upper() != old.currency:
        raise HTTPException(409, "账户币种已改变，请先核对")
    principal = old.principal + body.roll_interest + body.top_up
    before = record(old)
    new = TermDeposit(id=str(uuid4()), user_id=user.id, parent_id=old.id, principal=principal,
                      status="active", revision=1, created_at=datetime.now(timezone.utc))
    apply_details(new, body, account)
    inherited = old.label_assignment.label_id if old.label_assignment else None
    assign_label(db, user, new, body.label_id if "label_id" in body.model_fields_set else inherited)
    def persist(income):
        capacity(db, user, source(db, user, old.account_id), principal, old.id)
        old.status, old.revision, old.updated_at = "renewed", old.revision + 1, datetime.now(timezone.utc)
        db.add(new)
        db.flush()
        return finish(db, user, body, action, new, before,
                      {"old_deposit_id": old.id, "actual_interest": str(body.actual_interest),
                       "roll_interest": str(body.roll_interest), "top_up": str(body.top_up),
                       "interest_income": income}, commit=income is None)

    return await settle_interest(request=request, db=db, user=user, row=old, body=body, account=account, persist=persist)


@router.post("/{deposit_id}/close", dependencies=[WRITE])
async def close_deposit(deposit_id: str, body: TermClose, request: Request, user: User = Depends(get_current_user),
                  db: Session = Depends(get_db)) -> dict:
    action = body.action + ":" + deposit_id
    previous = replay(db, user, body, action)
    if previous:
        return previous
    row = get_deposit(db, user, deposit_id)
    check_revision(row, body.revision)
    if body.action == "withdraw" and row.maturity_date > today():
        raise HTTPException(409, "尚未到期，请使用提前支取")
    if body.action == "cancel" and body.actual_interest != 0:
        raise HTTPException(422, "撤销错误登记不能同时登记实际利息")
    before = record(row)
    def persist(income):
        row.status = {"withdraw": "withdrawn", "early_withdraw": "early_withdrawn", "cancel": "cancelled"}[body.action]
        row.revision += 1
        row.updated_at = datetime.now(timezone.utc)
        return finish(db, user, body, action, row, before,
                      {"actual_interest": str(body.actual_interest), "note": body.note,
                       "interest_income": income}, commit=income is None)

    account = source(db, user, row.account_id) if creates_income(body) else None
    return await settle_interest(request=request, db=db, user=user, row=row, body=body, account=account, persist=persist)


@router.get("/{deposit_id}/events", dependencies=[READ])
def events(deposit_id: str, user: User = Depends(get_current_user), db: Session = Depends(get_db)) -> list[dict]:
    row = get_deposit(db, user, deposit_id)
    related = (TermDepositEvent.deposit_id == row.id) | (
        TermDepositEvent.payload["old_deposit_id"].as_string() == row.id
    )
    history = list(db.scalars(select(TermDepositEvent).where(
                 TermDepositEvent.user_id == user.id, related,
             ).order_by(TermDepositEvent.created_at.desc())))
    reviews = income_reviews(db, user, history)
    return [{"id": e.id, "action": e.action.split(":")[0], "payload": e.payload,
             "interest_review": reviews.get(e.id), "created_at": e.created_at.isoformat()} for e in history]
