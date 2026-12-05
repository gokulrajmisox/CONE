# Security architecture

## Required controls

- Evaluate policy locally and keep native filesystem, network, and execution sandbox restrictions active under least privilege.
- Canonicalize paths against approved workspace roots before applying read and write rules. Account for Windows case and separator handling, traversal, junctions and symlinks, and the nearest existing parent for proposed paths. Refuse protected-path decisions when the target cannot be resolved safely.
- Apply explicit restricted command and tool policies. Define treatment of ambiguous commands and indirect effects during enforcement verification.
- Apply telemetry allowlisting and secret redaction locally. Omit complete prompts, credentials, and source code by default. Treat command output, MCP arguments, paths, and errors as possible sources of sensitive data.
- Scope plugin ingestion credentials. Enforce dashboard access control and TLS for remote connections. Require explicit approval for sensitive policy, trust, credential, and export configuration changes.
- Apply an immediate deny before incident handling. Resolution instructions and dashboard controls remain subject to policy and native permissions.

## Codex enforcement limits

- Supported synchronous `PreToolUse` decisions can block a call. Timeout, crash, or malformed output can fail open. Native sandbox restrictions remain essential.
- Hosted tools such as web search and specialized paths outside local hook dispatch have incomplete coverage.
- Unified execution is checked on initial invocation. Subsequent `write_stdin` input and polls can proceed without a fresh pre-check, so interactive behavior requires a separate control or explicit exclusion from coverage.
- Changed or new non-managed hooks require review and trust. Managed-only settings exclude plugin hooks, and untrusted hooks can be skipped.
- `PreToolUse` has no supported native ask decision. `PermissionRequest` applies when Codex would already request approval. Post-execution hooks cannot undo side effects.

Publish coverage only for verified harness versions, trusted configurations, and tested paths. See the [technical preflight](TECHNICAL_PREFLIGHT.md).

## Agent Lab local execution

Agent Lab preparation stores task metadata only. The exported instruction file stays under the local operator's control. Read [launcher security](AGENT_RUNNER_SECURITY.md) for reviewed launch constraints, correlation boundaries and limitations.
