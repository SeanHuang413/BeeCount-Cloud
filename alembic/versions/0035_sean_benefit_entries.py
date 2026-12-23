"""Private benefit history. The opening balance is captured on first use."""
import sqlalchemy as sa
from alembic import op

revision = "0035_sean_benefit_entries"
down_revision = "0034_merge_billing_and_sean"
branch_labels = None
depends_on = None


def upgrade():
    op.create_table(
        "sean_benefit_entries",
        sa.Column("id", sa.String(36), primary_key=True),
        sa.Column("user_id", sa.String(36), sa.ForeignKey("users.id", ondelete="CASCADE"), nullable=False),
        sa.Column("account_id", sa.String(255), nullable=False),
        sa.Column("generation", sa.BigInteger(), nullable=False),
        sa.Column("currency", sa.String(16), nullable=False),
        sa.Column("kind", sa.String(16), nullable=False),
        sa.Column("day", sa.Date(), nullable=False),
        sa.Column("cents", sa.BigInteger(), nullable=False),
        sa.Column("label", sa.String(100), nullable=False),
        sa.Column("note", sa.String(300), nullable=False),
        sa.Column("created_at", sa.DateTime(timezone=True), nullable=False),
    )
    op.create_index("ix_sean_benefit_entries_user_id", "sean_benefit_entries", ["user_id"])


def downgrade():
    op.drop_table("sean_benefit_entries")
