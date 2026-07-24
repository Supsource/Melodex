import { asGenreId } from '../../primitives/ids';
import { asNormalizedAttribute } from '../../primitives/ranges';
import type { GenreDefinition } from '../../genres/types';
import type { KnowledgeCatalogPack } from '../types';

const n = asNormalizedAttribute;

function genre(
  id: string,
  name: string,
  tempo: [number, number],
  rhythmicFeel: GenreDefinition['rhythmicFeel'],
  density: number,
  swing: number,
  harmonic: GenreDefinition['harmonicTendencies'],
  groove: GenreDefinition['groove'],
  dynamics: GenreDefinition['dynamics']
): GenreDefinition {
  return {
    id: asGenreId(id),
    name,
    tempoRange: { minBpm: tempo[0], maxBpm: tempo[1] },
    rhythmicFeel,
    harmonicTendencies: harmonic,
    density: n(density),
    groove,
    swing: n(swing),
    dynamics,
  };
}

const GENRES: readonly GenreDefinition[] = [
  genre(
    'genre.classical',
    'Classical',
    [60, 140],
    'straight',
    0.45,
    0,
    { diatonicBias: n(0.75), chromaticism: n(0.35), modality: n(0.3), tensionPreference: n(0.4), extensionPreference: n(0.25) },
    { pocket: n(0.5), syncopation: n(0.25), backbeatEmphasis: n(0.15), subdivision: 0.25 },
    { typicalMin: n(0.2), typicalMax: n(0.9), contrast: n(0.75) }
  ),
  genre(
    'genre.jazz',
    'Jazz',
    [80, 220],
    'swing',
    0.55,
    0.65,
    { diatonicBias: n(0.35), chromaticism: n(0.7), modality: n(0.55), tensionPreference: n(0.7), extensionPreference: n(0.85) },
    { pocket: n(0.55), syncopation: n(0.7), backbeatEmphasis: n(0.4), subdivision: 0.333 },
    { typicalMin: n(0.25), typicalMax: n(0.85), contrast: n(0.6) }
  ),
  genre(
    'genre.rock',
    'Rock',
    [90, 160],
    'straight',
    0.7,
    0,
    { diatonicBias: n(0.65), chromaticism: n(0.35), modality: n(0.25), tensionPreference: n(0.45), extensionPreference: n(0.2) },
    { pocket: n(0.5), syncopation: n(0.4), backbeatEmphasis: n(0.85), subdivision: 0.25 },
    { typicalMin: n(0.4), typicalMax: n(0.95), contrast: n(0.55) }
  ),
  genre(
    'genre.pop',
    'Pop',
    [90, 130],
    'straight',
    0.6,
    0.05,
    { diatonicBias: n(0.8), chromaticism: n(0.2), modality: n(0.2), tensionPreference: n(0.3), extensionPreference: n(0.25) },
    { pocket: n(0.5), syncopation: n(0.35), backbeatEmphasis: n(0.75), subdivision: 0.25 },
    { typicalMin: n(0.35), typicalMax: n(0.9), contrast: n(0.5) }
  ),
  genre(
    'genre.lofi',
    'Lo-fi',
    [60, 95],
    'straight',
    0.4,
    0.15,
    { diatonicBias: n(0.55), chromaticism: n(0.35), modality: n(0.45), tensionPreference: n(0.35), extensionPreference: n(0.4) },
    { pocket: n(0.6), syncopation: n(0.45), backbeatEmphasis: n(0.55), subdivision: 0.25 },
    { typicalMin: n(0.25), typicalMax: n(0.65), contrast: n(0.35) }
  ),
  genre(
    'genre.hiphop',
    'Hip-Hop',
    [70, 110],
    'straight',
    0.55,
    0.1,
    { diatonicBias: n(0.5), chromaticism: n(0.4), modality: n(0.35), tensionPreference: n(0.4), extensionPreference: n(0.3) },
    { pocket: n(0.65), syncopation: n(0.6), backbeatEmphasis: n(0.8), subdivision: 0.25 },
    { typicalMin: n(0.35), typicalMax: n(0.9), contrast: n(0.5) }
  ),
  genre(
    'genre.electronic',
    'Electronic',
    [110, 140],
    'straight',
    0.65,
    0,
    { diatonicBias: n(0.55), chromaticism: n(0.4), modality: n(0.4), tensionPreference: n(0.45), extensionPreference: n(0.3) },
    { pocket: n(0.45), syncopation: n(0.5), backbeatEmphasis: n(0.7), subdivision: 0.125 },
    { typicalMin: n(0.4), typicalMax: n(0.95), contrast: n(0.55) }
  ),
  genre(
    'genre.cinematic',
    'Cinematic',
    [60, 150],
    'straight',
    0.6,
    0,
    { diatonicBias: n(0.5), chromaticism: n(0.55), modality: n(0.45), tensionPreference: n(0.65), extensionPreference: n(0.35) },
    { pocket: n(0.5), syncopation: n(0.3), backbeatEmphasis: n(0.2), subdivision: 0.25 },
    { typicalMin: n(0.15), typicalMax: n(0.95), contrast: n(0.85) }
  ),
];

/** Core genre characteristic bundles for Melodex AI startup. */
export const GENRES_CORE_CATALOG: KnowledgeCatalogPack = {
  id: 'catalog.genres-core',
  version: '1.0.0',
  description: 'Core genre definitions as musical characteristic bundles.',
  genres: GENRES,
};
