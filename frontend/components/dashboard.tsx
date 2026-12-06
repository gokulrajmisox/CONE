"use client";

import Link from "next/link";
import dynamic from "next/dynamic";
import { usePathname, useRouter } from "next/navigation";
import { useEffect, useState } from "react";
import { QueryClient, QueryClientProvider, useQuery, useQueryClient } from "@tanstack/react-query";
import {
  AlertTriangle,
  ArrowDown,
  ArrowDownRight,
  ArrowRight,
  Bell,
  CheckCircle2,
  ChevronDown,
  CircleDot,
  Clock3,
  Equal,
  LogOut,
  RefreshCw,
  Shield,
  ShieldAlert,
  X,
} from "lucide-react";
import { z } from "zod";
import { agent, api, approval, incident, overview, policy } from "../lib/api";
import { useFeed, useLive } from "../lib/live";
import { Orbit, spheres } from "./orbit";
import { Analytics } from "./analytics";
import { SpatialBackdrop } from "./spatial-backdrop";
import { BlurText } from "./ui/blur-text";
import { AnimatedList } from "./ui/animated-list";
import { GlassCard } from "./ui/glass-card";
import { CountUpMetric, SlotWord } from "./ui/kinetic-word";

const Agents = dynamic(() => import("./sections").then((module) => module.Agents));
const AgentLab = dynamic(() => import("./agent-lab"));
const Sessions = dynamic(() => import("./sections").then((module) => module.Sessions));
const Policies = dynamic(() => import("./sections").then((module) => module.Policies));
const Incidents = dynamic(() => import("./sections").then((module) => module.Incidents));
const Approvals = dynamic(() => import("./sections").then((module) => module.Approvals));

const primaryNav = [
  { id: "overview", path: "/", label: "Command center" },
  { id: "policies", path: "/policies", label: "Policies" },
  { id: "agent-lab", path: "/agent-lab", label: "Agent Lab" },
  { id: "incidents", path: "/incidents", label: "Incidents" },
] as const;

const secondaryNav = [
  { id: "agents", path: "/agents", label: "Agents" },
  { id: "sessions", path: "/sessions", label: "Sessions" },
  { id: "approvals", path: "/approvals", label: "Approvals" },
  { id: "analytics", path: "/analytics", label: "Analytics" },
] as const;

const allNav = [...primaryNav, ...secondaryNav];

const pipelineSteps = [
  { id: "observe", word: "Observe", detail: "Capture tool intent and session metadata locally without exposing payloads." },
  { id: "evaluate", word: "Evaluate", detail: "Match canonical paths, shell verbs, and budgets against baseline rules." },
  { id: "enforce", word: "Enforce", detail: "Allow safe workspace edits or block protected targets synchronously." },
  { id: "audit", word: "Audit", detail: "Stream redacted outbox evidence and advance six-stage incident recovery." },
] as const;

export const fmtTime = (value?: string | null) =>
  value ? new Intl.DateTimeFormat(undefined, { dateStyle: "medium", timeStyle: "short" }).format(new Date(value)) : "—";

const rtf = typeof Intl !== "undefined" ? new Intl.RelativeTimeFormat("en", { numeric: "auto", style: "narrow" }) : null;

export function fmtRel(value?: string | null, nowMs = Date.now()): string {
  if (!value) return "—";
  const diffSec = Math.round((Date.parse(value) - nowMs) / 1000);
  if (!Number.isFinite(diffSec)) return "—";
  if (Math.abs(diffSec) < 45) return "just now";
  const mins = Math.round(diffSec / 60);
  if (Math.abs(mins) < 60) return rtf ? rtf.format(mins, "minute") : `${Math.abs(mins)}m ago`;
  const hrs = Math.round(mins / 60);
  if (Math.abs(hrs) < 24) return rtf ? rtf.format(hrs, "hour") : `${Math.abs(hrs)}h ago`;
  const days = Math.round(hrs / 24);
  return rtf ? rtf.format(days, "day") : `${Math.abs(days)}d ago`;
}

