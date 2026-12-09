"""Store observed data; never value past holdings using today's price."""
from datetime import datetime
from uuid import uuid4

from sqlalchemy import select

from ..sean_finance.assets import observation_zone
from ..time_utils import as_utc
from . import service as svc
from .models import InvestmentAccount, InvestmentCapture


def capture(db, user, key: str, at: datetime | None = None):
    existing = db.scalar(select(InvestmentCapture).where(
        InvestmentCapture.user_id == user.id, InvestmentCapture.request_key == key,
    ))
    if existing:
        return existing
    if not db.scalar(select(InvestmentAccount.id).where(InvestmentAccount.user_id == user.id).limit(1)):
        return None
    at = at or svc.now()
    zone = observation_zone()
    row = InvestmentCapture(id=str(uuid4()), user_id=user.id, request_key=key,
                            month=at.astimezone(zone).strftime("%Y-%m"), captured_at=at,
                            timezone=str(zone), payload=svc.workspace(db, user))
    db.add(row)
    db.flush()
    return row


def record(row):
    return {"id": row.id, "month": row.month, "captured_at": as_utc(row.captured_at).isoformat(),
            "timezone": row.timezone, "source": "manual" if row.request_key.startswith("manual:") else "automatic",
            "data": row.payload}
