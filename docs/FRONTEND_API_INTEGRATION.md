# Frontend API integration

The dashboard calls the verified [FastAPI contract](API_CONTRACT.md) through same-origin Next.js routes. It uses Zod to validate live snapshots and events. Server-only configuration determines the backend URL. Browser credentials stay out of SSE URLs, public environment variables, and JavaScript storage.

| View | Backend resources |
| --- | --- |
| Command center | Analytics overview, agents, incidents, approvals, authenticated event stream |
| Agents | Agent list and detail, session records for loaded count |
| Sessions | Session detail, tools, paged events, linked incidents |
| Policies | Policy list, version history, create and patch, agent acknowledgments |
| Incidents | Incident detail, same-session event evidence, resolution steps |
| Approvals | Native observations only |
| Analytics | Persisted workspace totals, observed duration, token usage and ingestion latency |

The gateway confirms admin access at sign-in via the existing audit route. FastAPI enforces all mutations. The API has no dashboard-role introspection endpoint, so the resolution form explains its operator/admin requirement and delegates authorization to FastAPI. Workspace switching revalidates access before replacing the cookie.

The authenticated stream resumes with Last-Event-ID, rejects duplicate cursors, and requests a new snapshot when retention invalidates a cursor. Health checks distinguish a reachable API with database trouble from an unreachable backend. Only committed incoming activity drives the pulse layer. All REST paths are read-only except the policy and incident mutations, which require exact origin validation and are never retried automatically.

The backend has no time-filtered analytics or server-side filters for most collections. The UI filters loaded results and labels bounded results accordingly. It displays an incomplete approval total as 100+ in the inspector when the endpoint's page is full. No remote approval, pause, or remediation controls are implemented.
