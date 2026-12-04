"""Optional cumulative investment amount and share targets."""
import sqlalchemy as sa
from alembic import op

revision = "0032_sean_investment_goals"
down_revision = "0031_sean_investments"
branch_labels = None
depends_on = None


def upgrade():
    op.add_column("sean_investment_positions", sa.Column("target_amount", sa.Numeric(20, 2), nullable=True))
    op.add_column("sean_investment_positions", sa.Column("target_quantity", sa.Numeric(24, 8), nullable=True))


def downgrade():
    op.drop_column("sean_investment_positions", "target_quantity")
    op.drop_column("sean_investment_positions", "target_amount")
