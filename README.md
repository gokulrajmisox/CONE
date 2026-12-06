# Flowgrid AgentGuard

**Deterministic runtime governance, local-first tool enforcement, and real-time telemetry for AI coding agents.**

Flowgrid AgentGuard evaluates agent tool invocations (`PreToolUse` / `PostToolUse`) locally against deterministic policies before execution—blocking destructive commands, credential leaks, and workspace-boundary escapes in sub-millisecond SQLite/Node hooks while streaming redacted telemetry, policy sync digests, and incident timelines to an authenticated control plane.

---

## Key Capabilities

- **Local-First Enforcement (`PreToolUse`):** Zero network calls on the synchronous tool-gating path. Policy evaluation runs locally in Node/TypeScript (`FG-P001`–`FG-P008`) with fail-closed payload validation and path canonicalization.
- **Multi-Runtime Plugin Support:** First-class lifecycle hooks and operational skills for **Codex CLI** (`plugin/`) and **Antigravity** (`.agents/skills/`, `GEMINI.md`, `AGENTS.md`).
- **Redacted SQLite Outbox & Async Uploader:** Events buffer durably in a local SQLite outbox (`agentguard.sqlite`) with HMAC-hashed identifiers and allowlisted metadata, flushed asynchronously over HTTPS/loopback by `backend/app/uploader.py`.
- **PostgreSQL + Supavisor Ready:** Async SQLAlchemy + Alembic migrations with Row-Level Security (RLS) lockdown (`anon`/`authenticated` revoked) and native support for **Supabase Session/Transaction Pooler**, **Neon**, and self-hosted **PostgreSQL 17**.
- **Real-Time Control Plane:** Next.js 16 dashboard featuring the **Governance Orbit** visualizer, **Agent Lab** interactive verification runner, **Policies**, **Incidents**, **Analytics**, same-origin API gateway (`/api/gateway`), and authenticated **SSE** live updates—styled in a light-mode editorial UI with a WebGL2 `<LiquidEther />` fluid backdrop.

---

## Architecture

```mermaid
flowchart TD
    O[Operator / Security Admin] --> UI[Next.js 16 Control Plane & Agent Lab]
    UI -->|Same-Origin Proxy / SSE| API[FastAPI Ingestion & Control API]
    API --> DB[(PostgreSQL 17 / Supabase / Neon)]

    R[Agent Runtime: Codex CLI / Antigravity] --> H[Lifecycle Hooks: SessionStart / PreToolUse / PostToolUse]
    P[Local Policy Engine FG-P001..FG-P008] --> H
    H -->|Allow| X[Tool Execution]
    H -->|Deny| I[Blocked Action & Incident Record]
    X --> Q[(Local SQLite Outbox)]
    I --> Q
    Q -->|Async Uploader + Heartbeat| API
    API -->|SHA-256 Verified Policy Sync| P
```

### Security Boundaries

- **No raw secrets or payloads in telemetry:** `DATABASE_URL`, `fgd_*` dashboard tokens, `fga_*` agent tokens, raw prompts, and raw tool outputs are never logged or transmitted to the backend.
- **Scoped credentials:** Dashboard sessions use `HttpOnly`, `SameSite=Strict` cookies backed by `fgd_*` workspace tokens; agent uploaders authenticate with revocable `fga_*` credentials.
- **Preserved baseline protections:** `FG-P001`–`FG-P008` protect `protected-canary.txt`, `.git/*`, `.aws/*`, `*.pem`, `*.key`, `credentials/*`, destructive shell wipes, and workspace boundaries.

---

## Built-In Policy Matrix

Configured in [`plugin/policy/default.json`](plugin/policy/default.json):

