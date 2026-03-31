import type { ArrangementSection, TrackType } from '../common/types';
import { getInstrumentsForRole, getRandomInstrumentFromRole } from '../musicLibrary/instrumentRoles';

type GeneratorStyle = 'lofi' | 'hiphop' | 'cinematic';
type GeneratorMood = 'chill' | 'focused' | 'emotional' | 'energetic';

export const sectionInstrumentLimits = {
  intro: 3,
  verse: 5,
  chorus: 7,
  bridge: 4,
  outro: 3
} as const satisfies Record<ArrangementSection, number>;

function hashSeed(seed: string): number {
  let hash = 0;

  for (let index = 0; index < seed.length; index += 1) {
    hash = (hash << 5) - hash + seed.charCodeAt(index);
    hash |= 0;
  }

  return Math.abs(hash);
}

function pick(seed: string): number {
  return (hashSeed(seed) % 1000) / 1000;
}

function chooseFrom<T>(values: T[], seed: string): T | undefined {
  if (values.length === 0) {
    return undefined;
  }

  const index = hashSeed(seed) % values.length;
  return values[index];
}

function pushUnique(selected: TrackType[], limit: number, trackType?: TrackType): void {
  if (!trackType || selected.length >= limit || selected.includes(trackType)) {
    return;
  }

  selected.push(trackType);
}

function chooseRhythm(section: ArrangementSection, style: GeneratorStyle, mood: GeneratorMood, seed: string): TrackType | undefined {
  if (section === 'intro' || section === 'bridge' || section === 'outro') {
    return undefined;
  }

  if (section === 'chorus' && style === 'cinematic' && mood === 'emotional') {
    return 'percussion';
  }

  return chooseFrom(getInstrumentsForRole('rhythm'), `${seed}:rhythm`) ?? 'drums';
}

function chooseHarmony(style: GeneratorStyle, section: ArrangementSection, seed: string): TrackType {
  const harmonyPool: TrackType[] = style === 'hiphop'
    ? ['pads', 'piano', 'guitar']
    : style === 'cinematic'
      ? section === 'bridge' ? ['pads', 'piano', 'guitar'] : ['piano', 'pads', 'guitar']
      : section === 'verse' ? ['guitar', 'piano', 'pads'] : ['piano', 'pads', 'guitar'];

  return chooseFrom(harmonyPool, `${seed}:harmony`) ?? getRandomInstrumentFromRole('harmony', `${seed}:fallback-harmony`);
}

function chooseTexture(style: GeneratorStyle, mood: GeneratorMood, section: ArrangementSection, seed: string): TrackType | undefined {
  if (section === 'verse' && mood === 'focused') {
    return undefined;
  }

  const texturePool: TrackType[] = style === 'cinematic' || mood === 'emotional'
    ? ['ambient', 'fx']
    : section === 'chorus'
      ? ['fx', 'ambient']
      : ['ambient', 'fx'];

  return chooseFrom(texturePool, `${seed}:texture`) ?? getRandomInstrumentFromRole('texture', `${seed}:fallback-texture`);
}

function chooseMelody(style: GeneratorStyle, mood: GeneratorMood, section: ArrangementSection, seed: string): TrackType | undefined {
  if (section === 'intro' || section === 'outro') {
    return undefined;
  }

  if (section === 'bridge') {
    return mood === 'emotional' || style === 'cinematic' ? 'strings' : undefined;
  }

  if (section === 'verse') {
    return mood === 'energetic' || pick(`${seed}:verse-melody`) > 0.7
      ? chooseFrom(['lead', 'strings'], `${seed}:verse-melody-choice`)
      : undefined;
  }

  return chooseFrom(getInstrumentsForRole('melody'), `${seed}:chorus-melody`) ?? 'lead';
}

function chooseChorusExtraMelody(primaryMelody: TrackType | undefined, seed: string): TrackType | undefined {
  const melodyPool = getInstrumentsForRole('melody').filter((instrument) => instrument !== primaryMelody);
  return chooseFrom(melodyPool, `${seed}:chorus-extra-melody`);
}

export function generateSectionInstrumentation(
  section: ArrangementSection,
  style: GeneratorStyle,
  mood: GeneratorMood,
  seed = `${style}:${mood}:${section}`
): TrackType[] {
  const limit = sectionInstrumentLimits[section];
  const selected: TrackType[] = [];
  const rhythm = chooseRhythm(section, style, mood, seed);
  const harmony = chooseHarmony(style, section, seed);
  const melody = chooseMelody(style, mood, section, seed);
  const texture = chooseTexture(style, mood, section, seed);

  if (section === 'intro') {
    pushUnique(selected, limit, 'bass');
    pushUnique(selected, limit, harmony);
    pushUnique(selected, limit, texture);
    return selected;
  }

  if (section === 'bridge') {
    pushUnique(selected, limit, 'bass');
    pushUnique(selected, limit, harmony);
    pushUnique(selected, limit, texture);
    pushUnique(selected, limit, melody ?? 'strings');
    return selected;
  }

  if (rhythm) {
    pushUnique(selected, limit, rhythm);
  }

  pushUnique(selected, limit, 'bass');
  pushUnique(selected, limit, harmony);

  if (section === 'verse') {
    pushUnique(selected, limit, texture);
    pushUnique(selected, limit, melody);
    return selected;
  }

  pushUnique(selected, limit, texture);
  pushUnique(selected, limit, melody);

  if (section === 'chorus') {
    pushUnique(selected, limit, chooseChorusExtraMelody(melody, seed));

    if (!selected.includes('percussion') && pick(`${seed}:chorus-percussion`) > 0.35) {
      pushUnique(selected, limit, 'percussion');
    }
  }

  if (section === 'outro') {
    return selected.slice(0, limit);
  }

  return selected;
}
