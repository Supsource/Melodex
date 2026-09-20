import type { ArrangementSection, TrackType } from '../common/types';
import { deterministicRange } from '../musicEngine/grooveHumanizer';
import { pickVariation } from '../musicEngine/generationVariation';
import type { SongBrain } from '../musicEngine/songBrain';
import {
  drumPatterns,
  tablaPatterns,
  worldPercPatterns
} from '../musicTheory/drumPatterns';
import {
  chordSymbolsFromProgression,
  generateBassline as buildBassline,
  getChordProgression,
  getScale,
  progressionFromSymbols,
  randomNoteFromScale,
  voiceChord,
  type RuleNote,
  type TheoryChord
} from './musicTheory';
import {
  selectBansuriPattern,
  getPatternsForMood,
  type BansuriMood
} from './generators/bansuriPatterns';
import { generateSitarMelody } from './generators/sitar';
import { generateAcousticGuitarPart } from './generators/acousticGuitar';

export interface GenerateTrackMidiOptions {
  seed?: string;
  progression?: string[];
  intensity?: number;
  noteDensity?: number;
  drumComplexity?: number;
  instrumentSubCategory?: string;
  mood?: BansuriMood;
}

const MIDI_PITCHES = {
  kick: 36,
  snare: 38,
  hihat: 42,
  openHat: 46,
  clap: 39,
  shaker: 54,
  fx: 91
} as const;

function clamp(value: number, min: number, max: number): number {
  return Math.min(Math.max(value, min), max);
}

function beatToBars(beats: number): number {
  return beats / 4;
}

function normalizeGenre(genre: string): 'lofi' | 'pop' | 'hiphop' | 'cinematic' {
  const lowered = genre.toLowerCase();
  if (lowered === 'pop' || lowered === 'hiphop' || lowered === 'cinematic') {
    return lowered;
  }
  return 'lofi';
}

function normalizeTrackType(trackType: TrackType): TrackType {
  if (trackType === 'sub_bass' || trackType === 'synth_bass') return 'bass';
  if (trackType === 'electric_piano' || trackType === 'organ') return 'piano';
  if (trackType === 'acoustic_guitar' || trackType === 'electric_guitar') return 'guitar';
  if (trackType === 'ambient_pad' || trackType === 'choir_pad' || trackType === 'synth') return 'pads';
  if (trackType === 'synth_lead' || trackType === 'pluck' || trackType === 'vocals') return 'lead';
  if (trackType === 'violin' || trackType === 'cello') return 'strings';
  if (trackType === 'riser' || trackType === 'impact' || trackType === 'noise' || trackType === 'ambient') return 'fx';
  return trackType;
}

function firstChord(progression: TheoryChord[]): TheoryChord {
  return progression[0] ?? getChordProgression('A minor', 'lofi', 'fallback')[0]!;
}

function resolvedProgression(key: string, genre: string, options: GenerateTrackMidiOptions): TheoryChord[] {
  return options.progression?.length
    ? progressionFromSymbols(options.progression, key)
    : getChordProgression(key, normalizeGenre(genre), `${options.seed ?? 'track'}:progression`);
}

function sectionDensity(section: ArrangementSection, intensity: number, noteDensity: number): { intensity: number; density: number } {
  const sectionIntensity =
    section === 'intro'
      ? intensity * 0.72
      : section === 'chorus'
        ? clamp(intensity * 1.12, 0.1, 1)
        : section === 'bridge'
          ? intensity * 0.78
          : section === 'outro'
            ? intensity * 0.66
            : intensity;
  const density =
    section === 'intro'
      ? noteDensity * 0.55
      : section === 'chorus'
        ? clamp(noteDensity * 1.18, 0.1, 1)
        : section === 'bridge'
          ? noteDensity * 0.65
          : section === 'outro'
            ? noteDensity * 0.5
            : noteDensity;

  return { intensity: clamp(sectionIntensity, 0.1, 1), density: clamp(density, 0.1, 1) };
}

function createNote(time: number, pitch: number, velocity: number, duration: number): RuleNote {
  return {
    time,
    pitch,
    velocity: clamp(velocity, 0.18, 0.98),
    duration: Math.max(duration, 0.04)
  };
}

