.PHONY: up down logs health test canary

ROOT_DIR := $(CURDIR)
COMPOSE := docker compose -f deployment/compose.yaml
BACKEND_URL ?= http://127.0.0.1:8000
FRONTEND_URL ?= http://127.0.0.1:3000
CANARY_ACTION ?= run

PYTHON := $(shell if [ -x "$(ROOT_DIR)/backend/.venv/bin/python" ]; then echo "$(ROOT_DIR)/backend/.venv/bin/python"; elif [ -x "$(ROOT_DIR)/backend/.venv/Scripts/python.exe" ]; then echo "$(ROOT_DIR)/backend/.venv/Scripts/python.exe"; else command -v python3 || command -v python; fi)
RUFF := $(shell if [ -x "$(ROOT_DIR)/backend/.venv/bin/ruff" ]; then echo "$(ROOT_DIR)/backend/.venv/bin/ruff"; elif [ -x "$(ROOT_DIR)/backend/.venv/Scripts/ruff.exe" ]; then echo "$(ROOT_DIR)/backend/.venv/Scripts/ruff.exe"; else echo "$(PYTHON) -m ruff"; fi)

up:
	$(COMPOSE) up -d --build

down:
	$(COMPOSE) down

logs:
	$(COMPOSE) logs -f --tail=100

health:
	@echo "Checking backend liveness at $(BACKEND_URL)/health/live ..."
	@curl -fsS "$(BACKEND_URL)/health/live"
	@echo ""
	@echo "Checking backend readiness at $(BACKEND_URL)/health/ready ..."
	@curl -fsS "$(BACKEND_URL)/health/ready"
	@echo ""
	@echo "Checking dashboard at $(FRONTEND_URL) ..."
	@curl -fsS -o /dev/null -w "Dashboard HTTP %{http_code}\n" "$(FRONTEND_URL)"

test:
	cd backend && "$(RUFF)" check .
	cd backend && "$(PYTHON)" -m pytest -q
	npm --prefix plugin run typecheck
	npm --prefix plugin test
	npm --prefix frontend run lint
	npm --prefix frontend run typecheck
	npm --prefix frontend test

canary:
	"$(PYTHON)" tests/live_canary.py $(CANARY_ACTION)