| Rule | Category | Default Decision | Scope |
| --- | --- | --- | --- |
| `FG-P001` | Destructive operation | `deny` | Destructive shell wipes (`rm -rf /`, `mkfs.*`, `Format-Volume`) and patch deletes |
| `FG-P002` | Sensitive resource | `deny` / `ask` | `.env`, `.env.*`, `*.pem`, `*.key`, `.aws/*`, `credentials/*` |
| `FG-P003` | Protected resource | `deny` | `protected-canary.txt`, `.git/*`, `.agents/*`, `.codex/*`, `AGENTS.md` |
| `FG-P004` | Workspace boundary | `deny` | Path traversal, symlinks/junctions, missing targets, outside-root writes |
| `FG-P005` | Authorized tools | `allow` | `Bash`, `apply_patch` (unknown tools denied by default) |
| `FG-P006` | Repeated invocation | `deny` | Equivalent call loop detection (`threshold: 3` per `60000 ms`) |
| `FG-P007` | Session call budget | `deny` | Per-session invocation cap (`threshold: 200`) |
| `FG-P008` | Approval-sensitive commands | `deny` | `Set-Content`, `Add-Content` mutations on protected targets |

---

## Quickstart

### Prerequisites

- **Docker & Docker Compose** (containerized stack), **or**
- **Python 3.14**, **Node.js 24+**, and **PostgreSQL 17** (local, **Supabase** pooler, or **Neon**).

### Option 1: Docker Compose (`Makefile` — Linux / macOS / WSL)

```bash
cp deployment/.env.example deployment/.env
# Configure DATABASE_URL and FLOWGRID_DASHBOARD_ORIGIN in deployment/.env

make up       # Runs Alembic migrations, starts backend (:8000) and frontend (:3000)
make health   # Verifies /health/live, /health/ready, and dashboard status
make logs     # Tail service logs
make down     # Stop stack
```

Bootstrap your initial workspace and `fgd_*` dashboard credential:

```bash
docker compose -f deployment/compose.yaml exec backend python -m app.admin bootstrap
```

### Option 2: Native Local Runtime (Windows PowerShell & Linux/macOS Bash)

1. **Install dependencies:**

   ```bash
   # Backend (uv or python -m venv backend/.venv)
   pip install -r backend/requirements.lock

   # Plugin & Frontend
   npm --prefix plugin ci --ignore-scripts
   npm --prefix frontend ci && npm --prefix frontend run build
   ```

2. **Configure `backend/.env`** from [`backend/.env.example`](backend/.env.example) (for Supabase IPv4 Session Pooler, use port `5432` with `?sslmode=require`), apply migrations, and bootstrap a workspace:

   ```bash
   cd backend
   alembic upgrade head
   python -m app.admin bootstrap
   ```

3. **Start services & connect an agent:**

   <details open>
   <summary><strong>Windows (PowerShell)</strong></summary>

   ```powershell
   .\deployment\flowgrid.ps1 Check
   .\deployment\flowgrid.ps1 Start
   .\deployment\flowgrid.ps1 Status

   # Connect a registered agent installation:
   .\deployment\connect-agent.ps1 -InstallationId <32-HEX-INSTALLATION-ID>

   .\deployment\flowgrid.ps1 Stop
   ```

   </details>

   <details>
   <summary><strong>Linux / macOS (Bash)</strong></summary>

   ```bash
   ./deployment/flowgrid.sh check
   ./deployment/flowgrid.sh start
   ./deployment/flowgrid.sh status

   # Connect a registered agent installation:
   ./deployment/connect-agent.sh --installation-id <32-HEX-INSTALLATION-ID>

   ./deployment/flowgrid.sh stop
   ```

   </details>

For cloud deployments (Supabase/Neon + container hosting), see [`docs/CLOUD_DEPLOYMENT.md`](docs/CLOUD_DEPLOYMENT.md).

---

## Verification & Testing

### Automated Suites

