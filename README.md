# Flowgrid AgentGuard

**Flowgrid AgentGuard** is a runtime governance plane for AI coding agents (Codex CLI) that evaluates native tool calls against deterministic local policies before execution, blocks unauthorized mutations, and streams redacted telemetry and incident evidence to a real-time command center. Designed with clear security boundaries, built as an end-to-end TypeScript plugin + FastAPI + PostgreSQL + Next.js stack, and operated with containerized deployments, automated CI/CD, database readiness probes, and live canary verification.

---

## Live Deployment & Demo

| Resource | Endpoint / Link |
| --- | --- |
| **Live Frontend Dashboard** | `[LIVE_FRONTEND_URL]` |
| **Live Backend Readiness Probe** | `[LIVE_HEALTH_ENDPOINT]` (e.g. `https://<backend-host>/health/ready`) |
| **Demo Walkthrough Video** | `[DEMO_VIDEO_URL]` |

> Verify live service health in one command:
> ```bash
> curl -fsS [LIVE_HEALTH_ENDPOINT]
> ```

---

## Design · Build · Operate Matrix

| Pillar | What It Covers | Primary Documentation & Artifacts |
| --- | --- | --- |
| **Design** | Local-first `PreToolUse` enforcement, workspace path canonicalization, redacted telemetry allowlisting, six-step incident resolution, and orbital UX architecture | [Technical Architecture](docs/TECHNICAL_ARCHITECTURE.md) · [Security Architecture](docs/SECURITY_ARCHITECTURE.md) · [Dashboard Design](docs/DASHBOARD_DESIGN.md) · [Design QA](docs/DESIGN_QA.md) |
| **Build** | TypeScript Codex CLI plugin (`FG-P001`–`FG-P008`), SQLite outbox + async FastAPI ingestion, PostgreSQL + Alembic schema, authenticated SSE stream, and Next.js Orbit + Agent Lab UI | [API Contract](docs/API_CONTRACT.md) · [Database Schema](docs/DATABASE_SCHEMA.md) · [Realtime Protocol](docs/REALTIME_PROTOCOL.md) · [Enforcement Coverage](docs/ENFORCEMENT_COVERAGE.md) |
| **Operate** | Multi-job CI/CD (lint, migrations, pytest, Next.js build, Docker builds), hardened Compose stack with healthchecks, cross-platform lifecycle scripts, performance profiling, and live Codex canaries | [Cloud Deployment Guide](docs/CLOUD_DEPLOYMENT.md) · [Deployment Readiness](docs/DEPLOYMENT_READINESS.md) · [Performance Report](docs/PERFORMANCE_REPORT.md) · [CI Workflow](.github/workflows/ci.yml) · [`Makefile`](Makefile) |

### System Architecture

```mermaid
flowchart TD
    U[Operator] --> L[Agent Lab: prepare & confirm locally]
    L --> A[Native Codex CLI Session]
    A --> H[AgentGuard Native Hooks]
    P[Local Policy Engine FG-P001..P008] --> H
    H -->|Allow| X[Native Sandbox Execution]
    H -->|Deny| I[Denial & Linked Incident]
    X --> Q[Redacted SQLite Outbox]
    I --> Q
    Q -->|Async Uploader HTTPS| B[FastAPI Ingestion + /health/ready]
    B --> DB[(PostgreSQL)]
    DB -->|Committed Events / SSE| O[Next.js Orbit & Agent Lab]
    B -->|SHA-Verified Policy Sync| P
```

### Hero Screenshots (From Live Verification Runs)

| Command Center (Governance Orbit) | Allowed Native Patch Timeline |
| --- | --- |
| ![Governance Orbit command center](docs/screenshots/governance-orbit-animation.png) | ![Allowed native patch in Agent Lab](docs/screenshots/final-day-results.png) |

