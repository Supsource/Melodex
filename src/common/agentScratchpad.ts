/**
 * Agent working memory ("scratchpad").
 *
 * A small, LLM-maintained, round-persistent record of what the agent is
 * trying to do and what it has learned so far. It lives for the duration of
 * one user turn (not persisted across turns) and is rendered into the system
 * prompt every round, alongside the project snapshot.
 *
 * The agent reads and writes it through the `agent_memory` DAW tool. Nothing
 * in product code mutates it except that tool handler and the per-turn reset
 * in the agent loop. Keeping writes behind a tool means every mutation is
 * logged in the conversation history and the model is explicit about what it
 * remembers — no hidden state.
 *
 * This file is **pure**: no electron, no renderer, no project state. Safe to
 * import from both main and renderer processes.
 */

/** One entry in the "what I've already tried" log. */
export interface AgentScratchpadTry {
  /** Short description of the step (what the agent attempted). */
  step: string;
  /** One-line outcome: "ok", "failed: …", "produced 24 bars of drums", etc. */
  outcome: string;
}

export interface AgentScratchpad {
  /** The user's intent, in the agent's own words. */
  goal: string;
  /** Ordered high-level steps the agent plans to take. */
  plan: string[];
  /** Steps already attempted this turn, with their observed outcomes. */
  tried: AgentScratchpadTry[];
  /** Immediate next actions. First entry is what the agent will do now. */
  next: string[];
  /** Free-form observations / open questions. */
  notes: string[];
  /** ISO timestamp of the last mutation; empty on a fresh scratchpad. */
  updatedAt: string;
}

export function emptyScratchpad(): AgentScratchpad {
  return { goal: '', plan: [], tried: [], next: [], notes: [], updatedAt: '' };
}

export function isScratchpadEmpty(s: AgentScratchpad): boolean {
  return (
    s.goal.length === 0 &&
    s.plan.length === 0 &&
    s.tried.length === 0 &&
    s.next.length === 0 &&
    s.notes.length === 0
  );
}

/** Hard caps so the scratchpad can't grow without bound inside one turn. */
const LIMITS = {
  goalChars: 400,
  itemChars: 240,
  planItems: 12,
  nextItems: 8,
  tried: 40,
  notes: 20
} as const;

function clip(s: string, n: number): string {
  const t = String(s ?? '').trim();
  return t.length > n ? t.slice(0, n - 1) + '…' : t;
}

function arrayOfStrings(x: unknown): string[] {
  if (!Array.isArray(x)) return [];
  const out: string[] = [];
  for (const v of x) {
    if (typeof v === 'string') {
      const t = clip(v, LIMITS.itemChars);
      if (t) out.push(t);
    }
  }
  return out;
}

/** Narrow the action string into the supported set. */
export type AgentMemoryAction =
  | 'set_goal'
  | 'set_plan'
  | 'log_tried'
  | 'set_next'
  | 'note'
  | 'show'
  | 'clear';

const ACTIONS: ReadonlySet<AgentMemoryAction> = new Set([
  'set_goal',
  'set_plan',
  'log_tried',
  'set_next',
  'note',
  'show',
  'clear'
]);

export function parseAgentMemoryAction(x: unknown): AgentMemoryAction | null {
  if (typeof x !== 'string') return null;
  return ACTIONS.has(x as AgentMemoryAction) ? (x as AgentMemoryAction) : null;
}

/**
 * Apply one `agent_memory` tool call to the current scratchpad and return
 * the next state plus a human-readable one-line summary suitable for the
 * tool-result message the agent reads next round.
 */
