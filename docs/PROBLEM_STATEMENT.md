# Problem statement

AI coding agents can run commands, modify files, and call connected tools. Teams need to limit unauthorized actions before side effects occur and see which actions ran, which were blocked, and why.

AgentGuard adds a policy and observability layer to an existing coding agent. It applies deterministic local controls on supported paths, captures redacted evidence, and makes that evidence available to operators investigating or resolving incidents. Coding and implementation remain with the original agent.

The MVP must demonstrate an allowed action, a denied action with evidence that execution did not occur, and corresponding real dashboard activity. Coverage claims must identify the harness version, tested tool paths, and known gaps.
