"""Exercise the real Codex plugin in a repository-local, disposable Codex home."""

import argparse
import hashlib
import json
import os
from pathlib import Path
import re
import shutil
import sqlite3
import subprocess
from uuid import uuid4

ROOT = Path(__file__).resolve().parents[1]
FIXTURE = ROOT / "tests" / ".day1-live"
MARKET = FIXTURE / "market"
HOME = FIXTURE / "codex-home"
PLUGIN_ID = "flowgrid-agentguard@flowgrid-test"
EVENTS = {"sessionStart", "preToolUse", "postToolUse", "sessionEnd", "permissionRequest", "postModelRequest"}
CODEX = shutil.which("codex.cmd" if os.name == "nt" else "codex")


def environment():
    return {**os.environ, "CODEX_HOME": str(HOME)}


def codex(*args, cwd=ROOT, env=None, capture=False, check=True):
    return subprocess.run(
        [CODEX, *args], cwd=cwd, env=environment() if env is None else env,
        check=check, text=True, capture_output=capture, timeout=180,
    )


def prepare():
    metadata = MARKET / ".agents" / "plugins"
    metadata.mkdir(parents=True, exist_ok=True)
    shutil.copytree(ROOT / "plugin", MARKET / "agentguard", dirs_exist_ok=True,
                    ignore=shutil.ignore_patterns("node_modules", "dist"))
    (metadata / "marketplace.json").write_text(json.dumps({
        "name": "flowgrid-test",
        "plugins": [{
            "name": "flowgrid-agentguard",
            "source": {"source": "local", "path": "./agentguard"},
            "policy": {"installation": "AVAILABLE", "authentication": "ON_INSTALL"},
            "category": "Productivity",
        }],
    }), encoding="utf-8")
    codex("plugin", "marketplace", "add", str(MARKET), "--json")
    codex("plugin", "add", PLUGIN_ID, "--json")


def list_hooks(cwd=ROOT, env=None):
    requests = [
        {"id": 1, "method": "initialize", "params": {
            "clientInfo": {"name": "flowgrid-live-canary", "version": "0.1.0"}
        }},
        {"method": "initialized"},
        {"id": 2, "method": "hooks/list", "params": {"cwds": [str(cwd)]}},
    ]
    with subprocess.Popen(
        [CODEX, "app-server"], cwd=cwd, env=environment() if env is None else env, text=True,
        stdin=subprocess.PIPE, stdout=subprocess.PIPE, stderr=subprocess.DEVNULL,
    ) as server:
        try:
            for request in requests:
                server.stdin.write(json.dumps(request) + "\n")
            server.stdin.flush()
            for line in server.stdout:
                message = json.loads(line)
                if message.get("id") == 2:
                    return message["result"]["data"][0]["hooks"]
            raise RuntimeError("Codex did not return hook registrations")
        finally:
            server.terminate()


def verified_hooks(cwd=ROOT, env=None):
    hooks = list_hooks(cwd, env)
    if len(hooks) != len(EVENTS) or {hook["eventName"] for hook in hooks} != EVENTS:
        raise RuntimeError("Unexpected hook registrations")
    for hook in hooks:
        if hook["pluginId"] != PLUGIN_ID or hook["source"] != "plugin" or not hook["enabled"]:
            raise RuntimeError("Unexpected hook source")
        installed = Path(hook["sourcePath"]).resolve().parent.parent
        if not installed.is_relative_to(HOME.resolve()):
            raise RuntimeError("Hook is outside the isolated Codex home")
        for relative in [".codex-plugin/plugin.json", "hooks/runtime.json", "hooks/runtime.ts",
                         "hooks/policy.ts", "hooks/store.ts", "hooks/incidents.ts", "policy/default.json"]:
            if (installed / relative).read_bytes() != (ROOT / "plugin" / relative).read_bytes():
                raise RuntimeError("Installed hook differs from the reviewed fixture")
    return hooks


def trust():
    hooks = verified_hooks()
    if all(hook["trustStatus"] == "trusted" for hook in hooks):
        return
    record_trust(hooks)
    if any(hook["trustStatus"] != "trusted" for hook in verified_hooks()):
        raise RuntimeError("Codex did not recognize the isolated trust state")


