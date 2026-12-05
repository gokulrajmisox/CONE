# Frontend architecture

The Next.js App Router serves the authenticated dashboard and a same-origin gateway. FastAPI remains the authorization authority. The browser receives a short-lived, HttpOnly dashboard cookie and never receives that cookie's bearer value in JSON or browser storage. The gateway attaches the workspace and bearer headers only to allowlisted routes on the configured origin.

TanStack Query owns validated snapshots and bounded event pages. The SSE reader batches invalidations for changed resources. Zustand holds connection state and a bounded visual pulse and notification history. A lazy React Three Fiber scene supplies depth and lighting with native buttons above it. CSS spheres preserve the same controls without WebGL. Motion respects reduced-motion preferences.

Command center, agents, sessions, policy library, incident investigation, approval history, and analytics use real API data. UI groups operational connection, release-level coverage, and per-installation protection separately. Data remains visible and labeled stale when the backend disconnects.

Use the [README](../README.md) for startup and the [frontend integration contract](FRONTEND_API_INTEGRATION.md) for operational limits.
