import {
  asDatasetId,
  DATASET_REGISTRY_SCHEMA_VERSION,
  type DatasetManifest,
} from '../../datasets';
import { CORPUS_SCHEMA_VERSION } from '../../corpus';
import { KNOWLEDGE_SCHEMA_VERSION } from '../../knowledge';
import { NormalizationProfileId } from '../../normalization';

export const MAESTRO_DATASET_ID = asDatasetId('dataset.maestro');

export const MAESTRO_MANIFEST_VERSION = '3.0.0';

/**
 * Declarative MAESTRO manifest (reference importer).
 */
export function createMaestroManifest(
  datasetVersion = MAESTRO_MANIFEST_VERSION
): DatasetManifest {
  return {
    id: MAESTRO_DATASET_ID,
    displayName: 'MAESTRO',
    version: datasetVersion,
    description:
      'MIDI and audio piano performances from the International Piano-e-Competition (Google Magenta).',
    authors: [{ name: 'Google Magenta / MAESTRO authors' }],
    license: {
      spdxOrLabel: 'CC-BY-NC-SA-4.0',
      uri: 'https://magenta.withgoogle.com/datasets/maestro',
      notes: 'Non-commercial; see Magenta MAESTRO terms.',
    },
    citation: {
      text: 'Hawthorne et al., Enabling Factorized Piano Music Modeling and Generation with the MAESTRO Dataset, ICLR 2019.',
      url: 'https://openreview.net/forum?id=r1lYRjC9F7',
    },
    sourceUrl: 'https://magenta.withgoogle.com/datasets/maestro',
    homepage: 'https://magenta.withgoogle.com/datasets/maestro',
    downloads: [
      {
        id: 'maestro-v3-midi',
        url: 'https://storage.googleapis.com/magentadata/datasets/maestro/v3.0.0/maestro-v3.0.0-midi.zip',
        label: 'MIDI-only archive (v3.0.0)',
      },
    ],
    expectedFormat: 'midi_files',
    capabilities: {
      midi: true,
      audio: true,
      chords: false,
      sections: false,
      lyrics: false,
      tempo: true,
      multiTrack: true,
      instrumentLabels: false,
      genreLabels: false,
      moodLabels: false,
      timeSignatureLabels: true,
      alignedModalities: true,
    },
    schema: {
      corpusSchemaVersion: CORPUS_SCHEMA_VERSION,
      knowledgeSchemaVersion: KNOWLEDGE_SCHEMA_VERSION,
      datasetRegistrySchemaVersion: DATASET_REGISTRY_SCHEMA_VERSION,
    },
    checksumSupport: true,
    defaultNormalizationProfile: NormalizationProfileId.Training,
    metadata: {
      splits: [
        { id: 'train', name: 'Train' },
        { id: 'validation', name: 'Validation' },
        { id: 'test', name: 'Test' },
      ],
    },
    notes:
      'Reference Melodex AI importer. Provide a local root containing maestro-v*.csv and MIDI files.',
  };
}
