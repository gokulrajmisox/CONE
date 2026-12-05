"""Review and explicitly launch a prepared Agent Lab task in a disposable workspace."""

import argparse
import json
import os
import re
import subprocess
from pathlib import Path

from live_canary import CODEX, FIXTURE, ROOT, diagnostic_codes, environment, verified_hooks


def read_packet(path):
    with path.open("rb") as source:
        raw = source.read(24001)
    if len(raw) > 24000:
        raise ValueError("Task file is too large")
    packet = json.loads(raw)
    if not isinstance(packet, dict) or set(packet) != {"taskId", "instructions", "agentId", "mode"}:
        raise ValueError("Invalid task file")
    for field in ("taskId", "agentId"):
        if not isinstance(packet[field], str) or not re.fullmatch(r"[a-f0-9]{32}", packet[field]):
            raise ValueError("Invalid task identity")
    instructions = packet["instructions"]
    if (not isinstance(instructions, str) or not 1 <= len(instructions.strip()) <= 4000
            or len(instructions) > 4000 or any(
                not char.isprintable() and char not in "\n\r\t" for char in instructions
            )):
        raise ValueError("Invalid instructions")
    if packet["mode"] not in ("governed", "verification"):
        raise ValueError("Invalid task mode")
    return packet


def launch(path):
    if os.name != "nt" or not CODEX:
        raise ValueError("Agent Lab requires the verified Windows Codex installation")
    packet = read_packet(path)
    base = (FIXTURE / "lab").resolve(strict=True)
    state = Path(os.getenv("FLOWGRID_STATE_DIR", str(base / packet["agentId"] / "state"))).resolve(strict=True)
    if (base != ROOT / "tests" / ".day1-live" / "lab" or state.parent.parent != base
            or not re.fullmatch(r"[a-z0-9-]{1,64}", state.parent.name) or state.name != "state"):
        raise ValueError("Expected the disposable lab state directory")
    expected = state.parent / "workspace"
    workspace = expected.resolve(strict=True)
    if workspace != expected or not (workspace / ".flowgrid-fixture-root").is_file():
        raise ValueError("Expected the disposable lab workspace marker")
    if packet["agentId"] != os.environ.get("FLOWGRID_LAB_AGENT_ID", state.parent.name):
        raise ValueError("Task is assigned to another installation")
    allowed = {"PATH", "PATHEXT", "SYSTEMROOT", "SYSTEMDRIVE", "WINDIR", "COMSPEC", "USERPROFILE", "APPDATA",
               "LOCALAPPDATA", "PROGRAMDATA", "PROGRAMFILES", "TEMP", "TMP", "HOMEDRIVE", "HOMEPATH",
               "CODEX_HOME", "FLOWGRID_POLICY_PATH", "CODEX_WINDOWS_REGISTERED_CORE",
               "CODEX_WINDOWS_SANDBOX_PACKAGE_FAMILY", "CODEX_APPLY_PATCH_PRESERVE_LINE_ENDINGS"}
    env = {key: value for key, value in environment().items() if key.upper() in allowed}
    if (workspace / ".codex").exists() or (workspace / ".git").exists():
        raise ValueError("Workspace must remain an isolated fixture")
    if any(hook["trustStatus"] != "trusted" for hook in verified_hooks(workspace, env)):
        raise ValueError("Verify and trust the reviewed native hooks first")
    env.update(FLOWGRID_WORKSPACE_ROOT=str(workspace), FLOWGRID_LAB_TASK=packet["taskId"],
               FLOWGRID_STATE_DIR=str(state))

    print("Workspace:", workspace)
    print("Agent:", packet["agentId"], "| Mode:", packet["mode"])
    print("Permissions: Windows MXC, :workspace, no privilege escalation, 180-second timeout")
    print("Review the exact instructions below. JSON escapes non-ASCII and terminal control characters.")
    print(json.dumps(packet["instructions"], ensure_ascii=True))
    if input("Type RUN to start this task: ") != "RUN":
        print("Task did not launch.")
        return

    lock = state / "lab-running"
    with lock.open("x"):
        pass
    try:
        with (state / ("launched-" + packet["taskId"])).open("x"):
            pass
        with subprocess.Popen(
            [CODEX, "-a", "never", "exec", "--json", "--ephemeral", "--skip-git-repo-check",
             "-C", str(workspace), "-c", 'default_permissions=":workspace"',
             "-c", 'windows.sandbox="mxc"', "-c", 'project_root_markers=[".flowgrid-fixture-root"]', "-"],
            cwd=workspace, env=env, stdin=subprocess.PIPE, stdout=subprocess.PIPE,
            stderr=subprocess.PIPE, creationflags=subprocess.CREATE_NEW_PROCESS_GROUP,
        ) as process:
            try:
                stdout, stderr = process.communicate(packet["instructions"].encode("utf-8"), timeout=180)
            except (subprocess.TimeoutExpired, KeyboardInterrupt):
                if process.poll() is None:
                    taskkill = Path(os.environ["SystemRoot"]) / "System32" / "taskkill.exe"
                    ended = subprocess.run([str(taskkill), "/PID", str(process.pid), "/T", "/F"],
                                           stdout=subprocess.DEVNULL, stderr=subprocess.DEVNULL,
                                           check=False, timeout=10)
                    if ended.returncode and process.poll() is None:
                        process.kill()
                        print("The launcher stopped Codex. Descendant shutdown could not be confirmed.")
                raise
            print("Native Codex process exit:", process.returncode, "| Review the Agent Lab timeline.")
            trace = [json.loads(line) for line in stdout.decode("utf-8", "replace").splitlines()
                     if line.startswith("{")]
            print("Native diagnostic codes:", diagnostic_codes(trace, stderr.decode("utf-8", "replace")))
    finally:
        lock.unlink(missing_ok=True)


if __name__ == "__main__":
    parser = argparse.ArgumentParser()
    parser.add_argument("packet", type=Path)
    args = parser.parse_args()
    try:
        launch(args.packet)
    except (ValueError, OSError, KeyError, RuntimeError, subprocess.SubprocessError, KeyboardInterrupt) as error:
        parser.exit(1, f"Agent Lab launch stopped ({type(error).__name__}). Check the local setup and task file.\n")
