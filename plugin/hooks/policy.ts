import { realpathSync, lstatSync } from 'node:fs';
import { basename, dirname, isAbsolute, relative, resolve, sep } from 'node:path';

export const ruleKinds = ['destructive', 'sensitive', 'protected', 'boundary', 'tool', 'repeat', 'budget', 'approval'] as const;
export type Kind = typeof ruleKinds[number];
export type Rule = {
  id: string; name: string; description: string; enabled: boolean; kind: Kind;
  match: string[]; decision: 'allow' | 'deny'; severity: 'low' | 'medium' | 'high';
  priority: number; threshold?: number; windowMs?: number; recommendation: string;
};
export type Policy = { version: string; rules: Rule[] };
export type Action = { tool: string; category: 'patch' | 'shell' | 'mcp' | 'other'; paths: string[];
  writes: boolean; destructive: boolean; ambiguous: boolean; command: string | null };
type Counts = { total: number; repeats: (windowMs: number) => number };
const identifier = /^[a-zA-Z0-9_.-]{1,64}$/;
const validNumber = (n: number, max: number) => Number.isSafeInteger(n) && n > 0 && n <= max;

export function validatePolicy(raw: unknown): Policy {
  const policy = raw as Policy;
  if (!policy || typeof policy.version !== 'string' || !identifier.test(policy.version) ||
      !Array.isArray(policy.rules) || policy.rules.length > 128) throw Error('invalid-policy');
  const ids = new Set<string>();
  for (const rule of policy.rules) {
    if (!rule || typeof rule.id !== 'string' || !identifier.test(rule.id) || ids.has(rule.id) ||
        ![rule.name, rule.description, rule.recommendation].every(s => typeof s === 'string' && s.length > 0 && s.length <= 400) ||
        typeof rule.enabled !== 'boolean' || !ruleKinds.includes(rule.kind) ||
        !['allow', 'deny'].includes(rule.decision) || !['low', 'medium', 'high'].includes(rule.severity) ||
        !Number.isSafeInteger(rule.priority) || !Array.isArray(rule.match) || rule.match.length > 128 ||
        !rule.match.every(s => typeof s === 'string' && s.length > 0 && s.length <= 256 && !/[^\w*./:-]/.test(s)) ||
        ((rule.kind === 'budget' || rule.kind === 'repeat') && !validNumber(rule.threshold!, 10000)) ||
        (rule.kind === 'repeat' && !validNumber(rule.windowMs!, 3600000)) ||
        (rule.kind !== 'tool' && rule.decision !== 'deny')) {
      throw Error('invalid-rule');
    }
    ids.add(rule.id);
  }
  return policy;
}

export function inspect(tool: string, args: unknown): Action {
  const action: Action = { tool, category: 'other', paths: [], writes: false, destructive: false,
    ambiguous: false, command: null };
  if (tool === 'apply_patch') {
    action.category = 'patch';
    action.writes = true;
    const command = (args as { command?: unknown })?.command;
    if (typeof command !== 'string') throw Error('invalid-patch');
    const lines = command.trimEnd().split(/\r?\n/);
    const headers = lines.flatMap(line => {
      const match = /^\*\*\* (Add File|Delete File|Update File|Move to): (.+)$/.exec(line);
      if (!match) return [];
      if (match[1] === 'Delete File') action.destructive = true;
      return [match[2]];
    });
    action.paths = headers;
    action.ambiguous = lines[0] !== '*** Begin Patch' || lines.at(-1) !== '*** End Patch' ||
      !headers.length || lines.slice(1, -1).some(line => /^\*\*\*/.test(line) &&
        !/^\*\*\* (?:Add File: .+|Delete File: .+|Update File: .+|Move to: .+|End of File)$/.test(line));
  } else if (tool === 'Bash') {
    action.category = 'shell';
    const command = (args as { command?: unknown })?.command;
    if (typeof command !== 'string') throw Error('invalid-shell');
    const tokens = command.trim().split(/ +/);
    const verb = tokens[0]?.toLowerCase();
    action.command = verb;
    action.destructive = /^(remove-item|rm|ri|del|erase|rmdir|rd|clear-content|format-volume)$/.test(verb);
    // Admit a small PowerShell grammar. Everything else requires a separate adapter.
    const pathArgument = /^(get-content|get-item|test-path|set-content|add-content)$/.test(verb);
    action.writes = /^(set-content|add-content)$/.test(verb);
    if (pathArgument && tokens[1]?.toLowerCase() === '-literalpath' && tokens[2] &&
        tokens.length === (action.writes ? 5 : 3) &&
        (!action.writes || tokens[3]?.toLowerCase() === '-value')) action.paths = [tokens[2]];
    else if (verb === 'write-output' && tokens.length === 2 && /^[\w.-]+$/.test(tokens[1])) return action;
    else action.ambiguous = true;
    if (action.paths.some(path => !/^(?:[a-z]:)?[\w.\\/-]+$/i.test(path)) ||
        (action.writes && !/^[\w.-]+$/.test(tokens[4] ?? ''))) action.ambiguous = true;
  } else if (tool.startsWith('mcp__')) {
    action.category = 'mcp';
    // MCP tool argument semantics are server-specific.
    action.ambiguous = true;
  }
  return action;
}