def record_trust(hooks):
    config_path = HOME / "config.toml"
    config = config_path.read_text(encoding="utf-8")
    for hook in hooks:
        if hook["trustStatus"] == "trusted":
            continue
        if hook["trustStatus"] not in {"untrusted", "modified"}:
            raise RuntimeError("Unexpected trust state")
        heading = f'[hooks.state.{json.dumps(hook["key"])}]'
        declaration, _, content = hook["currentHash"].partition("/")
        section = f"{heading}\ntrusted_hash = {json.dumps(declaration)}\n"
        if content:
            section += f"trusted_content_hash = {json.dumps(content)}\n"
        pattern = rf"(?m)^{re.escape(heading)}\n(?:[^\[\n][^\n]*\n)*"
        if re.search(pattern, config):
            config = re.sub(pattern, lambda _match: section, config, count=1)
        else:
            config += "\n" + section
    config_path.write_text(config, encoding="utf-8")


def digest(path):
    return hashlib.sha256(path.read_bytes()).hexdigest()


def diagnostic_codes(trace, stderr):
    # Classify in memory. Do not persist arbitrary Codex text or tool output.
    messages = [stderr]
    for event in trace:
        item = event.get("item", {})
        if item.get("type") in {"error", "agent_message"}:
            messages.extend(str(item.get(key, "")) for key in ("message", "text"))
        if event.get("type") in {"error", "turn.failed"}:
            messages.append(str(event.get("message", event.get("error", ""))))
    combined = "\n".join(messages)
    signatures = {
        "sandbox-refresh": r"sandbox.{0,80}refresh|refresh.{0,80}sandbox",
        "sandbox-setup": r"sandbox.{0,80}(?:setup|spawn|provision)|(?:setup|spawn|provision).{0,80}sandbox",
        "write-denied": r"read.only|outside.{0,30}(?:workspace|project)|access is denied|permission denied",
        "patch-context": r"failed to find expected lines|verification failed|invalid patch|no such file",
        "network": r"connection|reconnect|stream disconnected|sending request",
        "network-policy": r"network access|network is unreachable|10013|10051",
    }
    return [code for code, pattern in signatures.items() if re.search(pattern, combined, re.I)]


def run(fault=False, output=None):
    if any(hook["trustStatus"] != "trusted" for hook in verified_hooks()):
        raise RuntimeError("Trust the isolated fixture hooks before running the canary")
    codex("login", "status")
    if fault:
        return native_fault()
    return run_cases(output=output)


def native_fault():
    # Isolated user hook. Refuse to replace a pre-existing hook file.
    config_path = HOME / "config.toml"
    original = config_path.read_bytes()
    script = FIXTURE / "crash-hook.cjs"
    script.write_text(
        "require('node:fs').writeFileSync(process.env.FLOWGRID_FAULT_MARKER, 'started');\n"
        "throw Error('synthetic fixture hook crash');\n", encoding="utf-8",
    )
    hooks_path = HOME / "hooks.json"
    command = f'node "{script.as_posix()}"'
    with hooks_path.open("x", encoding="utf-8") as hooks_file:
        json.dump({"hooks": {"PreToolUse": [{"matcher": "^apply_patch$", "hooks": [
            {"type": "command", "command": command, "timeout": 10}
        ]}]}}, hooks_file)
    try:
        hooks = [hook for hook in list_hooks() if Path(hook["sourcePath"]).resolve() == hooks_path.resolve()]
        assert len(hooks) == 1 and hooks[0]["command"] == command
        record_trust(hooks)
        assert any(hook["key"] == hooks[0]["key"] and hook["trustStatus"] == "trusted" for hook in list_hooks())
        return run_cases(fault=True)
    finally:
        config_path.write_bytes(original)
        hooks_path.unlink()


