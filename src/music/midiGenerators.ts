import type { ArrangementSection, TrackType } from '../common/types';
import { deterministicRange } from '../musicEngine/grooveHumanizer';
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

export interface GenerateTrackMidiOptions {
  seed?: string;
  progression?: string[];
  intensity?: number;
  noteDensity?: number;
  drumComplexity?: number;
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
    notes.push(createNote(bar, MIDI_PITCHES.kick, 0.86 * intensity, 0.12));
    notes.push(createNote(bar + 0.5, MIDI_PITCHES.kick, 0.8 * intensity, 0.12));

    if (section === 'chorus' && drumComplexity > 0.55) {
      notes.push(createNote(bar + 0.75, MIDI_PITCHES.kick, 0.58 * intensity, 0.08));
    }

    if ((section === 'verse' || section === 'chorus') && drumComplexity > 0.68 && deterministicRange(`${seed}:ghost:${bar}`, 0, 1) > 0.5) {
      notes.push(createNote(bar + 0.875, MIDI_PITCHES.kick, 0.42 * intensity, 0.06));
    }
  }

  return notes;
}

function generateSnarePattern(section: ArrangementSection, bars: number, intensity: number): RuleNote[] {
  const notes: RuleNote[] = [];

  for (let bar = 0; bar < bars; bar += 1) {
    if (section === 'intro' || section === 'outro') {
      continue;
    }

    notes.push(createNote(bar + 0.25, MIDI_PITCHES.snare, 0.74 * intensity, 0.1));
    notes.push(createNote(bar + 0.75, MIDI_PITCHES.snare, 0.8 * intensity, 0.1));
  }

  return notes;
}

function generateHiHatPattern(section: ArrangementSection, genre: string, bars: number, density: number): RuleNote[] {
  const notes: RuleNote[] = [];
  const sixteenth = normalizeGenre(genre) === 'hiphop' || density > 0.72 || section === 'chorus';
  const beatStep = sixteenth ? 0.25 : 0.5;

  for (let bar = 0; bar < bars; bar += 1) {
    if (section === 'bridge' && density < 0.5) {
      continue;
    }

    for (let beat = 0; beat < 4; beat += beatStep) {
      const openHat = section === 'chorus' && beat >= 3.5 && sixteenth;
      notes.push(createNote(
        bar + beatToBars(beat),
        openHat ? MIDI_PITCHES.openHat : MIDI_PITCHES.hihat,
        (beat % 1 === 0 ? 0.58 : 0.48) + density * 0.18,
        openHat ? 0.12 : 0.06
      ));
    }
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
    ...generateSnarePattern(section, bars, intensity),
    ...generateHiHatPattern(section, genre, bars, density)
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

function generateLead(section: ArrangementSection, genre: string, bars: number, key: string, options: GenerateTrackMidiOptions): RuleNote[] {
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

function generatePercussion(section: ArrangementSection, bars: number, density: number): RuleNote[] {
  const notes: RuleNote[] = [];

  for (let bar = 0; bar < bars; bar += 1) {
    if (section === 'intro' || section === 'outro') {
      continue;
    }

    for (let beat = 0.5; beat < 4; beat += density > 0.7 ? 0.5 : 1) {
      notes.push(createNote(bar + beatToBars(beat), MIDI_PITCHES.shaker, 0.34 + density * 0.12, 0.04));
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
        ? generateSnarePattern(section, bars, intensity).map((note) => ({
          ...note,
          pitch: normalizedTrack === 'clap' ? MIDI_PITCHES.clap : note.pitch
        }))
        : normalizedTrack === 'hihat'
          ? generateHiHatPattern(section, genre, bars, density)
          : normalizedTrack === 'drums'
            ? generateDrums(section, genre, bars, generatorOptions)
            : normalizedTrack === 'percussion'
              ? generatePercussion(section, bars, density)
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
                          : generateFx(section, bars, key);

  return humanize(rawNotes, seed);
}
