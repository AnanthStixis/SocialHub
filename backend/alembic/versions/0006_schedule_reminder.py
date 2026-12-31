"""remember that a scheduled post's reminder was sent

Revision ID: 0006
Revises: 0005
Create Date: 2026-12-31

Idempotent like 0003: a fresh database already has the column from create_all().
"""
from alembic import op
import sqlalchemy as sa

revision = "0006"
down_revision = "0005"
branch_labels = None
depends_on = None


def upgrade() -> None:
    existing = {c["name"] for c in sa.inspect(op.get_bind()).get_columns("scheduled_posts")}
    if "reminder_sent_at" not in existing:
        op.add_column("scheduled_posts", sa.Column("reminder_sent_at", sa.DateTime(timezone=True)))


def downgrade() -> None:
    op.drop_column("scheduled_posts", "reminder_sent_at")
