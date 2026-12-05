# API contract

The interactive contract is available at `/docs`, with OpenAPI JSON at `/openapi.json`. Business routes have the `/api/v1` prefix. Dashboard requests use an `Authorization: Bearer ...` header and `X-Workspace-Id`. Installation requests use the separate agent bearer credential. An agent cannot choose its workspace through request data.

| Routes | Access |
| --- | --- |
| POST /agents/register, DELETE /agents/{agent_id}/credential | Dashboard admin |
| POST /agents/heartbeat, GET /agents/policy, POST /agents/policy/ack | Agent |
| GET /agents, GET /agents/{agent_id} | Dashboard member |
| POST /events/batch | Agent |
| GET /events, GET /events/stream | Dashboard member |
| GET /sessions, GET /sessions/{session_id}, GET /sessions/{session_id}/tools | Dashboard member |
| GET /policies, GET /policies/{policy_id}/versions | Dashboard member |
| POST /policies, PATCH /policies/{policy_id} | Dashboard admin |
| GET /incidents, GET /incidents/{incident_id} | Dashboard member |
| POST /incidents/{incident_id}/steps | Dashboard admin or operator |
| GET /approvals, GET /analytics/overview | Dashboard member |
| GET /audit-logs | Dashboard admin |
| GET /health/live, GET /health/ready | Public, outside the version prefix |

Register with `harness`, `harnessVersion`, `pluginVersion`, and optional enumerated `capabilities`. The response returns `agentId` and `credential` once. A successful heartbeat returns connection state and the next interval. Live patch coverage is release-level metadata, and per-installation protection state remains unknown. Approval state is observational.

Ingest `{"events":[...]}` with up to 100 Day 1 events and a total request size at most 256 KiB. The response returns `acknowledged` event IDs after commit and `inserted` for new events. An identical retry is acknowledged. Conflicting event bodies under the same ID return 409 and roll back the batch. Event history returns `items` and `nextCursor` for use with `after`. Treat cursors as opaque positions ordered by publication within a workspace. Gaps between numeric values are valid. REST cursors and SSE event IDs are independent and cannot be interchanged. Migration `0003` preserves the REST cursor value of existing events. Long lists default to 50 rows and cap at 100. Session and incident detail routes take `agent_id` to disambiguate installation-scoped identifiers.

Policy writes accept a versioned JSON `configuration` and optionally `active` and `target` (agent ID or `workspace`). Policy delivery returns canonical `configurationText` and SHA-256 `digest`. Ack binds policy ID, version, digest, and status. Policy deactivation stops distribution and does not erase active local protection. Incident steps require `agentId`, `stage`, `eventId`, and `outcome`. Only an authorized operator can attach evidence. There are no remote approval or remediation execution routes.

Errors use a short `detail` code. Handle 401 for invalid credentials, 403 for insufficient scope, 404 for inaccessible object lookup, 409 for conflict or stale cursor, 413 for body limits, 422 for schema problems, 429 for rate limiting, and 503 for database or stream availability.

## Agent Lab task metadata

`GET /api/v1/tasks` lists up to 50 recent workspace task records. `POST /api/v1/tasks` accepts `id`, `agentId`, `title` and `mode` from an administrator or operator. Use a random 32-character lowercase hexadecimal ID and reuse it for request retries. Mode is `governed` or `verification`. The request contains metadata only. `GET /api/v1/tasks/{id}` returns the matching session, capped redacted timeline and correlated incident records. `task.prepared` is a workspace SSE update. Existing native SSE notifications trigger detail refresh.
