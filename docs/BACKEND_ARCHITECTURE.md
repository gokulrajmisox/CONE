# Backend architecture

The FastAPI modular monolith uses SQLAlchemy 2 async transactions and asyncpg. Routes cover enrollment, heartbeat, ingestion, projections, policy management, incident resolution, analytics, and authenticated SSE. PostgreSQL is the durable store. MongoDB and distributed queues are outside the Phase 2A design.

1. Native Codex hooks evaluate policy locally and write allowlisted events to the Day 1 SQLite store.
2. A separate uploader reads the outbox, validates the event shape, and performs authenticated batch HTTPS requests. It marks records delivered only after a matching durable acknowledgment.
3. FastAPI derives the authorized workspace from authenticated credentials. PostgreSQL stores events, updated projections, and replayable notifications in one transaction.
4. An authenticated subscriber reads committed notifications by workspace cursor. The dashboard can combine the stream with bounded REST snapshots.

The uploader uses a configurable batch size and interval. Failed transport attempts use capped jittered backoff. Invalid or conflicting events are quarantined, retained, and reported as degraded. Critical denies are uploaded first and kept during soft-cap pruning. The SQLite ceiling can still prevent telemetry writes, which produces a fixed diagnostic. Operator state-directory permissions and source-event reliability remain part of the deployment boundary.

Central policy updates create immutable versions. Agent-specific assignments take precedence over workspace assignments. A digest mismatch or missing operator approval preserves the active local file. The uploader invokes the existing TypeScript validator and uses atomic replacement. Network delivery stays outside synchronous enforcement.
