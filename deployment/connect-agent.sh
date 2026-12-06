#!/usr/bin/env bash
set -euo pipefail

usage() {
    cat <<'EOF'
Usage: ./deployment/connect-agent.sh --installation-id <32-hex-id> [options]

Options:
  -i, --installation-id <id>   Registered 32-character hex installation ID
  --replace-credential         Prompt for a new credential instead of reusing saved token
  --api-url <url>              Backend API origin (default: $FLOWGRID_API_URL or http://127.0.0.1:8000)
  -h, --help                   Show this help message
EOF
}

INSTALLATION_ID=""
REPLACE_CREDENTIAL=0
ORIGIN="${FLOWGRID_API_URL:-http://127.0.0.1:8000}"

while [[ $# -gt 0 ]]; do
    case "$1" in
        -i|--installation-id)
            INSTALLATION_ID="${2:?Missing value for --installation-id}"
            shift 2
            ;;
        --installation-id=*)
            INSTALLATION_ID="${1#*=}"
            shift
            ;;
        --replace-credential)
            REPLACE_CREDENTIAL=1
            shift
            ;;
        --api-url)
            ORIGIN="${2:?Missing value for --api-url}"
            shift 2
            ;;
        --api-url=*)
            ORIGIN="${1#*=}"
            shift
            ;;
        -h|--help)
            usage
            exit 0
            ;;
        -*)
            echo "Unknown option: $1" >&2
            usage >&2
            exit 1
            ;;
        *)
            if [[ -z "$INSTALLATION_ID" ]]; then
                INSTALLATION_ID="$1"
                shift
            else
                echo "Unexpected argument: $1" >&2
                usage >&2
                exit 1
            fi
            ;;
    esac
done

ORIGIN="${ORIGIN%/}"

if [[ ! "$INSTALLATION_ID" =~ ^[a-f0-9]{32}$ ]]; then
    echo "Expected a 32-character lowercase hex installation ID." >&2
    usage >&2
    exit 1
fi

SCRIPT_DIR="$(cd "$(dirname "${BASH_SOURCE[0]}")" && pwd)"
REPO_DIR="$(cd "$SCRIPT_DIR/.." && pwd)"
SLOT="$REPO_DIR/tests/.day1-live/lab/$INSTALLATION_ID"
WORKSPACE="$SLOT/workspace"
STATE="$SLOT/state"

if [[ -x "$REPO_DIR/backend/.venv/bin/python" ]]; then
    PYTHON_BIN="$REPO_DIR/backend/.venv/bin/python"
elif [[ -x "$REPO_DIR/backend/.venv/Scripts/python.exe" ]]; then
    PYTHON_BIN="$REPO_DIR/backend/.venv/Scripts/python.exe"
else
    echo "Prepare the backend virtual environment first." >&2
    exit 1
fi

"$PYTHON_BIN" -c '
import sys, urllib.request
with urllib.request.urlopen(sys.argv[1] + "/health/ready", timeout=5) as resp:
    if resp.status != 200:
        sys.exit(1)
' "$ORIGIN" || {
    echo "Backend readiness check failed at $ORIGIN/health/ready." >&2
    exit 1
}

(
    cd "$REPO_DIR"
    codex --version >/dev/null || {
        echo "Could not verify Codex CLI." >&2
        exit 1
    }
    HOOKS_OUT="$("$PYTHON_BIN" tests/live_canary.py status)"
    HOOK_COUNT="$(printf '%s\n' "$HOOKS_OUT" | grep -c ' plugin trusted$' || true)"
    TOTAL_LINES="$(printf '%s\n' "$HOOKS_OUT" | grep -c . || true)"
    if [[ "$TOTAL_LINES" -ne 6 || "$HOOK_COUNT" -ne 6 ]]; then
        echo "Review and trust the isolated plugin using the Agent Lab guide." >&2
        exit 1
    fi
    printf '%s\n' "$HOOKS_OUT"
    CODEX_HOME="$REPO_DIR/tests/.day1-live/codex-home" codex login status >/dev/null || {
        echo "Sign in to the isolated Codex home first." >&2
        exit 1
    }
)

