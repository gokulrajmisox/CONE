"use client";

import { Activity, BarChart3 } from "lucide-react";
import { Bar, BarChart, CartesianGrid, Cell, ResponsiveContainer, Tooltip, XAxis, YAxis } from "recharts";
import type { Overview } from "../lib/api";
import { GlassCard } from "./ui/glass-card";

const colors = ["#059669", "#e11d48", "#1e201f", "#b9a7f0", "#5c566a", "#818cf8"];

function Chart({ title, rows }: { title: string; rows: [string, number][] }) {
  const data = rows.map(([name, value]) => ({ name, value }));
  return (
    <GlassCard className="chart">
      <div className="panel-title">
        <h2>{title}</h2>
        <BarChart3 size={16} aria-hidden="true" />
      </div>
      {data.some((item) => item.value > 0) ? (
        <ResponsiveContainer width="100%" height={168}>
          <BarChart data={data} accessibilityLayer margin={{ top: 8, right: 8, bottom: 4, left: -20 }}>
            <CartesianGrid strokeDasharray="3 5" vertical={false} stroke="rgba(30, 32, 31, 0.08)" />
            <XAxis dataKey="name" tick={{ fill: "#5c566a", fontSize: 11 }} tickLine={false} axisLine={false} />
            <YAxis allowDecimals={false} tick={{ fill: "#5c566a", fontSize: 11 }} tickLine={false} axisLine={false} />
            <Tooltip cursor={{ fill: "rgba(185, 167, 240, 0.14)" }} />
            <Bar dataKey="value" name="Records" radius={[6, 6, 0, 0]} isAnimationActive={false}>
              {data.map((r, i) => (
                <Cell key={r.name} fill={colors[i % colors.length]} />
              ))}
            </Bar>
          </BarChart>
        </ResponsiveContainer>
      ) : (
        <p className="empty">No records yet.</p>
      )}
      <div className="chart-key">
        {rows.map(([name, value], i) => (
          <span key={name}>
            <i style={{ background: colors[i % colors.length] }} />
            {name} <strong>{value}</strong>
          </span>
        ))}
      </div>
    </GlassCard>
  );
}

export function Analytics({ overview, compact = false }: { overview?: Overview; compact?: boolean }) {
  if (!overview) {
    return (
      <GlassCard>
        <div className="panel-title">
          <h2>Execution analytics</h2>
          <Activity size={16} aria-hidden="true" />
        </div>
        <p className="empty">No metrics yet.</p>
      </GlassCard>
    );
  }
  const execution: [string, number][] = [
    ["Executed", overview.successfulExecutions],
    ["Failed", overview.failedExecutions],
  ];
  if (compact) return <Chart title="Execution analytics" rows={execution} />;
  return (
    <div className="analytics-grid">
      <Chart
        title="Policy decisions"
        rows={[
          ["Allowed", overview.allowedDecisions],
          ["Blocked", overview.blockedDecisions],
        ]}
      />
      <Chart title="Execution outcomes" rows={execution} />
      <Chart
        title="Session activity"
        rows={[
          ["Active", overview.activeSessions],
          ["Historical", overview.historicalSessions],
        ]}
      />
      <Chart title="Incident severity" rows={Object.entries(overview.incidentSeverity)} />
      <Chart title="Tool categories" rows={Object.entries(overview.toolCategories)} />
      <Chart
        title="Incident resolution"
        rows={[
          ["Open", overview.openIncidents],
          ["Resolved", overview.resolvedIncidents],
        ]}
      />
      <Chart title="Connection health" rows={Object.entries(overview.connectionHealth)} />
      <GlassCard>
        <div className="panel-title">
          <h2>Latency & tokens</h2>
          <Activity size={16} aria-hidden="true" />
        </div>
        <dl className="info-list">
          <dt>Exec mean</dt>
          <dd>{overview.meanExecutionDurationMs === null ? "—" : overview.meanExecutionDurationMs.toFixed(1) + " ms"}</dd>
          <dt>Ingest mean</dt>
          <dd>{overview.meanIngestionLatencyMs === null ? "—" : overview.meanIngestionLatencyMs.toFixed(1) + " ms"}</dd>
          <dt>Input tokens</dt>
          <dd>{overview.inputTokens?.toLocaleString() ?? "—"}</dd>
          <dt>Output tokens</dt>
          <dd>{overview.outputTokens?.toLocaleString() ?? "—"}</dd>
        </dl>
      </GlassCard>
    </div>
  );
}
