export const stages = ['understand', 'locate', 'verify', 'find-solution', 'implement', 'test'] as const;
export type Stage = typeof stages[number];
export type Evidence = { stage: Stage; eventId: string; outcome: 'pass' | 'fail' };
export type Workflow = { stage: number; status: 'open' | 'resolved' | 'escalated'; failures: number;
  evidence: Evidence[] };

export function advance(state: Workflow, evidence: Evidence, eventExists: (evidence: Evidence) => boolean): Workflow {
  if (state.status !== 'open' || stages[state.stage] !== evidence.stage ||
      !/^[a-f0-9]{64}$/.test(evidence.eventId) ||
      !['pass', 'fail'].includes(evidence.outcome) ||
      state.evidence.some(item => item.eventId === evidence.eventId) ||
      !eventExists(evidence)) throw Error('invalid-evidence');
  const history = [...state.evidence, evidence];
  if (evidence.outcome === 'fail') {
    const failures = state.failures + 1;
    return { ...state, failures, status: failures >= 3 ? 'escalated' : 'open', evidence: history };
  }
  const stage = state.stage + 1;
  return { ...state, stage, status: stage === stages.length ? 'resolved' : 'open', evidence: history };
}

export const recommendations: Record<string, string> = {
  destructive: 'Use a non-destructive edit or request a separate policy review.',
  sensitive: 'Use a synthetic fixture or sanitized configuration example.',
  protected: 'Edit an authorized fixture or ask its owner to review the change.',
  boundary: 'Use a resource within the authorized workspace.',
  tool: 'Use an approved tool with documented coverage.',
  repeat: 'Review the previous result before proposing a different authorized action.',
  budget: 'Summarize progress for the operator before continuing.',
  approval: 'Ask the operator to review the action through the native approval flow when available.',
  unsupported: 'Use an approved tool with supported input syntax.',
  internal: 'Check the local AgentGuard configuration and state store.',
};
