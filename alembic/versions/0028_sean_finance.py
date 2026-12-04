"""Independent Sean asset observations and explicit reimbursement allocations."""
import sqlalchemy as sa
from alembic import op

revision = "0028_sean_finance"
down_revision = "0027_tx_attachment_gc"
branch_labels = None
depends_on = None


def upgrade():
    op.create_table(
        "sean_asset_captures",
        sa.Column("id", sa.String(36), primary_key=True),
        sa.Column("user_id", sa.String(36), sa.ForeignKey("users.id", ondelete="CASCADE"), nullable=False),
        sa.Column("capture_key", sa.String(80), nullable=False),
        sa.Column("month", sa.String(7), nullable=False),
        sa.Column("captured_at", sa.DateTime(timezone=True), nullable=False),
        sa.Column("timezone", sa.String(80), nullable=False),
        sa.Column("payload", sa.JSON(), nullable=False),
        sa.UniqueConstraint("user_id", "capture_key"),
    )
    op.create_index("ix_sean_asset_captures_user_id", "sean_asset_captures", ["user_id"])
    op.create_index("ix_sean_asset_captures_month", "sean_asset_captures", ["month"])
    op.create_table(
        "sean_reimbursement_claims",
        sa.Column("id", sa.String(36), primary_key=True),
        sa.Column("user_id", sa.String(36), sa.ForeignKey("users.id", ondelete="CASCADE"), nullable=False),
        sa.Column("ledger_id", sa.String(36), sa.ForeignKey("ledgers.id", ondelete="CASCADE"), nullable=False),
        sa.Column("expense_id", sa.String(255), nullable=False),
        sa.Column("amount", sa.Numeric(20, 2), nullable=False),
        sa.Column("currency", sa.String(16), nullable=False),
        sa.Column("note", sa.String(300), nullable=False),
        sa.Column("created_at", sa.DateTime(timezone=True), nullable=False),
        sa.UniqueConstraint("user_id", "ledger_id", "expense_id"),
    )
    op.create_index("ix_sean_reimbursement_claims_user_id", "sean_reimbursement_claims", ["user_id"])
    op.create_table(
        "sean_reimbursement_receipts",
        sa.Column("id", sa.String(36), primary_key=True),
        sa.Column("claim_id", sa.String(36), sa.ForeignKey("sean_reimbursement_claims.id", ondelete="CASCADE"), nullable=False),
        sa.Column("income_id", sa.String(255), nullable=False),
        sa.Column("amount", sa.Numeric(20, 2), nullable=False),
        sa.Column("created_at", sa.DateTime(timezone=True), nullable=False),
        sa.UniqueConstraint("claim_id", "income_id"),
    )
    op.create_index("ix_sean_reimbursement_receipts_claim_id", "sean_reimbursement_receipts", ["claim_id"])


def downgrade():
    op.drop_table("sean_reimbursement_receipts")
    op.drop_table("sean_reimbursement_claims")
    op.drop_table("sean_asset_captures")
