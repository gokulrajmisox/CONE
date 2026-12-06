# Infriqa single-container deployment for Flowgrid AgentGuard.
# The platform expects a root Dockerfile. This image preserves the repository's
# existing frontend and backend build logic while running both services together.

ARG NODE_VERSION=24.19.0

FROM node:${NODE_VERSION}-bookworm-slim AS frontend-build
WORKDIR /src/frontend

COPY frontend/package.json frontend/package-lock.json ./
RUN npm ci
COPY frontend/ ./
RUN npm run build && npm prune --omit=dev

FROM python:3.14-slim AS runtime
ARG NODE_VERSION=24.19.0

ENV PYTHONDONTWRITEBYTECODE=1 \
    PYTHONUNBUFFERED=1 \
    NODE_ENV=production \
    NEXT_TELEMETRY_DISABLED=1 \
    PATH="/opt/node/bin:${PATH}"

RUN apt-get update \
    && apt-get install -y --no-install-recommends ca-certificates curl tini xz-utils \
    && mkdir -p /opt/node \
    && curl -fsSL "https://nodejs.org/dist/v${NODE_VERSION}/node-v${NODE_VERSION}-linux-x64.tar.xz" \
       | tar -xJ --strip-components=1 -C /opt/node \
    && apt-get purge -y --auto-remove curl xz-utils \
    && rm -rf /var/lib/apt/lists/*

# Install the backend dependencies using the repository's locked requirements.
WORKDIR /app/backend
COPY backend/requirements.lock ./
RUN pip install --no-cache-dir --only-binary=:all: -r requirements.lock
COPY backend/app ./app
COPY backend/migrations ./migrations
COPY backend/alembic.ini ./

# Copy the production Next.js runtime produced by frontend/Dockerfile.
WORKDIR /app/frontend
COPY --from=frontend-build /src/frontend/package.json ./
COPY --from=frontend-build /src/frontend/node_modules ./node_modules
COPY --from=frontend-build /src/frontend/.next ./.next
COPY --from=frontend-build /src/frontend/next.config.mjs ./

COPY docker/start-infriqa.sh /usr/local/bin/start-infriqa.sh
RUN chmod 0755 /usr/local/bin/start-infriqa.sh \
    && groupadd --system --gid 10001 app \
    && useradd --system --uid 10001 --gid 10001 --home-dir /nonexistent --shell /usr/sbin/nologin app \
    && chown -R 10001:10001 /app /opt/node /usr/local/bin/start-infriqa.sh

# Infriqa should route public traffic to the Next.js dashboard. The backend is
# available to it over 127.0.0.1:8000 inside this container.
EXPOSE 3000 8000
USER 10001:10001
ENTRYPOINT ["/usr/bin/tini", "--"]
CMD ["/usr/local/bin/start-infriqa.sh"]
