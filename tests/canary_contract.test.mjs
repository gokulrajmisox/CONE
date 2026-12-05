import assert from 'node:assert/strict';
import { spawnSync } from 'node:child_process';
import { mkdirSync, readFileSync } from 'node:fs';
import { join } from 'node:path';
import { randomUUID } from 'node:crypto';
import { fileURLToPath } from 'node:url';
import test from 'node:test';

const root = fileURLToPath(new URL('../', import.meta.url));
const handler = join(root, 'plugin', 'hooks', 'canary.ts');
const payload = {
  hook_event_name: 'PreToolUse',
  session_id: 'test-session',
  turn_id: 'test-turn',
  tool_use_id: 'test-call',
  tool_name: 'apply_patch',
  cwd: root,
};

function invoke(input) {
  const evidenceDir = join(root, 'tests', '.day1-live', 'contract', randomUUID());
  mkdirSync(evidenceDir, { recursive: true });
  const result = spawnSync(process.execPath, [handler], {
    input: JSON.stringify(input),
    encoding: 'utf8',
    env: { ...process.env, FLOWGRID_CANARY_EVIDENCE: evidenceDir },
  });
  assert.equal(result.status, 0, result.stderr);
  return { ...result, evidenceDir };
}

test('ordinary canary patch has no control output', () => {
  const result = invoke({ ...payload, tool_input: { command: '*** Update File: ordinary.txt' } });
  assert.equal(result.stdout, '');
  assert.equal(result.stderr, '');
});

test('protected canary patch returns the native denial shape', () => {
  const result = invoke({
    ...payload,
    tool_input: { command: '*** Update File: relative\\PROTECTED-CANARY.TXT' },
  });
  assert.equal(JSON.parse(result.stdout).hookSpecificOutput.permissionDecision, 'deny');
  assert.equal(result.stderr, '');
});

test('invalid pre-tool payload returns a fixed denial without leaking input', () => {
  const result = invoke({ ...payload, tool_input: 'synthetic-confidential-input' });
  assert.equal(JSON.parse(result.stdout).hookSpecificOutput.permissionDecision, 'deny');
  assert.doesNotMatch(result.stdout + result.stderr, /synthetic-confidential-input/);
});

test('post-tool evidence excludes result bodies, arguments, paths, and raw IDs', () => {
  const result = invoke({
    ...payload,
    hook_event_name: 'PostToolUse',
    tool_input: { command: '*** Update File: confidential-path.txt' },
    tool_response: 'synthetic-secret',
  });
  const evidence = readFileSync(join(result.evidenceDir, 'hooks.jsonl'), 'utf8');
  assert.doesNotMatch(evidence, /synthetic-secret|confidential-path|test-session|test-call/);
  const event = JSON.parse(evidence);
  assert.deepEqual(Object.keys(event), ['event', 'sessionId', 'toolCallId', 'decision']);
  assert.match(event.toolCallId, /^[a-f0-9]{64}$/);
});
