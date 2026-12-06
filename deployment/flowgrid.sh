#!/usr/bin/env bash
set -euo pipefail

usage() {
    cat <<'EOF'
Usage: ./deployment/flowgrid.sh [start|stop|check|migrate|demo|status] [options]

Options:
  --uploader               Start or deliver with the telemetry uploader
  --backend-port <port>    Backend listen port (default: 8000)
  --frontend-port <port>   Frontend listen port (default: 3000)
  -h, --help               Show this help message
EOF
}

ACTION="start"
UPLOADER=0
BACKEND_PORT=8000
FRONTEND_PORT=3000

if [[ $# -gt 0 && "${1:-}" != -* ]]; then
    ACTION="$(printf '%s' "$1" | tr '[:upper:]' '[:lower:]')"
    shift
fi

while [[ $# -gt 0 ]]; do
    case "$1" in
        --uploader|-u)
            UPLOADER=1
            shift
            ;;
        --backend-port)
            BACKEND_PORT="${2:?Missing value for --backend-port}"
            shift 2
            ;;
        --backend-port=*)
            BACKEND_PORT="${1#*=}"
            shift
            ;;
        --frontend-port)
            FRONTEND_PORT="${2:?Missing value for --frontend-port}"
            shift 2
            ;;
        --frontend-port=*)
            FRONTEND_PORT="${1#*=}"
            shift
            ;;
        -h|--help)
            usage
            exit 0
            ;;
        *)
            echo "Unknown argument: $1" >&2
            usage >&2
            exit 1
            ;;
    esac
done

case "$ACTION" in
    start|stop|check|migrate|demo|status) ;;
    *)
        echo "Invalid action: $ACTION" >&2
        usage >&2
        exit 1
        ;;
esac

validate_port() {
    local port="$1"
    if [[ ! "$port" =~ ^[0-9]+$ ]] || (( port < 1 || port > 65535 )); then
        echo "Invalid port: $port" >&2
        exit 1
    fi
}

validate_port "$BACKEND_PORT"
validate_port "$FRONTEND_PORT"

SCRIPT_DIR="$(cd "$(dirname "${BASH_SOURCE[0]}")" && pwd)"
REPO_DIR="$(cd "$SCRIPT_DIR/.." && pwd)"
BACKEND_DIR="$REPO_DIR/backend"
FRONTEND_DIR="$REPO_DIR/frontend"
RUNTIME_DIR="$BACKEND_DIR/.cache/application"
PID_FILE="$RUNTIME_DIR/pids.tsv"
LOCK_DIR="$RUNTIME_DIR/operation.lock.d"
BACKEND_ORIGIN="http://127.0.0.1:$BACKEND_PORT"
FRONTEND_ORIGIN="http://127.0.0.1:$FRONTEND_PORT"

if [[ -x "$BACKEND_DIR/.venv/bin/python" ]]; then
    PYTHON_BIN="$BACKEND_DIR/.venv/bin/python"
elif [[ -x "$BACKEND_DIR/.venv/Scripts/python.exe" ]]; then
    PYTHON_BIN="$BACKEND_DIR/.venv/Scripts/python.exe"
else
    PYTHON_BIN=""
fi

NODE_BIN="$(command -v node || true)"
mkdir -p "$RUNTIME_DIR"

LOCK_HELD=0
acquire_lock() {
    if ! mkdir "$LOCK_DIR" 2>/dev/null; then
        echo "Another application lifecycle operation is in progress." >&2
        exit 1
    fi
    LOCK_HELD=1
}

release_lock() {
    if [[ "$LOCK_HELD" -eq 1 ]]; then
        rmdir "$LOCK_DIR" 2>/dev/null || true
        LOCK_HELD=0
    fi
}
trap release_lock EXIT

is_pid_owned() {
    local pid="$1"
    local marker="$2"
    if [[ -z "$pid" || ! "$pid" =~ ^[0-9]+$ ]]; then
        return 1
    fi
    if ! kill -0 "$pid" 2>/dev/null; then
        return 1
    fi
    if command -v ps >/dev/null 2>&1; then
        local args
        args="$(ps -p "$pid" -o args= 2>/dev/null || true)"
        if [[ -n "$args" && "$args" != *"$marker"* ]]; then
            return 1
        fi
    fi
    return 0
}

list_owned() {
    [[ -f "$PID_FILE" ]] || return 0
    while IFS=$'\t' read -r name pid marker; do
        [[ -n "${name:-}" ]] || continue
        if is_pid_owned "$pid" "$marker"; then
            printf '%s\t%s\t%s\n' "$name" "$pid" "$marker"
        fi
    done < "$PID_FILE"
}

