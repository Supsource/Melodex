/**
 * Melodex AI — POP909 importer
 *
 * Discover → MIDI + chord/beat/key annotations → validate → normalize → analyze.
 */

export { createPop909Importer } from './createPop909Importer';
export type { CreatePop909ImporterOptions } from './createPop909Importer';
export {
  createPop909Manifest,
  POP909_DATASET_ID,
  POP909_MANIFEST_VERSION,
} from './manifest';
export {
  assignPop909Split,
  discoverPop909Dataset,
  filterPop909Songs,
  resolvePop909Root,
} from './discovery';
export {
  parsePop909BeatFile,
  parsePop909ChordFile,
  parsePop909KeyFile,
  parsePop909PhraseFile,
} from './annotations';
export { mapPop909ChordSymbol, mapPop909KeySymbol } from './chordMap';
export { enrichPop909Document } from './enrichDocument';
export {
  parsePop909IndexCsv,
  parsePop909IndexXlsx,
  parseOoxmlSheetRows,
} from './parseIndex';
/** CSV helper — import from `./parseIndex` to avoid clashing with MAESTRO `parseCsv`. */
export { writeSyntheticPop909Fixture } from './syntheticFixture';
export type { WriteSyntheticPop909FixtureOptions } from './syntheticFixture';
export type {
  DiscoverPop909Options,
  Pop909BeatAnnotation,
  Pop909ChordAnnotation,
  Pop909DiscoveryResult,
  Pop909IndexRow,
  Pop909KeyAnnotation,
  Pop909PhraseAnnotation,
  Pop909SongPaths,
} from './types';
