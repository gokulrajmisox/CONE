# Technical architecture

## Proposed system

1. Codex CLI native hooks deliver supported events to a TypeScript plugin. Synchronous pre-tool decisions use a deterministic JSON-based policy engine and local loop state.
2. The plugin filters and redacts events locally before authenticated ingestion. Network delivery stays off the critical path for local policy decisions.
3. A Python and FastAPI backend validates ingestion, persists events and incidents in PostgreSQL, and serves dashboard updates through Server-Sent Events. Neon is proposed given local storage constraints.
4. A Next.js and TypeScript dashboard uses Tailwind CSS, Three.js and React Three Fiber, Motion animations, and Recharts to present the approved orbital design.
5. Docker and CI/CD are proposed where available.

Each stack choice remains subject to compatibility and user approval. First validate Windows hook packaging and live enforcement with Codex CLI 0.172.0. Hooks provide decisions and results. Native per-call duration may require App Server integration, and token usage can come from model-request hooks or another documented source. The [preflight](TECHNICAL_PREFLIGHT.md) describes these surfaces and their limits.

## MVP boundaries

Keep ingestion, authorization, event persistence, SSE, and incident evidence as separate responsibilities. Define event identity and duplication behavior before reconnect is implemented. Defer additional harnesses and deployment automation until the first harness is verified. See [open decisions](DECISIONS.md).
