---
name: agentguard-verify
description: >-
  Use this skill when running tests, linters, typechecks, Alembic schema checks,
  performance profiling, or live Codex CLI canary verifications in the Flowgrid
  AgentGuard repository.
---

# Flowgrid AgentGuard Verification

Run checks appropriate to the layers modified, using the repository's locked dependencies and disposable test fixtures.

## 1. Static & Automated Suites

### Backend (`backend/`)
Use `backend/.venv` (Python 3.14 with [requirements.lock](../../../backend/requirements.lock)):
1. Lint:
   ```bash
   cd backend && ruff check .
   ```
2. Unit tests (no database required; Postgres tests skip cleanly):
   ```bash
   cd backend && pytest -q
   ```
3. Full PostgreSQL + Alembic verification (requires a **disposable** PostgreSQL `DATABASE_URL` and `FLOWGRID_TEST_DATABASE=1`):
   ```bash
   cd backend
   alembic upgrade head && alembic check
   FLOWGRID_TEST_DATABASE=1 pytest -q
   ```

### Plugin (`plugin/`)
```bash
npm --prefix plugin run lint
npm --prefix plugin run typecheck
npm --prefix plugin run build
npm --prefix plugin test
```
Expect 27 passing tests covering [policy.ts](../../../plugin/hooks/policy.ts), [store.ts](../../../plugin/hooks/store.ts), [incidents.ts](../../../plugin/hooks/incidents.ts), and [canary.ts](../../../plugin/hooks/canary.ts).

### Frontend (`frontend/`)
```bash
npm --prefix frontend run lint
npm --prefix frontend run typecheck
npm --prefix frontend test        # Runs tests/sse.unit.mjs
npm --prefix frontend run build
```

## 2. Ingestion Performance Benchmark (Opt-In)

To profile 50-agent concurrent ingestion, SQL timings, and `Server-Timing` metrics via [profiling.py](../../../backend/app/profiling.py) against a disposable PostgreSQL database:
```bash
cd backend
FLOWGRID_TEST_DATABASE=1 FLOWGRID_PERFORMANCE=1 pytest -q -s -k fifty_agent
```
See [Performance Report](../../../docs/PERFORMANCE_REPORT.md) for reference baselines.

## 3. Live Codex CLI Canary Verification

Only run live canaries inside the ignored disposable fixture (`tests/.day1-live/`), never against real secrets or the main working tree:
```bash
python tests/live_canary.py prepare
python tests/live_canary.py trust
python tests/live_canary.py status   # Expect 6 hooks: "plugin trusted"
python tests/live_canary.py run      # Verifies allow, deny (SHA-256 unchanged), sandbox-control
python tests/live_canary.py fault    # Verifies isolated hook crash behavior
```
