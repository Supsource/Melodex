/**
 * Melodex AI — Real Music Corpus Pipeline
 *
 * Import POP909 / MAESTRO / Slakh2100 → CorpusDocument on disk →
 * validate → listening MIDI previews. Does not train.
 *
 * @packageDocumentation
 */

export * from './types';
export { contentFingerprint, iterDocumentNotes } from './contentFingerprint';
export { writeCorpusToDisk, loadCorpusDocumentsFromDir } from './writeCorpusToDisk';
export {
  corpusDocumentToMidi,
  corpusDocumentToMidiBytes,
} from './corpusToMidi';
export {
  validateCorpusDocuments,
  formatCorpusValidationMarkdown,
} from './validateCorpus';
export { exportListeningPreviews } from './exportPreviews';
export { runRealCorpusPipeline } from './runRealCorpusPipeline';
