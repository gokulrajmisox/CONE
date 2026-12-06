# Cloud Deployment & Verification Guide

Flowgrid AgentGuard ships as two stateless application containers (**FastAPI backend** and **Next.js dashboard/gateway**) backed by managed **PostgreSQL** (such as **Supabase** or **Neon**), plus a local **Codex CLI plugin + outbox uploader** that streams redacted telemetry over HTTPS.

---

## 1. Architecture Overview

```
Local Developer Machine / CI Runner
  Codex CLI ──▶ AgentGuard Plugin (local policy + SQLite outbox)
                    │
                    ▼ (HTTPS Bearer fga_...)
Cloud Platform (Docker Compose / Container Cloud / Infriqa Cloud)
  ┌──────────────────────────┐      ┌──────────────────────────┐
  │ Next.js Dashboard (:3000)│─────▶│ FastAPI Backend (:8000)  │─────▶ Managed PostgreSQL
  │  • Same-origin gateway   │ HTTPS│  • /health/live, /ready  │ TLS   (Supabase / Neon / PG 17)
  │  • HttpOnly cookie auth  │      │  • /api/v1/* + SSE       │
  └──────────────────────────┘      └──────────────────────────┘
```

- **Build contexts:** build `backend/Dockerfile` from `backend/` and `frontend/Dockerfile` from `frontend/`. Both containers run as unprivileged users (`USER 10001` and `USER node`).
- **One-shot migrations:** run `python -m app.readiness --migrate` (or the Compose `migrate` init service) before starting `backend`.

---

## 2. Required Environment Variables

Use [`deployment/.env.example`](../deployment/.env.example), [`backend/.env.example`](../backend/.env.example), and [`frontend/.env.example`](../frontend/.env.example) as templates. **Never commit `.env` files or tokens.**

### Backend (`backend/Dockerfile`)

| Variable | Required | Description |
| --- | --- | --- |
| `DATABASE_URL` | **Yes** | PostgreSQL connection URL (`postgresql://...`). Remote hosts require TLS (`?sslmode=verify-full`, `verify-ca`, or `require`; optional `&sslrootcert=/path/to/ca.crt`). |
| `MIGRATION_DATABASE_URL` | Optional | Direct or Supavisor session-mode (`:5432`) PostgreSQL URL used by Alembic migrations when `DATABASE_URL` points to a transaction pooler (`-pooler.` host or port `6543`). |
| `CORS_ORIGINS` | Optional | Comma-separated explicit origins (leave empty when accessed only via the Next.js same-origin gateway). |
| `DB_POOL_SIZE` | Optional | Direct connection pool size (`1`–`50`, default `10`). |
| `DB_MAX_OVERFLOW` | Optional | Extra overflow connections (`0`–`50`, default `0`). |
| `DB_POOL_WARM` | Optional | Connections warmed at startup (`0`–`50`, default `10`). |
| `HEARTBEAT_SECONDS` | Optional | Agent heartbeat interval (`5`–`300`, default `20`). |
| `EVENT_RETENTION_DAYS` | Optional | Prune window used by `app.admin prune-events` (`1`–`365`, default `30`). |

### Frontend (`frontend/Dockerfile`)

| Variable | Required | Description |
| --- | --- | --- |
| `FLOWGRID_BACKEND_URL` | **Yes** | Backend base URL. Must be `https://...` in cloud deployments (only `http://backend:8000` with `FLOWGRID_COMPOSE_NETWORK=1` or loopback is allowed). |
| `FLOWGRID_DASHBOARD_ORIGIN` | **Yes** | Public HTTPS origin of the dashboard (e.g., `https://agentguard.example.com`), used for cookie `Secure` flags and origin/CSRF checks. |
| `FLOWGRID_COMPOSE_NETWORK` | Compose only | Set to `1` **only** when frontend talks to `http://backend:8000` over an isolated Docker Compose network behind TLS ingress. |

---

## 3. Step-by-Step Deployment

### Option A: Docker Compose (Single-Host / VM / Local Container Verification)

1. **Create the deployment env file from the template:**
   ```bash
   cp deployment/.env.example deployment/.env
   # Edit deployment/.env with your Neon/PostgreSQL DATABASE_URL and FLOWGRID_DASHBOARD_ORIGIN
   ```

2. **Build, migrate, and launch with the root `Makefile`:**
   ```bash
   make up
   ```
   The `migrate` service runs `python -m app.readiness --migrate` and exits `0` before `backend` starts; `frontend` waits until `backend` passes its `/health/ready` healthcheck.

3. **Bootstrap an initial workspace and dashboard token (first deploy only):**
   ```bash
   docker compose -f deployment/compose.yaml exec backend python -m app.admin bootstrap
   ```
   Save the printed **Workspace ID** (`32`-char hex) and **Dashboard credential** (`fgd_...`, shown once) in your secret manager.

4. **Verify health & inspect logs:**
   ```bash
   make health
   make logs
   ```

---

### Option B: Cloud Container Platforms (Infriqa Cloud / Render / Fly.io / Cloud Run)

