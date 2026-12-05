import { readFileSync } from 'node:fs';
import { isAbsolute, join } from 'node:path';
import { inspect, evaluateWithBaseline, invocationIdentity, validatePolicy } from './policy.ts';
import { openStore, writeEvent } from './store.ts';
import type { Event } from './store.ts';
import { recommendations } from './incidents.ts';

const names = ['SessionStart', 'SessionEnd', 'PreToolUse', 'PostToolUse', 'PermissionRequest', 'PostModelRequest'];
const eventName = process.argv[2];
const validString = (value: unknown): value is string => typeof value === 'string' && value.length > 0 && value.length <= 1024;
const deny = (code: string) => process.stdout.write(JSON.stringify({ hookSpecificOutput: {
  hookEventName: 'PreToolUse', permissionDecision: 'deny',
  permissionDecisionReason: 'AgentGuard blocked this action (' + code + ').',
} }));
function record(value: unknown): Record<string, unknown> {
  if (!value || typeof value !== 'object' || Array.isArray(value)) throw Error('invalid-record');
  return value as Record<string, unknown>;
}
function number(value: unknown): value is number {
  return typeof value === 'number' && Number.isSafeInteger(value) && value >= 0;
}
function stable(value: unknown): string {
  if (Array.isArray(value)) return '[' + value.map(stable).join(',') + ']';
  if (value && typeof value === 'object') {
    return '{' + Object.entries(value).sort(([a], [b]) => a < b ? -1 : a > b ? 1 : 0)
      .map(([key, item]) => JSON.stringify(key) + ':' + stable(item)).join(',') + '}';
  }
  return JSON.stringify(value) ?? 'null';
}

