"""add users.is_demo: the shared demo logins nobody may change

Revision ID: 4d1e8f2a6b70
Revises: 3c9e5a7b2d41
Create Date: 2026-11-30 00:00:00.000000

"""

from collections.abc import Sequence

import sqlalchemy as sa
from alembic import op

revision: str = "4d1e8f2a6b70"
down_revision: str | Sequence[str] | None = "3c9e5a7b2d41"
branch_labels: str | Sequence[str] | None = None
depends_on: str | Sequence[str] | None = None


def upgrade() -> None:
    op.add_column(
        "users",
        sa.Column("is_demo", sa.Boolean(), server_default=sa.false(), nullable=False),
    )


def downgrade() -> None:
    op.drop_column("users", "is_demo")
