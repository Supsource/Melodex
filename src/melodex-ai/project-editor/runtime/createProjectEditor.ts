import type { CorpusDocument } from '../../corpus/document/types';
import type { EditPlan, EditResult, EditScope } from '../types/ops';
import type { ApplyEditOptions } from './history';
import { CorpusEditHistory, applyEditPlan, applyNaturalLanguageEdit } from './history';
import { planEdit } from './planEdit';
import { cloneCorpusDocument } from './clone';

export interface CreateProjectEditorOptions {
  /** Optional starting document for a session. */
  readonly document?: CorpusDocument;
}

/**
 * Session-oriented AI Project Editor.
 * Iterative NL edits with reversible corpus history (no audio, no full regen).
 */
export interface ProjectEditor {
  /** Current working document. */
  readonly document: CorpusDocument | null;
  readonly history: CorpusEditHistory;
  /** Load / replace the working document (does not clear history unless reset). */
  load(document: CorpusDocument, options?: { resetHistory?: boolean }): void;
  /** Plan only — no mutation. */
  plan(instruction: string, scope?: EditScope): EditPlan;
  /** Plan + apply + push history. */
  edit(instruction: string, options?: ApplyEditOptions): EditResult;
  /** Apply a pre-built plan. */
  applyPlan(plan: EditPlan, options?: ApplyEditOptions): EditResult;
  undo(): CorpusDocument | null;
  redo(): CorpusDocument | null;
}

export function createProjectEditor(
  options: CreateProjectEditorOptions = {},
): ProjectEditor {
  let current: CorpusDocument | null = options.document
    ? cloneCorpusDocument(options.document)
    : null;
  const history = new CorpusEditHistory();

  return {
    get document() {
      return current;
    },
    history,
    load(document, loadOpts) {
      current = cloneCorpusDocument(document);
      if (loadOpts?.resetHistory) {
        history.clear();
      }
    },
    plan(instruction, scope) {
      if (!current) {
        throw new Error('ProjectEditor has no document loaded.');
      }
      return planEdit(current, instruction, scope ?? {}).plan;
    },
    edit(instruction, editOpts) {
      if (!current) {
        throw new Error('ProjectEditor has no document loaded.');
      }
      const result = applyNaturalLanguageEdit(current, instruction, editOpts);
      current = history.push(result);
      return { ...result, document: current };
    },
    applyPlan(plan, editOpts) {
      if (!current) {
        throw new Error('ProjectEditor has no document loaded.');
      }
      const result = applyEditPlan(current, plan, editOpts);
      current = history.push(result);
      return { ...result, document: current };
    },
    undo() {
      if (!current) return null;
      const prev = history.undo(current);
      if (prev) current = prev;
      return prev;
    },
    redo() {
      if (!current) return null;
      const next = history.redo(current);
      if (next) current = next;
      return next;
    },
  };
}
