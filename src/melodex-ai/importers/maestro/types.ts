/**
 * One row from the official MAESTRO metadata CSV.
 * @see https://magenta.withgoogle.com/datasets/maestro
 */
export interface MaestroMetadataRow {
  canonicalComposer: string;
  canonicalTitle: string;
  split: string;
  year: number;
  midiFilename: string;
  audioFilename?: string;
  durationSeconds?: number;
}

export interface MaestroDiscoveryResult {
  rootDir: string;
  metadataCsvPath: string;
  datasetVersion: string;
  rows: readonly MaestroMetadataRow[];
}

export interface DiscoverMaestroOptions {
  /** Absolute or relative path to the MAESTRO dataset root. */
  rootDir: string;
  /** Override CSV filename (default: auto-detect maestro-v*.csv / maestro.csv). */
  metadataCsvName?: string;
}
