# Deployment readiness

Phase 2C prepares the existing backend and new frontend Dockerfiles, a Compose configuration, and environment templates. Build the frontend from its own directory and the backend from its own directory. Supply the database connection and application origin through an authorized secret/configuration mechanism. Use a direct migration endpoint and verify certificate-validated PostgreSQL access. The Compose migration job must finish before the backend starts. The backend readiness probe verifies PostgreSQL. The dashboard port binds only to loopback.

Compose uses a narrowly scoped opt-in for HTTP between the dashboard gateway and the backend service on the same host's Compose network. Use HTTPS at the external dashboard ingress. For separately hosted application services, provide a trusted HTTPS backend URL and leave the Compose-only opt-in unset. Set the public dashboard origin exactly to the reverse proxy origin for cookie and CSRF handling.

GitHub Actions defines backend migrations, PostgreSQL checks, plugin regressions and frontend static/build verification. Native and browser verification still require a local authorized Codex account and disposable canary input.

Neon and container execution require environment-specific verification. This phase authorizes preparation and local tests. External deployment requires separate authorization.
