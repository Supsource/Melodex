import { asMoodId } from '../../primitives/ids';
import { asNormalizedAttribute } from '../../primitives/ranges';
import type { MoodDefinition } from '../../moods/types';
import type { KnowledgeCatalogPack } from '../types';

const n = asNormalizedAttribute;

function mood(
  id: string,
  name: string,
  attrs: {
    energy: number;
    brightness: number;
    tension: number;
    density: number;
    emotionalIntensity: number;
    movement: number;
  },
  description?: string
): MoodDefinition {
  const def: MoodDefinition = {
    id: asMoodId(id),
    name,
    attributes: {
      energy: n(attrs.energy),
      brightness: n(attrs.brightness),
      tension: n(attrs.tension),
      density: n(attrs.density),
      emotionalIntensity: n(attrs.emotionalIntensity),
      movement: n(attrs.movement),
    },
  };
  if (description) {
    def.description = description;
  }
  return def;
}

const MOODS: readonly MoodDefinition[] = [
  mood('mood.happy', 'Happy', { energy: 0.75, brightness: 0.8, tension: 0.25, density: 0.55, emotionalIntensity: 0.6, movement: 0.7 }),
  mood('mood.sad', 'Sad', { energy: 0.3, brightness: 0.3, tension: 0.45, density: 0.35, emotionalIntensity: 0.65, movement: 0.25 }),
  mood('mood.dark', 'Dark', { energy: 0.45, brightness: 0.15, tension: 0.7, density: 0.5, emotionalIntensity: 0.7, movement: 0.4 }),
  mood('mood.epic', 'Epic', { energy: 0.85, brightness: 0.55, tension: 0.65, density: 0.75, emotionalIntensity: 0.9, movement: 0.8 }),
  mood('mood.chill', 'Chill', { energy: 0.35, brightness: 0.5, tension: 0.2, density: 0.35, emotionalIntensity: 0.35, movement: 0.3 }),
  mood('mood.cinematic', 'Cinematic', { energy: 0.6, brightness: 0.45, tension: 0.55, density: 0.65, emotionalIntensity: 0.75, movement: 0.55 }),
  mood('mood.romantic', 'Romantic', { energy: 0.45, brightness: 0.6, tension: 0.35, density: 0.4, emotionalIntensity: 0.7, movement: 0.4 }),
  mood('mood.tense', 'Tense', { energy: 0.65, brightness: 0.35, tension: 0.9, density: 0.55, emotionalIntensity: 0.8, movement: 0.6 }),
];

/** Core mood attribute vectors for Melodex AI startup. */
export const MOODS_CORE_CATALOG: KnowledgeCatalogPack = {
  id: 'catalog.moods-core',
  version: '1.0.0',
  description: 'Core mood definitions as attribute vectors.',
  moods: MOODS,
};