function humanize(notes: RuleNote[], seed: string): RuleNote[] {
  return notes
    .map((note, index) => {
      const baseSeed = `${seed}:${index}:${note.pitch}:${Math.round(note.time * 1000)}`;
      const timingOffset = deterministicRange(`${baseSeed}:time`, -0.02, 0.02);
      const velocityOffset = deterministicRange(`${baseSeed}:velocity`, -5 / 127, 5 / 127);

      return {
        ...note,
        time: Math.max(0, Number((note.time + timingOffset).toFixed(3))),
        velocity: clamp(Number((note.velocity + velocityOffset).toFixed(3)), 0.18, 0.98)
      };
    })
    .sort((left, right) => left.time - right.time || left.pitch - right.pitch);
}

function generateKickPattern(
  section: ArrangementSection,
  bars: number,
  seed: string,
  intensity: number,
  drumComplexity: number
): RuleNote[] {
  const notes: RuleNote[] = [];

  for (let bar = 0; bar < bars; bar += 1) {
    const kickPattern = pickVariation(drumPatterns.kick, seed, `kick:${section}:${bar}`);
    
    kickPattern.forEach((step, index) => {
      const velocity = index === 0 ? 0.86 * intensity : 0.8 * intensity;
      const duration = index === 0 ? 0.12 : 0.1;
      notes.push(createNote(bar + step / 4, MIDI_PITCHES.kick, velocity, duration));
    });

    if (section === 'chorus' && drumComplexity > 0.55) {
      const extraKick = pickVariation(drumPatterns.kick, seed, `kick-extra:${section}:${bar}`);
      if (extraKick.length > 0) {
        notes.push(createNote(bar + 0.75, MIDI_PITCHES.kick, 0.58 * intensity, 0.08));
      }
    }

    if ((section === 'verse' || section === 'chorus') && drumComplexity > 0.68 && deterministicRange(`${seed}:ghost:${bar}`, 0, 1) > 0.5) {
      notes.push(createNote(bar + 0.875, MIDI_PITCHES.kick, 0.42 * intensity, 0.06));
    }
  }

  return notes;
}

function generateSnarePattern(section: ArrangementSection, bars: number, seed: string, intensity: number): RuleNote[] {
  const notes: RuleNote[] = [];

  for (let bar = 0; bar < bars; bar += 1) {
    if (section === 'intro' || section === 'outro') {
      continue;
    }

    const snarePattern = pickVariation(drumPatterns.snare, seed, `snare:${section}:${bar}`);
    
    snarePattern.forEach((step, index) => {
      const velocity = index === 0 ? 0.74 * intensity : 0.8 * intensity;
      const duration = index === 0 ? 0.1 : 0.1;
      notes.push(createNote(bar + step / 4, MIDI_PITCHES.snare, velocity, duration));
    });
  }

  return notes;
}

function generateHiHatPattern(section: ArrangementSection, genre: string, bars: number, seed: string, density: number): RuleNote[] {
  const notes: RuleNote[] = [];
  const sixteenth = normalizeGenre(genre) === 'hiphop' || density > 0.72 || section === 'chorus';

  for (let bar = 0; bar < bars; bar += 1) {
    if (section === 'bridge' && density < 0.5) {
      continue;
    }

    const hatPattern = pickVariation(drumPatterns.hats, seed, `hat:${section}:${bar}`);
    
    hatPattern.forEach((step, index) => {
      const beatValue = step % 4;
      const openHat = section === 'chorus' && beatValue >= 3.5;
      const velocity = (beatValue % 1 === 0 ? 0.58 : 0.48) + density * 0.18;
      const duration = openHat ? 0.12 : 0.06;
      notes.push(createNote(
        bar + beatToBars(beatValue),
        openHat ? MIDI_PITCHES.openHat : MIDI_PITCHES.hihat,
        velocity,
        duration
      ));
    });
  }

  return notes;
}

function generateDrums(section: ArrangementSection, genre: string, bars: number, options: GenerateTrackMidiOptions): RuleNote[] {
  const seed = options.seed ?? `${section}:${genre}:drums`;
  const intensity = clamp(options.intensity ?? 0.76, 0.1, 1);
  const density = clamp(options.noteDensity ?? 0.62, 0.1, 1);
  const complexity = clamp(options.drumComplexity ?? 0.58, 0.1, 1);

  return [
    ...generateKickPattern(section, bars, seed, intensity, complexity),
    ...generateSnarePattern(section, bars, seed, intensity),
    ...generateHiHatPattern(section, genre, bars, seed, density)
  ];
}

