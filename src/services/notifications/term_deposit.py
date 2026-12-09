"""Maturity incidents reuse the official notification read-receipt lifecycle."""

from sqlalchemy.orm import Session

from ...models import User
from ...sean_finance.term_maturity import maturity_report
from .types import TermMaturityNotice, notice_id


def term_maturity_notices(db: Session, user: User) -> list[TermMaturityNotice]:
    report = maturity_report(db, user)
    return [
        TermMaturityNotice(
            id=notice_id(
                "term_deposit_maturity", user.id, row["id"], row["maturity_date"],
                "due" if row["days_remaining"] <= 0 else "upcoming",
            ),
            deposit_id=row["id"],
            title=row["title"],
            bank_name=row["bank_name"],
            maturity_date=row["maturity_date"],
            days_remaining=row["days_remaining"],
            principal=row["principal"],
            currency=row["currency"],
            timezone=report["timezone"],
        )
        for row in report["items"]
    ]
