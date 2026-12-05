# Real-time protocol

Use authenticated fetch streaming, with the dashboard bearer and workspace headers. A browser's native EventSource cannot supply these headers. Keep tokens out of URLs. Open the stream first, capture the `stream.ready` cursor, and fetch the REST snapshot while buffering newer notifications. Merge by stable event and resource identifiers. Start from the last applied cursor using `Last-Event-ID` on reconnect.

Transactional notifications include `agent.connected`, `agent.disconnected` on revocation, `session.started`, `session.ended`, `tool.observed`, `tool.allowed`, `tool.blocked`, `tool.executed`, `tool.failed`, `incident.created`, `incident.updated`, `policy.updated`, `policy.applied`, `approval.observed`, `health.updated`, and `model.observed`. Heartbeat aging is computed in REST responses. It does not emit synthetic disconnect history.

A PostgreSQL workspace row lock serializes cursor allocation and commits. The stream reads that durable outbox and keeps at most one 50-record page per subscriber. Connections are capped at 64 per worker, recheck membership, send keep-alive comments, and close on disconnect, timeout, or stream rotation. Resume can replay retained rows. An expired cursor yields 409 or a `stream.reset` notification. Rebuild the snapshot in either case. The loopback single-worker configuration is the verified topology.
