"""Personal cloud-only labels for term deposits, without changing existing tables."""
import sqlalchemy as sa
from alembic import op

revision = "0030_sean_term_labels"
down_revision = "0029_sean_term_deposits"
branch_labels = None
depends_on = None


def upgrade():
    op.create_table(
        "sean_term_deposit_labels",
        sa.Column("id", sa.String(36), primary_key=True),
        sa.Column("user_id", sa.String(36), sa.ForeignKey("users.id", ondelete="CASCADE"), nullable=False),
        sa.Column("name", sa.String(80), nullable=False),
        sa.Column("name_key", sa.String(240), nullable=False),
        sa.Column("revision", sa.Integer(), nullable=False),
        sa.Column("created_at", sa.DateTime(timezone=True), nullable=False),
        sa.UniqueConstraint("user_id", "name_key"),
    )
    op.create_index("ix_sean_term_deposit_labels_user_id", "sean_term_deposit_labels", ["user_id"])
    op.create_table(
        "sean_term_deposit_label_assignments",
        sa.Column("deposit_id", sa.String(36), sa.ForeignKey("sean_term_deposits.id", ondelete="CASCADE"), primary_key=True),
        sa.Column("label_id", sa.String(36), sa.ForeignKey("sean_term_deposit_labels.id", ondelete="CASCADE"), nullable=False),
    )
    op.create_index("ix_sean_term_deposit_label_assignments_label_id", "sean_term_deposit_label_assignments", ["label_id"])


def downgrade():
    op.drop_table("sean_term_deposit_label_assignments")
    op.drop_table("sean_term_deposit_labels")
