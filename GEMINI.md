# Flowgrid AgentGuard — Antigravity Workspace Rules

Read [AGENTS.md](AGENTS.md), [README.md](README.md), and [Technical Architecture](docs/TECHNICAL_ARCHITECTURE.md) before modifying core governance or API contracts.

## Repository Map

- `plugin/` — TypeScript Codex CLI plugin (`.codex-plugin/plugin.json`, `hooks/runtime.ts`, `hooks/policy.ts`, `hooks/store.ts`, `hooks/incidents.ts`, `policy/default.json`). Evaluates `FG-P001`–`FG-P008` locally without network calls.
- `backend/` — Python 3.14 FastAPI monolith (`app/main.py`, `app/routes.py`, `app/lab.py`, `app/services.py`, `app/uploader.py`, `app/readiness.py`, `app/admin.py`, `app/profiling.py`) + PostgreSQL/Alembic (`migrations/`).
- `frontend/` — Next.js 16 App Router dashboard & same-origin gateway (`app/api/gateway/[...path]/route.ts`, `app/api/session/route.ts`, `components/`, `lib/`).
- `deployment/` — Cross-platform lifecycle scripts (`flowgrid.sh`, `flowgrid.ps1`), agent connectors (`connect-agent.sh`, `connect-agent.ps1`), hardened `compose.yaml`, and `.env.example`.
- `tests/` — Live Codex CLI canary runners (`live_canary.py`, `agent_lab.py`, `native_phase2c.py`) and contract suites.
- `docs/` — Architecture, API contract, security, cloud deployment (`CLOUD_DEPLOYMENT.md`), and `archive/` sprint logs.

## Local Tooling & Verification Commands

- **Backend (`backend/.venv` Python 3.14, deps locked in `backend/requirements.lock`):**
  - Lint: `cd backend && ruff check .` (or `.venv\Scripts\ruff.exe check .` on Windows)
  - Migrations: `cd backend && alembic upgrade head && alembic check`
  - Unit tests: `cd backend && pytest -q` (add `FLOWGRID_TEST_DATABASE=1` when a disposable PostgreSQL `DATABASE_URL` is configured)
- **Plugin (`Node >= 24.19.0`):**
  - `npm --prefix plugin run lint && npm --prefix plugin run typecheck && npm --prefix plugin run build && npm --prefix plugin test`
- **Frontend:**
  - `npm --prefix frontend run lint && npm --prefix frontend run typecheck && npm --prefix frontend test && npm --prefix frontend run build`
- **Unified check:** `make test` (requires `make` + `backend/.venv` or Python 3.14 environment).

## Security & Design Invariants

- **Local-first enforcement:** Never put backend network calls on the synchronous `PreToolUse` decision path.
- **No leaked secrets or raw payloads:** Never commit `.env` files or log `DATABASE_URL`, `fgd_*` dashboard tokens, `fga_*` agent tokens, raw prompts, or raw tool outputs. Keep telemetry strictly allowlisted and locally redacted.
- **Preserve baseline deny & sandbox boundaries:** Policy overlays cannot disable baseline protections in `plugin/policy/default.json` (`FG-P001`–`FG-P008`), and native OS sandboxing must remain intact.
- **Preserve orbital dashboard design:** Keep the light pastel orbital layout, separate connection/protection/execution states, and accessible non-WebGL/reduced-motion fallbacks per [Dashboard Design](docs/DASHBOARD_DESIGN.md).
- **Database migrations:** Run Alembic against a direct PostgreSQL endpoint (`MIGRATION_DATABASE_URL` when `DATABASE_URL` uses `-pooler.`).
