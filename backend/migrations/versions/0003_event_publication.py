"""Separate event insertion identity from its commit-ordered public cursor."""

import sqlalchemy as sa
from alembic import op

revision = "0003"
down_revision = "0002"
branch_labels = None
depends_on = None


def upgrade():
    op.add_column("events", sa.Column("published_sequence", sa.BigInteger()))
    op.execute("UPDATE events SET published_sequence=sequence")
    op.execute("CREATE SEQUENCE event_publication_sequence AS bigint")
    op.execute("""
        SELECT setval('event_publication_sequence',
                      greatest(coalesce((SELECT max(sequence) FROM events),0)+1,1), false)
    """)
    op.create_index("ix_events_agent_published", "events", ["agent_id", "published_sequence"])


def downgrade():
    op.drop_index("ix_events_agent_published", table_name="events")
    op.drop_column("events", "published_sequence")
    op.execute("DROP SEQUENCE event_publication_sequence")
