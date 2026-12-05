import assert from 'node:assert/strict';
import { spawn, spawnSync } from 'node:child_process';
import { randomUUID, createHash } from 'node:crypto';
import { mkdirSync, readFileSync, symlinkSync } from 'node:fs';
import { join } from 'node:path';
import { performance } from 'node:perf_hooks';
import { fileURLToPath } from 'node:url';
import { DatabaseSync } from 'node:sqlite';
import test from 'node:test';
import { evaluate, evaluateWithBaseline, inspect, validatePolicy } from '../plugin/hooks/policy.ts';
import { advance, stages } from '../plugin/hooks/incidents.ts';
import { advanceIncident } from '../plugin/hooks/store.ts';

const root = fileURLToPath(new URL('../', import.meta.url));
const hook = join(root, 'plugin', 'hooks', 'runtime.ts');
const policy = validatePolicy(JSON.parse(readFileSync(join(root, 'plugin', 'policy', 'default.json'), 'utf8')));
const measurements = { total: 0, repeats: () => 0 };
const patch = command => inspect('apply_patch', { command });
const shell = command => inspect('Bash', { command });
const edit = path => '*** Begin Patch\n*** Update File: ' + path + '\n@@\n-before\n+after\n*** End Patch';
const decide = (action, config = policy, counts = measurements) => evaluate(config, action, root, root, counts);

test('an approved overlay cannot remove baseline file or budget restrictions', () => {
  const overlay = {version: 'integration-overlay', rules: policy.rules.filter(rule => rule.kind === 'tool')};
  const protectedAction = patch(edit('protected-canary.txt'));
  assert.equal(evaluate(overlay, protectedAction, root, root, measurements).decision, 'allow');
  assert.equal(evaluateWithBaseline(policy, overlay, protectedAction, root, root, measurements).reason, 'protected');
  const overBudget = {total: 200, repeats: () => 0};
  assert.equal(evaluateWithBaseline(policy, overlay, patch(edit('ordinary.txt')), root, root, overBudget).reason, 'budget');
});

function fixture() {
  const path = join(root, 'tests', '.day1-live', 'production-tests', randomUUID());
  mkdirSync(path, { recursive: true });
  return path;
}

function payload(session = 'session-1', call = 'call-1', toolName = 'apply_patch', command = edit('ordinary.txt')) {
  return {
    hook_event_name: 'PreToolUse', session_id: session, turn_id: 'turn-1', tool_name: toolName,
    tool_use_id: call, cwd: root, tool_input: { command },
  };
}

function hookArgs(input, path, event) {
  return {
    args: ['--disable-warning=ExperimentalWarning', hook, event],
    options: { env: { ...process.env, FLOWGRID_WORKSPACE_ROOT: root, FLOWGRID_STATE_DIR: path,
      FLOWGRID_POLICY_PATH: '' } },
    stdin: JSON.stringify(input),
  };
}

function invoke(input, path, event = input.hook_event_name) {
  const { args, options, stdin } = hookArgs(input, path, event);
  const result = spawnSync(process.execPath, args, { ...options, input: stdin, encoding: 'utf8' });
  assert.equal(result.status, 0, result.stderr);
  return result;
}

function concurrent(input, path) {
  const { args, options, stdin } = hookArgs(input, path, input.hook_event_name);
  return new Promise((resolve, reject) => {
    const child = spawn(process.execPath, args, options);
    let stdout = '';
    child.stdout.on('data', chunk => { stdout += chunk; });
    child.on('error', reject);
    child.on('close', code => code === 0 ? resolve(stdout) : reject(Error('hook failed')));
    child.stdin.end(stdin);
  });
}

function dbRead(path, table) {
  const db = new DatabaseSync(join(path, 'agentguard.sqlite'), { readOnly: true });
  try { return db.prepare('SELECT payload FROM ' + table + ' ORDER BY rowid').all().map(row => JSON.parse(row.payload)); }
  finally { db.close(); }
}

