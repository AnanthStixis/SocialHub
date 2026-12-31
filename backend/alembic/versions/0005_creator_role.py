"""creator role

Revision ID: 0005
Revises: 0004
Create Date: 2026-12-31
"""
from alembic import op

revision = "0005"
down_revision = "0004"
branch_labels = None
depends_on = None


def upgrade() -> None:
    with op.get_context().autocommit_block():
        op.execute("ALTER TYPE rolename ADD VALUE IF NOT EXISTS 'CREATOR'")


def downgrade() -> None:
    pass  # PostgreSQL can't drop a value from an enum type.
