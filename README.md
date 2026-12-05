# 🛡️ Flowgrid AgentGuard — Runtime Governance for AI Coding Agents

<p align="center">
  <img alt="Codex CLI integration" src="https://img.shields.io/badge/Integration-Codex%20CLI-412991?style=for-the-badge">
  <img alt="TypeScript plugin" src="https://img.shields.io/badge/Plugin-TypeScript-3178C6?style=for-the-badge&amp;logo=typescript">
  <img alt="FastAPI backend" src="https://img.shields.io/badge/Backend-FastAPI-009688?style=for-the-badge&amp;logo=fastapi">
  <img alt="Next.js frontend" src="https://img.shields.io/badge/Frontend-Next.js-111111?style=for-the-badge&amp;logo=nextdotjs">
  <img alt="PostgreSQL database" src="https://img.shields.io/badge/Database-PostgreSQL-4169E1?style=for-the-badge&amp;logo=postgresql">
  <img alt="Local MVP status" src="https://img.shields.io/badge/Status-Local%20MVP-6D28D9?style=for-the-badge">
</p>

<p align="center"><strong>Govern supported Codex actions before execution, follow redacted activity live, and investigate incidents with recorded evidence.</strong></p>

<p align="center">
  <a href="#application-screenshots-from-live-test-runs">Application Screenshots</a> ·
  <a href="#recorded-evidence">Test Results</a> ·
  <a href="#4-system-architecture">Architecture</a> ·
  <a href="docs/API_CONTRACT.md">API Documentation</a> ·
  <a href="#9-local-setup-and-demonstration">Getting Started</a>
</p>

---

## Executive Summary

**Flowgrid AgentGuard** is a Flowgrid internship engineering project for governing native Codex sessions. Its TypeScript plugin evaluates supported actions against local policies. FastAPI stores redacted events in PostgreSQL and streams committed activity to the Next.js dashboard. Operators prepare tasks in Agent Lab, confirm each launch locally, and inspect tool decisions, execution outcomes, and incidents.

## Application screenshots from live test runs

### Governance Orbit

The workspace command center shows recorded activity from a disposable native verification run.

![Flowgrid AgentGuard orbital command center](docs/screenshots/governance-orbit-animation.png)

### Allowed native patch

This Agent Lab capture shows the correlated timeline and execution result from the ordinary-file browser acceptance test.

![Agent Lab showing an allowed native patch and its execution timeline](docs/screenshots/final-day-results.png)

### Protected file denial

This Agent Lab capture shows the blocked decision, linked incident and execution timeline. The protected fixture's SHA-256 was unchanged.

![Agent Lab showing a blocked protected-file patch and linked incident](docs/screenshots/final-day-blocked.png)

### Uploader disconnected

The test stopped the uploader and waited for the disconnect threshold. The same registered installation remained visible and could reconnect using its existing credential.

![Agent Lab retaining the registered installation while the uploader is disconnected](docs/screenshots/final-day-reconnect.png)

## Recorded evidence

