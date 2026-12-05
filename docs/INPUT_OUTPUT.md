# Inputs and outputs

The following interface is proposed. Field names and transport contracts require review.

| Stage | Inputs | Outputs |
| --- | --- | --- |
| Hook intake | Harness and version, session and turn IDs, tool-call ID, tool name, arguments, working directory, native permission context when available | Normalized action and recognized tool path |
| Policy evaluation | Normalized action, canonical resource paths, policy ID and version, scoped counters, explicit evaluation time when a window applies | Allow or deny, rule ID, explanation, observation of native approval when available |
| Telemetry | Session boundaries, policy outcomes, post-execution status, optional native duration and token counts | Allowlisted event with event ID, correlation IDs, timestamps, outcome and optional measurements |
| Dashboard | Authenticated event stream and persisted evidence | Status, activity, analytics, incident state, and verification results |
| Incident verification | Incident ID, affected context, authorized action, test evidence | Test results, remaining failures, and resolution status |

Treat missing measurements as unavailable. Record the source and scope of durations and token counts so turn totals and tool timings remain distinguishable. A denied call can have no post-execution result. Keep complete prompts, credentials, and source code out of default outbound payloads. Raw hook data is processed locally, with approved redaction applied before transmission.
