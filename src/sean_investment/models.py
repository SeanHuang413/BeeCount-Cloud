from datetime import date, datetime
from decimal import Decimal

from sqlalchemy import (
    JSON,
    Boolean,
    Date,
    DateTime,
    ForeignKey,
    Integer,
    Numeric,
    String,
    UniqueConstraint,
)
from sqlalchemy.orm import Mapped, mapped_column

from ..database import Base


class InvestmentAccount(Base):
    __tablename__ = "sean_investment_accounts"
    __table_args__ = (UniqueConstraint("user_id", "account_id"),)

    id: Mapped[str] = mapped_column(String(36), primary_key=True)
    user_id: Mapped[str] = mapped_column(ForeignKey("users.id", ondelete="CASCADE"), index=True)
    account_id: Mapped[str] = mapped_column(String(255))
    account_name: Mapped[str] = mapped_column(String(255))
    currency: Mapped[str] = mapped_column(String(16))
    cash_basis: Mapped[Decimal | None] = mapped_column(Numeric(20, 2), nullable=True)
    cash_basis_at: Mapped[datetime | None] = mapped_column(DateTime(timezone=True), nullable=True)
    revision: Mapped[int] = mapped_column(Integer, default=1)
    created_at: Mapped[datetime] = mapped_column(DateTime(timezone=True))


class InvestmentPosition(Base):
    __tablename__ = "sean_investment_positions"
    __table_args__ = (UniqueConstraint("account_link_id", "identity_key"),)

    id: Mapped[str] = mapped_column(String(36), primary_key=True)
    user_id: Mapped[str] = mapped_column(ForeignKey("users.id", ondelete="CASCADE"), index=True)
    account_link_id: Mapped[str] = mapped_column(ForeignKey("sean_investment_accounts.id", ondelete="CASCADE"), index=True)
    name: Mapped[str] = mapped_column(String(120))
    code: Mapped[str] = mapped_column(String(40), default="")
    kind: Mapped[str] = mapped_column(String(16))
    identity_key: Mapped[str] = mapped_column(String(300))
    label: Mapped[str] = mapped_column(String(80), default="")
    current_price: Mapped[Decimal | None] = mapped_column(Numeric(24, 8), nullable=True)
    price_date: Mapped[date | None] = mapped_column(Date, nullable=True)
    target_amount: Mapped[Decimal | None] = mapped_column(Numeric(20, 2), nullable=True)
    target_quantity: Mapped[Decimal | None] = mapped_column(Numeric(24, 8), nullable=True)
    revision: Mapped[int] = mapped_column(Integer, default=1)
    created_at: Mapped[datetime] = mapped_column(DateTime(timezone=True))


class InvestmentTrade(Base):
    __tablename__ = "sean_investment_trades"

    id: Mapped[str] = mapped_column(String(36), primary_key=True)
    user_id: Mapped[str] = mapped_column(ForeignKey("users.id", ondelete="CASCADE"), index=True)
    position_id: Mapped[str] = mapped_column(ForeignKey("sean_investment_positions.id", ondelete="CASCADE"), index=True)
    action: Mapped[str] = mapped_column(String(16))
    happened_at: Mapped[datetime] = mapped_column(DateTime(timezone=True))
    quantity: Mapped[Decimal] = mapped_column(Numeric(24, 8))
    unit_price: Mapped[Decimal] = mapped_column(Numeric(24, 8))
    fee: Mapped[Decimal] = mapped_column(Numeric(20, 2))
    cash_amount: Mapped[Decimal] = mapped_column(Numeric(20, 2))
    note: Mapped[str] = mapped_column(String(500), default="")
    deleted: Mapped[bool] = mapped_column(Boolean, default=False)
    revision: Mapped[int] = mapped_column(Integer, default=1)
    created_at: Mapped[datetime] = mapped_column(DateTime(timezone=True))


class InvestmentOperation(Base):
    __tablename__ = "sean_investment_operations"
    __table_args__ = (UniqueConstraint("user_id", "request_id"),)

    id: Mapped[str] = mapped_column(String(36), primary_key=True)
    user_id: Mapped[str] = mapped_column(ForeignKey("users.id", ondelete="CASCADE"), index=True)
    request_id: Mapped[str] = mapped_column(String(64))
    request_hash: Mapped[str] = mapped_column(String(64))
    action: Mapped[str] = mapped_column(String(40))
    entity_id: Mapped[str] = mapped_column(String(36), index=True)
    response: Mapped[dict] = mapped_column(JSON)
    before: Mapped[dict | None] = mapped_column(JSON, nullable=True)
    created_at: Mapped[datetime] = mapped_column(DateTime(timezone=True))


class InvestmentCapture(Base):
    __tablename__ = "sean_investment_captures"
    __table_args__ = (UniqueConstraint("user_id", "request_key"),)

    id: Mapped[str] = mapped_column(String(36), primary_key=True)
    user_id: Mapped[str] = mapped_column(ForeignKey("users.id", ondelete="CASCADE"), index=True)
    request_key: Mapped[str] = mapped_column(String(80))
    month: Mapped[str] = mapped_column(String(7), index=True)
    captured_at: Mapped[datetime] = mapped_column(DateTime(timezone=True))
    timezone: Mapped[str] = mapped_column(String(80))
    payload: Mapped[dict] = mapped_column(JSON)
