"""Read-only settlement reports. One settlement event is counted once, including renewals."""
from datetime import datetime, timezone
from decimal import Decimal

from fastapi import APIRouter, Depends, Response
from sqlalchemy import select
from sqlalchemy.orm import Session

from ..database import get_db
from ..deps import get_current_user, require_scopes
from ..models import User
from ..security import SCOPE_WEB_READ
from .models import TermDepositEvent
from .term_income_review import income_reviews
from .term_maturity import maturity_report

router = APIRouter(prefix="/term-reports", dependencies=[Depends(require_scopes(SCOPE_WEB_READ))])


@router.get("/interest")
def interest_report(response: Response, user: User = Depends(get_current_user), db: Session = Depends(get_db)):
    response.headers["Cache-Control"] = "no-store"
    events = list(db.scalars(select(TermDepositEvent).where(
        TermDepositEvent.user_id == user.id,
        TermDepositEvent.action.in_(["renew", "withdraw", "early_withdraw"]),
    ).order_by(TermDepositEvent.created_at.desc(), TermDepositEvent.id)))
    reviews = income_reviews(db, user, events)
    items = []
    for event in events:
        payload = event.payload
        amount = Decimal(str(payload.get("actual_interest", "0")))
        if amount <= 0:
            continue
        source = payload.get("before") or payload["after"]
        receipt = payload.get("interest_income")
        review = reviews.get(event.id)
        date = receipt["date"] if receipt else payload.get("interest_date")
        items.append({"id": event.id, "deposit_id": source["id"], "title": source["title"],
                      "bank_name": source["bank_name"], "account_name": source["account_name"],
                      "label_name": source.get("label_name"), "label_id": source.get("label_id"), "currency": source["currency"],
                      "amount": float(amount), "date": date,
                      "status": review["status"] if review else "manual",
                      "reasons": review["reasons"] if review else [],
                      "transaction_id": receipt["transaction_id"] if receipt else None,
                      "ledger_id": receipt["ledger_id"] if receipt else None})
    return {"items": items, "as_of": datetime.now(timezone.utc).isoformat()}


@router.get("/notifications")
def maturity_notifications(response: Response, user: User = Depends(get_current_user), db: Session = Depends(get_db)):
    response.headers["Cache-Control"] = "no-store"
    return maturity_report(db, user)
