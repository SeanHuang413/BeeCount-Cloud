"""A post-adjustment holding must not be valued using a pre-adjustment quote."""
from fastapi import HTTPException
from sqlalchemy import func, select

from ..sean_finance.assets import observation_zone
from ..time_utils import as_utc
from .models import InvestmentTrade


def validate_price_date(db, user, position_id, price_date):
    if price_date is None:
        return
    latest = db.scalar(select(func.max(InvestmentTrade.happened_at)).where(
        InvestmentTrade.user_id == user.id, InvestmentTrade.position_id == position_id,
        InvestmentTrade.deleted.is_(False), InvestmentTrade.action.in_(["bonus", "split"]),
    ))
    if latest is not None and price_date < as_utc(latest).astimezone(observation_zone()).date():
        raise HTTPException(422, "参考价日期早于最近一次送股或拆合股，请填写变动当日或之后的除权参考价")