function generateBass(section: ArrangementSection, genre: string, bars: number, key: string, options: GenerateTrackMidiOptions): RuleNote[] {
  const progression = resolvedProgression(key, genre, options);
  const fallbackChord = firstChord(progression);
  const barChords: TheoryChord[] = Array.from({ length: bars }, (_, index) => progression[index % progression.length] ?? fallbackChord);
  const notes = buildBassline(barChords, `${options.seed ?? 'bass'}:${section}`);

  if (section === 'intro') {
    return notes.filter((note) => note.time >= 1);
  }

  if (section === 'bridge') {
    return notes.filter((note, index) => index % 2 === 0);
  }

  return notes;
}

function generatePiano(section: ArrangementSection, genre: string, bars: number, key: string, options: GenerateTrackMidiOptions): RuleNote[] {
  const notes: RuleNote[] = [];
  const progression = resolvedProgression(key, genre, options);
  const useArpeggio = deterministicRange(`${options.seed}:piano-style`, 0, 1) > 0.52 && section !== 'outro';
  const fallbackChord = firstChord(progression);

  for (let bar = 0; bar < bars; bar += 1) {
    const chord = progression[bar % progression.length] ?? fallbackChord;
    const voiced = voiceChord(chord);

    if (useArpeggio && section !== 'chorus') {
      const arpOrder = [0, 1, 2, 1];
      arpOrder.forEach((step, index) => {
        notes.push(createNote(
          bar + beatToBars(index),
          voiced[step] ?? voiced[0] ?? 60,
          0.56 + index * 0.03,
          0.22
        ));
      });
      continue;
    }

    voiced.forEach((pitch, index) => {
      notes.push(createNote(bar, pitch, 0.62 - index * 0.05, section === 'intro' || section === 'outro' ? 0.9 : 0.74));
    });
  }

  return notes;
}

function generateGuitar(section: ArrangementSection, genre: string, bars: number, key: string, options: GenerateTrackMidiOptions): RuleNote[] {
  const notes: RuleNote[] = [];
  const progression = resolvedProgression(key, genre, options);
  const strumBeats = section === 'chorus' ? [0, 1.5, 2, 3.5] : [0, 2];
  const fallbackChord = firstChord(progression);

  for (let bar = 0; bar < bars; bar += 1) {
    const chord = progression[bar % progression.length] ?? fallbackChord;
    const voiced = voiceChord(chord).slice(-4).map((pitch) => pitch - 12);

    strumBeats.forEach((beat, strumIndex) => {
      voiced.forEach((pitch, noteIndex) => {
        notes.push(createNote(
          bar + beatToBars(beat) + noteIndex * 0.01,
          pitch,
          0.54 - noteIndex * 0.04 + strumIndex * 0.02,
          0.24
        ));
      });
    });
  }

  return notes;
}

function generatePads(section: ArrangementSection, genre: string, bars: number, key: string, options: GenerateTrackMidiOptions): RuleNote[] {
  const notes: RuleNote[] = [];
  const progression = resolvedProgression(key, genre, options);
  const span = section === 'chorus' ? 1 : 2;
  const fallbackChord = firstChord(progression);

  for (let bar = 0; bar < bars; bar += span) {
    const chord = progression[bar % progression.length] ?? fallbackChord;
    const voiced = voiceChord(chord).slice(1).map((pitch) => pitch + 12);
    const duration = Math.max(0.95, span - 0.08);

    voiced.forEach((pitch, index) => {
      notes.push(createNote(bar, pitch, 0.42 - index * 0.03, duration));
    });
  }

  return notes;
}

