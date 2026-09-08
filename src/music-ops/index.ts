export { parseMusicalEditProposal, safeParseMusicalEditProposal, extractJsonObject, MUSICAL_EDIT_PROPOSAL_SCHEMA } from './schema';
export { compileProposal, CompileProposalError } from './compile';
export { applyMutations } from './apply';
export { extractConstraintsFromPrompt, counterMelodyOnlyBarRange, promptAsksForCounterMelody } from './constraints';
export { verifyConstraints, previewStatus, harmonyChangedInRange } from './verify';
export { diffProjects, diffSummaries } from './diff';
export { buildEditContext, formatEditContextForPlanner } from './context';
export { mergeProposalConstraints, mergeUiSelectionIntoProposal, previewMusicalEdit } from './pipeline';
export { fingerprintProject } from './fingerprint';
export { ensureFixNoteRewrite, isFixLikeRequest } from './ensureFixNoteRewrite';
export { deriveAffectedRegions } from './affected';
export { buildProposalCardSummary, describeExecutedMutation } from './proposalSummary';
export { inferSectionTypeFromPrompt, parseBarRangeFromPrompt, unionConstraints, resolveScopeBarRange, currentUserRequestText } from './scope';
export { tracksMatchingRole, trackNoteSignature, resolvedTrackRole, isCounterMelodyTrack } from './notes';
export { generateDensityEchoes, generateScopedPattern } from './scopedGenerate';
export { explicitProgression, chordTonesAtBar } from './harmonyAtBar';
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