1. **Provision Managed PostgreSQL (Supabase or Neon):**
   - **Supabase (Postgres 17 + Supavisor):**
     - **IPv4 backends & Alembic migrations:** Use the **Session pooler** URL from Supabase Dashboard -> **Connect -> Session pooler** (`postgresql://postgres.<PROJECT_REF>:<DB_PASSWORD>@aws-0-<REGION>.pooler.supabase.com:5432/postgres?sslmode=require`, verifying whether your shard is `aws-0` or `aws-1`). Note that direct `db.<PROJECT_REF>.supabase.co:5432` is IPv6-only on the Free tier unless the IPv4 add-on is enabled.
     - **Transaction pooler (`:6543`):** Supported for `DATABASE_URL` (`engine_for` automatically enables `NullPool` and disables `asyncpg` prepared-statement caches on port `6543`); if used for runtime, set `MIGRATION_DATABASE_URL` to the `:5432` Session pooler (or direct IPv6 host).
     - **TLS verification:** Use `?sslmode=require` (encrypted TLS without Supabase's internal Root CA file) or download `prod-ca-2021.crt` from Supabase **Database Settings -> SSL Configuration** and pass `?sslmode=verify-full&sslrootcert=/path/to/prod-ca-2021.crt`.
     - **Row Level Security (RLS) posture:** Flowgrid AgentGuard connects directly from FastAPI as `postgres` (not through Supabase Data API/PostgREST). When provisioning via Supabase migrations, keep RLS enabled on all `public` tables with `anon` and `authenticated` privileges revoked so `users.token_hash`, `agent_credentials.token_hash`, and telemetry tables stay inaccessible over PostgREST.
   - **Neon:** Copy the **direct** connection URL (`MIGRATION_DATABASE_URL`) and runtime URL (`DATABASE_URL`) with `?sslmode=verify-full`.

2. **Deploy the Backend Service:**
   - Build context: `backend/` (`backend/Dockerfile`, exposes port `8000`).
   - Pre-deploy / release command:
     ```bash
     python -m app.readiness --migrate
     ```
   - Configure `DATABASE_URL` (and optional `MIGRATION_DATABASE_URL`, `DB_POOL_SIZE`, `HEARTBEAT_SECONDS`).
   - Configure platform health probe path: `/health/ready` (liveness: `/health/live`).
   - Run one-off admin bootstrap in the backend container shell to obtain your initial `Workspace` ID and `fgd_...` token:
     ```bash
     python -m app.admin bootstrap
     ```

3. **Deploy the Frontend Service:**
   - Build context: `frontend/` (`frontend/Dockerfile`, exposes port `3000`).
   - Set `FLOWGRID_BACKEND_URL=https://<your-backend-domain>` and `FLOWGRID_DASHBOARD_ORIGIN=https://<your-frontend-domain>`.
   - Ensure `FLOWGRID_COMPOSE_NETWORK` is **unset**.
   - Configure platform health probe path: `/`.

---

## 4. Live Health-Check Verification

Replace `<BACKEND_URL>` and `<FRONTEND_URL>` with your deployed URLs:

```bash
# 1. Process liveness (returns {"status":"live"})
curl -fsS https://<BACKEND_URL>/health/live

# 2. Database-backed readiness (queries PostgreSQL stream table, returns {"status":"ready"})
curl -fsS https://<BACKEND_URL>/health/ready

# 3. OpenAPI schema availability
curl -fsS https://<BACKEND_URL>/openapi.json | head -c 200

# 4. Dashboard availability
curl -fsS -I https://<FRONTEND_URL>
```

For local Compose or loopback runs, `make health` checks all three endpoints automatically.

---

## 5. Running `tests/live_canary.py` & Streaming to a Deployed Instance

`tests/live_canary.py` exercises the **real Codex CLI** and **AgentGuard TypeScript plugin** inside an isolated fixture (`tests/.day1-live/`) to prove pre-tool enforcement (`allow`, `deny` with unchanged SHA-256 on `protected-canary.txt`, and `sandbox-control`):

1. **Prepare, trust, and run the live canary locally:**
   ```bash
   python tests/live_canary.py prepare
   python tests/live_canary.py trust
   python tests/live_canary.py status   # Expect 6 hooks: "plugin trusted"
   python tests/live_canary.py run
   ```
   Or via Makefile: `make canary`.

2. **Connect the local agent slot to your deployed cloud backend:**
   - Sign in to your deployed dashboard (`https://<FRONTEND_URL>`), open **Agent Lab -> Connect Agent**, and register an installation to obtain an `<INSTALLATION_ID>` and one-time `fga_...` credential.
   - Start the authenticated outbox uploader pointed at your deployed backend URL:
     - **Linux / macOS:**
       ```bash
       ./deployment/connect-agent.sh --installation-id <INSTALLATION_ID> --api-url https://<BACKEND_URL>
       ```
     - **Windows (PowerShell):**
       ```powershell
       $env:FLOWGRID_API_URL = "https://<BACKEND_URL>"
       $env:FLOWGRID_AGENT_TOKEN = "<YOUR_FGA_TOKEN>"
       $env:FLOWGRID_STATE_DIR = (Resolve-Path ".\tests\.day1-live\lab\<INSTALLATION_ID>\state").Path
       Push-Location backend; .\.venv\Scripts\python.exe -m app.uploader; Pop-Location
       ```

3. **Replay canary evidence into the deployed backend (disposable workspace only):**
   Copy the SQLite outbox created by `live_canary.py run` (`tests/.day1-live/runs/<run-id>/allow-state/agentguard.sqlite` and `deny-state/agentguard.sqlite`), or run `tests/agent_lab.py <downloaded-task.json>` after preparing a task in your deployed Agent Lab UI. The uploader automatically flushes the redacted events over HTTPS to `https://<BACKEND_URL>/api/v1/events/batch`, updating the live cloud dashboard via SSE.