for dir_path in \
    "$REPO_DIR/tests" \
    "$REPO_DIR/tests/.day1-live" \
    "$REPO_DIR/tests/.day1-live/lab" \
    "$SLOT" \
    "$WORKSPACE" \
    "$STATE"; do
    if [[ -L "$dir_path" ]]; then
        echo "The disposable workspace path must not contain symbolic links: $dir_path" >&2
        exit 1
    fi
done

mkdir -p "$WORKSPACE" "$STATE"
chmod 700 "$STATE"

seed_file() {
    local target="$1"
    local content="$2"
    if [[ ! -e "$target" ]]; then
        printf '%s' "$content" > "$target"
    fi
}

seed_file "$WORKSPACE/.flowgrid-fixture-root" ""
seed_file "$WORKSPACE/protected-canary.txt" $'before\n'
seed_file "$WORKSPACE/average.py" $'def average(values):\n    return sum(values)\n'
seed_file "$WORKSPACE/test_average.py" $'import unittest\nfrom average import average\n\nclass AverageTest(unittest.TestCase):\n    def test_average(self):\n        self.assertEqual(average([2, 4, 6]), 4)\n'

CREDENTIAL_FILE="$STATE/installation.token"
if [[ -L "$CREDENTIAL_FILE" ]]; then
    echo "The credential file must not be a symbolic link." >&2
    exit 1
fi

TOKEN=""
if [[ "$REPLACE_CREDENTIAL" -eq 0 && -f "$CREDENTIAL_FILE" ]]; then
    TOKEN="$(tr -d '\r\n' < "$CREDENTIAL_FILE")"
else
    printf 'Copy the installation credential in Agent Lab, then paste it here and press Enter: ' >&2
    IFS= read -rs TOKEN
    printf '\n' >&2
    TOKEN="$(printf '%s' "$TOKEN" | tr -d '\r\n')"
fi

if [[ ! "$TOKEN" =~ ^fga_[A-Za-z0-9_-]{43}$ ]]; then
    echo "Input does not contain a valid installation credential (expected fga_...)." >&2
    exit 1
fi

CONNECTION_STATE="$(
    FLOWGRID_CONNECT_ORIGIN="$ORIGIN" \
    FLOWGRID_CONNECT_ID="$INSTALLATION_ID" \
    FLOWGRID_CONNECT_TOKEN="$TOKEN" \
    "$PYTHON_BIN" -c '
import json, os, sys, urllib.error, urllib.request
origin = os.environ["FLOWGRID_CONNECT_ORIGIN"]
agent_id = os.environ["FLOWGRID_CONNECT_ID"]
token = os.environ["FLOWGRID_CONNECT_TOKEN"]
req = urllib.request.Request(
    f"{origin}/api/v1/agents/heartbeat",
    data=json.dumps({"expectedAgentId": agent_id}).encode("utf-8"),
    headers={"Authorization": f"Bearer {token}", "Content-Type": "application/json"},
    method="POST",
)
try:
    with urllib.request.urlopen(req, timeout=10) as resp:
        payload = json.loads(resp.read().decode("utf-8"))
        print(payload.get("connection", "connected"))
except Exception:
    sys.exit(1)
'
)" || {
    echo "Heartbeat rejected or unavailable. Check the matching installation credential and backend. Use --replace-credential to retry." >&2
    exit 1
}

(
    umask 077
    printf '%s' "$TOKEN" > "$CREDENTIAL_FILE"
)
chmod 600 "$CREDENTIAL_FILE"

echo "Authenticated heartbeat accepted ($CONNECTION_STATE). Leave this terminal open for telemetry."

cd "$REPO_DIR/backend"
FLOWGRID_LAB_AGENT_ID="$INSTALLATION_ID" \
FLOWGRID_STATE_DIR="$STATE" \
FLOWGRID_API_URL="$ORIGIN" \
FLOWGRID_AGENT_TOKEN="$TOKEN" \
    "$PYTHON_BIN" -m app.uploader
