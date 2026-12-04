from decimal import Decimal

from pydantic import BaseModel, Field


class CaptureRequest(BaseModel):
    request_id: str = Field(min_length=1, max_length=64)


class ClaimRequest(BaseModel):
    ledger_id: str = Field(min_length=1, max_length=128)
    expense_id: str = Field(min_length=1, max_length=255)
    amount: Decimal = Field(gt=0, max_digits=20, decimal_places=2)
    note: str = Field(default="", max_length=300)


class ReceiptRequest(BaseModel):
    income_id: str = Field(min_length=1, max_length=255)
    amount: Decimal = Field(gt=0, max_digits=20, decimal_places=2)