function run() {
  const raw = readFileSync(0);
  if (raw.length > 1024 * 1024) throw Error('oversized-input');
  const input = record(JSON.parse(raw.toString('utf8')));
  if (!names.includes(eventName) || input.hook_event_name !== eventName ||
      !validString(input.cwd) || !isAbsolute(input.cwd) || !validString(input.session_id)) throw Error('invalid-envelope');
  const call = ['PreToolUse', 'PostToolUse', 'PermissionRequest'].includes(eventName);
  if (call && (!validString(input.tool_name) || !validString(input.turn_id))) throw Error('invalid-tool');
  if (call) record(input.tool_input);
  if (['PreToolUse', 'PostToolUse'].includes(eventName) && !validString(input.tool_use_id)) throw Error('invalid-call');
  if (eventName === 'PostToolUse' && !Object.hasOwn(input, 'tool_response')) throw Error('invalid-response');
  if (eventName === 'SessionStart' && !['startup', 'resume', 'clear', 'compact', 'fork'].includes(String(input.source))) throw Error('invalid-source');
  if (eventName === 'SessionEnd' && input.reason !== 'other') throw Error('invalid-end');
  if (eventName === 'PostModelRequest' &&
      (!validString(input.request_id) || !validString(input.turn_id) || !number(input.attempt_number) ||
       !['completed', 'failed', 'cancelled'].includes(String(input.status)) ||
       (input.token_usage !== null && (!number(record(input.token_usage).input_tokens) ||
        !number(record(input.token_usage).output_tokens))))) throw Error('invalid-model-event');
  const directory = process.env.FLOWGRID_STATE_DIR || process.env.PLUGIN_DATA;
  if (!directory || !isAbsolute(directory)) throw Error('missing-state-root');
  const { db, hash } = openStore(join(directory, 'agentguard.sqlite'));
  try {
    const now = Date.now();
    const sessionId = hash(String(input.session_id));
    const toolCallId = validString(input.tool_use_id) ? hash(sessionId + ':' + input.tool_use_id) : null;
    const identity = toolCallId || hash(stable([
      input.turn_id, input.source, input.reason, input.request_id, input.attempt_number,
      input.response_id, input.tool_name, input.tool_input,
    ]));
    const event: Event = {
      schemaVersion: 1, eventId: hash(stable([sessionId, eventName, identity])),
      eventType: eventName, timestamp: new Date(now).toISOString(), sessionId, toolCallId,
      toolName: call ? (['Bash', 'apply_patch'].includes(String(input.tool_name)) ? String(input.tool_name) : 'other') : null,
      actionCategory: null, decision: null, executionStatus: 'observed', policyId: null,
      policyVersion: null, severity: null, incidentId: null, sanitizedResource: null,
      reasonCode: null, durationMs: null, hookElapsedMs: null, sessionCallCount: null,
      repetitionCount: null, tokenUsage: null,
    };
    const task = process.env.FLOWGRID_LAB_TASK;
    if (eventName === 'SessionStart' && input.source === 'startup' && task && /^[a-f0-9]{32}$/.test(task)) {
      event.labTaskId = task;
    }
    if (eventName === 'PreToolUse') {
      const root = process.env.FLOWGRID_WORKSPACE_ROOT;
      if (!root || !isAbsolute(root)) throw Error('missing-workspace-root');
      const policyPath = process.env.FLOWGRID_POLICY_PATH;
      if (policyPath && !isAbsolute(policyPath)) throw Error('invalid-policy-path');
      const baseline = validatePolicy(JSON.parse(readFileSync(new URL('../policy/default.json', import.meta.url), 'utf8')));
      const text = policyPath ? readFileSync(policyPath, 'utf8') : null;
      if (text !== null && text.length > 128 * 1024) throw Error('oversized-policy');
      const policy = text === null ? baseline : validatePolicy(JSON.parse(text));
      const action = inspect(String(input.tool_name), input.tool_input);
      event.actionCategory = action.category;
      const fingerprint = hash(stable(invocationIdentity(action, input.tool_input, root, String(input.cwd))));
      const callId = toolCallId!;
      db.exec('BEGIN IMMEDIATE');
      try {
        const prior = db.prepare('SELECT * FROM calls WHERE id = ?').get(callId);
        if (prior && prior.fingerprint !== fingerprint) throw Error('call-identity-conflict');
        const total = Number(db.prepare('SELECT count(*) AS n FROM calls WHERE session = ?').get(sessionId)!.n);
        const repeats = (windowMs: number) => Number(db.prepare(
          'SELECT count(*) AS n FROM calls WHERE session = ? AND fingerprint = ? AND time >= ?',
        ).get(sessionId, fingerprint, now - windowMs)!.n);
        // Re-evaluate retries under current policy without double-counting the same call.
        const result = evaluateWithBaseline(baseline, policy, action, root, String(input.cwd), {
          total: total - Number(Boolean(prior)),
          repeats: window => repeats(window) - Number(Boolean(prior && Number(prior.time) >= now - window)),
        });
        event.decision = prior?.decision === 'deny' ? 'deny' : result.decision;
        event.policyId = prior?.decision === 'deny' ? prior.rule as string | null : result.rule?.id ?? null;
        event.policyVersion = prior?.decision === 'deny' ? prior.version as string : policy.version;
        event.reasonCode = prior?.decision === 'deny' ? prior.reason as string : result.reason;
        event.severity = event.decision === 'deny' ? result.rule?.severity ?? 'high' : null;
        event.executionStatus = event.decision === 'deny' ? 'blocked' : 'allowed';
        event.eventId = hash(stable([event.eventId, event.decision, event.policyVersion, event.reasonCode]));
        event.sessionCallCount = total + Number(!prior);
        const repeat = policy.rules.find(rule => rule.enabled && rule.kind === 'repeat');
        if (repeat) event.repetitionCount = repeats(repeat.windowMs!) +
          Number(!prior || Number(prior.time) < now - repeat.windowMs!);
        event.sanitizedResource = action.paths.length ? 'workspace-resource' : null;
        db.prepare(`INSERT INTO calls VALUES (?, ?, ?, ?, ?, ?, ?, ?)
          ON CONFLICT(id) DO UPDATE SET decision=excluded.decision, rule=excluded.rule,
          version=excluded.version, reason=excluded.reason`).run(
          callId, sessionId, fingerprint, now, event.decision, event.policyId,
          event.policyVersion, event.reasonCode,
        );
        db.exec('COMMIT');
      } catch (error) {
        db.exec('ROLLBACK');
        throw error;
      }
      if (event.decision === 'deny') {
        event.incidentId = hash(event.eventId + ':incident');
        deny(event.reasonCode!);
      }
    }
    if (eventName === 'PostToolUse') {
      const response = input.tool_response as { isError?: boolean; success?: boolean } | null;
      event.executionStatus = response?.isError === true || response?.success === false ? 'failed'
        : response?.isError === false || response?.success === true ||
          (input.tool_name === 'apply_patch' && typeof response === 'string' &&
            /^Success\. Updated the following files:/m.test(response)) ? 'executed' : 'unknown';
      const prior = db.prepare('SELECT time FROM calls WHERE id = ?').get(toolCallId);
      if (prior && Number(prior.time) <= now) event.hookElapsedMs = now - Number(prior.time);
    }
    if (eventName === 'PermissionRequest') event.executionStatus = 'pending-approval';
    if (eventName === 'PostModelRequest') {
      const usage = input.token_usage as { input_tokens: number; output_tokens: number } | null;
      if (usage) event.tokenUsage = { input: usage.input_tokens, output: usage.output_tokens };
      event.executionStatus = input.status === 'failed' ? 'failed' : 'observed';
    }
    try {
      writeEvent(db, event, event.incidentId ? {
          incidentId: event.incidentId, sessionId, toolCallId, category: event.reasonCode,
          severity: event.severity, policyId: event.policyId, policyVersion: event.policyVersion,
          sanitizedResource: event.sanitizedResource, evidence: [event.eventId], blockingReason: event.reasonCode,
          recommendation: recommendations[event.reasonCode!] ?? recommendations.internal,
          workflow: { stage: 0, status: 'open', failures: 0, evidence: [] },
          createdAt: event.timestamp, updatedAt: event.timestamp,
      } : undefined);
    } catch {
      process.stderr.write('AgentGuard telemetry write failed.\n');
    }
  } finally {
    db.close();
  }
}

try {
  run();
} catch {
  if (eventName === 'PreToolUse') deny('internal');
  process.stderr.write('AgentGuard rejected a hook payload or could not evaluate local state.\n');
}
