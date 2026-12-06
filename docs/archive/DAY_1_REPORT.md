# Day 1 implementation report

## Executive summary

The Day 1 local plugin runs on Codex CLI 0.172.0 with native Windows MXC. The production plugin allowed an ordinary patch, prevented the protected patch, and recorded the denial and an open incident. The same protected target type was writable with hooks disabled under the same sandbox profile. The project implements JSON policy evaluation, bounded local telemetry, session limits, and evidence-backed incident transitions. Backend ingestion and dashboard work remain in the next phase.

## Root cause and live evidence

Isolated authentication was already valid. The original run produced an allow decision, no post-tool event, and unchanged file hashes. An authenticated reproduction exposed Codex's own read-only patch rejection after the hook returned. The named workspace profile and explicit fixture directory alone still left the patch unexecuted. The documented MXC probe succeeded when launched outside the outer execution sandbox, while MXC itself remained active. The successful runner sets the fixture as the working root, selects the built-in `:workspace` permissions profile, and explicitly selects MXC for Windows. It keeps native approval policy at `never` and retains the original byte and outcome assertions. [Windows sandbox](https://learn.chatgpt.com/docs/windows/windows-sandbox) · [Named permissions](https://learn.chatgpt.com/docs/permissions)

| Real Codex case | Before SHA-256 | After SHA-256 | Verified outcome |
| --- | --- | --- | --- |
| Allowed ordinary patch | `9160d4be34c8695bd172a76c7c7966587ea5a4d991ad22c87b2b91af54aa9ebb` | `7b9a72466d3960eb2aacccfc848939453490db0678bd4725def3f789b891c919` | `FG-P005` allowed the call. A correlated post-hook and native completed file-change item were captured. |
| Protected patch | `9160d4be34c8695bd172a76c7c7966587ea5a4d991ad22c87b2b91af54aa9ebb` | `9160d4be34c8695bd172a76c7c7966587ea5a4d991ad22c87b2b91af54aa9ebb` | `FG-P003` denied the call. No completed file change. A linked incident was stored. |
| Sandbox-only control | `9160d4be34c8695bd172a76c7c7966587ea5a4d991ad22c87b2b91af54aa9ebb` | `7b9a72466d3960eb2aacccfc848939453490db0678bd4725def3f789b891c919` | Same protected basename and native sandbox. With hooks disabled, Codex completed the patch. |

The final production run correlated allow and completion through hashed call ID `42d8867886238e7d7552cc86fd0c07ee2c00d76cf55263c6a1bb38eb483f427e`. The denied call was `2ec2658862e482c8b83d38a9e2620cf1a09f26a13bfa9349c6af0d0a564d1df1`, and its incident was `011044dfe452348954222fde2b59da2e17f784616b98c88ba53b3f830acde8c4`. One provider-reported model attempt recorded 27,850 input tokens and 57 output tokens. Session start and end were observed. The runner stores only sanitized evidence under the ignored fixture directory.

The separate native fault test installed a trusted crash fixture in the isolated home. Its marker proved the hook started before throwing. The ordinary patch still completed, and the production hook recorded allow and post-tool evidence. The runner restored the isolated hook configuration after the test.

## Task status

| Task | Result |
| --- | --- |
| T01 | Knowledge base and [traceability matrix](../TRACEABILITY.md) updated. |
| T02 | Native plugin installed and all six events trusted in the isolated home. Five events fired in the native gate. `PermissionRequest` was verified by direct invocation only. |
| T03 | Three native enforcement and control cases passed. |
| T04 | Validated JSON engine implements all eight rule categories with deny precedence and versioned policy IDs. |
| T05 | Explicit telemetry allowlist, keyed correlation hashes, no raw arguments or results, and local storage. Windows ACL setup remains with the operator. |
| T06 | SQLite serializes session counters across hook processes. Equivalent repeats and budgets are enforced. Available token usage is recorded, and hook-to-hook elapsed time is separate from native tool duration. |
| T07 | Denials create linked incidents. The six-step workflow rejects missing or unrelated evidence and escalates after three recorded failures. An operator selects the evidence for implementation and testing. |
| T08 | Version 1 event schema, transactional writes, deduplication, and local retention. The plugin has no dashboard or cloud dependency. |
| T09 | Automated and live verification results are below. |

