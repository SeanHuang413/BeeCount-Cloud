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
from .history import capture, record
from .models import InvestmentAccount, InvestmentCapture, InvestmentPosition
from .pricing import validate_price_date
from .schemas import BatchPrices, Command

router = APIRouter()
READ = Depends(require_scopes(SCOPE_WEB_READ))
WRITE = Depends(require_scopes(SCOPE_WEB_WRITE))


@router.put("/prices", dependencies=[WRITE])
def batch_prices(body: BatchPrices, user: User = Depends(get_current_user), db: Session = Depends(get_db)):
    previous = svc.replay(db, user, "batch_prices", body)
    if previous:
        return previous
    if len({item.position_id for item in body.items}) != len(body.items):
        raise HTTPException(422, "同一品种只能更新一次")
    before, changed = [], []
    for item in body.items:
        row = svc.get_owned(db, user, InvestmentPosition, item.position_id)
        svc.revision(row, item.revision)
        svc.account_source(db, user, svc.get_owned(db, user, InvestmentAccount, row.account_link_id))
        if item.price_date > svc.now().astimezone(observation_zone()).date():
            raise HTTPException(422, "价格日期不能在未来")
        validate_price_date(db, user, row.id, item.price_date)
        calculate(svc.position_trades(db, user, row.id), item.current_price)
        before.append(svc.position_record(row))
        row.current_price, row.price_date = item.current_price, item.price_date
        row.revision += 1
        changed.append(svc.position_record(row))
    return svc.finish(db, user, "batch_prices", body, user.id, {"items": changed}, {"items": before})


@router.post("/captures", dependencies=[WRITE])
def create_capture(body: Command, user: User = Depends(get_current_user), db: Session = Depends(get_db)):
    previous = svc.replay(db, user, "capture", body)
    if previous:
        return previous
    row = capture(db, user, "manual:" + body.request_id)
    if row is None:
        raise HTTPException(409, "请先关联投资账户")
    return svc.finish(db, user, "capture", body, row.id, record(row))


@router.get("/captures", dependencies=[READ])
def monthly_captures(months: int = Query(default=12, ge=1, le=60),
                     user: User = Depends(get_current_user), db: Session = Depends(get_db)):
    local = svc.now().astimezone(observation_zone())
    index = local.year * 12 + local.month - months
    start = f"{index // 12:04d}-{index % 12 + 1:02d}"
    # Select only each month's latest immutable capture, without loading daily JSON history.
    ranked = select(InvestmentCapture.id, func.row_number().over(
        partition_by=InvestmentCapture.month,
        order_by=(InvestmentCapture.captured_at.desc(), InvestmentCapture.id.desc()),
    ).label("rank")).where(InvestmentCapture.user_id == user.id, InvestmentCapture.month >= start).subquery()
    rows = db.scalars(select(InvestmentCapture).join(ranked, ranked.c.id == InvestmentCapture.id)
                      .where(ranked.c.rank == 1).order_by(InvestmentCapture.month))
    return {"items": [record(row) for row in rows], "as_of": svc.now().isoformat(),
            "first_month": start, "current_month": local.strftime("%Y-%m"), "timezone": str(observation_zone())}
