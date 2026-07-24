/**
 * Shared building blocks for Melodex AI dataset importers.
 *
 * Future importers (POP909, Slakh2100, GiantMIDI, Lakh MIDI, …) should reuse:
 * - {@link midiToCorpusDocument} / {@link parseMidiBytesToCorpus}
 * - {@link runImportPipeline}
 * - knowledge resolvers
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
