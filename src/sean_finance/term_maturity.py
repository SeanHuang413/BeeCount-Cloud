"""Shared, user-scoped maturity data for reports and the notification center."""

from datetime import datetime, timedelta, timezone

from sqlalchemy import select
from sqlalchemy.orm import Session

from ..models import User
from .assets import observation_zone
from .models import TermDeposit


def maturity_report(db: Session, user: User) -> dict:
    now = datetime.now(timezone.utc)
    zone = observation_zone()
    today = now.astimezone(zone).date()
    rows = db.scalars(
        select(TermDeposit)
        .where(
            TermDeposit.user_id == user.id,
            TermDeposit.status == "active",
            TermDeposit.maturity_date <= today + timedelta(days=30),
        )
        .order_by(TermDeposit.maturity_date, TermDeposit.id)
    )
    return {
        "items": [
            {
                "id": row.id,
                "title": row.title,
                "bank_name": row.bank_name,
                "maturity_date": row.maturity_date.isoformat(),
                "days_remaining": (row.maturity_date - today).days,
                "principal": float(row.principal),
                "currency": row.currency,
            }
            for row in rows
        ],
        "as_of": now.isoformat(),
        "today": today.isoformat(),
        "timezone": str(zone),
    }
