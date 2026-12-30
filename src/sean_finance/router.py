from datetime import datetime, timezone
from decimal import Decimal
from uuid import uuid4

from fastapi import APIRouter, Depends, HTTPException, Query
from sqlalchemy import delete, func, select
from sqlalchemy.orm import Session

from ..database import get_db
from ..deps import get_current_user, require_scopes
from ..ledger_access import require_accessible_ledger_by_external_id
from ..models import Ledger, ReadTxProjection, User
from ..security import SCOPE_WEB_READ, SCOPE_WEB_WRITE
from ..time_utils import as_utc
from .assets import capture, capture_json, month_trace
from .balance_sheets import router as balance_sheet_router
from .budget_analysis import router as budget_router
from .card_plans import router as card_plans_router
from .locking import lock_user
from .models import AssetCapture, ReimbursementClaim, ReimbursementReceipt
from .schemas import CaptureRequest, ClaimRequest, ReceiptRequest
from .sheet_history import router as history_router
from .term_reports import router as term_reports_router
from .term_router import router as term_router
from .transfer import router as transfer_router

router = APIRouter(prefix="/sean-finance", tags=["Sean finance"])
router.include_router(term_router)
router.include_router(balance_sheet_router)
router.include_router(history_router)
router.include_router(budget_router)
router.include_router(card_plans_router)
router.include_router(term_reports_router)
router.include_router(transfer_router)
READ = Depends(require_scopes(SCOPE_WEB_READ))
WRITE = Depends(require_scopes(SCOPE_WEB_WRITE))


def transaction(db: Session, ledger_id: str, sync_id: str, kind: str) -> ReadTxProjection:
    row = db.scalar(select(ReadTxProjection).where(
        ReadTxProjection.ledger_id == ledger_id, ReadTxProjection.sync_id == sync_id,
    ))
    if row is None or row.tx_type != kind:
        raise HTTPException(409, "关联交易已删除或类型已改变，请重新核对")
    if as_utc(row.happened_at) > datetime.now(timezone.utc):
        raise HTTPException(409, "未来交易尚未发生，不能登记为实际垫付或到账")
    return row


def currency(tx: ReadTxProjection, ledger: Ledger) -> str:
    return (tx.currency_code or ledger.currency or "CNY").upper()


def get_claim(db: Session, user: User, claim_id: str) -> tuple[ReimbursementClaim, Ledger]:
    row = db.scalar(select(ReimbursementClaim).where(
        ReimbursementClaim.id == claim_id, ReimbursementClaim.user_id == user.id,
    ))
    if row is None:
        raise HTTPException(404, "待收项目不存在")
    ledger = db.get(Ledger, row.ledger_id)
    if ledger is None:
        raise HTTPException(404, "账本不存在")
    require_accessible_ledger_by_external_id(db, user_id=user.id, ledger_external_id=ledger.external_id)
    return row, ledger


@router.get("/assets/month/{month}", dependencies=[READ])
def asset_month(month: str, tz_offset_minutes: int = Query(default=0, ge=-720, le=840),
                user: User = Depends(get_current_user), db: Session = Depends(get_db)) -> dict:
    return month_trace(db, user, month, tz_offset_minutes)


@router.get("/assets/captures", dependencies=[READ])
def captures(user: User = Depends(get_current_user), db: Session = Depends(get_db)) -> list[dict]:
    # One latest immutable observation per month, with the exact observation time.
    rows = db.scalars(select(AssetCapture).where(AssetCapture.user_id == user.id,
                      ~AssetCapture.capture_key.startswith("statement:"),
                      ~AssetCapture.capture_key.startswith("estimate:"),
                      ~AssetCapture.capture_key.startswith("closing:"))
                      .order_by(AssetCapture.captured_at.desc(), AssetCapture.id.desc()))
    latest: dict[str, dict] = {}
    for row in rows:
        latest.setdefault(row.month, capture_json(row))
    return list(latest.values())


@router.post("/assets/captures", dependencies=[WRITE])
def save_capture(body: CaptureRequest, user: User = Depends(get_current_user),
                 db: Session = Depends(get_db)) -> dict:
    lock_user(db, user)
    row = capture(db, user, "manual:" + body.request_id)
    result = capture_json(row)
    db.commit()
    return result


@router.get("/claims", dependencies=[READ])
def claims(ledger_id: str, user: User = Depends(get_current_user),
           db: Session = Depends(get_db)) -> list[dict]:
    ledger, _ = require_accessible_ledger_by_external_id(db, user_id=user.id, ledger_external_id=ledger_id)
    rows = db.scalars(select(ReimbursementClaim).where(
        ReimbursementClaim.user_id == user.id, ReimbursementClaim.ledger_id == ledger.id,
    ).order_by(ReimbursementClaim.created_at.desc()))
    result = []
    for row in rows:
        expense = db.scalar(select(ReadTxProjection).where(
            ReadTxProjection.ledger_id == ledger.id, ReadTxProjection.sync_id == row.expense_id,
        ))
        valid = bool(expense and expense.tx_type == "expense" and currency(expense, ledger) == row.currency
                     and Decimal(str(expense.amount or 0)) >= row.amount)
        receipts = []
        received = Decimal(0)
        for receipt in db.scalars(select(ReimbursementReceipt).where(ReimbursementReceipt.claim_id == row.id)):
            income = db.scalar(select(ReadTxProjection).where(
                ReadTxProjection.ledger_id == ledger.id, ReadTxProjection.sync_id == receipt.income_id,
            ))
            allocated = db.scalar(select(func.sum(ReimbursementReceipt.amount)).join(
                ReimbursementClaim, ReimbursementClaim.id == ReimbursementReceipt.claim_id,
            ).where(ReimbursementClaim.user_id == user.id, ReimbursementClaim.ledger_id == ledger.id,
                    ReimbursementReceipt.income_id == receipt.income_id)) or Decimal(0)
            receipt_valid = bool(income and income.tx_type == "income"
                                 and currency(income, ledger) == row.currency
                                 and Decimal(str(income.amount or 0)) >= allocated)
            if receipt_valid:
                received += receipt.amount
            valid = valid and receipt_valid
            receipts.append({"id": receipt.id, "income_id": receipt.income_id,
                             "amount": float(receipt.amount), "valid": receipt_valid,
                             "note": income.note if income else "原收入已删除"})
        result.append({"id": row.id, "expense_id": row.expense_id, "amount": float(row.amount),
                       "currency": row.currency, "note": row.note,
                       "expense_note": (expense.note or expense.category_name) if expense else "原支出已删除",
                       "expense_date": expense.happened_at.isoformat() if expense else None,
                       "received": float(received), "remaining": float(max(Decimal(0), row.amount - received)),
                       "review_required": not valid, "receipts": receipts})
    return result