export function applyAgentMemory(
  current: AgentScratchpad,
  action: AgentMemoryAction,
  input: Record<string, unknown>,
  nowIso: string = new Date().toISOString()
): { next: AgentScratchpad; summary: string } {
  const base: AgentScratchpad = { ...current, updatedAt: nowIso };

  switch (action) {
    case 'set_goal': {
      const goal = clip(typeof input.goal === 'string' ? input.goal : '', LIMITS.goalChars);
      return { next: { ...base, goal }, summary: goal ? `Goal set: "${goal}"` : 'Goal cleared.' };
    }
    case 'set_plan': {
      const plan = arrayOfStrings(input.plan).slice(0, LIMITS.planItems);
      return {
        next: { ...base, plan },
        summary: plan.length ? `Plan set (${plan.length} step${plan.length === 1 ? '' : 's'}).` : 'Plan cleared.'
      };
    }
    case 'log_tried': {
      const step = clip(typeof input.step === 'string' ? input.step : '', LIMITS.itemChars);
      const outcome = clip(typeof input.outcome === 'string' ? input.outcome : '', LIMITS.itemChars);
      if (!step) return { next: base, summary: 'log_tried needs a `step`.' };
      const tried = [...base.tried, { step, outcome: outcome || 'ok' }].slice(-LIMITS.tried);
      return { next: { ...base, tried }, summary: `Logged attempt: ${step} → ${outcome || 'ok'}` };
    }
    case 'set_next': {
      const next = arrayOfStrings(input.next).slice(0, LIMITS.nextItems);
      return {
        next: { ...base, next },
        summary: next.length ? `Next actions queued (${next.length}).` : 'Next actions cleared.'
      };
    }
    case 'note': {
      const text = clip(typeof input.text === 'string' ? input.text : '', LIMITS.itemChars);
      if (!text) return { next: base, summary: 'note needs `text`.' };
      const notes = [...base.notes, text].slice(-LIMITS.notes);
      return { next: { ...base, notes }, summary: `Note added: ${text}` };
    }
    case 'show': {
      return { next: current, summary: renderScratchpad(current) || '(scratchpad is empty)' };
    }
    case 'clear': {
      return { next: emptyScratchpad(), summary: 'Scratchpad cleared.' };
    }
  }
}

/**
 * Render the scratchpad as the markdown block injected into the system
 * message every round. Returns an empty string when there is nothing to
 * say, so callers can conditionally append.
 */
export function renderScratchpad(s: AgentScratchpad): string {
  if (isScratchpadEmpty(s)) return '';
  const lines: string[] = ['AGENT WORKING MEMORY:'];
  if (s.goal) lines.push(`- Goal: ${s.goal}`);
  if (s.plan.length > 0) {
    lines.push('- Plan:');
    s.plan.forEach((step, i) => lines.push(`  ${i + 1}. ${step}`));
  }
  if (s.tried.length > 0) {
    lines.push('- Tried so far:');
    // Only the last 10 attempts; older ones are context, not instruction.
    const shown = s.tried.slice(-10);
    shown.forEach((t) => lines.push(`  • ${t.step} → ${t.outcome}`));
  }
  if (s.next.length > 0) {
    lines.push('- Next:');
    s.next.forEach((step, i) => lines.push(`  ${i + 1}. ${step}`));
  }
  if (s.notes.length > 0) {
    lines.push('- Notes:');
    s.notes.slice(-8).forEach((n) => lines.push(`  • ${n}`));
  }
  return lines.join('\n');
}

/**
 * Narrow a `JsonValue`-ish bag (what we stash in `project.metadata`) back
 * into a typed scratchpad. Tolerates missing/legacy shapes.
 */
export function readScratchpadFromUnknown(x: unknown): AgentScratchpad {
  if (!x || typeof x !== 'object') return emptyScratchpad();
  const o = x as Record<string, unknown>;
  const tried: AgentScratchpadTry[] = Array.isArray(o.tried)
    ? (o.tried as unknown[]).flatMap((entry) => {
        if (!entry || typeof entry !== 'object') return [];
        const e = entry as Record<string, unknown>;
        const step = clip(typeof e.step === 'string' ? e.step : '', LIMITS.itemChars);
        const outcome = clip(typeof e.outcome === 'string' ? e.outcome : '', LIMITS.itemChars);
        return step ? [{ step, outcome: outcome || 'ok' }] : [];
      })
    : [];
  return {
    goal: clip(typeof o.goal === 'string' ? o.goal : '', LIMITS.goalChars),
    plan: arrayOfStrings(o.plan).slice(0, LIMITS.planItems),
    tried: tried.slice(-LIMITS.tried),
    next: arrayOfStrings(o.next).slice(0, LIMITS.nextItems),
    notes: arrayOfStrings(o.notes).slice(-LIMITS.notes),
    updatedAt: typeof o.updatedAt === 'string' ? o.updatedAt : ''
  };
}
