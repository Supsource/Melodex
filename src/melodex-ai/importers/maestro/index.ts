/**
 * Melodex AI — MAESTRO reference importer
 *
 * End-to-end: discover → MIDI parse → validate → normalize → analyze.
 */

export { createMaestroImporter } from './createMaestroImporter';
export type { CreateMaestroImporterOptions } from './createMaestroImporter';
export {
  createMaestroManifest,
  MAESTRO_DATASET_ID,
  MAESTRO_MANIFEST_VERSION,
} from './manifest';
export {
  discoverMaestroDataset,
  filterMaestroRows,
  parseMaestroMetadataCsv,
  parseCsv,
  resolveMaestroMidiPath,
} from './discovery';
export { writeSyntheticMaestroFixture } from './syntheticFixture';
export type {
  DiscoverMaestroOptions,
  MaestroDiscoveryResult,
  MaestroMetadataRow,
} from './types';
export type { WriteSyntheticMaestroFixtureOptions } from './syntheticFixture';
