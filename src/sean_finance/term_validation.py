"""Money and calendar rules for the cloud term-deposit register."""
import calendar
from datetime import date
from decimal import ROUND_HALF_UP, Decimal

from fastapi import HTTPException


def cents(value) -> Decimal:
    return Decimal(str(value)).quantize(Decimal("0.01"), rounding=ROUND_HALF_UP)


def maturity(start: date, months: int) -> date:
    index = start.year * 12 + start.month - 1 + months
    year, month = divmod(index, 12)
    month += 1
    try:
        return date(year, month, min(start.day, calendar.monthrange(year, month)[1]))
    except ValueError as exc:
        raise HTTPException(422, "日期超出支持范围") from exc


def needs_interest_confirmation(row) -> bool:
    return row.maturity_date != maturity(row.start_date, row.term_months) and row.interest_override is None
