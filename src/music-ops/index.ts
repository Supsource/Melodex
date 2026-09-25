export { parseMusicalEditProposal, safeParseMusicalEditProposal, extractJsonObject, MUSICAL_EDIT_PROPOSAL_SCHEMA } from './schema';
export { compileProposal, CompileProposalError } from './compile';
export { applyMutations } from './apply';
export { extractConstraintsFromPrompt, counterMelodyOnlyBarRange, promptAsksForCounterMelody } from './constraints';
export { verifyConstraints, previewStatus, harmonyChangedInRange } from './verify';
export { diffProjects, diffSummaries } from './diff';
export { buildEditContext, formatEditContextForPlanner } from './context';
export { mergeProposalConstraints, mergeUiSelectionIntoProposal, previewMusicalEdit } from './pipeline';
export { bindProposalToExplicitClips, liveExplicitClips, promptIsGlobalCommand } from './explicitClips';
export { fingerprintProject } from './fingerprint';
export { ensureFixNoteRewrite, isFixLikeRequest } from './ensureFixNoteRewrite';
export { ensureClipResize, isClipExtendRequest } from './ensureClipResize';
export {
  ensureAttachedClipReplace,
  ensureDrumKitSwap,
  promptWantsAttachedClipReplace,
  promptWantsDrumKitSwap
} from './ensureTrackReplace';
export { ensureSitarProposal } from './ensureSitarProposal';
export { deriveAffectedRegions } from './affected';
export { buildProposalCardSummary, describeExecutedMutation } from './proposalSummary';
export {
  inferSectionTypeFromPrompt,
  parseBarRangeFromPrompt,
  parseClipExtentFromPrompt,
  matchTrackFromPrompt,
  unionConstraints,
  resolveScopeBarRange,
  currentUserRequestText,
  normalizeArrangementSection,
  sectionBarRange
} from './scope';
export type { ParsedBarExtent } from './scope';
export { tracksMatchingRole, trackNoteSignature, resolvedTrackRole, isCounterMelodyTrack, isBassTrackType } from './notes';
export { generateDensityEchoes, generateScopedPattern } from './scopedGenerate';
export { explicitProgression, chordTonesAtBar, sectionHarmonyPlanForRange } from './harmonyAtBar';
export { validatePatternApply } from './validatePatternApply';
export type {
  BarRange,
  MusicalConstraint,
  MusicalConstraintType,
  MusicalEditProposal,
  MusicalChangeSpec,
  MusicalMutation,
  MusicalDiff,
  MusicalDiffEntry,
  ConstraintReport,
  EditPreview,
  EditContext,
  EditScope
} from './types';
