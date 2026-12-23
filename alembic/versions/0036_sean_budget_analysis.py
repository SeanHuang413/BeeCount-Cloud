"""Private budget analysis records. No changes to official budgets."""
import sqlalchemy as sa
from alembic import op

revision = "0036_sean_budget_analysis"
down_revision = "0035_sean_benefit_entries"
branch_labels = None
depends_on = None

TABLES = ("sean_budget_offset_allocations", "sean_budget_history")


def upgrade():
    for table in TABLES:
        op.create_table(
            table,
            sa.Column("user_id", sa.String(36), sa.ForeignKey("users.id", ondelete="CASCADE"), primary_key=True),
            sa.Column("ledger_id", sa.String(36), sa.ForeignKey("ledgers.id", ondelete="CASCADE"), primary_key=True),
            sa.Column("source", sa.String(255), primary_key=True),
            sa.Column("revision", sa.String(36), nullable=False),
            sa.Column("data", sa.JSON(), nullable=False),
        )
        op.create_index("ix_" + table + "_ledger_id", table, ["ledger_id"])


def downgrade():
    for table in reversed(TABLES):
        op.drop_table(table)