function generateBansuriLead(section: ArrangementSection, genre: string, bars: number, key: string, options: GenerateTrackMidiOptions): RuleNote[] {
  const notes: RuleNote[] = [];
  const scale = getScale(key).map((pitch) => pitch + 12);
  const mood = options.mood ?? 'peaceful';
  const baseOctave = 60;
  
  const patterns = getPatternsForMood(mood);
  if (patterns.length === 0) {
    return generateLead(section, genre, bars, key, options);
  }
  
  const rhythmPool = section === 'chorus' ? [0.25, 0.5, 0.5, 0.75] : [0.5, 0.5, 0.75, 1.0];
  const usePatternCount = section === 'chorus' ? 3 : 2;
  
  for (let bar = 0; bar < bars; bar += 1) {
    const pattern = selectBansuriPattern(`${options.seed}:bansuri:${bar}:${mood}`, mood);
    const { intervals, durations, rhythm, intensity } = pattern;
    
    const velocity = (options.intensity ?? 0.7) * intensity;
    
    for (let i = 0; i < rhythm.length; i++) {
      const timePos = bar + rhythm[i]! / 4;
      if (timePos >= bar + bars) continue;
      
      const interval = intervals[i] ?? intervals[0] ?? 0;
      const duration = (durations[i] ?? durations[0] ?? 0.5) * 0.25;
      const pitch = baseOctave + interval;
      
      if (pitch >= 48 && pitch <= 96) {
        notes.push(createNote(timePos, pitch, clamp(velocity, 0.3, 0.9), beatToBars(Math.min(duration, 2))));
      }
    }
    
    const syncopationOffset = deterministicRange(`${options.seed}:sync:${bar}`, 0, 1) > 0.7 ? 0.125 : 0;
    if (syncopationOffset > 0 && notes.length > 0) {
      const lastNote = notes[notes.length - 1];
      if (lastNote) {
        lastNote.time += syncopationOffset;
      }
    }
  }
  
  return notes.length > 0 ? notes : generateLead(section, genre, bars, key, options);
}

function generateSitarLead(section: ArrangementSection, genre: string, bars: number, key: string, options: GenerateTrackMidiOptions): RuleNote[] {
  const result = generateSitarMelody({
    key,
    ...(options.progression ? { chords: options.progression } : {}),
    sectionType: section,
    genre,
    energy: options.intensity ?? 0.6,
    mood: options.mood ?? 'chill',
    bars,
    seed: `${options.seed ?? 'sitar'}:legacy`,
    densityMul: options.noteDensity ?? 1,
  });
  return result.notes.map((note) =>
    createNote(note.startBeat / 4, note.pitch, note.velocity, Math.max(0.04, note.duration / 4))
  );
}

function generateAcousticGuitarPartLegacy(section: ArrangementSection, genre: string, bars: number, key: string, options: GenerateTrackMidiOptions): RuleNote[] {
  const result = generateAcousticGuitarPart({
    key,
    ...(options.progression ? { chords: options.progression } : {}),
    sectionType: section,
    genre,
    energy: options.intensity ?? 0.6,
    mood: options.mood ?? 'chill',
    bars,
    seed: `${options.seed ?? 'acoustic'}:legacy`,
    densityMul: options.noteDensity ?? 1,
  });
  return result.notes.map((note) =>
    createNote(note.startBeat / 4, note.pitch, note.velocity, Math.max(0.04, note.duration / 4))
  );
}

function generateLead(section: ArrangementSection, genre: string, bars: number, key: string, options: GenerateTrackMidiOptions): RuleNote[] {
  const isBansuriFlute = options.instrumentSubCategory === 'bansuri' || 
                        options.instrumentSubCategory === 'flute' ||
                        (options.seed ?? '').includes('bansuri') ||
                        (options.seed ?? '').includes('flute');
  
  if (isBansuriFlute && options.mood) {
    return generateBansuriLead(section, genre, bars, key, options);
  }

  const isSitar = options.instrumentSubCategory === 'sitar'
    || (options.seed ?? '').includes('sitar');
  if (isSitar) {
    return generateSitarLead(section, genre, bars, key, options);
  }
  
  const notes: RuleNote[] = [];
  const scale = getScale(key).map((pitch) => pitch + 12);
  const rhythmPool = section === 'chorus' ? [0.5, 0.25, 0.5, 0.25, 0.5] : [0.5, 0.5, 0.25, 0.75];
  const recentPitches: number[] = [];

  for (let bar = 0; bar < bars; bar += 1) {
    let beat = 0;
    const motifLength = section === 'bridge' ? 2 : 3;

    for (let step = 0; step < motifLength && beat < 4; step += 1) {
      const durationBeats = rhythmPool[Math.floor(deterministicRange(`${options.seed}:lead:rhythm:${bar}:${step}`, 0, rhythmPool.length - 0.001))] ?? 0.5;
      let pitch = randomNoteFromScale(scale, `${options.seed}:lead:pitch:${bar}:${step}`);

      if (recentPitches.slice(-2).every((candidate) => candidate === pitch)) {
        pitch = randomNoteFromScale(scale.filter((candidate) => candidate !== pitch), `${options.seed}:lead:alt:${bar}:${step}`);
      }

      recentPitches.push(pitch);
      notes.push(createNote(bar + beatToBars(beat), pitch, 0.66 + step * 0.03, beatToBars(Math.min(durationBeats, 1))));
      beat += durationBeats;
    }
  }

  return notes;
}