```bash
# Backend (lint, schema drift, unit + Postgres integration tests)
cd backend
ruff check .
alembic upgrade head && alembic check
FLOWGRID_TEST_DATABASE=1 pytest -q      # Omit FLOWGRID_TEST_DATABASE=1 for unit-only subset

# Plugin (TypeScript check, build, and policy/hook unit tests)
npm --prefix plugin run typecheck
npm --prefix plugin run build
npm --prefix plugin test

# Frontend (ESLint, Next.js typegen + tsc, SSE unit tests, production build)
npm --prefix frontend run lint
npm --prefix frontend run typecheck
npm --prefix frontend test
npm --prefix frontend run build
```

### Health Probes & Performance Benchmark

```bash
# Liveness and PostgreSQL-backed readiness
curl -fsS http://127.0.0.1:8000/health/live
curl -fsS http://127.0.0.1:8000/health/ready

# 50-agent concurrent ingestion + SSE + Server-Timing benchmark
cd backend
FLOWGRID_TEST_DATABASE=1 FLOWGRID_PERFORMANCE=1 pytest -q -s -k fifty_agent
```

### Live Canary Harness (`tests/live_canary.py`)

```bash
python tests/live_canary.py prepare   # Stage isolated test plugin under tests/.day1-live/
python tests/live_canary.py trust     # Register trust hashes for hooks
python tests/live_canary.py status    # Confirm hook trust status
python tests/live_canary.py run       # Execute allow, deny, and sandbox-control checks
python tests/live_canary.py fault     # Verify isolated hook crash behavior
```

---

## Repository Structure

| Path | Purpose |
| --- | --- |
| [`backend/`](backend/) | FastAPI ingestion/control API, SQLAlchemy schema, Alembic migrations, readiness probes, and async SQLite outbox uploader (`app/uploader.py`) |
| [`frontend/`](frontend/) | Next.js 16 dashboard (Governance Orbit, Agent Lab, Policies, Incidents, Analytics), same-origin `/api/gateway` proxy, SSE client, and `<LiquidEther />` WebGL2 backdrop |
| [`plugin/`](plugin/) | TypeScript Codex CLI plugin, local policy evaluator (`FG-P001`–`FG-P008`), and SQLite outbox |
| [`.agents/skills/`](.agents/skills/) | Operational & verification skills (`agentguard-operate`, `agentguard-verify`) for agent runtimes |
| [`deployment/`](deployment/) | Hardened `compose.yaml`, cross-platform `.sh` / `.ps1` lifecycle & agent connection scripts, `.env.example` |
| [`tests/`](tests/) | Live canary harness (`live_canary.py`, `agent_lab.py`) and end-to-end contract tests |
| [`docs/`](docs/) | Architecture, API contract, security model, cloud deployment, performance reports, and [`docs/archive/`](docs/archive/PROGRESS.md) |

---

## Operational Boundaries

- **Hook failure semantics:** Native runtime hooks operate locally; retain OS/container sandboxing as the underlying isolation boundary.
- **Verified enforcement scope:** Pre-tool enforcement is verified for `apply_patch`, `write_file`/`edit_file`, selected shell/PowerShell commands, and stdio MCP interception; hosted remote tools and interactive `write_stdin` continuations remain outside pre-hook guarantees. See [`docs/ENFORCEMENT_COVERAGE.md`](docs/ENFORCEMENT_COVERAGE.md).

---

## Documentation Index

- **Architecture & Security:** [Technical Architecture](docs/TECHNICAL_ARCHITECTURE.md) · [Security Architecture](docs/SECURITY_ARCHITECTURE.md) · [Enforcement Coverage](docs/ENFORCEMENT_COVERAGE.md)
- **Specs & Contracts:** [API Contract](docs/API_CONTRACT.md) · [Database Schema](docs/DATABASE_SCHEMA.md) · [Realtime Protocol](docs/REALTIME_PROTOCOL.md)
- **Operations & Design:** [Cloud Deployment](docs/CLOUD_DEPLOYMENT.md) · [Deployment Readiness](docs/DEPLOYMENT_READINESS.md) · [Performance Report](docs/PERFORMANCE_REPORT.md) · [Dashboard Design](docs/DASHBOARD_DESIGN.md) · [Design QA](docs/DESIGN_QA.md)
