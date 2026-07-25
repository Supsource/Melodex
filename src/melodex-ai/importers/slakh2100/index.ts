/**
 * Melodex AI — Slakh2100 multi-track importer
 *
 * Discover → per-stem MIDI + stem metadata refs → validate → normalize → analyze.
 */

export { createSlakh2100Importer } from './createSlakh2100Importer';
export type { CreateSlakh2100ImporterOptions } from './createSlakh2100Importer';
export {
  createSlakh2100Manifest,
  SLAKH2100_DATASET_ID,
  SLAKH2100_MANIFEST_VERSION,
} from './manifest';
export {
  discoverSlakh2100Dataset,
  filterSlakhProjects,
  resolveSlakh2100Root,
} from './discovery';
export { parseSlakhMetadataYaml } from './parseMetadata';
export { buildSlakhCorpusDocument } from './buildCorpus';
export {
  resolveSlakhInstrumentId,
  roleForSlakhStem,
  slakhTrackDisplayName,
} from './instruments';
export { writeSyntheticSlakh2100Fixture } from './syntheticFixture';
export type { WriteSyntheticSlakh2100FixtureOptions } from './syntheticFixture';
export type {
  DiscoverSlakh2100Options,
  SlakhDiscoveryResult,
  SlakhProjectPaths,
  SlakhStemMeta,
  SlakhTrackMetadata,
} from './types';