function generateStrings(section: ArrangementSection, genre: string, bars: number, key: string, options: GenerateTrackMidiOptions): RuleNote[] {
  const base = generatePads(section, genre, bars, key, options);
  if (section !== 'chorus') {
    return base.map((note) => ({ ...note, velocity: clamp(note.velocity - 0.05, 0.18, 0.9) }));
  }

  return [
    ...base,
    ...base
      .filter((_, index) => index % 2 === 0)
      .map((note) => ({ ...note, time: note.time + 0.5, pitch: note.pitch + 12, duration: 0.3, velocity: clamp(note.velocity + 0.08, 0.18, 0.95) }))
  ];
}

function generatePercussion(section: ArrangementSection, bars: number, seed: string, density: number): RuleNote[] {
  const notes: RuleNote[] = [];
  
  const isBollywood = seed.includes('bollywood') || seed.includes('world');
  
  if (isBollywood) {
    const patternType = pickVariation(['dha', 'keherwa', 'dadra', 'rupak'] as const, seed, `tabla-pattern:${section}`);
    const patternPool = tablaPatterns[patternType] ?? tablaPatterns.dha;
    
    for (let bar = 0; bar < bars; bar += 1) {
      if (section === 'intro' || section === 'outro') {
        continue;
      }
      
      const barPattern = pickVariation(patternPool, seed, `tabla:${section}:${bar}`);
      
      barPattern.forEach((step, index) => {
        const soundIndex = index % 4;
        let midiPitch: number;
        let duration: number;
        let velocity: number;
        
        switch (soundIndex) {
          case 0:
            midiPitch = MIDI_PITCHES.snare;
            duration = 0.08;
            velocity = 0.72 + density * 0.18;
            break;
          case 1:
            midiPitch = MIDI_PITCHES.openHat;
            duration = 0.04;
            velocity = 0.58 + density * 0.2;
            break;
          case 2:
            midiPitch = MIDI_PITCHES.clap;
            duration = 0.12;
            velocity = 0.62 + density * 0.15;
            break;
          default:
            midiPitch = MIDI_PITCHES.hihat;
            duration = 0.03;
            velocity = 0.52 + density * 0.18;
        }
        
        notes.push(createNote(bar + step / 4, midiPitch, clamp(velocity, 0.38, 0.88), duration));
      });
    }
  } else {
    const percType = pickVariation(['shaker', 'conga', 'djembe'] as const, seed, `world-perc:${section}`);
    const patternPool = worldPercPatterns[percType] ?? worldPercPatterns.shaker;
    
    for (let bar = 0; bar < bars; bar += 1) {
      if (section === 'intro' || section === 'outro') {
        continue;
      }
      
      const barPattern = pickVariation(patternPool, seed, `world:${section}:${bar}`);
      
      barPattern.forEach((step) => {
        const useConga = deterministicRange(`${seed}:conga:${bar}`, 0, 1) > 0.5;
        const midiPitch = useConga ? MIDI_PITCHES.snare : MIDI_PITCHES.shaker;
        const velocity = 0.28 + density * 0.18 + (useConga ? 0.1 : 0);
        
        notes.push(createNote(bar + (step % 4) / 4, midiPitch, clamp(velocity, 0.18, 0.72), useConga ? 0.06 : 0.04));
      });
    }
  }

  return notes;
}

function generateFx(section: ArrangementSection, bars: number, key: string): RuleNote[] {
  const scale = getScale(key);
  const risePitch = (scale[4] ?? 67) + 12;
  const endPitch = (scale[6] ?? 71) + 12;

  if (section === 'verse') {
    return [];
  }

  return [
    createNote(0, risePitch, 0.3, Math.max(0.6, bars / 2)),
    createNote(Math.max(0, bars - 0.5), endPitch, 0.38, 0.4)
  ];
}

