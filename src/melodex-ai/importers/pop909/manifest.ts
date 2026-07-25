import {
  asDatasetId,
  DATASET_REGISTRY_SCHEMA_VERSION,
  type DatasetManifest,
} from '../../datasets';
import { CORPUS_SCHEMA_VERSION } from '../../corpus';
import { KNOWLEDGE_SCHEMA_VERSION } from '../../knowledge';
import { NormalizationProfileId } from '../../normalization';

export const POP909_DATASET_ID = asDatasetId('dataset.pop909');

export const POP909_MANIFEST_VERSION = '1.0.0';

/**
 * Declarative POP909 manifest.
 */
export function createPop909Manifest(
  datasetVersion = POP909_MANIFEST_VERSION
): DatasetManifest {
  return {
    id: POP909_DATASET_ID,
    displayName: 'POP909',
    version: datasetVersion,
    description:
      '909 Chinese pop piano arrangements with melody/bridge/piano MIDI tracks plus beat, chord, and key annotations (ISMIR 2020).',
    authors: [
      {
        name: 'Ziyu Wang, Ke Chen, Junyan Jiang, Yiyi Zhang, Maoran Xu, Shuqi Dai, Guxian Bin, Gus Xia',
      },
    ],
    license: {
      spdxOrLabel: 'Research / see POP909 authors',
      uri: 'https://github.com/music-x-lab/POP909-Dataset',
      notes:
        'Follow the official POP909 repository license and citation requirements.',
    },
    citation: {
      text: 'Wang et al., POP909: A Pop-song Dataset for Music Arrangement Generation, ISMIR 2020.',
      url: 'https://arxiv.org/abs/2008.07142',
    },
    sourceUrl: 'https://github.com/music-x-lab/POP909-Dataset',
    homepage: 'https://github.com/music-x-lab/POP909-Dataset',
    downloads: [
      {
        id: 'pop909-zip',
        url: 'https://github.com/music-x-lab/POP909-Dataset/raw/master/POP909.zip',
        label: 'Official POP909.zip archive',
      },
    ],
    expectedFormat: 'midi_files',
    capabilities: {
      midi: true,
      audio: false,
      chords: true,
      sections: false,
      lyrics: false,
      tempo: true,
      multiTrack: true,
      instrumentLabels: true,
      genreLabels: false,
      moodLabels: false,
      keyLabels: true,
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
        { id: 'train', name: 'Train (deterministic hash)' },
        { id: 'validation', name: 'Validation (deterministic hash)' },
        { id: 'test', name: 'Test (deterministic hash)' },
      ],
    },
    notes:
      'Base POP909 has no official phrase labels; optional phrase.txt/structure.txt are imported when present. versions/ MIDI drafts are not imported. Beat grids are preserved under extensions.pop909 (no first-class beat schema).',
  };
}