export const short = (value?: string | null) => (value ? value.slice(0, 8) : "—");

function LastSync() {
  const last = useLive((s) => s.last);
  const [nowMs, setNowMs] = useState(() => Date.now());
  useEffect(() => {
    const id = setInterval(() => setNowMs(Date.now()), 30000);
    return () => clearInterval(id);
  }, []);
  return (
    <div className="sync-label tabular" title={fmtTime(last)}>
      <Clock3 size={13} aria-hidden="true" />
      {last ? `Synced ${fmtRel(last, nowMs)}` : "Connecting…"}
    </div>
  );
}

export function SignIn() {
  const router = useRouter();
  const [error, setError] = useState("");
  const [busy, setBusy] = useState(false);
  return (
    <>
      <SpatialBackdrop section="login" />
      <main className="login">
        <div className="login-orbit" aria-hidden="true" />
      <form
        className="login-card film-edge"
        onSubmit={async (e) => {
          e.preventDefault();
          const data = new FormData(e.currentTarget);
          setBusy(true);
          setError("");
          try {
            const result = await fetch("/api/session", {
              method: "POST",
              headers: { "Content-Type": "application/json" },
              body: JSON.stringify(Object.fromEntries(data)),
            });
            if (!result.ok) {
              setError(result.status >= 500 ? "The backend is unavailable." : "The credential or workspace was rejected.");
              return;
            }
            router.replace("/");
            router.refresh();
          } catch {
            setError("The dashboard service is unavailable.");
          } finally {
            setBusy(false);
          }
        }}
      >
        <div className="loumi-eyebrow">
          <span className="loumi-asterisk" aria-hidden="true">*</span> FLOWGRID
        </div>
        <h1 className="login-title">
          <BlurText as="span" text="AgentGuard" delay={40} blur={6} distance={8} />
        </h1>
        <label>
          Workspace ID
          <input name="workspace" required autoComplete="off" pattern="[a-f0-9]{32}" placeholder="32-character hex workspace ID" />
        </label>
        <label>
          Dashboard credential
          <input name="token" type="password" autoComplete="off" required placeholder="fgd_..." />
        </label>
        {error && (
          <p role="alert" className="error">
            {error}
          </p>
        )}
        <button className="primary loumi-pill-btn" disabled={busy}>
          {busy ? "Connecting…" : "Open command center"}
          <ArrowRight size={15} aria-hidden="true" />
        </button>
      </form>
      </main>
    </>
  );
}

export function Dashboard(props: { workspace: string; admin: boolean }) {
  const [cache] = useState(
    () =>
      new QueryClient({
        defaultOptions: {
          queries: {
            staleTime: 10000,
            retry: (count, error) => count < 1 && ![401, 403, 404].includes((error as { status?: number }).status ?? 0),
            refetchOnWindowFocus: false,
          },
          mutations: { retry: false },
        },
      })
  );
  const section = usePathname().split("/")[1] || "overview";
  return (
    <QueryClientProvider client={cache}>
      <Shell {...props} section={section} />
    </QueryClientProvider>
  );
}

function activePipelineStage(pulseType?: string): (typeof pipelineSteps)[number]["id"] {
  if (!pulseType) return "observe";
  if (pulseType.startsWith("incident")) return "audit";
  if (pulseType === "tool.blocked" || pulseType === "approval.observed") return "enforce";
  if (pulseType.startsWith("tool.")) return "evaluate";
  return "observe";
}