stop_owned() {
    local entries=()
    while IFS= read -r line; do
        [[ -n "$line" ]] && entries+=("$line")
    done < <(list_owned)

    local idx
    for (( idx=${#entries[@]}-1; idx>=0; idx-- )); do
        local name pid marker
        IFS=$'\t' read -r name pid marker <<< "${entries[$idx]}"
        kill -TERM "$pid" 2>/dev/null || true
        local waited=0
        while kill -0 "$pid" 2>/dev/null && (( waited < 20 )); do
            sleep 0.5
            ((waited+=1))
        done
        if kill -0 "$pid" 2>/dev/null; then
            kill -KILL "$pid" 2>/dev/null || true
        fi
        wait "$pid" 2>/dev/null || true
    done
    : > "$PID_FILE"
}

record_owned() {
    local name="$1"
    local pid="$2"
    local marker="$3"
    printf '%s\t%s\t%s\n' "$name" "$pid" "$marker" >> "$PID_FILE"
}

validate_environment() {
    if [[ -z "$PYTHON_BIN" ]]; then
        echo "Create the backend virtual environment first. See README.md." >&2
        exit 1
    fi
    if [[ -z "$NODE_BIN" ]]; then
        echo "Node.js is required. See README.md." >&2
        exit 1
    fi
    if [[ ! -f "$FRONTEND_DIR/node_modules/next/dist/bin/next" ]]; then
        echo "Install the locked frontend packages first. See README.md." >&2
        exit 1
    fi
    (cd "$BACKEND_DIR" && "$PYTHON_BIN" -m app.readiness)
}

invoke_migration() {
    (cd "$BACKEND_DIR" && "$PYTHON_BIN" -m app.readiness --migrate)
}

check_port_free() {
    local port="$1"
    if ! "$PYTHON_BIN" -c '
import socket, sys
port = int(sys.argv[1])
s = socket.socket(socket.AF_INET, socket.SOCK_STREAM)
try:
    s.bind(("127.0.0.1", port))
except OSError:
    sys.exit(1)
finally:
    s.close()
' "$port"; then
        echo "Port $port is unavailable. Choose a different port." >&2
        exit 1
    fi
}

wait_ready() {
    local url="$1"
    local pid="$2"
    local tries=0
    while (( tries < 40 )); do
        if ! kill -0 "$pid" 2>/dev/null; then
            echo "An owned service exited before readiness. Review its log under $RUNTIME_DIR." >&2
            return 1
        fi
        if "$PYTHON_BIN" -c '
import sys, urllib.request
try:
    with urllib.request.urlopen(sys.argv[1], timeout=1) as resp:
        sys.exit(0 if resp.status == 200 else 1)
except Exception:
    sys.exit(1)
' "$url"; then
            return 0
        fi
        sleep 0.5
        ((tries+=1))
    done
    echo "An owned service timed out before readiness: $url" >&2
    return 1
}

if [[ "$ACTION" == "start" || "$ACTION" == "stop" || "$ACTION" == "migrate" ]]; then
    acquire_lock
fi

case "$ACTION" in
    stop)
        stop_owned
        echo "Owned services stopped."
        ;;
    status)
        while IFS=$'\t' read -r name pid _marker; do
            [[ -n "${name:-}" ]] && echo "$name running (PID $pid)"
        done < <(list_owned)
        ;;
    check)
        validate_environment
        echo "Local environment and PostgreSQL reachable."
        ;;
    migrate)
        validate_environment
        invoke_migration
        ;;
    demo)
        if [[ -z "$PYTHON_BIN" ]]; then
            echo "Create the backend virtual environment first. See README.md." >&2
            exit 1
        fi
        if [[ "$UPLOADER" -eq 1 ]] && { [[ "${FLOWGRID_TEST_DATABASE:-}" != "1" ]] || [[ -z "${FLOWGRID_AGENT_TOKEN:-}" ]] || [[ "$BACKEND_PORT" -ne 8000 ]]; }; then
            echo "Demo delivery requires a disposable database (FLOWGRID_TEST_DATABASE=1), an installation token, and backend port 8000." >&2
            exit 1
        fi
        RUN_ID="$("$PYTHON_BIN" -c 'import uuid; print(uuid.uuid4().hex)')"
        RUN_DIR="$REPO_DIR/tests/.day1-live/runs/$RUN_ID"
        "$PYTHON_BIN" "$REPO_DIR/tests/live_canary.py" run --out "$RUN_DIR"
        if [[ "$UPLOADER" -eq 1 ]]; then
            export FLOWGRID_NATIVE_RUN="$RUN_DIR"
            export FLOWGRID_TEST_AGENT_TOKEN="$FLOWGRID_AGENT_TOKEN"
            for case_name in allow deny; do
                "$PYTHON_BIN" "$REPO_DIR/frontend/tests/native_fixture.py" "$case_name"
            done
            echo "Native demo evidence delivered to the dashboard backend."
        fi
        ;;
    start)
        if [[ -n "$(list_owned)" ]]; then
            echo "An owned application is already running. Use stop first." >&2
            exit 1
        fi
        if [[ "$BACKEND_PORT" -eq "$FRONTEND_PORT" ]]; then
            echo "Backend and frontend ports must be distinct." >&2
            exit 1
        fi
        if [[ "$UPLOADER" -eq 1 ]] && { [[ -z "${FLOWGRID_AGENT_TOKEN:-}" ]] || [[ -z "${FLOWGRID_STATE_DIR:-}" ]]; }; then
            echo "Uploader requires FLOWGRID_AGENT_TOKEN and FLOWGRID_STATE_DIR." >&2
            exit 1
        fi
        if [[ ! -f "$FRONTEND_DIR/.next/BUILD_ID" ]]; then
            echo "Run the frontend production build first." >&2
            exit 1
        fi
        validate_environment
        check_port_free "$BACKEND_PORT"
        check_port_free "$FRONTEND_PORT"
        invoke_migration
        : > "$PID_FILE"

        on_start_error() {
            stop_owned || true
        }
        trap 'on_start_error; release_lock' ERR

        (
            cd "$BACKEND_DIR"
            env -u FLOWGRID_AGENT_TOKEN -u FLOWGRID_APPROVED_POLICY_SHA256 \
                "$PYTHON_BIN" -m uvicorn app.main:app --host 127.0.0.1 --port "$BACKEND_PORT" --no-access-log \
                >"$RUNTIME_DIR/backend.out.log" 2>"$RUNTIME_DIR/backend.err.log" &
            echo $! > "$RUNTIME_DIR/.last_pid"
        )
        BACKEND_PID="$(cat "$RUNTIME_DIR/.last_pid")"
        rm -f "$RUNTIME_DIR/.last_pid"
        record_owned "backend" "$BACKEND_PID" "uvicorn"
        wait_ready "$BACKEND_ORIGIN/health/ready" "$BACKEND_PID"

        (
            cd "$FRONTEND_DIR"
            env -u DATABASE_URL -u MIGRATION_DATABASE_URL -u NEON_DATABASE_URL \
                -u FLOWGRID_AGENT_TOKEN -u FLOWGRID_APPROVED_POLICY_SHA256 \
                FLOWGRID_BACKEND_URL="$BACKEND_ORIGIN" \
                FLOWGRID_DASHBOARD_ORIGIN="$FRONTEND_ORIGIN" \
                NEXT_TELEMETRY_DISABLED=1 \
                "$NODE_BIN" node_modules/next/dist/bin/next start --hostname 127.0.0.1 --port "$FRONTEND_PORT" \
                >"$RUNTIME_DIR/frontend.out.log" 2>"$RUNTIME_DIR/frontend.err.log" &
            echo $! > "$RUNTIME_DIR/.last_pid"
        )
        FRONTEND_PID="$(cat "$RUNTIME_DIR/.last_pid")"
        rm -f "$RUNTIME_DIR/.last_pid"
        record_owned "frontend" "$FRONTEND_PID" "next"
        wait_ready "$FRONTEND_ORIGIN" "$FRONTEND_PID"

        if [[ "$UPLOADER" -eq 1 ]]; then
            (
                cd "$BACKEND_DIR"
                env -u DATABASE_URL -u MIGRATION_DATABASE_URL -u NEON_DATABASE_URL \
                    FLOWGRID_API_URL="$BACKEND_ORIGIN" \
                    "$PYTHON_BIN" -m app.uploader \
                    >"$RUNTIME_DIR/uploader.out.log" 2>"$RUNTIME_DIR/uploader.err.log" &
                echo $! > "$RUNTIME_DIR/.last_pid"
            )
            UPLOADER_PID="$(cat "$RUNTIME_DIR/.last_pid")"
            rm -f "$RUNTIME_DIR/.last_pid"
            record_owned "uploader" "$UPLOADER_PID" "app.uploader"
        fi

        trap release_lock EXIT
        echo "Dashboard: $FRONTEND_ORIGIN"
        ;;
esac