@router.post("/claims", dependencies=[WRITE])
def add_claim(body: ClaimRequest, user: User = Depends(get_current_user),
              db: Session = Depends(get_db)) -> dict:
    lock_user(db, user)
    ledger, _ = require_accessible_ledger_by_external_id(db, user_id=user.id, ledger_external_id=body.ledger_id)
    expense = transaction(db, ledger.id, body.expense_id, "expense")
    if body.amount > Decimal(str(expense.amount or 0)):
        raise HTTPException(422, "待收金额不能超过原支出")
    existing = db.scalar(select(ReimbursementClaim).where(
        ReimbursementClaim.user_id == user.id, ReimbursementClaim.ledger_id == ledger.id,
        ReimbursementClaim.expense_id == body.expense_id,
    ))
    if existing:
        if existing.amount != body.amount or existing.note != body.note:
            raise HTTPException(409, "该支出已登记，请先核对已有项目")
        return {"id": existing.id}
    row = ReimbursementClaim(id=str(uuid4()), user_id=user.id, ledger_id=ledger.id,
                             expense_id=expense.sync_id, amount=body.amount, currency=currency(expense, ledger),
                             note=body.note, created_at=datetime.now(timezone.utc))
    db.add(row)
    db.commit()
    return {"id": row.id}


@router.post("/claims/{claim_id}/receipts", dependencies=[WRITE])
def add_receipt(claim_id: str, body: ReceiptRequest, user: User = Depends(get_current_user),
                db: Session = Depends(get_db)) -> dict:
    lock_user(db, user)
    claim, ledger = get_claim(db, user, claim_id)
    expense = transaction(db, ledger.id, claim.expense_id, "expense")
    income = transaction(db, ledger.id, body.income_id, "income")
    if currency(income, ledger) != claim.currency or currency(expense, ledger) != claim.currency:
        raise HTTPException(422, "仅支持同币种关联，不按猜测汇率分配")
    if Decimal(str(expense.amount or 0)) < claim.amount:
        raise HTTPException(409, "原支出金额已改变，请先核对")
    existing = db.scalar(select(ReimbursementReceipt).where(
        ReimbursementReceipt.claim_id == claim.id, ReimbursementReceipt.income_id == body.income_id,
    ))
    if existing:
        if existing.amount != body.amount:
            raise HTTPException(409, "这笔收入已关联，请先解除原关联")
        return {"id": existing.id}
    used = db.scalar(select(func.sum(ReimbursementReceipt.amount)).join(
        ReimbursementClaim, ReimbursementClaim.id == ReimbursementReceipt.claim_id,
    ).where(ReimbursementClaim.user_id == user.id, ReimbursementClaim.ledger_id == ledger.id,
            ReimbursementReceipt.income_id == income.sync_id)) or Decimal(0)
    paid = db.scalar(select(func.sum(ReimbursementReceipt.amount)).where(
        ReimbursementReceipt.claim_id == claim.id)) or Decimal(0)
    if used + body.amount > Decimal(str(income.amount or 0)) or paid + body.amount > claim.amount:
        raise HTTPException(409, "分配金额超过收入可用金额或待收余额")
    row = ReimbursementReceipt(id=str(uuid4()), claim_id=claim.id, income_id=income.sync_id,
                               amount=body.amount, created_at=datetime.now(timezone.utc))
    db.add(row)
    db.commit()
    return {"id": row.id}


@router.delete("/claims/{claim_id}", dependencies=[WRITE], status_code=204)
def remove_claim(claim_id: str, user: User = Depends(get_current_user), db: Session = Depends(get_db)):
    lock_user(db, user)
    row, _ = get_claim(db, user, claim_id)
    db.execute(delete(ReimbursementReceipt).where(ReimbursementReceipt.claim_id == row.id))
    db.delete(row)
    db.commit()


@router.delete("/claims/{claim_id}/receipts/{receipt_id}", dependencies=[WRITE], status_code=204)
def remove_receipt(claim_id: str, receipt_id: str, user: User = Depends(get_current_user),
                   db: Session = Depends(get_db)):
    lock_user(db, user)
    row, _ = get_claim(db, user, claim_id)
    db.execute(delete(ReimbursementReceipt).where(
        ReimbursementReceipt.claim_id == row.id, ReimbursementReceipt.id == receipt_id,
    ))
    db.commit()
