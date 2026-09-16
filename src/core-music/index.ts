export * from './types';
export * from './prng';
export { buildSongDNA } from './song-dna/SongDNAPlanner';
export { buildSongIntent, SongBrain, createSongStructurePlan } from './song-brain/SongBrain';
export { HookBrain, generateHooks } from './hook-brain/HookBrain';
export { HarmonyBrain, generateHarmonyPlan } from './harmony-brain/HarmonyBrain';
export { RhythmBrain, generateRhythmPlan } from './rhythm-brain/RhythmBrain';
export { ArrangementBrain, generateArrangementTimeline } from './arrangement-brain/ArrangementBrain';
export { MotifEngine, generateMotifStructurePlan } from './motif-engine/MotifEngine';
export { PerformanceBrain, humanizePerformance } from './performance-brain/PerformanceBrain';
export { ProductionBrain, generateProductionPlan } from './production-brain/ProductionBrain';
export { applyProductionElementsToSong, applyProductionAutomationToProject } from './production-brain/applyProductionPlan';
export { GenerationConductor, runGenerationPipeline } from './conductor/GenerationConductor';
export { buildFullSongHarmonicPlan, buildProgressionForSection, voiceChord, getChordAtBar, getSectionTensionAtBar } from './harmony/HarmonicArchitect';
export { buildMotifSignature, generateSectionMotif, generateSectionPhrases, phrasesToNotes } from './melody/MelodyArchitect';
export type { MelodyPhraseOptions } from './melody/MelodyArchitect';
export { generateDrumTrack, generateKickPattern, generateSnarePattern, generateHihatPattern, generateDrumFill } from './rhythm/GrooveEngine';
export { buildArrangementPlan, getActiveTracksForSection } from './arrangement/ArrangementEngine';
export { generateTransitionNotes } from './transitions/TransitionEngine';
export { applySectionHumanization } from './humanization/Microtiming';
export { applyPerformancePlan, composePerformancePlan } from './performance/applyPerformancePlan';
export { isElectronicAdjacentGenre, isChillElectronicGenre, prefersSustainedHarmony } from './taste/genreFamily';
export { ensureCompositionBrains, structurePlanFromIntent } from './song-brain/ensureCompositionBrains';
export { generateSong, generateSongFromIntent, buildMelodyForSection } from './generator/SongGenerator';
export { generateBassLine, clampBassPitch, bassLineAllowedPitchesForBar, BASS_PITCH_MIN, BASS_PITCH_MAX } from './generator/BassLine';
export { generateChordVoicing } from './generator/ChordVoicer';
export { generateTexturePad } from './generator/TexturePad';
export { applyPatchToIntent, interpretNaturalLanguage } from './patch/PatchEngine';
export { PlaybackScheduler } from './playback/PlaybackScheduler';
export * from './timeline/TimelineMath';
export { genSongToMusicProject } from './bridge/adapter';
export {
  attachLlmComposerToCreateSong,
  compilePhrase,
  compilePhraseForSection,
  composeMusicalScore,
  parseComposerScore,
  parsePhrase,
  resolveRoleNotes,
  SIMPLE_COMPOSER_SCORE,
} from './composer';
