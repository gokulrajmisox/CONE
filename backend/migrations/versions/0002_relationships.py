"""Enforce agent-scoped relationships for projections and evidence."""

from alembic import op

revision = "0002"
down_revision = "0001"
branch_labels = None
depends_on = None

RELATIONSHIPS = (
    ("tool_calls", "session_id", "sessions", "fk_tool_session"),
    ("incidents", "session_id", "sessions", "fk_incident_session"),
    ("incidents", "event_id", "events", "fk_incident_event"),
    ("resolution_steps", "incident_id", "incidents", "fk_step_incident"),
    ("resolution_steps", "event_id", "events", "fk_step_event"),
    ("approval_observations", "id", "events", "fk_approval_event"),
)


def upgrade():
    for source, column, target, name in RELATIONSHIPS:
        op.create_foreign_key(name, source, target, ["agent_id", column], ["agent_id", "id"])


def downgrade():
    for source, _, _, name in reversed(RELATIONSHIPS):
        op.drop_constraint(name, source, type_="foreignkey")
