from datetime import date
from decimal import Decimal
from typing import Literal

from pydantic import BaseModel, Field

Amount = Decimal


class InterestSettlement(BaseModel):
    actual_interest: Amount = Field(default=Decimal(0), ge=0, max_digits=20, decimal_places=2)
    interest_action: Literal["create_income", "already_recorded"] = "create_income"
    ledger_id: str | None = Field(default=None, max_length=128)
    interest_category_id: str | None = Field(default=None, max_length=255)
    interest_date: date | None = None
    interest_native_amount: Amount | None = Field(default=None, gt=0, max_digits=20, decimal_places=2)
    # Compatibility with the first cloud form, which explicitly confirmed manual posting.
    interest_in_balance_confirmed: bool = False


class TermDetails(BaseModel):
    label_id: str | None = Field(default=None, max_length=36)
    title: str = Field(min_length=1, max_length=120)
    account_id: str = Field(min_length=1, max_length=255)
    principal: Amount = Field(gt=0, max_digits=20, decimal_places=2)
    annual_rate: Decimal = Field(ge=0, le=100, max_digits=10, decimal_places=6)
    term_months: Literal[3, 6, 12, 24, 36, 60]
    start_date: date
    maturity_date: date | None = None
    interest_override: Amount | None = Field(default=None, ge=0, max_digits=20, decimal_places=2)
    note: str = Field(default="", max_length=500)
    request_id: str = Field(min_length=1, max_length=64)


class TermUpdate(TermDetails):
    revision: int = Field(ge=1)


class TermRenew(InterestSettlement):
    label_id: str | None = Field(default=None, max_length=36)
    revision: int = Field(ge=1)
    request_id: str = Field(min_length=1, max_length=64)
    title: str = Field(min_length=1, max_length=120)
    start_date: date
    term_months: Literal[3, 6, 12, 24, 36, 60]
    annual_rate: Decimal = Field(ge=0, le=100, max_digits=10, decimal_places=6)
    maturity_date: date | None = None
    roll_interest: Amount = Field(default=Decimal(0), ge=0, max_digits=20, decimal_places=2)
    top_up: Amount = Field(default=Decimal(0), ge=0, max_digits=20, decimal_places=2)
    interest_override: Amount | None = Field(default=None, ge=0, max_digits=20, decimal_places=2)
    note: str = Field(default="", max_length=500)


class TermClose(InterestSettlement):
    revision: int = Field(ge=1)
    request_id: str = Field(min_length=1, max_length=64)
    action: Literal["withdraw", "early_withdraw", "cancel"]
    note: str = Field(default="", max_length=500)
