/**
 * Slakh2100 on-disk types.
 * @see http://www.slakh.com/
 * @see https://github.com/ethman/slakh-utils
 */

export interface SlakhStemMeta {
  /** Stem id on disk, e.g. `S00`. */
  stemId: string;
  audioRendered: boolean;
  instClass: string;
  integratedLoudness?: number;
  isDrum: boolean;
  midiProgramName: string;
  midiSaved: boolean;
  pluginName?: string;
  programNum: number;
}

export interface SlakhTrackMetadata {
  uuid: string;
  audioDir: string;
  midiDir: string;
  lmdMidiDir?: string;
  normalizationFactor?: number;
  normalized?: boolean;
  overallGain?: number;
  targetPeak?: number;
  stems: readonly SlakhStemMeta[];
  /** Extra top-level keys preserved for audit (unsupported by corpus schema). */
  extra?: Record<string, unknown>;
}

export interface SlakhProjectPaths {
  trackId: string;
  /** train | validation | test | unknown */
  split: string;
  projectDir: string;
  metadataPath: string;
  allSrcMidiPath?: string;
  midiDir: string;
  stemsDir: string;
  mixPath?: string;
}

export interface SlakhDiscoveryResult {
  rootDir: string;
  datasetVersion: string;
  projects: readonly SlakhProjectPaths[];
}

export interface DiscoverSlakh2100Options {
  /** Root containing `train/`/`validation/`/`test/` or flat `TrackXXXXX/` folders. */
  rootDir: string;
}