function Shell({ workspace, admin, section }: { workspace: string; admin: boolean; section: string }) {
  useFeed(workspace);
  const router = useRouter();
  const cache = useQueryClient();
  const [selected, setSelected] = useState<string>();
  const [workspaceOpen, setWorkspaceOpen] = useState(false);
  const [switchError, setSwitchError] = useState("");
  const [bellOpen, setBellOpen] = useState(false);
  const [mobileNav, setMobileNav] = useState(false);
  const [openChapter, setOpenChapter] = useState<string | null>("01");
  const [selectedIncident, setSelectedIncident] = useState<z.infer<typeof incident> | null>(null);

  const status = useLive((s) => s.status);
  const lastSync = useLive((s) => s.last);
  const pulses = useLive((s) => s.pulses);
  const notifications = useLive((s) => s.notifications);

  const summary = useQuery({ queryKey: [workspace, "overview"], queryFn: ({ signal }) => api("analytics/overview", overview, signal) });
  const agents = useQuery({ queryKey: [workspace, "agents"], queryFn: ({ signal }) => api("agents?limit=100", z.array(agent), signal), refetchInterval: 30000 });
  const approvals = useQuery({ queryKey: [workspace, "approvals"], queryFn: ({ signal }) => api("approvals?limit=100", z.array(approval), signal) });
  const incidents = useQuery({ queryKey: [workspace, "incidents"], queryFn: ({ signal }) => api("incidents?limit=100", z.array(incident), signal) });
  const policyList = useQuery({
    queryKey: [workspace, "policies", "policies?limit=100"],
    enabled: section === "overview",
    queryFn: ({ signal }) => api("policies?limit=100", z.array(policy), signal),
  });

  const active = allNav.find((item) => item.id === section) ?? primaryNav[0];
  const orb = spheres.find((item) => item.id === selected);
  const connection = {
    live: "Backend connected",
    database: "Database unavailable",
    offline: "Backend disconnected",
    connecting: "Connecting",
    expired: "Session expired",
  }[status];

  function refreshSession() {
    cache.clear();
    router.replace("/");
    router.refresh();
  }

  async function logout() {
    const response = await fetch("/api/session", { method: "DELETE" }).catch(() => null);
    if (response?.ok) refreshSession();
  }

  const disconnectedCount = agents.data?.filter((a) => a.connection === "disconnected" || a.connection === "stale").length ?? 0;
  const openIncidentCount = summary.data?.openIncidents ?? 0;
  const totalDecisions = (summary.data?.allowedDecisions ?? 0) + (summary.data?.blockedDecisions ?? 0);
  const enforceRate =
    totalDecisions > 0 ? Math.round(((summary.data?.allowedDecisions ?? 0) / totalDecisions) * 100) + "%" : "—";
  const liveStage = activePipelineStage(notifications[0]?.type ?? pulses.at(-1)?.type);

  const incidentItems = (incidents.data ?? []).slice(0, 6).map((item) => ({
    id: `${item.agent_id}-${item.id}`,
    title: item.details.reasonCode ?? "Policy block",
    description: `${short(item.agent_id)} · ${fmtRel(item.created_at)}`,
    icon: <ShieldAlert size={15} />,
    badge: (
      <span className={"tag " + (item.status === "resolved" ? "green" : "red")}>
        {item.status === "resolved" ? <CheckCircle2 size={11} aria-hidden="true" /> : <AlertTriangle size={11} aria-hidden="true" />}
        {item.status}
      </span>
    ),
  }));

  return (
    <>
      <SpatialBackdrop section={section} />
      <div className="loumi-shell">
        <a href="#main" className="skip-link">
          Skip to main content
        </a>

        <header className="loumi-topbar glass-frost film-edge">
          <div className="loumi-top-left">
            <Link href="/" className="loumi-brand">
              flowgrid
            </Link>
            <div className="menu-anchor">
              <button
                type="button"
                className="workspace-button"
                aria-expanded={workspaceOpen}
                onClick={() => setWorkspaceOpen(!workspaceOpen)}
              >
                <CircleDot size={13} aria-hidden="true" /> Workspace {short(workspace)} <ChevronDown size={13} aria-hidden="true" />
              </button>
              {workspaceOpen && (
                <form
                  className="popover glass-pane film-edge"
                  onSubmit={async (e) => {
                    e.preventDefault();
                    setSwitchError("");
                    const form = new FormData(e.currentTarget);
                    const res = await fetch("/api/session", {
                      method: "PATCH",
                      headers: { "Content-Type": "application/json" },
                      body: JSON.stringify(Object.fromEntries(form)),
                    }).catch(() => null);
                    if (res?.ok) {
                      refreshSession();
                      return;
                    }
                    setSwitchError("Workspace could not be opened.");
                  }}
                >
                  <label>
                    Switch workspace
                    <input name="workspace" pattern="[a-f0-9]{32}" required defaultValue={workspace} />
                  </label>
                  <button className="primary">Switch workspace</button>
                  {switchError && <p role="alert">{switchError}</p>}
                </form>
              )}
            </div>
          </div>

          <nav className="loumi-center-nav" aria-label="Primary">
            {primaryNav.map((item) => (
              <Link
                key={item.id}
                href={item.path}
                aria-current={section === item.id ? "page" : undefined}
                className="loumi-nav-link"
              >
                {item.label}
              </Link>
            ))}
          </nav>

          <div className="top-right">
            <span className={"status-pill " + status}>
              <i />
              {connection}
            </span>
            <div className="menu-anchor">
              <button
                type="button"
                className="icon-button"
                aria-label="Notifications"
                aria-expanded={bellOpen}
                onClick={() => setBellOpen(!bellOpen)}
              >
                <Bell size={16} aria-hidden="true" />
                {notifications.length > 0 && <i className="notify-dot" />}
              </button>
              {bellOpen && (
                <div className="popover alerts glass-pane film-edge">
                  <strong>Recent alerts</strong>
                  {notifications.length ? (
                    notifications.map((item) => <p key={item.id}>{item.type.replaceAll(".", " ")}</p>)
                  ) : (
                    <p className="muted">No alerts.</p>
                  )}
                </div>
              )}
            </div>
            <Link href="/agent-lab" className="loumi-cta">
              Connect Agent
            </Link>
            <div className="menu-anchor mobile-nav-anchor">
              <button
                type="button"
                className="mobile-menu icon-button"
                aria-label="Toggle navigation"
                aria-expanded={mobileNav}
                onClick={() => setMobileNav(!mobileNav)}
              >
                {mobileNav ? <X size={16} aria-hidden="true" /> : <Equal size={16} aria-hidden="true" />}
              </button>
              {mobileNav && (
                <nav className="popover alerts glass-pane film-edge mobile-popover" aria-label="Mobile navigation">
                  {allNav.map((item) => (
                    <Link
                      key={item.id}
                      href={item.path}
                      aria-current={section === item.id ? "page" : undefined}
                      className="mobile-nav-link"
                      onClick={() => setMobileNav(false)}
                    >
                      {item.label}
                    </Link>
                  ))}
                  <button
                    type="button"
                    className="mobile-signout"
                    onClick={() => {
                      setMobileNav(false);
                      void logout();
                    }}
                  >
                    <LogOut size={14} aria-hidden="true" />
                    Sign out
                  </button>
                </nav>
              )}
            </div>
          </div>
        </header>

        <main id="main" className="loumi-main">
          {status !== "live" && status !== "connecting" && (
            <div className="loumi-container">
              <div role="status" className="warning">
                <ShieldAlert size={16} aria-hidden="true" />
                <span>
                  {connection}. {lastSync ? "Showing stale data. " : ""}
                </span>
                {status === "expired" ? (
                  <button onClick={logout}>Sign in</button>
                ) : (
                  <button type="button" onClick={() => void cache.invalidateQueries({ queryKey: [workspace] })}>
                    <RefreshCw size={13} aria-hidden="true" /> Retry
                  </button>
                )}
              </div>
            </div>
          )}

          {section === "overview" ? (
            <>
              <section className="loumi-hero loumi-container">
                <div className="loumi-split">
                  <div className="loumi-rail">
                    <p className="loumi-eyebrow">
                      <span className="loumi-asterisk" aria-hidden="true">*</span> COMMAND CENTER
                    </p>
                    <LastSync />
                  </div>
                  <div className="loumi-hero-copy">
                    <h1 className="loumi-display">
                      <BlurText as="span" text="Command center" delay={30} blur={6} distance={8} />
                    </h1>
                    <p className="loumi-lead">
                      <SlotWord word="Inspect" active /> every invocation,{" "}
                      <SlotWord word="enforce" emphasis="enforce" /> local policy,{" "}
                      <SlotWord word="block" emphasis="block" /> risky paths, and{" "}
                      <SlotWord word="recover" emphasis="recover" /> with verified evidence.
                    </p>
                    <div className="loumi-hero-cue">
                      <a href="#governance-pipeline" className="loumi-scroll-cue">
                        <span>Scroll to inspect</span>
                        <ArrowDown size={14} aria-hidden="true" />
                      </a>
                    </div>
                  </div>
                </div>

                {(openIncidentCount > 0 || disconnectedCount > 0) && (
                  <div className="exception-strip">
                    {openIncidentCount > 0 && (
                      <Link href="/incidents" className="exception-pill coral">
                        <ShieldAlert size={15} aria-hidden="true" />
                        <span>{openIncidentCount} open incident{openIncidentCount === 1 ? "" : "s"}</span>
                        <ArrowRight size={14} aria-hidden="true" />
                      </Link>
                    )}
                    {disconnectedCount > 0 && (
                      <Link href="/agents" className="exception-pill amber">
                        <AlertTriangle size={15} aria-hidden="true" />
                        <span>{disconnectedCount} agent{disconnectedCount === 1 ? "" : "s"} stale</span>
                        <ArrowRight size={14} aria-hidden="true" />
                      </Link>
                    )}
                  </div>
                )}

                <dl className="loumi-kpis">
                  <div className="loumi-kpi-cell">
                    <dt>System Status</dt>
                    <dd className="loumi-kpi-num">{status === "live" ? "Live" : connection}</dd>
                  </div>
                  <div className="loumi-kpi-cell">
                    <dt>Connected Agents</dt>
                    <dd className="loumi-kpi-num">
                      <CountUpMetric value={summary.data?.connectedAgents} />
                    </dd>
                  </div>
                  <div className="loumi-kpi-cell">
                    <dt>Blocked Actions</dt>
                    <dd className="loumi-kpi-num">
                      <CountUpMetric value={summary.data?.blockedDecisions} />
                    </dd>
                  </div>
                  <div className="loumi-kpi-cell">
                    <dt>Policy Coverage</dt>
                    <dd className="loumi-kpi-num">{enforceRate}</dd>
                  </div>
                </dl>
              </section>

              <section id="governance-pipeline" className="loumi-dark-stage" aria-labelledby="pipeline-heading">
                <div className="loumi-container">
                  <div className="loumi-split">
                    <div className="loumi-rail">
                      <p className="loumi-eyebrow dark">
                        <span className="loumi-asterisk" aria-hidden="true">*</span> HOW IT ENFORCES
                      </p>
                    </div>
                    <div>
                      <h2 id="pipeline-heading" className="loumi-dark-title">
                        Local-first security before any tool touches disk.
                      </h2>
                      <ol className="loumi-flow-grid">
                        {pipelineSteps.map((step, idx) => {
                          const lit = step.id === liveStage;
                          return (
                            <li key={step.id} className={`loumi-flow-step ${lit ? "is-lit" : ""}`}>
                              <span className="loumi-hairline-bar" aria-hidden="true" />
                              <small>0{idx + 1}</small>
                              <h3>
                                <SlotWord word={step.word} active={lit} />
                              </h3>
                              <p>{step.detail}</p>
                            </li>
                          );
                        })}
                      </ol>
                      <dl className="loumi-dark-counters">
                        <div>
                          <dd className="loumi-serif-stat">
                            <CountUpMetric value={summary.data?.connectedAgents} />
                          </dd>
                          <dt>AGENTS WE <em>observe</em> LIVE</dt>
                        </div>
                        <div>
                          <dd className="loumi-serif-stat">
                            <CountUpMetric value={summary.data?.allowedDecisions} />
                          </dd>
                          <dt>CALLS WE <em>evaluate</em> SAFE</dt>
                        </div>
                        <div>
                          <dd className="loumi-serif-stat">
                            <CountUpMetric value={summary.data?.blockedDecisions} />
                          </dd>
                          <dt>ACTIONS WE <em>enforce</em> DENY</dt>
                        </div>
                        <div>
                          <dd className="loumi-serif-stat">
                            <CountUpMetric value={summary.data?.activePolicies} />
                          </dd>
                          <dt>POLICIES WE <em>audit</em> NOW</dt>
                        </div>
                      </dl>
                    </div>
                  </div>
                </div>
              </section>

              <section className="loumi-chapters loumi-container" aria-label="Governance chapters">
                <div className="loumi-split">
                  <div className="loumi-rail">
                    <p className="loumi-eyebrow">
                      <span className="loumi-asterisk" aria-hidden="true">*</span> CAPABILITIES
                    </p>
                  </div>
                  <div className="loumi-chapter-list">
                    <article className="loumi-chapter-row">
                      <span className="loumi-chapter-num">01</span>
                      <div className="loumi-chapter-body">
                        <div className="loumi-chapter-head">
                          <h2>Policy Enforcement</h2>
                          <button
                            type="button"
                            className="loumi-toggle-btn"
                            aria-expanded={openChapter === "01"}
                            onClick={() => setOpenChapter(openChapter === "01" ? null : "01")}
                          >
                            {openChapter === "01" ? "Hide baseline" : "Inspect rules"}
                          </button>
                        </div>
                        <p>Synchronous PreToolUse evaluation across FG-P001 through FG-P008 with fail-closed defaults.</p>
                        {openChapter === "01" && (
                          <div className="loumi-chapter-drawer">
                            <span>{policyList.data?.filter((p) => p.active).length ?? 0} active workspace overlays</span>
                            <Link href="/policies" className="text-link">
                              Open policy editor <ArrowRight size={14} aria-hidden="true" />
                            </Link>
                          </div>
                        )}
                      </div>
                    </article>

                    <article className="loumi-chapter-row">
                      <span className="loumi-chapter-num">02</span>
                      <div className="loumi-chapter-body">
                        <div className="loumi-chapter-head">
                          <h2>Real-Time Guardrails</h2>
                          <button
                            type="button"
                            className="loumi-toggle-btn"
                            aria-expanded={openChapter === "02"}
                            onClick={() => setOpenChapter(openChapter === "02" ? null : "02")}
                          >
                            {openChapter === "02" ? "Hide telemetry" : "Inspect telemetry"}
                          </button>
                        </div>
                        <p>SQLite outbox redaction streams structured telemetry to this command center via SSE.</p>
                        {openChapter === "02" && (
                          <div className="loumi-chapter-drawer">
                            <span>Stream state: {connection}</span>
                            <Link href="/agent-lab" className="text-link">
                              Launch Agent Lab <ArrowRight size={14} aria-hidden="true" />
                            </Link>
                          </div>
                        )}
                      </div>
                    </article>

                    <article className="loumi-chapter-row">
                      <span className="loumi-chapter-num">03</span>
                      <div className="loumi-chapter-body">
                        <div className="loumi-chapter-head">
                          <h2>Incident Recovery</h2>
                          <button
                            type="button"
                            className="loumi-toggle-btn"
                            aria-expanded={openChapter === "03"}
                            onClick={() => setOpenChapter(openChapter === "03" ? null : "03")}
                          >
                            {openChapter === "03" ? "Hide status" : "Inspect recovery"}
                          </button>
                        </div>
                        <p>Six-stage verification workflow turns blocked calls into auditable resolution evidence.</p>
                        {openChapter === "03" && (
                          <div className="loumi-chapter-drawer">
                            <span>{openIncidentCount} open · {summary.data?.resolvedIncidents ?? 0} resolved</span>
                            <Link href="/incidents" className="text-link">
                              Open resolution flow <ArrowRight size={14} aria-hidden="true" />
                            </Link>
                          </div>
                        )}
                      </div>
                    </article>
                  </div>
                </div>
              </section>

              <section className="loumi-telemetry-band loumi-container" aria-label="Live topology and incidents">
                <div className="orbit-layout">
                  <section className="orbital-card film-edge">
                    <div className="scene-title">
                      <h2>Governance orbit</h2>
                      <span className={"live-chip " + (status === "live" ? "active" : "")}>
                        <i />
                        {status === "live" ? "Live" : "Offline"}
                      </span>
                    </div>
                    <Orbit
                      overview={summary.data}
                      approvals={approvals.data ? (approvals.data.length < 100 ? approvals.data.length : undefined) : undefined}
                      selected={selected}
                      onSelect={setSelected}
                    />
                    <div className="scene-footer">
                      <span>
                        <span className="dot blue" /> Agents
                      </span>
                      <span>
                        <span className="dot green" /> Allowed
                      </span>
                      <span>
                        <span className="dot red" /> Blocked
                      </span>
                      <span>
                        <span className="dot amber" /> Approvals
                      </span>
                    </div>
                  </section>

                  <aside className={"inspector film-edge " + (orb ? "expanded" : "")} aria-label="Properties inspector">
                    <header>
                      <span className="loumi-eyebrow">INSPECT</span>
                      {orb && (
                        <button className="icon-button" aria-label="Close inspector" onClick={() => setSelected(undefined)}>
                          <X size={15} aria-hidden="true" />
                        </button>
                      )}
                    </header>
                    {orb ? (
                      <>
                        <span className="inspector-icon" style={{ background: orb.color, color: orb.ink }}>
                          <orb.icon size={22} aria-hidden="true" />
                        </span>
                        <h2>{orb.label}</h2>
                        <strong className="inspector-number">
                          {(orb.metric ? summary.data?.[orb.metric] : approvals.data?.length) ?? "—"}
                          {orb.id === "approvals" && approvals.data?.length === 100 ? "+" : ""}
                        </strong>
                        <Link className="text-link" href={orb.link}>
                          Open {orb.link.slice(1)} <ArrowRight size={14} aria-hidden="true" />
                        </Link>
                      </>
                    ) : (
                      <>
                        <span className="inspector-icon">
                          <Shield size={22} aria-hidden="true" />
                        </span>
                        <h2>Posture</h2>
                        <dl className="compact-dl">
                          <dt>Coverage</dt>
                          <dd>{agents.data?.some((a) => a.verifiedReleaseCoverage.includes("apply_patch")) ? "apply_patch" : "Unknown"}</dd>
                          <dt>Approvals</dt>
                          <dd>Observe</dd>
                        </dl>
                        <Link className="text-link" href="/agents">
                          Inspect agents <ArrowRight size={14} aria-hidden="true" />
                        </Link>
                      </>
                    )}
                    {summary.error && (
                      <p className="error" role="alert">
                        {summary.error.message}
                      </p>
                    )}
                  </aside>
                </div>

                <div className="lower-grid">
                  <Analytics overview={summary.data} compact />
                  <GlassCard tilt={false}>
                    <div className="panel-title">
                      <h2>Recent incidents</h2>
                      <Link href="/incidents" aria-label="View all incidents">
                        <ArrowDownRight size={17} aria-hidden="true" />
                      </Link>
                    </div>
                    {incidents.isPending ? (
                      <p className="muted">Loading…</p>
                    ) : (
                      <AnimatedList
                        items={incidentItems}
                        theme="light"
                        frame
                        maxHeight={220}
                        emptyLabel="No incidents."
                        ariaLabel="Recent incidents feed"
                        onItemSelect={(_, index) => setSelectedIncident(incidents.data?.[index] ?? null)}
                      />
                    )}
                  </GlassCard>
                </div>
              </section>
            </>
          ) : (
            <section className="loumi-subpage loumi-container">
              <div className="heading">
                <div>
                  <p className="loumi-eyebrow">
                    <span className="loumi-asterisk" aria-hidden="true">*</span> {active.label.toUpperCase()}
                  </p>
                  <h1 className="loumi-subpage-title">
                    <BlurText key={active.id} as="span" text={active.label} delay={25} blur={5} distance={6} />
                  </h1>
                </div>
                <LastSync />
              </div>
              {section === "agent-lab" && <AgentLab workspace={workspace} admin={admin} />}
              {section === "agents" && <Agents workspace={workspace} />}
              {section === "sessions" && <Sessions workspace={workspace} />}
              {section === "policies" && <Policies workspace={workspace} admin={admin} />}
              {section === "incidents" && <Incidents workspace={workspace} />}
              {section === "approvals" && <Approvals workspace={workspace} />}
              {section === "analytics" && <Analytics overview={summary.data} />}
            </section>
          )}
        </main>

        {selectedIncident && (
          <aside className="loumi-drawer glass-pane film-edge" aria-label="Incident payload preview">
            <div className="panel-title">
              <h2>{selectedIncident.details.reasonCode ?? "Policy block"}</h2>
              <button
                type="button"
                className="icon-button"
                aria-label="Close incident preview"
                onClick={() => setSelectedIncident(null)}
              >
                <X size={16} aria-hidden="true" />
              </button>
            </div>
            <p className="recommendation">{selectedIncident.details.recommendation}</p>
            <dl className="info-list">
              <dt>Status</dt>
              <dd>{selectedIncident.status}</dd>
              <dt>Severity</dt>
              <dd>{selectedIncident.severity}</dd>
              <dt>Agent</dt>
              <dd>{short(selectedIncident.agent_id)}</dd>
              <dt>Created</dt>
              <dd title={fmtTime(selectedIncident.created_at)}>{fmtRel(selectedIncident.created_at)}</dd>
            </dl>
            <details className="entry">
              <summary>Inspect raw details</summary>
              <dl className="info-list">
                <dt>Incident ID</dt>
                <dd className="wrap">{selectedIncident.id}</dd>
                <dt>Event ID</dt>
                <dd className="wrap">{selectedIncident.event_id}</dd>
                <dt>Policy</dt>
                <dd>
                  {selectedIncident.details.policyId ?? "—"} · {selectedIncident.details.policyVersion ?? "—"}
                </dd>
              </dl>
            </details>
            <Link href="/incidents" className="text-link">
              Resolve in Incident register <ArrowRight size={14} aria-hidden="true" />
            </Link>
          </aside>
        )}

        <footer className="loumi-footer-wrap">
          <div className="loumi-footer">
            <div className="loumi-container loumi-split">
              <div className="loumi-rail">
                <p className="loumi-eyebrow dark">
                  <span className="loumi-asterisk" aria-hidden="true">*</span> FLOWGRID AGENTGUARD
                </p>
              </div>
              <div>
                <p className="loumi-footer-statement">Built on evidence, not trust.</p>
                <div className="film-line loumi-footer-divider" />
                <div className="loumi-footer-bar">
                  <span className="loumi-brand-light">flowgrid</span>
                  <nav className="loumi-footer-links" aria-label="Secondary">
                    {secondaryNav.map((item) => (
                      <Link
                        key={item.id}
                        href={item.path}
                        aria-current={section === item.id ? "page" : undefined}
                      >
                        {item.label}
                      </Link>
                    ))}
                  </nav>
                  <button type="button" className="loumi-signout-btn" onClick={logout}>
                    <LogOut size={14} aria-hidden="true" />
                    Sign out
                  </button>
                </div>
              </div>
            </div>
          </div>
        </footer>
      </div>
    </>
  );
}
