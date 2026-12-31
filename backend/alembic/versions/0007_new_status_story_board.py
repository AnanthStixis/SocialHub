"""New post status and the Story Board notes

Revision ID: 0007
Revises: 0006
Create Date: 2026-12-31

Idempotent like 0006: a fresh database already has both from create_all().
"""
from alembic import op
import sqlalchemy as sa

revision = "0007"
down_revision = "0006"
branch_labels = None
depends_on = None


def upgrade() -> None:
    existing = {c["name"] for c in sa.inspect(op.get_bind()).get_columns("posts")}
    if "story_board" not in existing:
        op.add_column("posts", sa.Column("story_board", sa.Text()))
    # A new enum value can't be used in the transaction that adds it.
    with op.get_context().autocommit_block():
        op.execute("ALTER TYPE poststatus ADD VALUE IF NOT EXISTS 'NEW'")


def downgrade() -> None:
    op.drop_column("posts", "story_board")  # PostgreSQL can't drop the enum value.
