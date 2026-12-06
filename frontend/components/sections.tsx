"use client";

import Link from "next/link";
import { useState } from "react";
import { useInfiniteQuery, useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import { AlertTriangle, Check, CheckCircle2, ChevronRight, Clock3, Filter, Plus, Search, ShieldAlert, X } from "lucide-react";
import { z } from "zod";
import {
  agent,
  api,
  approval,
  configuration,
  eventPage,
  incident,
  policy,
  rule,
  sessionRow,
  stages,
  tool,
  version,
  type Config,
  type Rule,
} from "../lib/api";
import { fmtRel, fmtTime, short } from "./dashboard";
import { GlassCard } from "./ui/glass-card";

const badge = (value?: string | null) => {
  const tone =
    value === "connected" || value === "allow" || value === "executed" || value === "resolved" || value === "applied" || value === "active"
      ? "green"
      : value === "deny" || value === "failed" || value === "high" || value === "disconnected" || value === "open" || value === "rejected"
        ? "red"
        : "violet";
  const Icon = tone === "green" ? CheckCircle2 : tone === "red" ? AlertTriangle : Clock3;
  return (
    <span className={"tag " + tone}>
      <Icon size={11} aria-hidden="true" />
      {value ?? "Unknown"}
    </span>
  );
};

function useData<T>(workspace: string, group: string, path: string, schema: z.ZodType<T>, enabled = true) {
  return useQuery({ queryKey: [workspace, group, path], enabled, queryFn: ({ signal }) => api(path, schema, signal) });
}

function Failure({ error }: { error: Error | null }) {
  return error ? (
    <p role="alert" className="error">
      {error.message}
    </p>
  ) : null;
}

function Empty({ loading, label, action }: { loading: boolean; label: string; action?: React.ReactNode }) {
  if (loading) return <div className="empty">Loading…</div>;
  return (
    <div className="empty-state">
      <span>{label}</span>
      {action}
    </div>
  );
}

function Detail({ title, close, children }: { title: string; close: () => void; children: React.ReactNode }) {
  return (
    <aside className="panel details film-edge" aria-label={title}>
      <div className="panel-title">
        <h2>{title}</h2>
        <button className="icon-button" onClick={close} aria-label="Close details">
          <X size={18} />
        </button>
      </div>
      {children}
    </aside>
  );
}

function Filters({
  search,
  setSearch,
  state,
  setState,
  options,
}: {
  search: string;
  setSearch: (v: string) => void;
  state: string;
  setState: (v: string) => void;
  options: string[];
}) {
  return (
    <div className="filters">
      <label className="search">
        <Search size={15} />
        <input aria-label="Search records" placeholder="Search" value={search} onChange={(e) => setSearch(e.target.value)} />
      </label>
      <label className="filter">
        <Filter size={14} />
        <select aria-label="Filter records" value={state} onChange={(e) => setState(e.target.value)}>
          <option value="">All</option>
          {options.map((option) => (
            <option key={option}>{option}</option>
          ))}
        </select>
      </label>
    </div>
  );
}

export function Agents({ workspace }: { workspace: string }) {
  const records = useData(workspace, "agents", "agents?limit=100", z.array(agent));
  const sessions = useData(workspace, "sessions", "sessions?limit=100", z.array(sessionRow));
  const [search, setSearch] = useState("");
  const [state, setState] = useState("");
  const [id, setId] = useState("");
  const info = useData(workspace, "agents", "agents/" + id, agent, !!id);
  const found = records.data?.filter(
    (row) =>
      (!state || row.connection === state) &&
      [row.displayName ?? "", row.id, row.harness, row.harnessVersion, row.pluginVersion].some((x) =>
        x.toLowerCase().includes(search.toLowerCase())
      )
  );
  return (
    <div className="detail-grid">
      <GlassCard tilt={false}>
        <div className="panel-bar">
          <h2>Registered agents</h2>
          <Link href="/agent-lab" className="primary action-cta">
            Connect Agent
          </Link>
        </div>
        <Filters {...{ search, setSearch, state, setState }} options={["connected", "degraded", "stale", "disconnected", "unknown"]} />
        <Failure error={records.error} />
        {found?.length ? (
          <div className="table-wrap">
            <table>
              <thead>
                <tr>
                  <th>Agent</th>
                  <th>Status</th>
                  <th>Policy</th>
                  <th>Heartbeat</th>
                  <th />
                </tr>
              </thead>
              <tbody>
                {found.map((row) => (
                  <tr key={row.id}>
                    <td>
                      <button className="link-button" onClick={() => setId(row.id)}>
                        {row.displayName ?? short(row.id)}
                      </button>
                    </td>
                    <td>{badge(row.connection)}</td>
                    <td>{badge(row.policy_status ?? "pending")}</td>
                    <td title={fmtTime(row.heartbeat)}>{fmtRel(row.heartbeat)}</td>
                    <td>
                      <button aria-label={"Inspect " + short(row.id)} className="icon-button" onClick={() => setId(row.id)}>
                        <ChevronRight size={16} />
                      </button>
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        ) : (
          <Empty
            loading={records.isPending}
            label={search || state ? "No matching agents." : "No agents connected."}
            action={
              search || state ? (
                <button
                  type="button"
                  onClick={() => {
                    setSearch("");
                    setState("");
                  }}
                >
                  Clear filters
                </button>
              ) : (
                <Link href="/agent-lab" className="primary action-cta">
                  Connect Agent
                </Link>
              )
            }
          />
        )}
      </GlassCard>
      {id && (
        <Detail title="Agent detail" close={() => setId("")}>
          <Failure error={info.error} />
          {info.data && (
            <>
              <dl className="info-list">
                <dt>Status</dt>
                <dd>{badge(info.data.connection)}</dd>
                <dt>Heartbeat</dt>
                <dd title={fmtTime(info.data.heartbeat)}>{fmtRel(info.data.heartbeat)}</dd>
                <dt>Applied policy</dt>
                <dd>{info.data.applied_policy ?? "None"}</dd>
                <dt>Active sessions</dt>
                <dd>{sessions.data?.filter((s) => s.agent_id === id && sessionState(s) === "active").length ?? "—"}</dd>
              </dl>
              <details className="entry">
                <summary>Inspect raw details</summary>
                <dl className="info-list">
                  <dt>Agent ID</dt>
                  <dd className="wrap">{info.data.id}</dd>
                  <dt>Workspace</dt>
                  <dd>{short(info.data.workspace_id)}</dd>
                  <dt>Harness</dt>
                  <dd>
                    {info.data.harness} {info.data.harnessVersion}
                  </dd>
                  <dt>Plugin</dt>
                  <dd>{info.data.pluginVersion}</dd>
                  <dt>Coverage</dt>
                  <dd>{info.data.verifiedReleaseCoverage.join(", ") || "Unknown"}</dd>
                  <dt>Backlog / Dropped</dt>
                  <dd>
                    {info.data.backlog ?? 0} / {info.data.dropped ?? 0}
                  </dd>
                </dl>
              </details>
            </>
          )}
        </Detail>
      )}
    </div>
  );
}

function sessionState(row: z.infer<typeof sessionRow>) {
  if (!row.started_at) return row.ended_at ? "ended" : "unknown";
  return row.ended_at && Date.parse(row.ended_at) >= Date.parse(row.started_at) ? "ended" : "active";
}

function useEvents(workspace: string, enabled: boolean) {
  return useInfiniteQuery({
    queryKey: [workspace, "events"],
    initialPageParam: 0,
    enabled,
    queryFn: ({ pageParam, signal }) => api("events?limit=100&after=" + pageParam, eventPage, signal),
    getNextPageParam: (last) => (last.items.length === 100 ? last.nextCursor : undefined),
  });
}

export function Sessions({ workspace }: { workspace: string }) {
  const data = useData(workspace, "sessions", "sessions?limit=100", z.array(sessionRow));
  const [search, setSearch] = useState("");
  const [state, setState] = useState("");
  const [selected, setSelected] = useState<z.infer<typeof sessionRow>>();
  const base = selected ? "sessions/" + selected.id : "sessions";
  const query = selected ? "?agent_id=" + selected.agent_id : "";
  const record = useData(workspace, "sessions", base + query, sessionRow, !!selected);
  const tools = useData(workspace, "sessions", base + "/tools" + query, z.array(tool), !!selected);
  const incidents = useData(workspace, "incidents", "incidents?limit=100", z.array(incident), !!selected);
  const events = useEvents(workspace, !!selected);
  const filter = data.data?.filter(
    (row) => (!state || sessionState(row) === state) && (row.id + row.agent_id).includes(search.toLowerCase())
  );
  const timeline = events.data?.pages
    .flatMap((p) => p.items)
    .filter((p) => p.agent_id === selected?.agent_id && p.session_id === selected?.id)
    .sort((a, b) => Date.parse(a.payload.timestamp) - Date.parse(b.payload.timestamp));
  return (
    <div className="detail-grid">
      <GlassCard tilt={false}>
        <div className="panel-bar">
          <h2>Execution history</h2>
          <Filters {...{ search, setSearch, state, setState }} options={["active", "ended", "unknown"]} />
        </div>
        <Failure error={data.error} />
        {filter?.length ? (
          <div className="table-wrap">
            <table>
              <thead>
                <tr>
                  <th>Session</th>
                  <th>Agent</th>
                  <th>State</th>
                  <th>Started</th>
                </tr>
              </thead>
              <tbody>
                {filter.map((row) => (
                  <tr key={row.agent_id + row.id}>
                    <td>
                      <button className="link-button" onClick={() => setSelected(row)}>
                        {short(row.id)}
                      </button>
                    </td>
                    <td>{short(row.agent_id)}</td>
                    <td>{badge(sessionState(row))}</td>
                    <td title={fmtTime(row.started_at)}>{fmtRel(row.started_at)}</td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        ) : (
          <Empty loading={data.isPending} label="No sessions recorded." />
        )}
      </GlassCard>
      {selected && (
        <Detail title="Session detail" close={() => setSelected(undefined)}>
          <Failure error={record.error || tools.error || events.error} />
          <p className="muted" title={`${fmtTime(record.data?.started_at)} · ${fmtTime(record.data?.ended_at)}`}>
            {fmtRel(record.data?.started_at)} · {sessionState(record.data ?? selected)}
          </p>
          <h3>Observed tools</h3>
          {tools.data?.length ? (
            tools.data.map((item) => (
              <details className="entry" key={item.id}>
                <summary>
                  {item.category ?? "Tool"} · {short(item.id)}
                </summary>
                <dl className="info-list">
                  <dt>Decision</dt>
                  <dd>{badge(item.decision)}</dd>
                  <dt>Execution</dt>
                  <dd>{badge(item.execution_status)}</dd>
                  <dt>Decided</dt>
                  <dd title={fmtTime(item.decision_at)}>{fmtRel(item.decision_at)}</dd>
                  <dt>Executed</dt>
                  <dd title={fmtTime(item.execution_at)}>{fmtRel(item.execution_at)}</dd>
                </dl>
              </details>
            ))
          ) : (
            <p className="muted">No tool records.</p>
          )}
          <details className="entry">
            <summary>Inspect raw event timeline</summary>
            <ol className="timeline">
              {timeline?.map(({ payload: p, id }) => (
                <li key={id}>
                  <div>
                    <strong>{p.eventType}</strong>
                    <small title={fmtTime(p.timestamp)}>{fmtRel(p.timestamp)}</small>
                  </div>
                  <span>
                    {p.executionStatus}
                    {p.durationMs !== null ? " · " + p.durationMs + " ms" : ""}
                    {p.tokenUsage ? " · " + (p.tokenUsage.input + p.tokenUsage.output) + " tokens" : ""}
                  </span>
                </li>
              ))}
            </ol>
            {events.hasNextPage && (
              <button onClick={() => void events.fetchNextPage()} disabled={events.isFetchingNextPage}>
                Load more
              </button>
            )}
          </details>
          {incidents.data?.some((i) => i.agent_id === selected.agent_id && i.session_id === selected.id) && (
            <>
              <h3>Linked incidents</h3>
              {incidents.data
                .filter((i) => i.agent_id === selected.agent_id && i.session_id === selected.id)
                .map((i) => (
                  <p key={i.id}>
                    {short(i.id)} · {i.details.reasonCode ?? "Policy block"}
                  </p>
                ))}
            </>
          )}
        </Detail>
      )}
    </div>
  );
}

const versionList = z.array(version);
const resultId = z.object({ policyId: z.string() });

export function Policies({ workspace, admin }: { workspace: string; admin: boolean }) {
  const list = useData(workspace, "policies", "policies?limit=100", z.array(policy));
  const agents = useData(workspace, "agents", "agents?limit=100", z.array(agent));
  const [id, setId] = useState("");
  const [creating, setCreating] = useState(false);
  const versions = useData(workspace, "policies", "policies/" + id + "/versions?limit=100", versionList, !!id);
  const selected = list.data?.find((p) => p.id === id);
  return (
    <div className="detail-grid">
      <GlassCard tilt={false}>
        <div className="panel-bar">
          <h2>Policy library</h2>
          <div style={{ display: "flex", gap: 8 }}>
            <button onClick={() => void agents.refetch()}>Refresh acknowledgments</button>
            {admin && (
              <button
                className="primary"
                onClick={() => {
                  setId("");
                  setCreating(true);
                }}
              >
                <Plus size={15} /> Create policy
              </button>
            )}
          </div>
        </div>
        <Failure error={list.error} />
        {list.data?.length ? (
          <div className="table-wrap">
            <table>
              <thead>
                <tr>
                  <th>Policy</th>
                  <th>Version</th>
                  <th>State</th>
                </tr>
              </thead>
              <tbody>
                {list.data.map((row) => (
                  <tr key={row.id}>
                    <td>
                      <button
                        className="link-button"
                        onClick={() => {
                          setCreating(false);
                          setId(row.id);
                        }}
                      >
                        {row.name}
                      </button>
                    </td>
                    <td>{row.current_version}</td>
                    <td>{badge(row.active ? "active" : "inactive")}</td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        ) : (
          <Empty loading={list.isPending} label="No policies configured." />
        )}
        <details className="entry" open={Boolean(agents.data?.some((a) => a.policy_status))}>
          <summary>Agent acknowledgments ({agents.data?.length ?? 0})</summary>
          {agents.data?.length ? (
            agents.data.map((row) => (
              <p className="mini-row" key={row.id}>
                <span>{row.displayName ?? short(row.id)}</span>
                <strong>{row.applied_policy ?? "—"}</strong>
                {badge(row.policy_status ?? "pending")}
              </p>
            ))
          ) : (
            <p className="muted">No agents registered.</p>
          )}
        </details>
      </GlassCard>
      {(selected || creating) && (
        <Detail
          title={creating ? "Create policy" : selected?.name ?? "Policy detail"}
          close={() => {
            setCreating(false);
            setId("");
          }}
        >
          <Failure error={versions.error} />
          {selected && (
            <>
              <p className="muted">Version {selected.current_version}</p>
              <h3>Version history</h3>
              {versions.data?.map((v) => (
                <details className="entry" key={v.id}>
                  <summary>
                    {v.id} · {fmtRel(v.created_at)}
                  </summary>
                  <p>
                    {v.configuration.rules.length} rules · {short(v.digest)}
                  </p>
                  {v.configuration.rules.map((r) => (
                    <p key={r.id}>
                      {r.name} · {r.decision} · p{r.priority}
                    </p>
                  ))}
                </details>
              ))}
            </>
          )}
          {admin && (creating || versions.isSuccess) && (
            <PolicyEditor
              key={id || "create"}
              workspace={workspace}
              id={id}
              initial={versions.data?.find((v) => v.id === selected?.current_version)?.configuration}
              name={selected?.name ?? ""}
              active={selected?.active ?? false}
              agentIds={agents.data?.map((a) => a.id) ?? []}
              close={() => {
                setId("");
                setCreating(false);
              }}
            />
          )}
        </Detail>
      )}
    </div>
  );
}

const emptyRule: Rule = {
  id: "",
  name: "",
  description: "",
  recommendation: "",
  kind: "tool",
  match: [],
  decision: "deny",
  severity: "medium",
  enabled: true,
  priority: 0,
};

function PolicyEditor({
  workspace,
  id,
  initial,
  name,
  active,
  agentIds,
  close,
}: {
  workspace: string;
  id: string;
  initial?: Config;
  name: string;
  active: boolean;
  agentIds: string[];
  close: () => void;
}) {
  const cache = useQueryClient();
  const [rules, setRules] = useState<Rule[]>(initial?.rules ?? [{ ...emptyRule }]);
  const [editConfig, setEditConfig] = useState(!id);
  const [message, setMessage] = useState("");
  const write = useMutation({
    mutationFn: (payload: unknown) => api(id ? "policies/" + id : "policies", resultId, undefined, { method: id ? "PATCH" : "POST", body: payload }),
    onSuccess: () => {
      void cache.invalidateQueries({ queryKey: [workspace, "policies"] });
      void cache.invalidateQueries({ queryKey: [workspace, "overview"] });
      close();
    },
  });
  const update = (index: number, patch: Partial<Rule>) => setRules((old) => old.map((r, i) => (i === index ? { ...r, ...patch } : r)));
  return (
    <form
      className="editor"
      onSubmit={(e) => {
        e.preventDefault();
        setMessage("");
        const form = new FormData(e.currentTarget);
        const target = form.get("target");
        const payload: Record<string, unknown> = { name: form.get("name"), active: form.get("active") === "on" };
        if (target) payload.target = target;
        if (editConfig) {
          const parsed = configuration.safeParse({
            version: form.get("version"),
            rules: rules.map((r) => ({ ...r, match: r.match.map((x) => x.trim()).filter(Boolean) })),
          });
          if (!parsed.success) {
            setMessage("Use a valid version and rule values.");
            return;
          }
          payload.configuration = parsed.data;
        }
        write.mutate(payload);
      }}
    >
      <label>
        Name
        <input name="name" defaultValue={name} required maxLength={80} />
      </label>
      <label>
        Assignment
        <select name="target">
          <option value="">{id ? "Keep existing" : "Unassigned"}</option>
          <option value="workspace">Workspace</option>
          {agentIds.map((a) => (
            <option value={a} key={a}>
              {short(a)}
            </option>
          ))}
        </select>
      </label>
      <label className="check">
        <input name="active" type="checkbox" defaultChecked={active} /> Enable distribution
      </label>
      {id && (
        <label className="check">
          <input type="checkbox" checked={editConfig} onChange={(e) => setEditConfig(e.target.checked)} /> Publish new version
        </label>
      )}
      {editConfig && (
        <>
          <label>
            New version
            <input name="version" required placeholder="1.0.0" />
          </label>
          {rules.map((r, i) => (
            <details open={!initial && i === 0} key={i} className="entry">
              <summary>{r.name || "Rule " + (i + 1)}</summary>
              <div className="rule-fields">
                {(["id", "name", "description", "recommendation"] as const).map((key) => (
                  <label key={key}>
                    {key}
                    <input required value={r[key]} onChange={(e) => update(i, { [key]: e.target.value })} />
                  </label>
                ))}
                <label>
                  Category
                  <select
                    value={r.kind}
                    onChange={(e) => {
                      const kind = e.target.value as Rule["kind"];
                      update(i, { kind, ...(kind !== "tool" ? { decision: "deny" } : {}) });
                    }}
                  >
                    {rule.shape.kind.options.map((k) => (
                      <option key={k}>{k}</option>
                    ))}
                  </select>
                </label>
                <label>
                  Decision
                  <select value={r.decision} onChange={(e) => update(i, { decision: e.target.value as Rule["decision"] })}>
                    <option>deny</option>
                    {r.kind === "tool" && <option>allow</option>}
                  </select>
                </label>
                <label>
                  Severity
                  <select value={r.severity} onChange={(e) => update(i, { severity: e.target.value as Rule["severity"] })}>
                    <option>low</option>
                    <option>medium</option>
                    <option>high</option>
                  </select>
                </label>
                <label>
                  Match patterns
                  <input value={r.match.join(",")} onChange={(e) => update(i, { match: e.target.value.split(",") })} />
                </label>
                <label>
                  Priority
                  <input type="number" required value={r.priority} onChange={(e) => update(i, { priority: Number(e.target.value) })} />
                </label>
                {(r.kind === "repeat" || r.kind === "budget") && (
                  <label>
                    Threshold
                    <input type="number" min={1} max={10000} required value={r.threshold ?? ""} onChange={(e) => update(i, { threshold: Number(e.target.value) })} />
                  </label>
                )}
                {r.kind === "repeat" && (
                  <label>
                    Window (ms)
                    <input type="number" required min={1} max={3600000} value={r.windowMs ?? ""} onChange={(e) => update(i, { windowMs: Number(e.target.value) })} />
                  </label>
                )}
                <label className="check">
                  <input type="checkbox" checked={r.enabled} onChange={(e) => update(i, { enabled: e.target.checked })} /> Rule enabled
                </label>
                <button type="button" onClick={() => setRules((old) => old.filter((_, index) => index !== i))} disabled={rules.length < 2}>
                  Remove rule
                </button>
              </div>
            </details>
          ))}
          <button type="button" onClick={() => setRules((old) => [...old, { ...emptyRule }])} disabled={rules.length >= 128}>
            Add rule
          </button>
        </>
      )}
      <label className="check">
        <input type="checkbox" required /> I confirm this policy change.
      </label>
      {message && (
        <p role="alert" className="error">
          {message}
        </p>
      )}
      <Failure error={write.error} />
      <button className="primary" disabled={write.isPending}>
        {write.isPending ? "Saving…" : "Save policy"}
      </button>
    </form>
  );
}

const names = ["Understand", "Locate", "Verify", "Find solution", "Implement", "Test and verify"];

export function Incidents({ workspace }: { workspace: string }) {
  const list = useData(workspace, "incidents", "incidents?limit=100", z.array(incident));
  const [search, setSearch] = useState("");
  const [state, setState] = useState("");
  const [current, setCurrent] = useState<z.infer<typeof incident>>();
  const details = useData(workspace, "incidents", "incidents/" + current?.id + "?agent_id=" + current?.agent_id, incident, !!current);
  const events = useEvents(workspace, !!current);
  const cache = useQueryClient();
  const step = useMutation({
    mutationFn: (payload: unknown) => api("incidents/" + current?.id + "/steps", z.object({ stage: z.number(), status: z.string() }), undefined, { method: "POST", body: payload }),
    onSuccess: () => {
      void cache.invalidateQueries({ queryKey: [workspace, "incidents"] });
      void cache.invalidateQueries({ queryKey: [workspace, "overview"] });
    },
  });
  const filtered = list.data?.filter(
    (i) => (!state || i.status === state) && [i.id, i.severity, i.details.reasonCode ?? "", i.session_id].some((v) => v.includes(search.toLowerCase()))
  );
  const value = details.data ?? current;
  const evidence = events.data?.pages.flatMap((p) => p.items).filter((p) => p.agent_id === value?.agent_id && p.session_id === value?.session_id);
  return (
    <div className="detail-grid">
      <GlassCard tilt={false}>
        <div className="panel-bar">
          <h2>Incident register</h2>
          <Filters {...{ search, setSearch, state, setState }} options={["open", "resolved", "escalated"]} />
        </div>
        <Failure error={list.error} />
        {filtered?.length ? (
          <div className="table-wrap">
            <table>
              <thead>
                <tr>
                  <th>Incident</th>
                  <th>Severity</th>
                  <th>State</th>
                  <th>When</th>
                </tr>
              </thead>
              <tbody>
                {filtered.map((i) => (
                  <tr key={i.agent_id + i.id}>
                    <td>
                      <button
                        className="link-button"
                        onClick={() => {
                          step.reset();
                          setCurrent(i);
                        }}
                      >
                        {i.details.reasonCode ?? "Policy block"} · {short(i.id)}
                      </button>
                    </td>
                    <td>{badge(i.severity)}</td>
                    <td>{badge(i.status)}</td>
                    <td title={fmtTime(i.created_at)}>{fmtRel(i.created_at)}</td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        ) : (
          <Empty loading={list.isPending} label="No incidents recorded." />
        )}
      </GlassCard>
      {value && (
        <Detail title="Incident investigation" close={() => setCurrent(undefined)}>
          <Failure error={details.error || events.error} />
          <div className="mini-row">
            <ShieldAlert size={18} />
            <strong>{value.details.reasonCode ?? "Policy block"}</strong>
            {badge(value.status)}
          </div>
          <p className="recommendation">{value.details.recommendation}</p>
          <details className="entry">
            <summary>Inspect raw details</summary>
            <dl className="info-list">
              <dt>Session</dt>
              <dd>{short(value.session_id)}</dd>
              <dt>Policy</dt>
              <dd>
                {value.details.policyId ?? "—"} · {value.details.policyVersion ?? "—"}
              </dd>
              <dt>Resource</dt>
              <dd>{value.details.sanitizedResource ?? "Unavailable"}</dd>
              <dt>Event ID</dt>
              <dd>
                <code className="wrap">{value.event_id}</code>
              </dd>
              <dt>Updated</dt>
              <dd title={fmtTime(value.updated_at)}>{fmtRel(value.updated_at)}</dd>
              <dt>Failures</dt>
              <dd>{value.failures}</dd>
            </dl>
          </details>
          <h3>Resolution workflow</h3>
          <ol className="workflow">
            {names.map((name, i) => {
              const records = value.steps?.filter((s) => s.stage === stages[i]);
              const stepState =
                i < value.stage
                  ? "completed"
                  : records?.some((s) => s.outcome === "fail")
                    ? "failed"
                    : i === value.stage && value.status === "open"
                      ? "active"
                      : "pending";
              return (
                <li key={name} className={stepState}>
                  <span>{stepState === "completed" ? <Check size={15} /> : i + 1}</span>
                  <div>
                    <strong>{name}</strong>
                    <small>{stepState}</small>
                    {records?.map((r) => (
                      <small key={r.id} title={fmtTime(r.created_at)}>
                        {r.outcome} · {fmtRel(r.created_at)} · {short(r.event_id)}
                      </small>
                    ))}
                  </div>
                </li>
              );
            })}
          </ol>
          <h3>Final verification</h3>
          <p className="muted">
            {value.steps?.some((s) => s.stage === "test" && s.outcome === "pass")
              ? "Test evidence accepted."
              : value.steps?.some((s) => s.stage === "test" && s.outcome === "fail")
                ? "A recorded test failed."
                : "No accepted test evidence."}
          </p>
          {value.status === "open" && value.stage < stages.length && (
            <form
              className="editor"
              key={value.id + value.stage}
              onSubmit={(e) => {
                e.preventDefault();
                const form = new FormData(e.currentTarget);
                step.mutate({
                  agentId: value.agent_id,
                  stage: stages[value.stage],
                  eventId: form.get("evidence"),
                  outcome: form.get("outcome"),
                });
              }}
            >
              <label>
                Attach session evidence
                <select name="evidence" required>
                  <option value="">Select event</option>
                  {evidence
                    ?.filter(({ id }) => !value.steps?.some((s) => s.event_id === id))
                    .map((e) => (
                      <option key={e.id} value={e.id}>
                        {e.payload.eventType} · {e.payload.executionStatus} · {short(e.id)}
                      </option>
                    ))}
                </select>
              </label>
              {events.hasNextPage && (
                <button type="button" onClick={() => void events.fetchNextPage()}>
                  Load more evidence
                </button>
              )}
              <label>
                Outcome
                <select name="outcome">
                  <option value="pass">Pass</option>
                  <option value="fail">Fail</option>
                </select>
              </label>
              <Failure error={step.error} />
              <button className="primary" disabled={step.isPending || !evidence?.length}>
                Record step
              </button>
            </form>
          )}
        </Detail>
      )}
    </div>
  );
}

export function Approvals({ workspace }: { workspace: string }) {
  const data = useData(workspace, "approvals", "approvals?limit=100", z.array(approval));
  return (
    <GlassCard tilt={false}>
      <div className="panel-bar">
        <h2>Approval observations</h2>
        <span className="tag amber">
          <Clock3 size={11} aria-hidden="true" />
          Observe
        </span>
      </div>
      <Failure error={data.error} />
      {data.data?.length ? (
        <div className="table-wrap">
          <table>
            <thead>
              <tr>
                <th>Agent</th>
                <th>Session</th>
                <th>Tool call</th>
                <th>When</th>
              </tr>
            </thead>
            <tbody>
              {data.data.map((row) => (
                <tr key={row.agent_id + row.id}>
                  <td>{short(row.agent_id)}</td>
                  <td>{short(row.session_id)}</td>
                  <td>{short(row.tool_call_id)}</td>
                  <td title={fmtTime(row.observed_at)}>{fmtRel(row.observed_at)}</td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      ) : (
        <Empty loading={data.isPending} label="No approval observations." />
      )}
    </GlassCard>
  );
}
