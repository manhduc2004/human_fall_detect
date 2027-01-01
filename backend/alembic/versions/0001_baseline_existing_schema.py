"""Baseline for existing aal_telecare_stage3 PostgreSQL schema (created by pro.sql).

Do NOT recreate existing tables; mark existing DB with:
    alembic stamp head
"""

from __future__ import annotations

revision: str = "0001_baseline_existing_schema"
down_revision: str | None = None
branch_labels: tuple[str, ...] | None = None
depends_on: tuple[str, ...] | None = None


def upgrade() -> None:
    # Existing schema created via pro.sql in pgAdmin.
    pass


def downgrade() -> None:
    pass
