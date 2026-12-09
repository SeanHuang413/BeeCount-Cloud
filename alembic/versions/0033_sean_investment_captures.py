"""Immutable investment observations, separate from ledger balances."""
import sqlalchemy as sa
from alembic import op

revision = "0033_sean_investment_captures"
down_revision = "0032_sean_investment_goals"
branch_labels = None
depends_on = None


def upgrade():
    op.create_table(
        "sean_investment_captures",
        sa.Column("id", sa.String(36), primary_key=True),
        sa.Column("user_id", sa.String(36), sa.ForeignKey("users.id", ondelete="CASCADE"), nullable=False),
        sa.Column("request_key", sa.String(80), nullable=False),
        sa.Column("month", sa.String(7), nullable=False),
        sa.Column("captured_at", sa.DateTime(timezone=True), nullable=False),
        sa.Column("timezone", sa.String(80), nullable=False),
        sa.Column("payload", sa.JSON(), nullable=False),
        sa.UniqueConstraint("user_id", "request_key"),
    )
    op.create_index("ix_sean_investment_captures_user_id", "sean_investment_captures", ["user_id"])
    op.create_index("ix_sean_investment_captures_month", "sean_investment_captures", ["month"])


def downgrade():
    op.drop_table("sean_investment_captures")
