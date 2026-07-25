/**
 * POP909 on-disk metadata and discovery types.
 * @see https://github.com/music-x-lab/POP909-Dataset
 */

export interface Pop909IndexRow {
  /** Zero-padded song folder id, e.g. `001`. */
  songId: string;
  name: string;
  artist: string;
  modifyTimes: number;
  /** From index.xlsx — typically matches MIDI meter numerator. */
  numBeatsPerMeasure: number;
  /** Quavers (eighths) subdivided per beat in POP909’s rhythmic encoding. */
  numQuaversPerBeat: number;
}

export interface Pop909SongPaths {
  songId: string;
  songDir: string;
  midiPath: string;
  chordMidiPath?: string;
  chordAudioPath?: string;
  beatMidiPath?: string;
  beatAudioPath?: string;
  keyAudioPath?: string;
  /** Optional research phrase/structure file (not in base POP909 release). */
  phrasePath?: string;
}

export interface Pop909DiscoveryResult {
  rootDir: string;
  indexPath?: string;
  datasetVersion: string;
  rows: readonly Pop909IndexRow[];
  songs: readonly Pop909SongPaths[];
}

export interface DiscoverPop909Options {
  /** Absolute or relative path to POP909 root (or parent containing `POP909/`). */
  rootDir: string;
  /** Override index filename (`index.xlsx` or `index.csv`). */
  indexFileName?: string;
}

/** Beat annotation row (seconds). Column meanings documented in README. */
export interface Pop909BeatAnnotation {
  timeSeconds: number;
  /** Second column in official files (often strong-beat / parity flag). */
  beatFlag: number;
  /** Third column when present (often bar/downbeat flag). */
  barFlag?: number;
}

/** Chord annotation row (seconds). */
export interface Pop909ChordAnnotation {
  startSeconds: number;
  endSeconds: number;
  symbol: string;
}

/** Key annotation row (seconds). */
export interface Pop909KeyAnnotation {
  startSeconds: number;
  endSeconds: number;
  symbol: string;
}

/** Optional phrase / section annotation (research extensions). */
export interface Pop909PhraseAnnotation {
  startSeconds: number;
  endSeconds: number;
  label: string;
}
