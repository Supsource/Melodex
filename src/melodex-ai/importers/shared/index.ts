/**
 * Shared building blocks for Melodex AI dataset importers.
 *
 * Reference importers (MAESTRO, POP909, …) should reuse:
 * - {@link midiToCorpusDocument} / {@link parseMidiBytesToCorpus}
 * - {@link runImportPipeline}
 * - knowledge resolvers
 *
 * Dataset-specific enrichment (e.g. POP909 chords) happens before the pipeline.
 */

export {
  midiToCorpusDocument,
  parseMidiBytesToCorpus,
  type MidiToCorpusOptions,
} from './midiToCorpus';
export {
  resolveInstrumentId,
  resolveTimeSignatureId,
  defaultRoleForInstrument,
  KNOWN_PIANO_GRAND_ID,
} from './knowledgeResolve';
export {
  runImportPipeline,
  type ParsedImportCandidate,
  type RunImportPipelineOptions,
} from './importPipeline';
