"""Private investment accounts, holdings, transactions and durable operation receipts."""
import sqlalchemy as sa
from alembic import op

revision = "0031_sean_investments"
down_revision = "0030_sean_term_labels"
branch_labels = None
depends_on = None


def identity_columns():
    return [sa.Column("id", sa.String(36), primary_key=True),
            sa.Column("user_id", sa.String(36), sa.ForeignKey("users.id", ondelete="CASCADE"), nullable=False)]


def upgrade():
    op.create_table("sean_investment_accounts", *identity_columns(),
                    sa.Column("account_id", sa.String(255), nullable=False),
                    sa.Column("account_name", sa.String(255), nullable=False),
                    sa.Column("currency", sa.String(16), nullable=False),
                    sa.Column("cash_basis", sa.Numeric(20, 2), nullable=True),
                    sa.Column("cash_basis_at", sa.DateTime(timezone=True), nullable=True),
                    sa.Column("revision", sa.Integer(), nullable=False),
                    sa.Column("created_at", sa.DateTime(timezone=True), nullable=False),
                    sa.UniqueConstraint("user_id", "account_id"))
    op.create_table("sean_investment_positions", *identity_columns(),
                    sa.Column("account_link_id", sa.String(36), sa.ForeignKey("sean_investment_accounts.id", ondelete="CASCADE"), nullable=False),
                    sa.Column("name", sa.String(120), nullable=False), sa.Column("code", sa.String(40), nullable=False),
                    sa.Column("kind", sa.String(16), nullable=False), sa.Column("identity_key", sa.String(300), nullable=False),
                    sa.Column("label", sa.String(80), nullable=False), sa.Column("current_price", sa.Numeric(24, 8), nullable=True),
                    sa.Column("price_date", sa.Date(), nullable=True), sa.Column("revision", sa.Integer(), nullable=False),
                    sa.Column("created_at", sa.DateTime(timezone=True), nullable=False),
                    sa.UniqueConstraint("account_link_id", "identity_key"))
    op.create_table("sean_investment_trades", *identity_columns(),
                    sa.Column("position_id", sa.String(36), sa.ForeignKey("sean_investment_positions.id", ondelete="CASCADE"), nullable=False),
                    sa.Column("action", sa.String(16), nullable=False), sa.Column("happened_at", sa.DateTime(timezone=True), nullable=False),
                    sa.Column("quantity", sa.Numeric(24, 8), nullable=False), sa.Column("unit_price", sa.Numeric(24, 8), nullable=False),
                    sa.Column("fee", sa.Numeric(20, 2), nullable=False), sa.Column("cash_amount", sa.Numeric(20, 2), nullable=False),
                    sa.Column("note", sa.String(500), nullable=False), sa.Column("deleted", sa.Boolean(), nullable=False),
                    sa.Column("revision", sa.Integer(), nullable=False), sa.Column("created_at", sa.DateTime(timezone=True), nullable=False))
    op.create_table("sean_investment_operations", *identity_columns(),
                    sa.Column("request_id", sa.String(64), nullable=False), sa.Column("request_hash", sa.String(64), nullable=False),
                    sa.Column("action", sa.String(40), nullable=False), sa.Column("entity_id", sa.String(36), nullable=False),
                    sa.Column("response", sa.JSON(), nullable=False), sa.Column("before", sa.JSON(), nullable=True),
                    sa.Column("created_at", sa.DateTime(timezone=True), nullable=False),
                    sa.UniqueConstraint("user_id", "request_id"))
    for table, columns in {
        "sean_investment_accounts": ["user_id"],
        "sean_investment_positions": ["user_id", "account_link_id"],
        "sean_investment_trades": ["user_id", "position_id"],
        "sean_investment_operations": ["user_id", "entity_id"],
    }.items():
        for column in columns:
            op.create_index(f"ix_{table}_{column}", table, [column])


def downgrade():
    for table in ["sean_investment_operations", "sean_investment_trades", "sean_investment_positions", "sean_investment_accounts"]:
        op.drop_table(table)
