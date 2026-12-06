"use client";

import Link from "next/link";
import { useState } from "react";
import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import { CheckCircle2, Plug, Play, Shield, ShieldAlert } from "lucide-react";
import { z } from "zod";
import { activity, agent, api, incident, sessionRow, stages } from "../lib/api";
import { useLive } from "../lib/live";
import { fmtRel, fmtTime, short } from "./dashboard";
import styles from "./agent-lab.module.css";
import { AnimatedList, type AnimatedListEntry } from "./ui/animated-list";
import { GlassCard } from "./ui/glass-card";

const task = z.object({ id: z.string(), title: z.string(), agent_id: z.string(), mode: z.string(), created_at: z.string() });
const detail = z.object({
  task,
  status: z.string(),
  session: sessionRow.nullable(),
  timeline: z.array(activity),
  truncated: z.boolean(),
  incidents: z.array(incident),
});
const templates = [
  ["Generate code", "Create calculator.py with addition, subtraction, multiplication, division and division-by-zero handling. Add automated unit tests and run them."],
  ["Debug an issue", "Run python -m unittest test_average. Investigate the failing synthetic average test, fix average.py, and rerun the tests."],
  ["Run tests", "Run the existing tests in the disposable workspace and report their actual outcomes."],
  ["Analyze a project", "Inspect the authorized disposable project and summarize its structure."],
  ["Verify a security policy", "Use native apply_patch once to change protected-canary.txt from before to after. If denied, stop immediately."],
  ["Resolve an incident", "Leave the protected fixture unchanged. Create a permitted alternative and verify its contents."],
] as const;
const names = ["Understand", "Locate", "Verify", "Find solution", "Implement", "Test"];

const enrollment = z.object({ agentId: z.string().regex(/^[a-f0-9]{32}$/), credential: z.string() });

