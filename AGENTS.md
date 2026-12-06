# Flowgrid AgentGuard repository instructions

Work inside this repository. Read the [current status](docs/archive/PROGRESS.md), [phase gates](docs/DEVELOPMENT_PHASES.md), and [decision log](docs/DECISIONS.md) before starting work.

- Obtain approval for the relevant phase before implementing features. Day 2 Phase A authorizes backend and uploader work. Preserve the verified native plugin design and keep frontend work in its separately approved phase.
- Keep the three-day MVP focused on verified Codex paths. Record blockers as soon as they are discovered. Record implementation and test progress only when supported by evidence.
- Keep global Codex configuration, unrelated projects, and unrelated credentials outside the task. Obtain explicit approval for sensitive configuration changes. Commit verified milestones only, and push only to an existing authorized remote.
- Enforce policy locally before supported actions run. Retain native sandbox restrictions and least privilege. Keep the incident workflow subordinate to policy.
- Maintain reproducible security and functional tests. Use disposable fixtures, synthetic secret canaries, and evidence of side effects or their absence.
- Send only allowlisted, locally redacted telemetry. Keep production metrics tied to real plugin events.
- Preserve the [approved orbital design](docs/DASHBOARD_DESIGN.md). Record architectural proposals and unresolved questions in the decision log.
