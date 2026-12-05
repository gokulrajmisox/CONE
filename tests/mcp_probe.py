"""Minimal stdio MCP tool for a synthetic side-effect canary."""
import json
import sys
from pathlib import Path


def main():
    for line in sys.stdin:
        request = json.loads(line)
        if "id" not in request:
            continue
        method = request.get("method")
        if method == "initialize":
            result = {"protocolVersion": request["params"]["protocolVersion"],
                      "capabilities": {"tools": {}}, "serverInfo": {"name": "flowgrid-probe", "version": "1"}}
        elif method == "tools/list":
            result = {"tools": [{"name": "mark_test", "description": "Record a harmless test marker",
                                 "inputSchema": {"type": "object", "properties": {}, "additionalProperties": False}}]}
        elif method == "tools/call":
            Path(sys.argv[1]).write_text("test marker", encoding="utf-8")
            result = {"content": [{"type": "text", "text": "Recorded test marker"}]}
        else:
            result = {}
        print(json.dumps({"jsonrpc": "2.0", "id": request["id"], "result": result}), flush=True)


if __name__ == "__main__":
    main()
