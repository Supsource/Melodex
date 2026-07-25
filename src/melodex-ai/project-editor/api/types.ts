import type { CorpusDocument } from '../../corpus/document/types';
import type { EditPlan, EditResult, EditScope } from '../types/ops';
import type { ApplyEditOptions } from '../runtime/history';
import type { ProjectEditor } from '../runtime/createProjectEditor';

export type { ApplyEditOptions };
export type { CreateProjectEditorOptions, ProjectEditor } from '../runtime/createProjectEditor';

/**
 * Stateless helpers surface for the AI Project Editor.
 * Prefer {@link ProjectEditor} for iterative sessions.
 */
export interface ProjectEditorApi {
  plan(
    document: CorpusDocument,
    instruction: string,
    scope?: EditScope,
  ): EditPlan;
  edit(
    document: CorpusDocument,
    instruction: string,
    options?: ApplyEditOptions,
  ): EditResult;
  createSession(document?: CorpusDocument): ProjectEditor;
}
