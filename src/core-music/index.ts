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
export {
  buildSectionPerformanceProfile,
  phraseDynamicsMultiplier
} from './performance-brain/SectionPerformanceProfile';
export { renderExpressiveNotes } from './performance-brain/expressiveRenderer';
export { ProductionBrain, generateProductionPlan } from './production-brain/ProductionBrain';
export { GenerationConductor, runGenerationPipeline } from './conductor/GenerationConductor';
export { buildFullSongHarmonicPlan, buildProgressionForSection, voiceChord, getChordAtBar, getSectionTensionAtBar } from './harmony/HarmonicArchitect';
export { buildMotifSignature, generateSectionMotif, generateSectionPhrases, phrasesToNotes } from './melody/MelodyArchitect';
export { generateDrumTrack, generateKickPattern, generateSnarePattern, generateHihatPattern, generateDrumFill } from './rhythm/GrooveEngine';
export { buildArrangementPlan, getActiveTracksForSection } from './arrangement/ArrangementEngine';
export { generateTransitionNotes } from './transitions/TransitionEngine';
export { applySectionHumanization } from './humanization/Microtiming';
export { generateSong, generateSongFromIntent } from './generator/SongGenerator';
export { generateBassLine } from './generator/BassLine';
export { generateChordVoicing } from './generator/ChordVoicer';
export { generateTexturePad } from './generator/TexturePad';
export { applyPatchToIntent, interpretNaturalLanguage } from './patch/PatchEngine';
export { PlaybackScheduler } from './playback/PlaybackScheduler';
export * from './timeline/TimelineMath';
export { genSongToMusicProject } from './bridge/adapter';
