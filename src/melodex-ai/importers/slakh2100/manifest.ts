import {
  asDatasetId,
  DATASET_REGISTRY_SCHEMA_VERSION,
  type DatasetManifest,
} from '../../datasets';
import { CORPUS_SCHEMA_VERSION } from '../../corpus';
import { KNOWLEDGE_SCHEMA_VERSION } from '../../knowledge';
import { NormalizationProfileId } from '../../normalization';

export const SLAKH2100_DATASET_ID = asDatasetId('dataset.slakh2100');

export const SLAKH2100_MANIFEST_VERSION = '2100';

/**
 * Declarative Slakh2100 manifest.
 */
export function createSlakh2100Manifest(
  datasetVersion = SLAKH2100_MANIFEST_VERSION
): DatasetManifest {
  return {
    id: SLAKH2100_DATASET_ID,
    displayName: 'Slakh2100',
    version: datasetVersion,
    description:
      '2100 multi-track synthesized mixtures with aligned per-instrument MIDI (Synthesized Lakh). Ideal DAW-like multi-track corpus source.',
    authors: [
      {
        name: 'Ethan Manilow, Prem Seetharaman, Bryan Pardo (MERL / Northwestern)',
      },
    ],
    license: {
      spdxOrLabel: 'Research / see Slakh authors',
      uri: 'http://www.slakh.com/',
      notes: 'Follow Slakh / Zenodo distribution terms and cite the Slakh paper.',
    },
    citation: {
      text: 'Manilow et al., Cutting Music Source Separation Some Slakh: A Dataset to Study the Impact of Training Data Quality and Quantity, WASPAA 2019.',
      url: 'http://www.slakh.com/',
    },
    sourceUrl: 'https://zenodo.org/records/4599666',
    homepage: 'http://www.slakh.com/',
    downloads: [
      {
        id: 'slakh2100-zenodo',
        url: 'https://zenodo.org/records/4599666',
        label: 'Slakh2100 on Zenodo',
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
      instrumentLabels: true,
      genreLabels: false,
      moodLabels: false,
      keyLabels: false,
      timeSignatureLabels: true,
      alignedModalities: true,
    },
    schema: {
      corpusSchemaVersion: CORPUS_SCHEMA_VERSION,
      knowledgeSchemaVersion: KNOWLEDGE_SCHEMA_VERSION,
      datasetRegistrySchemaVersion: DATASET_REGISTRY_SCHEMA_VERSION,
    },
    checksumSupport: false,
    defaultNormalizationProfile: NormalizationProfileId.Training,
    metadata: {
      splits: [
        { id: 'train', name: 'Train' },
        { id: 'validation', name: 'Validation' },
        { id: 'test', name: 'Test' },
      ],
    },
    notes:
      'Melodex imports per-stem MIDI as independent editable tracks. Stem/mix audio is metadata-only (uri references under extensions.slakh2100). No audio generation.',
  };
}
