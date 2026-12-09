from datetime import date, datetime
from decimal import Decimal
from typing import Literal

from pydantic import BaseModel, Field

from .kinds import InvestmentKind


class Command(BaseModel):
    request_id: str = Field(min_length=1, max_length=64)


class LinkAccount(Command):
    account_id: str = Field(min_length=1, max_length=255)


class CashBasis(Command):
    revision: int = Field(ge=1)
    amount: Decimal | None = Field(default=None, ge=0, max_digits=20, decimal_places=2)
    as_of: datetime | None = None


class InvestmentGoals(BaseModel):
    target_amount: Decimal | None = Field(default=None, gt=0, max_digits=20, decimal_places=2)
    target_quantity: Decimal | None = Field(default=None, gt=0, max_digits=24, decimal_places=8)


class GoalsUpdate(InvestmentGoals, Command):
    revision: int = Field(ge=1)


class PositionFields(InvestmentGoals):
    account_link_id: str = Field(min_length=1, max_length=36)
    name: str = Field(min_length=1, max_length=120)
    code: str = Field(default="", max_length=40)
    kind: InvestmentKind = "stock"
    label: str = Field(default="", max_length=80)
    current_price: Decimal | None = Field(default=None, ge=0, max_digits=24, decimal_places=8)
    price_date: date | None = None


class PositionDetails(PositionFields, Command):
    pass


class PositionUpdate(PositionDetails):
    revision: int = Field(ge=1)


class TradeDetails(Command):
    position_id: str | None = Field(default=None, min_length=1, max_length=36)
    new_position: PositionFields | None = None
    action: Literal["buy", "sell", "dividend", "fee", "bonus", "split", "rights", "reinvest"]
    happened_at: datetime
    quantity: Decimal = Field(default=Decimal(0), ge=0, max_digits=24, decimal_places=8)
    unit_price: Decimal = Field(default=Decimal(0), ge=0, max_digits=24, decimal_places=8)
    fee: Decimal = Field(default=Decimal(0), ge=0, max_digits=20, decimal_places=2)
    cash_amount: Decimal = Field(default=Decimal(0), ge=0, max_digits=20, decimal_places=2)
    note: str = Field(default="", max_length=500)


class TradeUpdate(TradeDetails):
    revision: int = Field(ge=1)


class TradeDelete(Command):
    revision: int = Field(ge=1)


class PriceUpdate(BaseModel):
    position_id: str = Field(min_length=1, max_length=36)
    revision: int = Field(ge=1)
    current_price: Decimal = Field(ge=0, max_digits=24, decimal_places=8)
    price_date: date


class BatchPrices(Command):
    items: list[PriceUpdate] = Field(min_length=1, max_length=200)
