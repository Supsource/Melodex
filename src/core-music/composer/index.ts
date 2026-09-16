export type {
  CompileResult,
  ComposerCoverageEntry,
  ComposerCoverageSource,
  ComposerFallback,
  ComposerGenerationContext,
  ComposerIssue,
  ComposerPhrase,
  ComposerRequest,
  ComposerScore,
  ComposerSectionMaterial,
  ComposerSectionSpec,
  ComposerSource,
  ComposerTrackId,
  ComposerVariation,
  CompositionMode,
  MusicalCheck,
  MusicalCheckContext,
} from './types';

export {
  COMPOSER_PHRASE_SCHEMA,
  COMPOSER_SCORE_SCHEMA,
  COMPOSER_SECTION_MATERIAL_SCHEMA,
  COMPOSITION_MODE_SCHEMA,
  parseComposerPhrase,
  parseComposerScore,
} from './schema';

export { parsePhrase } from './parse';
export { compilePhrase, compilePhraseForSection, composerTrackForRole, lookupPhrase } from './compile';
export { runMusicalChecks, MUSICAL_CHECKS } from './musicalChecks';
export {
  getComposerGenerationContext,
  recordCoverage,
  recordFallback,
  recordIssue,
  resolveCompositionMode,
} from './context';
export { resolveRoleNotes } from './resolveRoleNotes';
export type { ResolveRoleNotesParams, ResolveRoleNotesResult } from './resolveRoleNotes';
export { SIMPLE_COMPOSER_SCORE, SIMPLE_FIXTURE_SECTION_ID, composerScoreForSections } from './fixture';
export { buildComposerRequest, composerUserMessage } from './buildRequest';
export { COMPOSER_SYSTEM_PROMPT, composerProviderLabel } from './prompt';
export {
  attachLlmComposerToCreateSong,
  composeMusicalScore,
  composerMarkerLine,
  parseComposerDirective,
} from './composeScore';
export type {
  AttachLlmComposerOptions,
  CompleteChatFn,
  ComposeMusicalScoreOptions,
  ComposeMusicalScoreResult,
} from './composeScore';