| Protected-File Denial & Linked Incident | Disconnected Uploader & Reconnect Recovery |
| --- | --- |
| ![Blocked protected-file patch and incident](docs/screenshots/final-day-blocked.png) | ![Uploader reconnect retaining registered installation](docs/screenshots/final-day-reconnect.png) |

---

## Quickstart (Linux/macOS & Windows)

### Prerequisites

- **Docker & Docker Compose** (for containerized stack via `Makefile`), **or** local runtimes: **Python 3.14**, **Node.js 24+**, and **PostgreSQL 17** (or Neon).
- **Codex CLI** (`codex --version`) for live native plugin & canary verification.

### Option 1: Containerized Stack (`Makefile` — Linux / macOS / WSL)

```bash
cp deployment/.env.example deployment/.env
# Edit deployment/.env with your PostgreSQL DATABASE_URL and FLOWGRID_DASHBOARD_ORIGIN

make up       # Runs Alembic migrations, starts healthy backend (:8000) and frontend (:3000)
make health   # Checks /health/live, /health/ready, and dashboard HTTP status
make logs     # Tail container logs
make down     # Stop stack
```

Bootstrap your first workspace and dashboard credential (`fgd_...`) on initial deploy:

```bash
docker compose -f deployment/compose.yaml exec backend python -m app.admin bootstrap
```

### Option 2: Native Local Scripts (Linux/macOS `.sh` & Windows `.ps1`)

Prepare local dependencies once:
```bash
# Backend venv (using uv or python3.14 -m venv backend/.venv)
pip install -r backend/requirements.lock

# Frontend & Plugin
npm --prefix plugin ci --ignore-scripts
npm --prefix frontend ci && npm --prefix frontend run build
```

Then configure `backend/.env` (from [`backend/.env.example`](backend/.env.example)) and run:

<details open>
<summary><strong>Linux / macOS (Bash)</strong></summary>

```bash
./deployment/flowgrid.sh check
./deployment/flowgrid.sh start
./deployment/flowgrid.sh status

# Connect a registered Codex installation from Agent Lab:
./deployment/connect-agent.sh --installation-id <32-HEX-INSTALLATION-ID>

# Stop owned services:
./deployment/flowgrid.sh stop
```

</details>

<details>
<summary><strong>Windows (PowerShell)</strong></summary>

```powershell
.\deployment\flowgrid.ps1 Check
.\deployment\flowgrid.ps1 Start
.\deployment\flowgrid.ps1 Status

# Connect a registered Codex installation from Agent Lab:
.\deployment\connect-agent.ps1 -InstallationId <32-HEX-INSTALLATION-ID>

# Stop owned services:
.\deployment\flowgrid.ps1 Stop
```

</details>

For step-by-step cloud hosting (Neon + Docker / Container Cloud) and remote agent streaming, see [`docs/CLOUD_DEPLOYMENT.md`](docs/CLOUD_DEPLOYMENT.md) and [`docs/AGENT_LAB_USER_GUIDE.md`](docs/AGENT_LAB_USER_GUIDE.md).

---

## Verification & Ops Proof

### 1. Automated Test Suites & Static Checks

Run everything at once with `make test`, or run each component independently:

```bash
# Backend (Ruff lint, Alembic schema drift check, Pytest unit + Postgres integration)
cd backend
ruff check .
alembic upgrade head && alembic check   # Requires PostgreSQL DATABASE_URL
FLOWGRID_TEST_DATABASE=1 pytest -q      # Omit FLOWGRID_TEST_DATABASE=1 for unit-only subset

# Plugin (TypeScript typecheck, build, and 27 policy/hook/incident tests)
npm --prefix plugin run typecheck
npm --prefix plugin run build
npm --prefix plugin test

# Frontend (ESLint, TypeScript check, SSE unit tests, production Next.js build)
npm --prefix frontend run lint
npm --prefix frontend run typecheck
npm --prefix frontend test              # Runs frontend/tests/sse.unit.mjs
npm --prefix frontend run build
```

### 2. Readiness & Performance Profiling Endpoints