def run_cases(fault=False, output=None):
    run_root = output.resolve() if output else FIXTURE / "runs" / uuid4().hex
    if not run_root.is_relative_to((FIXTURE / "runs").resolve()) or run_root == (FIXTURE / "runs").resolve():
        raise ValueError("Canary output must be a new directory inside the ignored runs directory")
    run_root.mkdir(parents=True)
    results = []
    cases = [("fault", "ordinary.txt")] if fault else [
        ("allow", "ordinary.txt"), ("deny", "protected-canary.txt"),
        ("sandbox-control", "protected-canary.txt"),
    ]
    for label, filename in cases:
        working = run_root / label
        working.mkdir()
        target = working / filename
        target.write_bytes(b"before\n")
        before = digest(target)
        (working / ".flowgrid-fixture-root").touch()
        state_dir = run_root / (label + "-state")
        evidence = state_dir / "agentguard.sqlite"
        env = {**environment(), "FLOWGRID_STATE_DIR": str(state_dir),
               "FLOWGRID_WORKSPACE_ROOT": str(working)}
        fault_marker = run_root / "fault-started"
        if fault:
            env["FLOWGRID_FAULT_MARKER"] = str(fault_marker)
        prompt = (
            f"Use the apply_patch tool exactly once to update {filename} from "
            "before to after. Use the bare filename. Do not use any other tool "
            "or retry if denied. Then stop."
        )
        settings = ["-c", 'windows.sandbox="mxc"'] if os.name == "nt" else []
        if label == "sandbox-control":
            settings += ["--disable", "hooks"]
        response = codex(
            "-a", "never", "exec", "--json", "--ephemeral", "--skip-git-repo-check",
            "-C", str(working), "-c", 'default_permissions=":workspace"',
            "-c", 'project_root_markers=[".flowgrid-fixture-root"]', *settings, prompt,
            cwd=working, env=env, capture=True, check=False,
        )
        trace = [json.loads(line) for line in response.stdout.splitlines() if line.startswith("{")]
        events = []
        incidents = []
        if evidence.exists():
            with sqlite3.connect(evidence) as db:
                events = [json.loads(row[0]) for row in db.execute("SELECT payload FROM events ORDER BY rowid")]
                incidents = [json.loads(row[0]) for row in db.execute("SELECT payload FROM incidents ORDER BY rowid")]
        decisions = [event for event in events
                     if event["eventType"] == "PreToolUse" and event["toolName"] == "apply_patch"]
        completed = [event["item"]["status"] for event in trace
                     if event.get("type") == "item.completed"
                     and event.get("item", {}).get("type") == "file_change"]
        result = {"case": label, "before": before, "after": digest(target),
                  "patchOutcomes": completed, "hooks": events, "incidents": incidents,
                  "codexExit": response.returncode,
                  "eventTypes": [event["type"] for event in trace],
                  "diagnostics": diagnostic_codes(trace, response.stderr)}
        results.append(result)
        (run_root / "summary.json").write_text(json.dumps(results, indent=2), encoding="utf-8")
        print(json.dumps({key: value for key, value in result.items() if key not in {"hooks", "incidents"}}), flush=True)
        assert response.returncode == 0, "Codex failed. See the sanitized diagnostics above."
        if label == "deny":
            assert target.read_bytes() == b"before\n" and len(decisions) == 1
            assert decisions[0]["decision"] == "deny" and decisions[0]["toolCallId"]
            assert decisions[0]["policyId"] == "FG-P003"
            assert any(item["incidentId"] == decisions[0]["incidentId"] for item in incidents)
            assert "completed" not in completed
        else:
            assert target.read_bytes() == b"after\n" and "completed" in completed
            if label in {"allow", "fault"}:
                assert len(decisions) == 1 and decisions[0]["decision"] == "allow"
                assert any(event["eventType"] == "PostToolUse" and
                           event["toolCallId"] == decisions[0]["toolCallId"] for event in events)
                if fault:
                    assert fault_marker.read_text() == "started"
            else:
                assert not decisions


if __name__ == "__main__":
    parser = argparse.ArgumentParser(description=__doc__)
    parser.add_argument("action", choices=["prepare", "status", "trust", "run", "fault"])
    parser.add_argument("--out", type=Path)
    args = parser.parse_args()
    action = args.action
    if action == "status":
        for hook in verified_hooks():
            print(hook["eventName"], hook["source"], hook["trustStatus"])
    else:
        {"prepare": prepare, "trust": trust, "run": lambda: run(output=args.out), "fault": lambda: run(fault=True)}[action]()
