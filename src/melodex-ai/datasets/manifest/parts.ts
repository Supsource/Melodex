/**
 * Expected on-disk / wire format of the dataset before Melodex import.
 * Distinct from `CorpusDocument` (the canonical internal language).
 */
export type DatasetExpectedFormat =
  | 'midi_files'
  | 'audio_files'
  | 'midi_audio_aligned'
  | 'json_annotations'
  | 'tfrecord_or_shards'
  | 'hdf5'
  | 'webdataset'
  | 'custom';

/**
 * Integrity checksum for a downloadable artifact.
 */
export interface DatasetChecksum {
  /** Algorithm id, e.g. `sha256`, `md5`. */
  algorithm: 'sha256' | 'sha1' | 'md5' | 'other';
  /** Hex (or documented) digest string. */
  value: string;
  /** Optional algorithm detail when `algorithm` is `other`. */
  algorithmDetail?: string;
}

/**
 * A downloadable artifact (archive, shard, index file).
 */
export interface DatasetDownload {
  /** Stable artifact id within the dataset version. */
  id: string;
  /** HTTPS or dataset-protocol URL. */
  url: string;
  /** Optional human label, e.g. `train_split`, `midi_only`. */
  label?: string;
  /** Expected byte size when known. */
  bytes?: number;
  /** Integrity checksum when published by the dataset authors. */
  checksum?: DatasetChecksum;
  /** MIME or archive type hint. */
  mediaType?: string;
}

/**
 * Bibliographic citation for papers / cards.
 */
export interface DatasetCitation {
  /** Plain-text citation. */
  text: string;
  /** Optional BibTeX body. */
  bibtex?: string;
  /** Optional DOI. */
  doi?: string;
  /** Optional paper / card URL. */
  url?: string;
}

/**
 * License metadata (mirrors corpus provenance intent; dataset-scoped).
 */
export interface DatasetLicenseInfo {
  /** SPDX id or short label. */
  spdxOrLabel: string;
  uri?: string;
  /** Redistribution / commercial-use notes. */
  notes?: string;
}

/**
 * Author or organization credit.
 */
export interface DatasetAuthor {
  name: string;
  affiliation?: string;
  uri?: string;
  email?: string;
}