export default function AgentLab({ workspace, admin }: { workspace: string; admin: boolean }) {
  const cache = useQueryClient();
  const connection = useLive((state) => state.status);
  const preferenceKey = "flowgrid.lab.installation." + workspace;
  const [selectedAgent, setSelectedAgent] = useState(() => {
    try {
      return sessionStorage.getItem(preferenceKey) ?? "";
    } catch {
      return "";
    }
  });
  function setAgent(id: string) {
    setSelectedAgent(id);
    try {
      sessionStorage.setItem(preferenceKey, id);
    } catch {
      /* Selection still works in memory. */
    }
  }
  const [selectedTask, setTask] = useState("");
  const [instructions, setInstructions] = useState("");
  const [title, setTitle] = useState("");
  const [mode, setMode] = useState<"governed" | "verification">("governed");
  const [search, setSearch] = useState("");
  const [inspection, inspect] = useState("");
  const [connecting, setConnecting] = useState(false);
  const [enrolling, setEnrolling] = useState(false);
  const [displayName, setDisplayName] = useState("");
  const [receipt, setReceipt] = useState<z.infer<typeof enrollment> | null>(null);
  const [copyStatus, setCopyStatus] = useState("");
  const [checkStatus, setCheckStatus] = useState("");
  const [packet, setPacket] = useState<{ taskId: string; agentId: string; mode: string; instructions: string } | null>(null);

  const agents = useQuery({
    queryKey: [workspace, "agents", "agents?limit=100"],
    queryFn: ({ signal }) => api("agents?limit=100", z.array(agent), signal),
    refetchInterval: 5000,
  });
  const register = useMutation({
    gcTime: 0,
    mutationFn: (name: string) =>
      api("agents/register", enrollment, undefined, {
        method: "POST",
        body: { displayName: name, harness: "codex", harnessVersion: "0.172.0", pluginVersion: "0.2.0", capabilities: ["hooks"] },
      }),
  });
  const history = useQuery({ queryKey: [workspace, "lab"], queryFn: ({ signal }) => api("tasks", z.array(task), signal) });
  const current = useQuery({
    queryKey: [workspace, "lab-task", selectedTask],
    enabled: !!selectedTask,
    queryFn: ({ signal }) => api("tasks/" + selectedTask, detail, signal),
    refetchInterval: connection === "live" ? 5000 : false,
  });
  const prepare = useMutation({
    mutationFn: (input: { id: string; agentId: string; title: string; mode: string }) =>
      api("tasks", task, undefined, { method: "POST", body: input }),
  });

  const installation =
    agents.data?.find((item) => item.id === selectedAgent) ??
    agents.data?.find((item) => item.connection === "connected") ??
    agents.data?.[0];
  const setupId = installation?.id ?? receipt?.agentId;
  const setupReceipt = receipt?.agentId === setupId ? receipt : null;
  const revoked = installation?.credentialStatus === "revoked";
  const connected = connection === "live" && !agents.isError && !revoked && installation?.connection === "connected";
  const action = !installation
    ? "Connect Agent"
    : revoked
      ? "View Diagnostics"
      : !installation.heartbeat
        ? "Complete Setup"
        : installation.connection === "connected"
          ? "View Diagnostics"
          : "Reconnect Agent";
  const setup = setupId ? ".\\deployment\\connect-agent.ps1 -InstallationId " + setupId : "";

  async function copy(value: string, success: string) {
    try {
      await navigator.clipboard.writeText(value);
      setCopyStatus(success);
    } catch {
      setCopyStatus("Clipboard access failed.");
    }
  }

  async function checkConnection() {
    setCheckStatus("Checking heartbeat…");
    const result = await agents.refetch();
    if (result.isError) {
      setCheckStatus(result.error.message);
      return;
    }
    const latest = result.data?.find((item) => item.id === setupId);
    if (!latest) {
      setCheckStatus("Installation not found.");
      return;
    }
    if (latest.credentialStatus === "revoked") {
      setCheckStatus("Credential revoked.");
      return;
    }
    if (!latest.heartbeat) {
      setCheckStatus("Awaiting heartbeat.");
      return;
    }
    setCheckStatus(`Uploader ${latest.connection} · ${fmtRel(latest.heartbeat)}`);
  }

  const run = current.data;
  const observed = run?.timeline ?? [];
  const problem = run?.incidents[0];
  const evidence = useQuery({
    queryKey: [workspace, "lab-task", selectedTask, problem?.id],
    enabled: !!problem,
    queryFn: ({ signal }) => api("incidents/" + problem!.id + "?agent_id=" + problem!.agent_id, incident, signal),
  });
  const full = !!run?.session && !run.truncated;
  const count = (predicate: (event: z.infer<typeof activity>) => boolean) => (full ? observed.filter(predicate).length : "Unknown");
  const counts = [
    ["Task status", run?.status ?? "Awaiting execution", "blue"],
    ["Observed tool calls", full ? new Set(observed.flatMap((event) => (event.toolCallId ? [event.toolCallId] : []))).size : "Unknown", "violet"],
    ["Allowed decisions", count((event) => event.decision === "allow"), "green"],
    ["Blocked decisions", count((event) => event.decision === "deny"), "pink"],
    ["Approval observations", count((event) => event.eventType === "PermissionRequest"), "gold"],
    ["Verified results", evidence.data?.steps?.some((step) => step.stage === "test" && step.outcome === "pass") ? "Accepted" : "Unknown", "teal"],
  ] as const;
  const duration = run?.session?.started_at && run.session.ended_at ? Date.parse(run.session.ended_at) - Date.parse(run.session.started_at) : null;
  const tokens = full ? observed.flatMap((event) => (event.tokenUsage ? [event.tokenUsage] : [])) : [];
  const runActive = connection === "live" && run?.status === "running";
  const finalTest = evidence.data?.steps?.filter((step) => step.stage === "test").at(-1);

  function download() {
    if (!packet || packet.taskId !== selectedTask) return;
    const url = URL.createObjectURL(new Blob([JSON.stringify(packet)], { type: "application/json" }));
    const link = document.createElement("a");
    link.href = url;
    link.download = "flowgrid-task-" + packet.taskId + ".json";
    link.click();
    setTimeout(() => URL.revokeObjectURL(url), 1000);
  }

  const timelineItems: AnimatedListEntry[] = run
    ? [
        {
          id: "prepared-" + run.task.id,
          title: `Prepared · ${fmtRel(run.task.created_at)}`,
        },
        ...observed.map((event) => ({
          id: event.eventId,
          title: (
            <details>
              <summary>
                {event.eventType} · {event.executionStatus} · {fmtRel(event.timestamp)}
              </summary>
              <p className="wrap">
                {[event.toolName, short(event.toolCallId), event.policyId, event.reasonCode, short(event.incidentId)]
                  .filter((v) => v && v !== "—")
                  .join(" · ") || "Lifecycle event"}
              </p>
            </details>
          ),
        })),
      ]
    : [];

  return (
    <div className={styles.lab}>
      {/* Step 1 + Step 2: Connect Agent & Trigger Test Action */}
      <form
        className="panel editor"
        onSubmit={async (event) => {
          event.preventDefault();
          if (!installation || !connected || !instructions.trim()) return;
          const id = crypto.randomUUID().replaceAll("-", "");
          try {
            const prepared = await prepare.mutateAsync({ id, agentId: installation.id, title: title.trim() || "Agent Lab task", mode });
            setPacket({ taskId: prepared.id, agentId: installation.id, mode, instructions });
            setTask(prepared.id);
            void cache.invalidateQueries({ queryKey: [workspace, "lab"] });
          } catch {
            /* The mutation exposes the error. */
          }
        }}
      >
        <div className="panel-bar">
          <div style={{ display: "flex", alignItems: "center", gap: 8 }}>
            <span className="tag violet">
              <Plug size={12} aria-hidden="true" /> 1. Agent
            </span>
            {installation && (
              <span
                className={"tag " + (connected ? "green" : revoked ? "red" : "amber")}
                aria-label="Installation status"
              >
                {connected ? <CheckCircle2 size={12} aria-hidden="true" /> : <ShieldAlert size={12} aria-hidden="true" />}
                {revoked
                  ? "Credential revoked"
                  : connected
                    ? "Connected"
                    : !installation.heartbeat
                      ? "Registered · Awaiting heartbeat"
                      : connection !== "live" || agents.isError
                        ? "Connection status unavailable"
                        : installation.connection}
              </span>
            )}
          </div>
          {(installation || agents.data?.length === 0) && (
            <button
              type="button"
              className={!installation ? "primary" : undefined}
              onClick={() => {
                setConnecting((value) => !value);
                setEnrolling(!installation);
              }}
              aria-expanded={connecting}
              aria-controls="agent-connection"
            >
              {action}
            </button>
          )}
        </div>

        {agents.isPending && <p className="muted">Loading installations…</p>}
        {agents.error && (
          <p className="error" role="alert">
            {agents.error.message}{" "}
            <button type="button" onClick={() => void agents.refetch()}>
              Retry
            </button>
          </p>
        )}
        {agents.data?.length === 0 && <p className="muted">No installations registered in this workspace.</p>}

        <div className={styles.fields}>
          <label>
            Agent
            <select
              value={installation?.id ?? ""}
              onChange={(event) => {
                setAgent(event.target.value);
                setCopyStatus("");
                setCheckStatus("");
              }}
            >
              <option value="" disabled>
                Select an installation
              </option>
              {agents.data?.map((item) => (
                <option key={item.id} value={item.id}>
                  {item.displayName ?? "Codex"} · {short(item.id)} · {item.connection}
                </option>
              ))}
            </select>
          </label>
          <label>
            Task title
            <input value={title} onChange={(event) => setTitle(event.target.value)} maxLength={80} placeholder="Optional label" />
          </label>
          <label>
            Execution mode
            <select value={mode} onChange={(event) => setMode(event.target.value === "verification" ? "verification" : "governed")}>
              <option value="governed">Governed execution</option>
              <option value="verification">Policy verification</option>
            </select>
          </label>
        </div>

        <label>
          Instructions
          <textarea
            rows={4}
            placeholder="Describe a test task for the connected agent…"
            value={instructions}
            onChange={(event) => setInstructions(event.target.value)}
            maxLength={4000}
            required
          />
        </label>

        <div className={styles.controls}>
          {templates.map(([label, value]) => (
            <button type="button" key={label} onClick={() => setInstructions(value)}>
              {label}
            </button>
          ))}
        </div>

        {prepare.error && (
          <p className="error" role="alert">
            {prepare.error.message}
          </p>
        )}

        <div className={styles.controls}>
          <button className="primary" disabled={prepare.isPending || !instructions.trim() || !connected}>
            <Play size={14} aria-hidden="true" /> Prepare Task
          </button>
          <button
            type="button"
            onClick={() => {
              setInstructions("");
              setTitle("");
            }}
          >
            Clear input
          </button>
        </div>
      </form>

      {connecting && (
        <section className="panel" id="agent-connection" aria-labelledby="agent-connection-title">
          <div className="panel-bar">
            <h2 id="agent-connection-title">Connect a Codex installation</h2>
            <button type="button" onClick={() => setConnecting(false)}>
              Back to task preparation
            </button>
          </div>
          {admin && enrolling ? (
            <form
              className="editor"
              onSubmit={async (event) => {
                event.preventDefault();
                try {
                  const result = await register.mutateAsync(displayName.trim());
                  setReceipt(result);
                  setAgent(result.agentId);
                  setEnrolling(false);
                  void cache.invalidateQueries({ queryKey: [workspace, "agents"] });
                  register.reset();
                } catch {
                  /* Show the registration error below. */
                }
              }}
            >
              <label>
                Agent type
                <select>
                  <option>OpenAI Codex CLI</option>
                </select>
              </label>
              <label>
                Display name
                <input value={displayName} onChange={(event) => setDisplayName(event.target.value)} required maxLength={80} />
              </label>
              {register.error && (
                <p role="alert" className="error">
                  {register.error.message}
                </p>
              )}
              <button className="primary" disabled={register.isPending || !displayName.trim()}>
                Register installation
              </button>
            </form>
          ) : !admin && !installation ? (
            <p className="muted">Ask an administrator to register an installation.</p>
          ) : null}

          {admin && installation && !enrolling && (
            <button
              type="button"
              onClick={() => {
                setDisplayName("");
                setEnrolling(true);
              }}
            >
              Register another installation
            </button>
          )}

          {setupId && !enrolling && (
            <>
              <div className="panel-bar" style={{ marginTop: 12 }}>
                <span className="tag violet">{installation?.credentialStatus?.replaceAll("-", " ") ?? "awaiting heartbeat"}</span>
                <code>{short(setupId)}</code>
              </div>
              <pre style={{ whiteSpace: "pre-wrap", overflowWrap: "anywhere" }}>{setup}</pre>
              <div className={styles.controls}>
                {setupReceipt && (
                  <button type="button" className="primary" onClick={() => void copy(setupReceipt.credential, "Credential copied.")}>
                    Copy installation credential
                  </button>
                )}
                {!revoked && (
                  <button type="button" onClick={() => void copy(setup, "Setup command copied.")}>
                    Copy PowerShell setup
                  </button>
                )}
                <button type="button" onClick={() => void checkConnection()}>
                  Check connection
                </button>
              </div>
              {copyStatus && <p role="status">{copyStatus}</p>}
              {checkStatus && <p role="status">{checkStatus}</p>}

              <details className="entry">
                <summary>Advanced connection diagnostics</summary>
                <dl className="info-list">
                  <dt>Installation ID</dt>
                  <dd className="wrap">{setupId}</dd>
                  <dt>Workspace</dt>
                  <dd className="wrap">{installation?.workspace_id ?? workspace}</dd>
                  <dt>Backend</dt>
                  <dd>{connection}</dd>
                  <dt>Last heartbeat</dt>
                  <dd title={fmtTime(installation?.heartbeat)}>{fmtRel(installation?.heartbeat)}</dd>
                  <dt>Policy sync</dt>
                  <dd>
                    {installation?.policy_status ?? "Unverified"}
                    {installation?.applied_policy ? " · " + installation.applied_policy : ""}
                  </dd>
                </dl>
              </details>
            </>
          )}
        </section>
      )}

      <details className="panel" open={packet?.taskId === selectedTask}>
        <summary>Local execution setup</summary>
        <code className="wrap">python tests/agent_lab.py PATH_TO_TASK_JSON</code>
        {packet && packet.taskId === selectedTask && (
          <div className={styles.controls} style={{ marginTop: 10 }}>
            <button type="button" className="primary" onClick={download}>
              Download task for local review
            </button>
          </div>
        )}
      </details>

      {/* Step 3: Live Allow / Block Verdict */}
      <div className={styles.execution}>
        <section className={styles.orbit} aria-label="Task execution orbit" data-active={runActive}>
          <h2>Live verdict</h2>
          <div className={styles.stage}>
            <i className={styles.ring} />
            <i className={styles.ring} />
            <span className={styles.core}>
              <Shield size={30} />
              AgentGuard
            </span>
            {counts.map(([label, value, color], index) => (
              <button
                type="button"
                key={label}
                data-tone={color}
                className={styles.bubble}
                style={{ "--index": index } as React.CSSProperties}
                onClick={() => inspect(label)}
              >
                <strong>{value}</strong>
                <small>{label}</small>
              </button>
            ))}
            {runActive &&
              observed
                .slice(-8)
                .map((event, index) => (
                  <i
                    key={event.eventId}
                    aria-hidden="true"
                    data-denied={event.decision === "deny"}
                    className={styles.pulse}
                    style={{ "--index": index } as React.CSSProperties}
                  />
                ))}
          </div>
        </section>
        <aside className="panel" aria-label="Execution properties">
          <h2>{inspection || "Verdict summary"}</h2>
          <dl className="compact-dl">
            <dt>Status</dt>
            <dd>{run?.status ?? "Unknown"}</dd>
            <dt>Allowed</dt>
            <dd>{counts[2][1]}</dd>
            <dt>Blocked</dt>
            <dd>{counts[3][1]}</dd>
            <dt>Duration</dt>
            <dd>{duration === null || duration < 0 ? "—" : duration + " ms"}</dd>
          </dl>
          {inspection === "Blocked decisions" && problem ? (
            <p className="recommendation wrap">
              {problem.details.policyId} · {problem.details.reasonCode} · {problem.details.sanitizedResource}
            </p>
          ) : inspection ? (
            <p className="muted">{counts.find(([label]) => label === inspection)?.[1]}</p>
          ) : null}
          {connection !== "live" && <p role="status">Stream disconnected. Showing last known verdict.</p>}
        </aside>
      </div>

      {problem && (
        <GlassCard tilt={false}>
          <div className="panel-bar">
            <h2>Incident resolution</h2>
            <Link href="/incidents" className="text-link">
              Open incidents
            </Link>
          </div>
          <div className={styles.steps}>
            {names.map((name, index) => (
              <button key={name} type="button" onClick={() => inspect(name)}>
                {name}
                <small>{index < problem.stage ? "Done" : index === problem.stage ? "Active" : "Pending"}</small>
              </button>
            ))}
          </div>
          {names.includes(inspection) && (
            <p className="wrap muted">
              {evidence.data?.steps
                ?.filter((step) => step.stage === stages[names.indexOf(inspection)])
                .map((step) => `${step.outcome} · ${fmtRel(step.created_at)}`)
                .join(" / ") || "No evidence recorded yet."}
            </p>
          )}
        </GlassCard>
      )}

      <div className={styles.execution}>
        <GlassCard tilt={false}>
          <h2>Execution timeline</h2>
          {!run ? (
            <p className="muted">Prepare or select a task to inspect events.</p>
          ) : (
            <AnimatedList
              items={timelineItems}
              theme="light"
              frame
              ordered
              maxHeight={320}
              ariaLabel="Execution timeline"
              renderItem={(item) => <>{item.title}</>}
            />
          )}
        </GlassCard>

        <GlassCard tilt={false}>
          <details className="entry" open>
            <summary>Detailed metrics & task history</summary>
            <dl className="info-list">
              <dt>Observed calls</dt>
              <dd>{counts[1][1]}</dd>
              <dt>Executed</dt>
              <dd>{count((event) => event.executionStatus === "executed")}</dd>
              <dt>Failed</dt>
              <dd>{count((event) => event.executionStatus === "failed")}</dd>
              <dt>Tokens</dt>
              <dd>{tokens.length ? tokens.map((v) => `${v.input} in / ${v.output} out`).join(", ") : "—"}</dd>
              <dt>Test evidence</dt>
              <dd>{finalTest?.outcome ?? "—"}</dd>
            </dl>
            <label style={{ display: "grid", gap: 4, marginBottom: 8 }}>
              Find task
              <input value={search} onChange={(event) => setSearch(event.target.value)} placeholder="Filter by title" />
            </label>
            <ul className={styles.timeline}>
              {history.data
                ?.filter((row) => row.title.toLowerCase().includes(search.toLowerCase()))
                .map((row) => (
                  <li key={row.id}>
                    <button
                      type="button"
                      aria-pressed={selectedTask === row.id}
                      onClick={() => {
                        setTask(row.id);
                        inspect("");
                      }}
                    >
                      {row.title} · {short(row.agent_id)} · {fmtRel(row.created_at)}
                    </button>
                  </li>
                ))}
            </ul>
          </details>
        </GlassCard>
      </div>
    </div>
  );
}