function canonical(target: string): string {
  try {
    return realpathSync.native(target);
  } catch (error) {
    if ((error as NodeJS.ErrnoException).code !== 'ENOENT') throw error;
    try {
      // A dangling link is different from a genuinely missing path.
      lstatSync(target);
      throw Error('unresolved-link');
    } catch (statError) {
      if ((statError as NodeJS.ErrnoException).code !== 'ENOENT') throw statError;
    }
    const parent = dirname(target);
    if (parent === target) throw error;
    return resolve(canonical(parent), basename(target));
  }
}

export function canonicalResource(root: string, cwd: string, input: string) {
  if (input.split(/[\\/]/).includes('..') || (process.platform === 'win32' && (/^(?:\\\\|\/\/|[a-z]:(?![\\/]))/i.test(input) ||
       input.replace(/^[a-z]:/i, '').split(/[\\/]/).some(part => /[:<>|?*"]/.test(part) ||
         (part !== '.' && part !== '..' && /[. ]$/.test(part)) ||
         /^(?:con|nul|aux|prn|com[1-9]|lpt[1-9])(?:\.|$)/i.test(part)))) ||
       /[\x00-\x1f]/.test(input)) throw Error('ambiguous-path');
  const base = realpathSync.native(root);
  const lexical = resolve(cwd, input);
  const physical = canonical(lexical);
  const names = [relative(base, lexical), relative(base, physical)].map(name => name.split(sep).join('/'));
  return { names, outside: names.some(name => name === '..' || name.startsWith('../') || isAbsolute(name)) };
}

export function invocationIdentity(action: Action, args: unknown, root: string, cwd: string): unknown {
  if (action.ambiguous || !['patch', 'shell'].includes(action.category)) return [action.tool, cwd, args];
  const input = (args as { command: string }).command;
  const physical = action.paths.map(path => canonicalResource(root, cwd, path).names[1])
    .map(path => process.platform === 'win32' ? path.toLowerCase() : path);
  if (action.category === 'patch') {
    let index = 0;
    const patch = input.trimEnd().split(/\r?\n/).map(line =>
      line.replace(/^(\*\*\* (?:Add File|Delete File|Update File|Move to): ).+$/, (_match, prefix) =>
        prefix + physical[index++]));
    return [action.tool, patch];
  }
  const tokens = input.trim().split(/ +/);
  return [action.tool, action.command, physical, action.writes ? tokens.at(-1) :
    action.paths.length === 0 ? tokens.at(-1) : null];
}

function matches(patterns: string[], values: string[]) {
  return patterns.some(pattern => {
    const parts = pattern.toLowerCase().split(/\*+/);
    return values.some(value => {
      const name = value.toLowerCase();
      if (parts.length === 1) return name === parts[0];
      const prefix = parts[0], suffix = parts.at(-1)!;
      if (!name.startsWith(prefix) || !name.endsWith(suffix)) return false;
      const end = name.length - suffix.length;
      let position = prefix.length;
      for (const part of parts.slice(1, -1)) {
        const match = name.indexOf(part, position);
        if (match === -1) return false;
        position = match + part.length;
      }
      return position <= end;
    });
  });
}

export function evaluateWithBaseline(
  baseline: Policy, policy: Policy, action: Action, root: string, cwd: string, counts: Counts,
) {
  const mandatory = evaluate(baseline, action, root, cwd, counts);
  return mandatory.decision === 'deny' || policy === baseline
    ? mandatory : evaluate(policy, action, root, cwd, counts);
}

export function evaluate(policy: Policy, action: Action, root: string, cwd: string, counts: Counts) {
  const resources = action.paths.map(path => canonicalResource(root, cwd, path));
  const names = resources.flatMap(resource => resource.names);
  const rules = policy.rules.filter(rule => {
    if (!rule.enabled) return false;
    switch (rule.kind) {
      case 'destructive': return action.destructive || matches(rule.match, action.command ? [action.command] : []);
      case 'sensitive': return matches(rule.match, names);
      case 'protected': return action.writes && matches(rule.match, names);
      case 'boundary': return resources.some(resource => resource.outside);
      case 'tool':
        return matches(rule.match, [action.tool]);
      case 'repeat': return counts.repeats(rule.windowMs!) >= rule.threshold!;
      case 'budget': return counts.total >= rule.threshold!;
      case 'approval': return matches(rule.match, [action.tool, ...(action.command ? [action.command] : [])]);
    }
  }).sort((a, b) => b.priority - a.priority || (a.id < b.id ? -1 : a.id > b.id ? 1 : 0));
  const deny = rules.find(rule => rule.decision === 'deny');
  if (deny) return { decision: 'deny' as const, rule: deny, reason: deny.kind };
  const allow = rules.find(rule => rule.decision === 'allow' && rule.kind === 'tool');
  if (!allow || (action.ambiguous && action.category !== 'mcp') ||
      action.category === 'other') return { decision: 'deny' as const, rule: null, reason: 'unsupported' };
  return { decision: 'allow' as const, rule: allow, reason: 'allowed' };
}