export function generateTrackMidi(
  trackType: TrackType,
  section: ArrangementSection,
  key: string,
  genre: string,
  bars: number,
  options: GenerateTrackMidiOptions = {}
): RuleNote[] {
  if (trackType === 'acoustic_guitar') {
    const seed = options.seed ?? `acoustic_guitar:${section}:${key}:${genre}:${bars}`;
    const baseProgression = resolvedProgression(key, genre, { ...options, seed });
    const progressionSymbols = chordSymbolsFromProgression(baseProgression);
    const { intensity, density } = sectionDensity(section, options.intensity ?? 0.74, options.noteDensity ?? 0.6);
    return humanize(
      generateAcousticGuitarPartLegacy(section, genre, bars, key, {
        ...options,
        seed,
        progression: options.progression ?? progressionSymbols,
        intensity,
        noteDensity: density
      }),
      seed
    );
  }
  const normalizedTrack = normalizeTrackType(trackType);
  const seed = options.seed ?? `${normalizedTrack}:${section}:${key}:${genre}:${bars}`;
  const baseProgression = resolvedProgression(key, genre, { ...options, seed });
  const progressionSymbols = chordSymbolsFromProgression(baseProgression);
  const { intensity, density } = sectionDensity(section, options.intensity ?? 0.74, options.noteDensity ?? 0.6);
  const generatorOptions: GenerateTrackMidiOptions = {
    ...options,
    seed,
    progression: options.progression ?? progressionSymbols,
    intensity,
    noteDensity: density
  };

  const rawNotes =
    normalizedTrack === 'kick'
      ? generateKickPattern(section, bars, seed, intensity, options.drumComplexity ?? 0.58)
      : normalizedTrack === 'snare' || normalizedTrack === 'clap'
        ? generateSnarePattern(section, bars, seed, intensity).map((note) => ({
          ...note,
          pitch: normalizedTrack === 'clap' ? MIDI_PITCHES.clap : note.pitch
        }))
        : normalizedTrack === 'hihat'
          ? generateHiHatPattern(section, genre, bars, seed, density)
          : normalizedTrack === 'drums'
            ? generateDrums(section, genre, bars, generatorOptions)
            : normalizedTrack === 'percussion'
              ? generatePercussion(section, bars, seed, density)
              : normalizedTrack === 'bass'
                ? generateBass(section, genre, bars, key, { ...generatorOptions, progression: progressionSymbols })
                : normalizedTrack === 'piano'
                  ? generatePiano(section, genre, bars, key, generatorOptions)
                  : normalizedTrack === 'guitar'
                    ? generateGuitar(section, genre, bars, key, generatorOptions)
                    : normalizedTrack === 'pads'
                      ? generatePads(section, genre, bars, key, generatorOptions)
                      : normalizedTrack === 'strings'
                        ? generateStrings(section, genre, bars, key, generatorOptions)
                        : normalizedTrack === 'lead'
                          ? generateLead(section, genre, bars, key, generatorOptions)
                          : normalizedTrack === 'sitar'
                            ? generateSitarLead(section, genre, bars, key, generatorOptions)
                          : generateFx(section, bars, key);

  return humanize(rawNotes, seed);
}

export interface GenerateTrackMidiFromBrainOptions {
  brain: SongBrain;
  section: ArrangementSection;
  bars: number;
  intensity?: number;
  noteDensity?: number;
  drumComplexity?: number;
  instrumentSubCategory?: string;
  mood?: string;
}

