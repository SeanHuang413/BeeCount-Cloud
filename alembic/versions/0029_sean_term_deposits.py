"""Cloud-only term deposit allocations, renewal chains and audit history."""
import sqlalchemy as sa
from alembic import op

revision = "0029_sean_term_deposits"
down_revision = "0028_sean_finance"
branch_labels = None
depends_on = None


def upgrade():
    op.create_table(
        "sean_term_deposits",
        sa.Column("id", sa.String(36), primary_key=True),
        sa.Column("user_id", sa.String(36), sa.ForeignKey("users.id", ondelete="CASCADE"), nullable=False),
        sa.Column("account_id", sa.String(255), nullable=False),
        sa.Column("account_name", sa.String(255), nullable=False),
        sa.Column("bank_name", sa.String(255), nullable=False),
        sa.Column("currency", sa.String(16), nullable=False),
        sa.Column("title", sa.String(120), nullable=False),
        sa.Column("principal", sa.Numeric(20, 2), nullable=False),
        sa.Column("annual_rate", sa.Numeric(10, 6), nullable=False),
        sa.Column("term_months", sa.Integer(), nullable=False),
        sa.Column("start_date", sa.Date(), nullable=False),
        sa.Column("maturity_date", sa.Date(), nullable=False),
        sa.Column("interest_override", sa.Numeric(20, 2), nullable=True),
        sa.Column("status", sa.String(24), nullable=False),
        sa.Column("revision", sa.Integer(), nullable=False),
        sa.Column("parent_id", sa.String(36), sa.ForeignKey("sean_term_deposits.id", ondelete="SET NULL"), nullable=True),
        sa.Column("note", sa.String(500), nullable=False),
        sa.Column("created_at", sa.DateTime(timezone=True), nullable=False),
        sa.Column("updated_at", sa.DateTime(timezone=True), nullable=False),
    )
    for column in ["user_id", "account_id"]:
        op.create_index("ix_sean_term_deposits_" + column, "sean_term_deposits", [column])
    op.create_table(
        "sean_term_deposit_events",
        sa.Column("id", sa.String(36), primary_key=True),
        sa.Column("user_id", sa.String(36), sa.ForeignKey("users.id", ondelete="CASCADE"), nullable=False),
        sa.Column("deposit_id", sa.String(36), sa.ForeignKey("sean_term_deposits.id", ondelete="CASCADE"), nullable=False),
        sa.Column("request_id", sa.String(64), nullable=False),
        sa.Column("request_hash", sa.String(64), nullable=False),
        sa.Column("action", sa.String(24), nullable=False),
        sa.Column("payload", sa.JSON(), nullable=False),
        sa.Column("created_at", sa.DateTime(timezone=True), nullable=False),
        sa.UniqueConstraint("user_id", "request_id"),
    )
    for column in ["user_id", "deposit_id"]:
        op.create_index("ix_sean_term_deposit_events_" + column, "sean_term_deposit_events", [column])


def downgrade():
    op.drop_table("sean_term_deposit_events")
    op.drop_table("sean_term_deposits")
