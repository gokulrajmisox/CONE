"""Initial PostgreSQL schema."""
from pathlib import Path

from alembic import op

revision = "0001"
down_revision = None
branch_labels = None
depends_on = None


def upgrade():
    for clause in Path(__file__).with_suffix(".sql").read_text(encoding="utf-8").split(";"):
        if clause.strip():
            op.execute(clause.strip())


def downgrade():
    for name in ("stream", "audit_logs", "approval_observations", "resolution_steps", "incidents",
                 "policy_assignments", "policy_versions", "events", "tool_calls", "sessions",
                 "agent_credentials", "policies", "agents", "memberships", "workspaces", "users",
                 "organizations"):
        op.drop_table(name)