export function generateTrackMidiFromBrain(
  trackType: TrackType,
  options: GenerateTrackMidiFromBrainOptions
): RuleNote[] {
  const { brain, section, bars, intensity = 0.74, noteDensity = 0.6, drumComplexity = 0.58 } = options;

  if (trackType === 'acoustic_guitar') {
    const seed = `acoustic_guitar:${section}:${brain.seed}`;
    const { intensity: adjIntensity, density } = sectionDensity(section, intensity, noteDensity);
    return humanize(
      generateAcousticGuitarPartLegacy(section, brain.groove.feel, bars, brain.key, {
        seed,
        progression: brain.chordProgression,
        intensity: adjIntensity,
        noteDensity: density,
        drumComplexity
      }),
      seed
    );
  }
  
  const normalizedTrack = normalizeTrackType(trackType);
  const seed = `${normalizedTrack}:${section}:${brain.seed}`;
  const { intensity: adjIntensity, density } = sectionDensity(section, intensity, noteDensity);
  
  const generatorOptions: GenerateTrackMidiOptions = {
    seed,
    progression: brain.chordProgression,
    intensity: adjIntensity,
    noteDensity: density,
    drumComplexity
  };
  
  const rawNotes =
    normalizedTrack === 'drums'
      ? generateDrums(section, brain.groove.feel, bars, generatorOptions)
      : normalizedTrack === 'percussion'
        ? generatePercussion(section, bars, seed, density)
        : normalizedTrack === 'bass'
          ? generateBassFromBrain(brain, section, bars, seed)
          : normalizedTrack === 'piano'
            ? generatePianoFromBrain(brain, section, bars, seed)
            : normalizedTrack === 'guitar'
              ? generateGuitarFromBrain(brain, section, bars, seed)
              : normalizedTrack === 'pads'
                ? generatePadsFromBrain(brain, section, bars, seed)
                : normalizedTrack === 'strings'
                  ? generateStrings(section, brain.groove.feel, bars, brain.key, generatorOptions)
                  : normalizedTrack === 'lead'
                    ? generateLeadFromBrain(brain, section, bars, seed)
                    : generateFx(section, bars, brain.key);

  return humanize(rawNotes, seed);
}

function generateBassFromBrain(brain: SongBrain, section: ArrangementSection, bars: number, seed: string): RuleNote[] {
  const fallbackChord = { root: 0, quality: 'major', extensions: [] as number[] };
  const barChords = Array.from({ length: bars }, (_, index) => {
    const chordSymbol = brain.chordProgression[index % brain.chordProgression.length] ?? 'Cmaj';
    return parseChordSymbolLocal(chordSymbol, brain.key, 2);
  });
  
  const notes: RuleNote[] = [];
  
  for (let bar = 0; bar < bars; bar += 1) {
    const chord = barChords[bar % barChords.length] ?? [36, 40, 43];
    const rootPitch = chord[0] ?? 36;
    
    if (section === 'intro' && bar === 0) continue;
    if (section === 'bridge' && bar % 2 !== 0) continue;
    
    notes.push(createNote(bar, rootPitch, 0.85, 0.12));
    
    const secondBeatPitch = chord[1] ?? rootPitch + 7;
    if (section !== 'intro' && deterministicRange(`${seed}:bass:second:${bar}`, 0, 1) > 0.4) {
      notes.push(createNote(bar + 0.5, secondBeatPitch, 0.62, 0.08));
    }
    
    if (section === 'chorus' && deterministicRange(`${seed}:bass:fill:${bar}`, 0, 1) > 0.5) {
      notes.push(createNote(bar + 0.75, rootPitch + 12, 0.48, 0.06));
    }
  }
  
  return notes;
}