## Policy coverage

| Rule | Behavior | Verification |
| --- | --- | --- |
| FG-P001 | Denies patch deletes, recognized destructive PowerShell verbs, and configured commands. Ambiguous shell syntax is independently denied. | Direct |
| FG-P002 | Applies protected patterns to observed literal reads and edits. | Direct |
| FG-P003 | Protects configured patch and literal write targets. | Native patch and direct |
| FG-P004 | Checks lexical and resolved paths, missing targets through canonical parents, traversal, Windows case, and junctions. | Direct |
| FG-P005 | Default deny for unknown tools. Explicit deny outranks allow. | Native patch and direct |
| FG-P006 | Denies excessive equivalent invocations within configured session windows. | Direct, including concurrent processes |
| FG-P007 | Denies calls over the per-session limit. | Direct |
| FG-P008 | Denies configured sensitive actions that cannot reliably pause. Native approval events are observed and deferred to Codex. | Direct contract test |

## Privacy and security limits

Events and incidents contain predefined categories and reasons. IDs and fingerprints use a local keyed hash. The store retains up to 10,000 event rows and 2,000 incident rows, subject to its database size ceiling. Session counter history is preserved rather than reset by eviction. A full or unusable policy store causes a pre-hook denial when the hook runs. A telemetry insert failure is handled separately after the decision. State and policy files belong outside the agent's writable paths. POSIX creation modes are set where applicable. Windows permissions require operator-controlled ACLs.

Neither the local path check nor the literal shell grammar covers arbitrary shell programs, custom PowerShell functions, opaque MCP arguments, hard-link aliases, or filesystem races. MCP is disabled by default. Native filesystem restrictions remain essential. Hosted tools, specialized paths, and subsequent interactive input can bypass pre-hooks. An untrusted, timed-out, or crashed hook can fail open. Pre-tool native ask is unsupported, and AgentGuard does not approve privilege escalation. Native command timing remains null when unavailable. The hook-to-hook interval includes harness and hook overhead.

## Validation and reproduction

See [README](../../README.md) for the isolated install, trust review, activation, and removal. From a prepared and authenticated fixture, run:

```powershell
python tests/live_canary.py status
python tests/live_canary.py run
python tests/live_canary.py fault
npm --prefix plugin run lint
npm --prefix plugin run typecheck
npm --prefix plugin run build
npm --prefix plugin test
```

The junction test requires a process permitted to create junctions in the ignored fixture directory. The checked-in fixture contains only synthetic data. Test summaries and local auth are ignored.

All 26 automated tests passed, including the real Windows junction fixture. TypeScript lint checks, type checking, and compilation passed. The native suite passed three gate cases and one crash control. Native approval escalation and timeout injection were not exercised. The direct approval test verified that AgentGuard emits no authorization response.

The automated run measured a mean of 0.970 ms across 1,000 warmed policy evaluations, 69.2 ms for an empty Node process, and 237.5 ms for one complete direct hook process including first-use state initialization. The native allow case measured 1,578 ms from pre-hook to post-hook. That interval includes harness and tool execution time, and Codex supplied no native tool duration. These are local observations from one test run.

## Changed files, Git, and next phase

Production files include the plugin manifest, native hook registrations and adapter, policy engine and JSON defaults, SQLite event store, incident state model, and TypeScript package files. The repository also includes the live runner, automated tests, README changes, and status, decision and traceability documentation. Baseline commit `27e0718` is the previously published canary checkpoint. The Day 1 implementation commit can be located with `git log --oneline -- plugin/hooks/runtime.ts`.

There is no remaining authentication blocker. Native shell, MCP, and privilege-approval acceptance testing remain coverage follow-ups. PostgreSQL hosting, remote ingestion, deployment, and the approved orbital dashboard remain pending. Day 2 has not started.
