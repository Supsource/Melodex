import type { CorpusDocument } from '../../corpus/document/types';
import type {
  CorpusEditOp,
  EditPlan,
  EditResult,
  EditScope,
  ProjectEditorHistoryEntry,
} from '../types/ops';
import {
  applyCorpusEditOps,
  invertCorpusEditOps,
} from './applyOps';
import {
  appendTransformStep,
  cloneCorpusDocument,
  documentsEqual,
} from './clone';
import { planEdit } from './planEdit';

const MAX_HISTORY = 30;

export interface ApplyEditOptions {
  readonly scope?: EditScope;
  /** ISO timestamp for provenance; defaults to now. */
  readonly at?: string;
  /** Skip provenance transformHistory append. */
  readonly skipProvenance?: boolean;
}

/**
 * Plan + apply a natural-language edit. Preserves unaffected content.
 * Returns before/after + inverse ops for Melodex history.
 */
export function applyNaturalLanguageEdit(
  document: CorpusDocument,
  instruction: string,
  options: ApplyEditOptions = {},
): EditResult {
  const before = cloneCorpusDocument(document);
  const { plan, warnings } = planEdit(document, instruction, options.scope ?? {});
  return applyEditPlan(document, plan, { ...options, extraWarnings: warnings });
}

export function applyEditPlan(
  document: CorpusDocument,
  plan: EditPlan,
  options: ApplyEditOptions & { extraWarnings?: readonly string[] } = {},
): EditResult {
  const before = cloneCorpusDocument(document);
  const warnings = [...(options.extraWarnings ?? [])];

  if (plan.ops.length === 0) {
    return {
      document: before,
      plan,
      appliedOps: [],
      inverseOps: [],
      before,
      unchanged: true,
      warnings,
    };
  }

  let next = applyCorpusEditOps(before, plan.ops);

  // Musical equality ignores provenance (stamped below).
  const musicallyUnchanged = documentsEqual(
    { ...before, provenance: before.provenance },
    { ...next, provenance: before.provenance },
  );

  if (!options.skipProvenance) {
    next = appendTransformStep(
      next,
      'project_editor.apply',
      {
        instruction: plan.instruction,
        ops: plan.ops.map((o) => o.kind),
        summary: plan.summary,
      },
      options.at ?? new Date().toISOString(),
    );
  }

  return {
    document: next,
    plan,
    appliedOps: plan.ops,
    inverseOps: invertCorpusEditOps(plan.ops),
    before,
    unchanged: musicallyUnchanged,
    warnings,
  };
}

/**
 * Corpus-level command history for iterative AI editing.
 * Mirrors Studio snapshotCommand semantics so edits stay fully reversible.
 */
export class CorpusEditHistory {
  private entries: ProjectEditorHistoryEntry[] = [];
  private cursor = -1;

  get canUndo(): boolean {
    return this.cursor >= 0;
  }

  get canRedo(): boolean {
    return this.cursor < this.entries.length - 1;
  }

  get state(): {
    canUndo: boolean;
    canRedo: boolean;
    current: ProjectEditorHistoryEntry | null;
    past: ProjectEditorHistoryEntry[];
    future: ProjectEditorHistoryEntry[];
  } {
    return {
      canUndo: this.canUndo,
      canRedo: this.canRedo,
      current: this.cursor >= 0 ? this.entries[this.cursor]! : null,
      past: this.entries.slice(0, Math.max(0, this.cursor)),
      future: this.entries.slice(this.cursor + 1),
    };
  }

  clear(): void {
    this.entries = [];
    this.cursor = -1;
  }

  push(result: EditResult, label?: string): CorpusDocument {
    if (result.unchanged && result.appliedOps.length === 0) {
      return result.document;
    }
    const entry: ProjectEditorHistoryEntry = {
      id: `edit.${Date.now()}.${this.entries.length}`,
      label: label ?? result.plan.summary,
      instruction: result.plan.instruction,
      before: result.before,
      after: cloneCorpusDocument(result.document),
      inverseOps: result.inverseOps,
      timestamp: new Date().toISOString(),
    };
    this.entries = this.entries.slice(0, this.cursor + 1);
    this.entries.push(entry);
    this.cursor = this.entries.length - 1;
    if (this.entries.length > MAX_HISTORY) {
      const overflow = this.entries.length - MAX_HISTORY;
      this.entries = this.entries.slice(overflow);
      this.cursor = Math.max(0, this.cursor - overflow);
    }
    return entry.after;
  }

  undo(current: CorpusDocument): CorpusDocument | null {
    if (this.cursor < 0) return null;
    const entry = this.entries[this.cursor];
    if (!entry) return null;
    this.cursor -= 1;
    return cloneCorpusDocument(entry.before);
  }

  redo(current: CorpusDocument): CorpusDocument | null {
    if (this.cursor >= this.entries.length - 1) return null;
    this.cursor += 1;
    const entry = this.entries[this.cursor];
    if (!entry) return null;
    return cloneCorpusDocument(entry.after);
  }

  /** Apply inverse ops without popping history (op-level revert). */
  revertLastViaOps(current: CorpusDocument): CorpusDocument | null {
    if (this.cursor < 0) return null;
    const entry = this.entries[this.cursor];
    if (!entry) return null;
    const reverted = applyCorpusEditOps(current, entry.inverseOps);
    this.cursor -= 1;
    return reverted;
  }
}

/**
 * Build a Studio-compatible history label + before/after pair after bridging.
 * Use with `snapshotCommand(label, musicBefore, musicAfter)`.
 */
export function studioHistoryPayload(result: EditResult): {
  label: string;
  before: CorpusDocument;
  after: CorpusDocument;
  inverseOps: readonly CorpusEditOp[];
} {
  return {
    label: result.plan.summary || result.plan.instruction,
    before: result.before,
    after: result.document,
    inverseOps: result.inverseOps,
  };
}
