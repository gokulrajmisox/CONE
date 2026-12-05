# Product requirements

## Confirmed scope

| Area | Requirement |
| --- | --- |
| Interception | Evaluate supported actions before execution using deterministic, configurable local policies. Allow permitted operations and deny unauthorized operations. |
| Approval | Use native human approval mechanisms where the harness exposes them. Record the outcome when observable. |
| Protection | Protect sensitive reads, file modifications, and workspace boundaries. Restrict commands and tools. Apply native sandbox restrictions and least privilege. |
| Loop limits | Detect repeated tool calls and excessive execution loops. Apply configured limits on supported paths and record the reason. |
| Observability | Collect redacted session and execution telemetry. Display real plugin events and distinguish connection, protection, and execution states. |
| Incidents | Generate incidents from evidence, recommend safe resolutions, and track structured verification. Close an incident only after verification passes. |
| Data security | Allowlist and redact telemetry locally. Use scoped plugin authentication, dashboard access control, and TLS for remote communications. Require explicit approval for sensitive configuration changes. |

## MVP boundary

Start with a single verified local harness and a small, explicit tool-coverage matrix. Demonstrate policy decisions, telemetry, and one incident end to end. Coding tasks stay in the original agent. Architecture choices and thresholds remain open in [Decisions](DECISIONS.md).

## Agent Lab

An authorized operator can prepare a task in the dashboard, review and start it locally, then inspect real session, policy and incident evidence. Task preparation and session end are separate from execution and objective verification.