function parseChordSymbolLocal(symbol: string, key: string, octave: number): number[] {
  const match = symbol.trim().match(/^([A-G](?:#|b)?)(maj|min|m|dim|aug|sus2|sus4|add)?(\d+)?$/i);
  const rootNote = 9;
  
  if (!match) {
    const root = 12 * (octave + 1) + rootNote;
    return [root, root + 4, root + 7];
  }
  
  const [, rootToken = key, qualityToken] = match;
  const rootName = rootToken[0]?.toUpperCase() + rootToken.slice(1);
  const noteNum = { C: 0, D: 2, E: 4, F: 5, G: 7, A: 9, B: 11 }[rootName?.[0] ?? 'A'] ?? 9;
  const rootMidi = 12 * (octave + 1) + noteNum;
  const quality = (qualityToken ?? '').toLowerCase();
  
  const intervals = quality === 'min' || quality === 'm'
    ? [0, 3, 7]
    : quality === 'dim'
      ? [0, 3, 6]
      : quality === 'aug'
        ? [0, 4, 8]
        : [0, 4, 7];
  
  return intervals.map(i => rootMidi + i);
}

function generatePianoFromBrain(brain: SongBrain, section: ArrangementSection, bars: number, seed: string): RuleNote[] {
  const notes: RuleNote[] = [];
  const useArpeggio = deterministicRange(`${seed}:piano-style`, 0, 1) > 0.52 && section !== 'outro';
  
  for (let bar = 0; bar < bars; bar += 1) {
    const chord = parseChordSymbolLocal(
      brain.chordProgression[bar % brain.chordProgression.length] ?? 'Cmaj',
      brain.key,
      4
    );
    
    if (useArpeggio) {
      const arpOrder = [0, 1, 2, 1];
      arpOrder.forEach((step, index) => {
        notes.push(createNote(
          bar + beatToBars(index),
          chord[step] ?? chord[0] ?? 60,
          0.56 + index * 0.03,
          0.22
        ));
      });
    } else {
      chord.forEach((pitch, index) => {
        notes.push(createNote(bar, pitch, 0.62 - index * 0.05, section === 'intro' || section === 'outro' ? 0.9 : 0.74));
      });
    }
  }
  
  return notes;
}

function generateGuitarFromBrain(brain: SongBrain, section: ArrangementSection, bars: number, seed: string): RuleNote[] {
  const notes: RuleNote[] = [];
  const strumBeats = section === 'chorus' ? [0, 1.5, 2, 3.5] : [0, 2];
  
  for (let bar = 0; bar < bars; bar += 1) {
    const chord = parseChordSymbolLocal(
      brain.chordProgression[bar % brain.chordProgression.length] ?? 'Cmaj',
      brain.key,
      3
    ).slice(-4).map(p => p - 12);
    
    strumBeats.forEach((beat, strumIndex) => {
      chord.forEach((pitch, noteIndex) => {
        notes.push(createNote(
          bar + beatToBars(beat) + noteIndex * 0.01,
          pitch,
          0.54 - noteIndex * 0.04 + strumIndex * 0.02,
          0.24
        ));
      });
    });
  }
  
  return notes;
}

function generatePadsFromBrain(brain: SongBrain, section: ArrangementSection, bars: number, seed: string): RuleNote[] {
  const notes: RuleNote[] = [];
  const span = section === 'chorus' ? 1 : 2;
  
  for (let bar = 0; bar < bars; bar += span) {
    const chord = parseChordSymbolLocal(
      brain.chordProgression[bar % brain.chordProgression.length] ?? 'Cmaj',
      brain.key,
      4
    ).slice(1).map(p => p + 12);
    const duration = Math.max(0.95, span - 0.08);
    
    chord.forEach((pitch, index) => {
      notes.push(createNote(bar, pitch, 0.42 - index * 0.03, duration));
    });
  }
  
  return notes;
}

function generateLeadFromBrain(brain: SongBrain, section: ArrangementSection, bars: number, seed: string): RuleNote[] {
  const notes: RuleNote[] = [];
  const rhythmPool = section === 'chorus' ? [0.5, 0.25, 0.5, 0.25, 0.5] : [0.5, 0.5, 0.25, 0.75];
  const recentPitches: number[] = [];
  
  const scaleNotes = brain.scale.map(p => p + 60);
  
  for (let bar = 0; bar < bars; bar += 1) {
    let beat = 0;
    const motifLength = section === 'bridge' ? 2 : 3;
    
    for (let step = 0; step < motifLength && beat < 4; step += 1) {
      const durationBeats = rhythmPool[Math.floor(deterministicRange(`${seed}:lead:rhythm:${bar}:${step}`, 0, rhythmPool.length - 0.001))] ?? 0.5;
      
      const chordSymbol = brain.chordProgression[bar % brain.chordProgression.length] ?? 'Cmaj';
      const chordTones = parseChordSymbolLocal(chordSymbol, brain.key, 4);
      const useChordTone = deterministicRange(`${seed}:lead:choice:${bar}:${step}`, 0, 1) < 0.75;
      
      let pitch: number;
      if (useChordTone && chordTones.length > 0) {
        const chordIndex = deterministicRange(`${seed}:lead:chord:${bar}:${step}`, 0, chordTones.length);
        pitch = chordTones[Math.floor(chordIndex)] ?? 60;
      } else {
        const scaleIndex = deterministicRange(`${seed}:lead:scale:${bar}:${step}`, 0, scaleNotes.length);
        pitch = scaleNotes[Math.floor(scaleIndex)] ?? 60;
      }
      
      if (recentPitches.slice(-2).every(c => c === pitch)) {
        const altIndex = deterministicRange(`${seed}:lead:alt:${bar}:${step}`, 0, scaleNotes.length);
        pitch = scaleNotes[Math.floor(altIndex)] ?? pitch;
      }
      
      recentPitches.push(pitch);
      notes.push(createNote(bar + beatToBars(beat), pitch, 0.66 + step * 0.03, beatToBars(Math.min(durationBeats, 1))));
      beat += durationBeats;
    }
  }
  
  return notes;
}
