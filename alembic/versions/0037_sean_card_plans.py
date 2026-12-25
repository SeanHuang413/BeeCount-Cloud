"""Isolated Web card repayment plans."""
import sqlalchemy as sa
from alembic import op

revision = "0037_sean_card_plans"
down_revision = "0036_sean_budget_analysis"
branch_labels = None
depends_on = None


def upgrade():
    op.create_table(
        "sean_card_plans",
        sa.Column("user_id", sa.String(36), sa.ForeignKey("users.id", ondelete="CASCADE"), primary_key=True),
        sa.Column("account", sa.String(255), primary_key=True),
        sa.Column("revision", sa.String(36), nullable=False),
        sa.Column("data", sa.JSON(), nullable=False),
    )


def downgrade():
    op.drop_table("sean_card_plans")
