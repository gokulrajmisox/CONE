---
name: agentguard-operate
description: >-
  Use this skill when starting, stopping, migrating, health-checking, or
  deploying Flowgrid AgentGuard locally (Docker Compose, .sh, .ps1) or to cloud
  containers, or when connecting an installation uploader.
---

# Flowgrid AgentGuard Operations & Deployment

Follow these procedures for local runs, containerized operation, and cloud verification. Never commit `.env` files or expose `fgd_*` / `fga_*` credentials.

## 1. Docker Compose Stack (Linux / macOS / WSL)

1. Copy [deployment/.env.example](../../../deployment/.env.example) to `deployment/.env` and configure `DATABASE_URL` and `FLOWGRID_DASHBOARD_ORIGIN`.
2. Manage the stack using [Makefile](../../../Makefile):
   ```bash
   make up       # Runs Alembic migrate job, then healthy backend (:8000) & frontend (:3000)
   make health   # Verifies /health/live, /health/ready, and dashboard HTTP status
   make logs     # Tail container logs
   make down     # Stop stack
   ```
3. Bootstrap the first workspace & admin dashboard credential (`fgd_...`, printed once):
   ```bash
   docker compose -f deployment/compose.yaml exec backend python -m app.admin bootstrap
   ```

## 2. Native Local Lifecycle Scripts

Ensure `backend/.env` is configured from [backend/.env.example](../../../backend/.env.example) and `npm --prefix frontend run build` has been run.

- **Linux / macOS ([flowgrid.sh](../../../deployment/flowgrid.sh)):**
  ```bash
  ./deployment/flowgrid.sh check
  ./deployment/flowgrid.sh start
  ./deployment/flowgrid.sh status
  ./deployment/flowgrid.sh stop
  ```
- **Windows ([flowgrid.ps1](../../../deployment/flowgrid.ps1)):**
  ```powershell
  .\deployment\flowgrid.ps1 Check
  .\deployment\flowgrid.ps1 Start
  .\deployment\flowgrid.ps1 Status
  .\deployment\flowgrid.ps1 Stop
  ```

## 3. Connecting a Codex Installation Uploader

1. Register an installation in Agent Lab (`/agent-lab`) to obtain a 32-char hex `<INSTALLATION_ID>` and one-time `fga_...` token.
2. Connect and keep the uploader running:
   - Linux/macOS: `./deployment/connect-agent.sh --installation-id <INSTALLATION_ID>` (pass `--api-url https://<backend>` for cloud backends)
   - Windows: `.\deployment\connect-agent.ps1 -InstallationId <INSTALLATION_ID>`

## 4. Cloud Deployment & Live Readiness Checks

For container cloud hosting (Neon + Docker / Infriqa / Render / Cloud Run), follow [Cloud Deployment Guide](../../../docs/CLOUD_DEPLOYMENT.md):
- Run `python -m app.readiness --migrate` using a direct (non-pooler) PostgreSQL endpoint.
- Set `FLOWGRID_BACKEND_URL` to `https://<backend-host>` and `FLOWGRID_DASHBOARD_ORIGIN` to `https://<frontend-host>` (leave `FLOWGRID_COMPOSE_NETWORK` unset outside Docker Compose).
- Verify live health endpoints:
  ```bash
  curl -fsS https://<backend-host>/health/live
  curl -fsS https://<backend-host>/health/ready
  ```