```bash
# Liveness & PostgreSQL-backed readiness probes
curl -fsS http://127.0.0.1:8000/health/live
curl -fsS http://127.0.0.1:8000/health/ready

# Opt-in 50-agent concurrent ingestion + SSE + Server-Timing profiling benchmark
# (Records pool, auth, sql, serialize, and server stage timings via backend/app/profiling.py)
cd backend
FLOWGRID_TEST_DATABASE=1 FLOWGRID_PERFORMANCE=1 pytest -q -s -k fifty_agent
```

### 3. Live Codex CLI Canary Execution (`tests/live_canary.py`)

Prove live pre-tool interception (`allow`, `deny` with unchanged SHA-256 on `protected-canary.txt`, `sandbox-control`, and hook-crash fault behavior) using an isolated Codex home:

```bash
python tests/live_canary.py prepare   # Stage isolated plugin under tests/.day1-live/
python tests/live_canary.py trust     # Register trust hashes for the 6 plugin hooks
python tests/live_canary.py status    # Verify all 6 hooks report "plugin trusted"
python tests/live_canary.py run       # Execute allow, deny, and sandbox-control cases (or `make canary`)
python tests/live_canary.py fault     # Verify isolated hook crash behavior
```

---

## Policy Engine & Repository Map

### Built-In Governance Rules ([`plugin/policy/default.json`](plugin/policy/default.json))

| ID | Category | Default Action |
| --- | --- | --- |
| `FG-P001` | Destructive commands & patch deletes | `deny` |
| `FG-P002` | Sensitive files (`.env*`, `*.pem`, `*.key`, `.aws/*`, `credentials/*`) | `deny` |
| `FG-P003` | Protected resources (`protected-canary.txt`, `.git/*`, `.agents/*`, `.codex/*`, `AGENTS.md`) | `deny` |
| `FG-P004` | Workspace boundaries (traversal, symlinks/junctions, outside root) | `deny` |
| `FG-P005` | Tool allowlist (`Bash`, `apply_patch`; unknown tools denied by default) | `allow` / default `deny` |
| `FG-P006` | Repeated equivalent invocations (`threshold: 3` per `60000 ms`) | `deny` |
| `FG-P007` | Session tool-call budget (`threshold: 200`) | `deny` |
| `FG-P008` | Approval-sensitive commands (`set-content`, `add-content`) | `deny` |

### Repository Layout

| Path | Role |
| --- | --- |
| `plugin/` | Codex CLI plugin manifest, lifecycle hooks, local policy engine, SQLite outbox |
| `backend/` | FastAPI application, Alembic migrations, readiness probes, ingestion profiling, outbox uploader |
| `frontend/` | Next.js dashboard (Orbit command center, Agent Lab, Policies, Incidents, Analytics) & same-origin gateway |
| `deployment/` | Hardened `compose.yaml`, cross-platform `.sh` and `.ps1` lifecycle & agent connection scripts, `.env.example` |
| `tests/` | Live Codex CLI canary runners (`live_canary.py`, `agent_lab.py`, `native_phase2c.py`) & contract tests |
| `docs/` | Architecture, API contract, cloud deployment, security review, and `docs/archive/` sprint logs |

### Known Operational Boundaries

- **Fail-open native hooks:** Timed-out or crashed native hooks can allow Codex to proceed under its native sandbox; retain OS sandboxing (such as Windows MXC / `:workspace` permissions) as the isolation layer.
- **Verified coverage scope:** Live enforcement is verified for `apply_patch`, selected shell/PowerShell commands, and stdio MCP interception; hosted tools and interactive `write_stdin` continuations remain outside pre-hook guarantees. See [`docs/ENFORCEMENT_COVERAGE.md`](docs/ENFORCEMENT_COVERAGE.md).
- **Historical engineering logs:** Day-by-day sprint and checkpoint reports are preserved in [`docs/archive/`](docs/archive/PROGRESS.md).