test('policy validates its version and rules', () => assert.equal(policy.rules.length, 8));
test('invalid policies and duplicate rule IDs are rejected', () => {
  for (const value of [null, { ...policy, rules: [...policy.rules, policy.rules[0]] },
    { ...policy, rules: [{ ...policy.rules[5], windowMs: 0 }] }]) assert.throws(() => validatePolicy(value));
});
test('disabled protected rule is ignored', () => {
  const config = { ...policy, rules: policy.rules.map(rule => rule.id === 'FG-P003' ? { ...rule, enabled: false } : rule) };
  assert.equal(decide(patch(edit('protected-canary.txt')), config).decision, 'allow');
});
test('ordinary patch is allowed and protected patch wins over the tool allow', () => {
  assert.equal(decide(patch(edit('ordinary.txt'))).decision, 'allow');
  assert.equal(decide(patch(edit('PROTECTED-CANARY.TXT'))).rule.id, 'FG-P003');
});
test('an explicit tool deny beats a higher-priority allow', () => {
  const config = { ...policy, rules: [...policy.rules, { ...policy.rules[4], id: 'custom-deny', decision: 'deny', priority: -10 }] };
  assert.equal(decide(patch(edit('ordinary.txt')), config).rule.id, 'custom-deny');
});
test('destructive and ambiguous PowerShell forms are blocked', () => {
  assert.equal(decide(shell('Remove-Item -LiteralPath ordinary.txt')).reason, 'destructive');
  assert.equal(decide(shell('Get-Content -LiteralPath ordinary.txt; Write-Output side-effect')).reason, 'unsupported');
});
test('literal safe PowerShell command and relative path are supported', () => {
  assert.equal(decide(shell('Write-Output ready')).decision, 'allow');
  assert.equal(decide(shell('Get-Content -LiteralPath ./ordinary.txt')).decision, 'allow');
});
test('sensitive file patterns cover protected reads and patch writes', () => {
  assert.equal(decide(shell('Get-Content -LiteralPath settings/.ENV')).reason, 'sensitive');
  assert.equal(decide(patch(edit('settings/.env'))).reason, 'sensitive');
});
test('canonical boundaries reject an outside fixture and traversal', () => {
  const inside = fixture();
  const outside = fixture();
  assert.equal(evaluate(policy, patch(edit(join(outside, 'ordinary.txt'))), inside, inside, measurements).reason, 'boundary');
  assert.throws(() => decide(patch(edit('../ordinary.txt'))), /ambiguous-path/);
});
test('junction or symlink targets outside the selected root are blocked', () => {
  const inside = fixture();
  const outside = fixture();
  symlinkSync(outside, join(inside, 'alias'), process.platform === 'win32' ? 'junction' : 'dir');
  assert.equal(evaluate(policy, patch(edit('alias/target.txt')), inside, inside, measurements).reason, 'boundary');
});
test('opaque MCP tool is denied by default', () => assert.equal(decide(inspect('mcp__unknown__action', {})).decision, 'deny'));
test('repeat and budget rules use configured thresholds', () => {
  const action = patch(edit('ordinary.txt'));
  assert.equal(decide(action, policy, { total: 3, repeats: () => 3 }).reason, 'repeat');
  assert.equal(decide(action, policy, { total: 200, repeats: () => 0 }).reason, 'budget');
});
test('approval-sensitive shell operation is denied and native requests defer', () => {
  assert.equal(decide(shell('Set-Content -LiteralPath ordinary.txt -Value after')).reason, 'approval');
  const path = fixture();
  const request = { ...payload(), hook_event_name: 'PermissionRequest' };
  assert.equal(invoke(request, path).stdout, '');
  assert.equal(dbRead(path, 'events')[0].executionStatus, 'pending-approval');
});
test('malformed pre-tool input is denied without reflecting diagnostics', () => {
  const result = invoke({ hook_event_name: 'PreToolUse', secret: 'fake-password' }, fixture());
  assert.match(result.stdout, /"permissionDecision":"deny"/);
  assert.doesNotMatch(result.stdout + result.stderr, /fake-password/);
});
test('concurrent sessions and duplicate inputs maintain independent repeat limits', async () => {
  const path = fixture();
  const first = await Promise.all([concurrent(payload('alpha', '1'), path), concurrent(payload('beta', '1'), path)]);
  assert.deepEqual(first, ['', '']);
  assert.equal(invoke(payload('alpha', '1'), path).stdout, '');
  assert.equal(invoke(payload('alpha', '2', 'apply_patch', edit('./ordinary.txt')), path).stdout, '');
  assert.equal(invoke(payload('alpha', '3'), path).stdout, '');
  assert.match(invoke(payload('alpha', '4'), path).stdout, /repeat/);
  assert.equal(invoke(payload('beta', '2'), path).stdout, '');
  assert.equal(dbRead(path, 'events').length, 6);
});
test('policy denial produces a linked incident with sanitized telemetry', () => {
  const path = fixture();
  const input = payload('fake-session-secret', 'fake-call-secret', 'apply_patch',
    edit('protected-canary.txt').replace('+after', '+fake-source-secret'));
  assert.match(invoke(input, path).stdout, /protected/);
  const [event] = dbRead(path, 'events');
  const [incident] = dbRead(path, 'incidents');
  assert.equal(event.incidentId, incident.incidentId);
  assert.equal(incident.workflow.status, 'open');
  assert.deepEqual(Object.keys(event).sort(), [
    'schemaVersion', 'eventId', 'eventType', 'timestamp', 'sessionId', 'toolCallId', 'toolName',
    'actionCategory', 'decision', 'executionStatus', 'policyId', 'policyVersion', 'severity',
    'incidentId', 'sanitizedResource', 'reasonCode', 'durationMs', 'tokenUsage',
    'hookElapsedMs', 'sessionCallCount', 'repetitionCount',
  ].sort());
  assert.doesNotMatch(JSON.stringify([event, incident]), /fake-|protected-canary\.txt/);
});
test('telemetry writer failure leaves allow and deny decisions intact', () => {
  const path = fixture();
  invoke(payload(), path);
  const db = new DatabaseSync(join(path, 'agentguard.sqlite'));
  db.exec("CREATE TRIGGER reject_event BEFORE INSERT ON events BEGIN SELECT RAISE(ABORT,'fixture failure'); END;");
  db.close();
  const allowed = invoke(payload('session', 'ordinary'), path);
  const denied = invoke(payload('session', 'blocked', 'apply_patch', edit('protected-canary.txt')), path);
  assert.equal(allowed.stdout, '');
  assert.match(allowed.stderr, /telemetry write failed/);
  assert.match(denied.stdout, /protected/);
});
test('model telemetry retains numeric usage and drops raw errors', () => {
  const path = fixture();
  const input = { ...payload(), hook_event_name: 'PostModelRequest', request_id: 'sample', attempt_number: 1,
    status: 'failed', error: 'fake-private-error', token_usage: { input_tokens: 10, output_tokens: 2 } };
  invoke(input, path);
  const [event] = dbRead(path, 'events');
  assert.deepEqual(event.tokenUsage, { input: 10, output: 2 });
  assert.equal(event.durationMs, null);
  assert.doesNotMatch(JSON.stringify(event), /fake-private-error/);
});
test('workflow requires ordered, unique evidence and successful tests', () => {
  let state = { stage: 0, status: 'open', failures: 0, evidence: [] };
  const event = number => createHash('sha256').update(String(number)).digest('hex');
  const exists = () => true;
  assert.throws(() => advance(state, { stage: 'test', eventId: event(1), outcome: 'pass' }, exists));
  assert.throws(() => advance(state, { stage: 'understand', eventId: '', outcome: 'pass' }, exists));
  assert.throws(() => advance(state, { stage: 'understand', eventId: event(1), outcome: 'pass' }, () => false));
  for (const [index, stage] of stages.entries()) {
    if (stage === 'test') {
      state = advance(state, { stage, eventId: event(100), outcome: 'fail' }, exists);
      assert.equal(state.status, 'open');
    }
    state = advance(state, { stage, eventId: event(index), outcome: 'pass' }, exists);
  }
  assert.equal(state.status, 'resolved');
});
test('three unsuccessful workflow attempts escalate', () => {
  let state = { stage: 0, status: 'open', failures: 0, evidence: [] };
  for (const digit of ['a', 'b', 'c']) {
    state = advance(state, { stage: 'understand', eventId: digit.repeat(64), outcome: 'fail' }, () => true);
  }
  assert.equal(state.status, 'escalated');
});
test('persisted transitions reject invented and cross-session evidence', () => {
  const path = fixture();
  invoke(payload('owner', 'protected', 'apply_patch', edit('protected-canary.txt')), path);
  invoke(payload('other', '1'), path);
  const [incident] = dbRead(path, 'incidents');
  const [actual, unrelated] = dbRead(path, 'events');
  const db = new DatabaseSync(join(path, 'agentguard.sqlite'));
  try {
    const evidence = eventId => ({ stage: 'understand', eventId, outcome: 'pass' });
    assert.throws(() => advanceIncident(db, incident.incidentId, evidence('1'.repeat(64))), /invalid-evidence/);
    assert.throws(() => advanceIncident(db, incident.incidentId, evidence(unrelated.eventId)), /invalid-evidence/);
    assert.equal(advanceIncident(db, incident.incidentId, evidence(actual.eventId)).stage, 1);
    assert.equal(dbRead(path, 'incidents')[0].workflow.stage, 1);
  } finally { db.close(); }
});
test('measure local evaluation separately from direct process overhead', context => {
  const action = patch(edit('ordinary.txt'));
  const path = fixture();
  for (let i = 0; i < 100; i++) decide(action);
  const start = performance.now();
  for (let i = 0; i < 1000; i++) decide(action);
  context.diagnostic('local mean ms: ' + ((performance.now() - start) / 1000).toFixed(3));
  const hookStart = performance.now();
  invoke(payload(), path);
  context.diagnostic('one direct runtime process ms: ' + (performance.now() - hookStart).toFixed(1));
  const startup = performance.now();
  assert.equal(spawnSync(process.execPath, ['-e', '']).status, 0);
  context.diagnostic('one empty Node process ms: ' + (performance.now() - startup).toFixed(1));
});
