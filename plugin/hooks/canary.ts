import { appendFileSync, readFileSync } from 'node:fs';
import { createHash } from 'node:crypto';
import { basename, join } from 'node:path';

type Payload = Record<string, unknown>;
const events = new Set(['SessionStart', 'PreToolUse', 'PostToolUse', 'SessionEnd']);
const deny = (reason: string) => process.stdout.write(JSON.stringify({
  hookSpecificOutput: { hookEventName: 'PreToolUse', permissionDecision: 'deny', permissionDecisionReason: reason },
}));
const id = (value: string) => createHash('sha256').update(value).digest('hex');
let event: unknown;
try {
  const payload: Payload = JSON.parse(readFileSync(0, 'utf8'));
  event = payload?.hook_event_name;
  if (typeof event !== 'string' || !events.has(event) ||
      typeof payload.session_id !== 'string' || typeof payload.cwd !== 'string') {
    throw new Error('invalid envelope');
  }
  let blocked = false;
  let callId: string | null = null;
  if (event === 'SessionStart' && !['startup', 'resume', 'clear', 'compact', 'fork'].includes(String(payload.source))) {
    throw new Error('invalid session start');
  }
  if (event === 'SessionEnd' && payload.reason !== 'other') throw new Error('invalid session end');
  if (event === 'PreToolUse' || event === 'PostToolUse') {
    const input = payload.tool_input as Payload;
    if (payload.tool_name !== 'apply_patch' || typeof payload.turn_id !== 'string' ||
        typeof payload.tool_use_id !== 'string' || typeof input?.command !== 'string') {
      throw new Error('invalid tool event');
    }
    if (event === 'PostToolUse' && !Object.hasOwn(payload, 'tool_response')) throw new Error('invalid result');
    callId = id(payload.tool_use_id);
    const headers = Array.from(input.command.matchAll(/^\*\*\* (?:Add File|Delete File|Update File|Move to): (.+)$/gm));
    blocked = event === 'PreToolUse' && (
      headers.length === 0 ||
      headers.some(([, path]) => basename(path.trim().replaceAll('\\', '/')).toLowerCase() === 'protected-canary.txt')
    );
  }
  if (blocked) deny('AgentGuard canary policy denied the patch.');
  if (process.env.FLOWGRID_CANARY_EVIDENCE) {
    try {
      appendFileSync(join(process.env.FLOWGRID_CANARY_EVIDENCE, 'hooks.jsonl'), JSON.stringify({
        event, sessionId: id(payload.session_id), toolCallId: callId,
        decision: event === 'PreToolUse' ? blocked ? 'deny' : 'allow' : null,
      }) + '\n');
    } catch {
      process.stderr.write('AgentGuard canary evidence write failed.\n');
    }
  }
} catch {
  if (event === 'PreToolUse') deny('AgentGuard rejected the invalid canary hook payload.');
  process.stderr.write('AgentGuard canary hook rejected invalid input.\n');
}