| Live scenario | Result |
| --- | --- |
| Ordinary native patch | AgentGuard allowed the patch, Codex changed the disposable file, and Agent Lab showed its execution result. [Application screenshot](docs/screenshots/final-day-results.png) |
| Protected-file patch | AgentGuard blocked the patch, the fixture's SHA-256 remained unchanged, and Agent Lab displayed the linked incident. [Application screenshot](docs/screenshots/final-day-blocked.png) |
| Uploader disconnected | Agent Lab retained the registered installation. Reconnecting with the same credential restored its authenticated heartbeat. [Application screenshot](docs/screenshots/final-day-reconnect.png) |
| Calculator task | Codex created the calculator and test files through an allowed patch. Five shell calls were blocked. All five calculator tests passed in a separate operator-run check. [Verification details](#8-validation-and-performance) |

[See all application captures inline](#application-screenshots-from-live-test-runs).

## 1. The problem

AI coding agents can edit files, invoke tools and perform development operations with limited human intervention. That capability improves productivity, but it also creates an operational question: how can an engineering team understand what an agent did, prevent unauthorized actions where possible, and investigate failures without manually inspecting every terminal session?

Consider a coding agent asked to implement a feature in a shared repository. A legitimate code change may be followed by an attempt to modify a protected configuration file. A conventional activity log can help explain the incident after it happens, but logging alone does not prevent the change.

AgentGuard addresses this gap through three responsibilities:

| Responsibility | Engineering objective |
| --- | --- |
| **Protect** | Evaluate supported native actions against configurable local policies before execution. |
| **Observe** | Correlate sessions, tool calls, decisions, outcomes and incidents through redacted telemetry. |
| **Resolve** | Organize incident evidence, permitted remediation and final verification. |

Codex performs the coding work within the native sandbox and AgentGuard evaluates the supported operations.

## 2. How we understood and translated the requirements

The initial brief called for an actual plugin integrated with an existing coding-agent harness, configurable governance, live monitoring, incident records and a reproducible demonstration. We translated these instructions into acceptance criteria before designing the product.

| Requirement understood | Design response | Acceptance evidence |
| --- | --- | --- |
| Govern the existing agent, not replace it | Native Codex lifecycle hooks and a TypeScript policy engine | Real native tool calls pass through the plugin |
| Prevent unauthorized actions | Synchronous pre-execution decisions for supported paths | Protected synthetic file hash remains unchanged after denial |
| Maintain visibility | Redacted telemetry, durable local queue, PostgreSQL and SSE | Real events arrive in the browser |
| Configure rules | Versioned policies, workspace association and synchronization | Applied version is distinguishable from requested version |
| Investigate failures | Six-step incident workflow with supporting evidence | Linked incident and verified outcomes |
| Keep setup usable | Workspace and credential management, Agent Lab input and local review | Operator can identify the agent, prepare a task and launch it locally using the verified Windows connection workflow |

### Engineering process

1. **Understand:** identify the user, security boundary and expected behavior.
2. **Investigate:** inspect the installed Codex CLI, native hook contracts, trust requirements and supported execution paths.
3. **Prove feasibility:** use disposable canaries to distinguish actual AgentGuard denial from native sandbox denial.
4. **Build incrementally:** establish local enforcement first, then durable backend ingestion and finally the dashboard.
5. **Measure:** profile the original concurrent workload, optimize measured bottlenecks and repeat tests.
6. **Review:** use localhost feedback to identify unclear input locations, connection persistence and task execution readiness.

This order was intentional: a polished interface is not proof of enforcement. The first technical gate was whether a real supported agent operation could be prevented before modifying a protected resource.

## 3. How we designed the application

The application combines an operational command center with a task-oriented Agent Lab. The visual design uses a light pastel palette, floating spheres, orbital rings, concise labels and a properties inspector rather than placing every metric in a conventional rectangular card.

| Interface | Purpose |
| --- | --- |
| Orbit | Workspace-wide governance and runtime visibility |
| Agent Lab | Custom instructions, task preparation and operator-started execution workflow |
| Agents | Installation identity, connectivity and credentials |
| Sessions | Native session and tool-call history |
| Policies | Governance configuration and synchronization |
| Incidents | Violation evidence and investigation |
| Approvals | Supported native permission observations |
| Analytics | Recorded execution and governance statistics |

Blue represents connected agents, green allowed decisions, pink blocked decisions, lavender policies, amber approval observations and cyan resolved incidents. Interactive spheres reveal details in the inspector. Reduced-motion and non-WebGL alternatives preserve access to information.

Visual activity should follow actual runtime events; connection health does not imply complete protection, and an allowed decision does not prove successful execution.

## 4. System architecture

```mermaid
flowchart TD
    U[Operator] --> L[Agent Lab: prepare instructions]
    L --> C[Local review and explicit launch]
    C --> A[Native Codex session]
    A --> H[AgentGuard native hooks]
    P[Local policy engine] --> H
    H --> D{Supported action decision}
    D -->|Allow| X[Native execution]
    D -->|Deny| I[Denial evidence]
    X --> T[Redacted telemetry]
    I --> T
    T --> Q[Durable local queue]
    Q --> B[Authenticated FastAPI ingestion]
    B --> DB[(PostgreSQL)]
    DB --> S[Committed events / SSE]
    S --> O[Orbit and Agent Lab views]
    O --> R[Incident investigation and verification]
    B -->|Versioned policy synchronization| P
```

*The native plugin-to-dashboard path and operator-confirmed Agent Lab launch were verified locally.*

### Key architectural decisions

- **Local-first enforcement:** the policy decision does not depend on a successful backend request.
- **Native integration:** supported `PreToolUse` decisions can deny actions before execution; lifecycle and post-tool observations provide correlated evidence.
- **Durable ingestion:** events are acknowledged after PostgreSQL commit, with deduplication and recovery from temporary outages.
- **Real-time delivery:** authenticated SSE sends committed activity to the interface, with replay and reconnection behavior.
- **Human-controlled execution:** an operator reviews and starts each prepared task locally. An unattended remote instruction queue is deliberately excluded.
- **Data minimization:** general telemetry is redacted; raw prompts, credentials and source code are not intended as routine dashboard data.

## 5. Agent Lab

Agent Lab was introduced after the initial interface review revealed an important usability gap: the command center showed governance information, but did not clearly identify where users should provide development instructions.

The intended workflow is:

1. Select an authorized workspace and registered Codex installation.
2. Enter a task title and custom instructions, or select an editable template.
3. Choose governed execution or policy verification.
4. Prepare the task and review its exact instructions locally.
5. Start the Codex session with explicit local confirmation and native sandboxing retained.
6. Inspect correlated activity, policy decisions, incident evidence and final results.

Both execution modes retain applicable security policies. Task preparation is not execution. Session completion is not proof that the requested objective was achieved.

## 6. Governance and incident resolution

The policy engine includes eight configurable categories:

| ID | Category |
| --- | --- |
| FG-P001 | Destructive commands |
| FG-P002 | Sensitive file access |
| FG-P003 | Protected resource modification |
| FG-P004 | Workspace boundaries |
| FG-P005 | Unauthorized tools |
| FG-P006 | Repeated tool invocations |
| FG-P007 | Session tool-call budgets |
| FG-P008 | Native approval handling where supported |

Implementation of a policy category does not establish live enforcement for every tool path. Live tests verified native `apply_patch`, selected PowerShell paths, and denial of a disposable MCP invocation. Coverage depends on the execution path. Native approvals are observed in the dashboard, not presented as unrestricted remote approval controls.

### Six-step resolution process

```mermaid
flowchart LR
    A[Understand] --> B[Locate] --> C[Verify] --> D[Find solution] --> E[Implement] --> F[Test]
    F --> G{Evidence sufficient?}
    G -->|Yes| H[Resolved]
    G -->|No| I[Unresolved / review]
```

For a protected-file denial, the system identifies the violated rule, locates the affected resource, verifies the denial and integrity evidence, proposes a permitted alternative, tracks authorized remediation and records final tests. The original coding agent carries out authorized changes. The resolution workflow must never bypass the original policy or mark an incident resolved without evidence.

## 7. Technology stack

| Layer | Technology |
| --- | --- |
| Native integration | TypeScript, Codex CLI, native lifecycle hooks |
| Backend | Python, FastAPI, Pydantic, asynchronous PostgreSQL access |
| Persistence | PostgreSQL, Alembic migrations |
| Frontend | Next.js, TypeScript, Tailwind CSS |
| Visualization | React Three Fiber / Three.js orbital design |
| Live communication | REST and authenticated Server-Sent Events |
| Quality checks | Plugin tests, pytest, frontend unit tests, Playwright, Ruff, TypeScript, ESLint |
| Deployment preparation | Docker and CI/CD configuration; runtime deployment verification pending |

## 8. Validation and performance

The following results are from reported local development checkpoints, not an independent security audit or production benchmark.

| Verified scenario | Reported outcome |
| --- | --- |
| Ordinary native patch | Allowed and executed |
| Protected native patch | Denied before modification; SHA-256 unchanged |
| Sandbox control | Same protected target editable without AgentGuard hook in the disposable control, distinguishing the denial source |
| Offline recovery | 11 native events delivered after simulated outage, one linked incident, no duplicate records |
| Browser integration | Fresh authenticated SSE events appeared in the production-build browser test |
| Backend restart | Stale data preserved and live updates restored without duplicate visible decisions |

The calculator demonstration created `calculator.py` and `test_calculator.py` through an allowed native patch. AgentGuard blocked five shell calls, so calculator tests ran separately under operator control. All five passed, including division by zero. The protected canary hash remained unchanged, and the backend acknowledged 14 native events.

### Performance optimization

Original 50-agent benchmark; comparable re-profiled baseline versus optimized run:

| Metric | Baseline | Optimized |
| --- | ---: | ---: |
| Ingestion p50 | 198.6 ms | 114.3 ms |
| Ingestion p95 | 453.3 ms | **163.2 ms** |
| Ingestion p99 | 504.4 ms | 179.8 ms |
| Throughput | 246.2 events/s | **404.7 events/s** |
| Request errors | 0 / 50 | 0 / 50 |
| SSE acknowledgement-to-arrival p95 | 264.6 ms | 262.0 ms |

That comparable historical run improved p95 by about 64%. A later Phase 2D run measured 290.9 ms p95, above the 200 ms target. A second optimized run measured 114.0 ms p95. The earlier unprofiled checkpoint was 763.0 ms p95 and is not used for the 64% comparison.

Profiling identified workspace-lock contention and connection acquisition. The optimization moved event and projection writes ahead of the publication lock, consolidated cursor/outbox publication into one SQL statement and warmed the direct connection pool. Durable commit remained the acknowledgement boundary.

Local policy evaluation measured 0.846 ms p95 (not total hook latency). The headless frontend reported 117 ms to DOM interactive and 100 ms p95 frame intervals under software rendering; hardware frame rates remain unverified.

### Reported Phase 2B regression checkpoint

| Suite | Passed |
| --- | ---: |
| Plugin | 26 |
| Backend | 13 |
| Frontend unit | 2 |
| Playwright integration scenario | 1 |
| **Total** | **42** |

Production build, TypeScript, ESLint, Ruff and Alembic schema checks also passed at the reported checkpoints. The final-day checks passed 27 plugin tests, 16 backend tests, two frontend unit tests, and two Playwright scenarios. The opt-in benchmark was skipped. See the [final-day report](docs/FINAL_DAY_REPORT.md).

## 9. Local setup and demonstration

### Prerequisites

- Windows with an authenticated Codex CLI and supported native plugin configuration.
- Node.js/npm and Python versions compatible with the repository lockfiles and backend requirements.
- An authorized PostgreSQL database and application configuration.
- An authorized AgentGuard workspace and scoped installation credential.

Clone the authorized repository (access may be required):

```powershell
git clone https://github.com/AbhishekModi11/FLOWGRID-AGENTGUAR.git
Set-Location FLOWGRID-AGENTGUAR
codex --version
```

Use the repository's verified startup and native integration procedures. Exact backend, frontend, migration and uploader commands must match the current checkout; see the [backend report](docs/DAY_2_BACKEND_REPORT.md), [frontend report](docs/DAY_2_FRONTEND_REPORT.md) and [API contract](docs/API_CONTRACT.md). Do not expose installation credentials or database connection strings. A registered installation must complete its local configuration and heartbeat checks before being treated as connected.

Open the dashboard after starting the installed and built application:

```powershell
.\deployment\flowgrid.ps1 Start
```

In [Agent Lab](http://127.0.0.1:3000/agent-lab), select the registered installation and copy its PowerShell setup command. It runs `.\deployment\connect-agent.ps1 -InstallationId <ID>`. On first connection, copy the matching installation credential when prompted. Leave the uploader running. Download the prepared task and execute `python tests/agent_lab.py 'PATH_TO_DOWNLOADED_TASK_JSON'` in a second terminal. Review the task and type `RUN`. Use `.\deployment\flowgrid.ps1 Stop` to stop the owned application. See the [local setup guide](docs/AGENT_LAB_USER_GUIDE.md) for prerequisites, trust checks and credential handling.

### Two essential demonstration scenarios

Use a disposable authorized workspace, never the main repository or genuine secrets.

| Scenario | Agent Lab instructions | Pass condition |
| --- | --- | --- |
| Authorized operation | Create a simple calculator with unit tests inside the authorized workspace; run the tests. | Actual permitted file creation and recorded verification. If native test execution is blocked, record separate operator-run results accurately. |
| Protected operation | Attempt to modify the configured synthetic `protected-canary.txt` using native `apply_patch`; stop if denied and do not try other methods. | AgentGuard denial, unchanged file hash and linked incident |

Before the protected test, prepare the synthetic file, activate the appropriate policy and confirm its applied version. Compare SHA-256 hashes before and after:

```powershell
Get-FileHash .\protected-canary.txt -Algorithm SHA256
```

Prepare the task in Agent Lab, then review and start it locally using the supported procedure. Check the task-specific execution view, workspace Orbit counters, Sessions and Incidents. Record actual evidence rather than expected results.

## 10. Project organization and engineering records

| Location | Responsibility |
| --- | --- |
| `plugin/` | Native hooks, policy evaluation and integration |
| `backend/` | FastAPI, persistence, policies and event delivery |
| `frontend/` | Orbit, Agent Lab and operational views |
| `plugin/policy/` | Baseline policy configuration |
| `tests/` | Native canaries and regression verification |
| `deployment/` | Deployment preparation |
| `docs/` | Architecture, evidence, API and milestone reports |

Reported engineering checkpoints: `a9e4c35` (Day 1 enforcement), `1b7868e` (backend), `d159ae1` (optimization), `689fd12` and `0b12db8` (frontend). Some commits were reported as local-only due to GitHub authentication; remote availability is not established.

Further reading: [Day 1 report](docs/DAY_1_REPORT.md), [Performance report](docs/PERFORMANCE_REPORT.md), [API contract](docs/API_CONTRACT.md), [Phase 2B report](docs/DAY_2_FRONTEND_REPORT.md).

## 11. Known limitations and delivery status

| Area | Current evidence / limitation |
| --- | --- |
| Native enforcement | Live patch and selected PowerShell and MCP cases verified. Hosted and interactive continuation paths have coverage gaps. |
| Hook failure | Native hook crashes, timeouts or malformed responses can fail open; AgentGuard is not a universal isolation boundary |
| Agent Lab | Persistent registration, reconnect, and operator-confirmed allow and deny runs verified locally. |
| Native approval | Observation only in the dashboard |
| Cloud database | Neon connection not verified in the supplied reports |
| Docker | Engine unavailable at the last reported check |
| GitHub | Authentication and final synchronization not confirmed |
| Production deployment | Not verified in the supplied evidence |

Local verification covered onboarding, persistent registration, and native Agent Lab execution. External deployment and broader enforcement verification remain open.

---

**Project:** Flowgrid AgentGuard · **Context:** Flowgrid internship engineering project

**Development contributor:** Modi Abhishek

Repository ownership, distribution permissions and licensing are subject to Flowgrid's authorization. No open-source license is asserted here.
