"""review statuses on posts

Revision ID: 0004
Revises: 0003
Create Date: 2026-12-31

Idempotent like 0002: a fresh database already has the values from create_all().
"""
from alembic import op

revision = "0004"
down_revision = "0003"
branch_labels = None
depends_on = None


def upgrade() -> None:
    # A new enum value can't be used in the transaction that adds it.
    with op.get_context().autocommit_block():
        for value in ("READY_TO_REVIEW", "READY_TO_PUBLISH"):
            op.execute(f"ALTER TYPE poststatus ADD VALUE IF NOT EXISTS '{value}'")


def downgrade() -> None:
    pass  # PostgreSQL can't drop a value from an enum type.
