/**
 * Arrangement-boundary transitions: deterministic drum fills / risers, merged into existing clips without replacing notes.
 */

import { syncClipFields } from '../common/clips';
import type { ArrangementSection, MidiNoteEvent, MidiTransition, MidiTransitionSummary, Track, TrackType } from '../common/types';
import { deterministicBoolean, deterministicRange, deterministicUnit } from './grooveHumanizer';

const NOTE_TIME_EPSILON = 1 / 64;

const DRUM_LIKE_TRACK_TYPES: TrackType[] = [
  'drums',
  'kick',
  'snare',
  'hihat',
  'clap',
  'percussion'
];

function clamp(value: number, min: number, max: number): number {
  return Math.min(Math.max(value, min), max);
}

/** GM-style step indexes (quarters + fractions); same convention as midiGenerator.beatStepToBars(step/4). */
function beatStepToBars(step: number): number {
  return step / 4;
}

function hashStableId(parts: string): string {
  let hash = 2166136261;
  for (let i = 0; i < parts.length; i += 1) {
    hash ^= parts.charCodeAt(i);
    hash = Math.imul(hash, 16777619);
  }
  const u = hash >>> 0;
  return `tr-${u.toString(16)}`;
}

export function midiToPitchShort(midi: number): string {
  const names = ['C', 'C#', 'D', 'D#', 'E', 'F', 'F#', 'G', 'G#', 'A', 'A#', 'B'];
  return `${names[((midi % 12) + 12) % 12]}${Math.floor(midi / 12) - 1}`;
}

function buildMidiNote(seed: string, index: number, midi: number, time: number, duration: number, velocity: number): MidiNoteEvent {
  return {
    id: stableNoteId(seed, index),
    midi,
    pitch: midiToPitchShort(midi),
    time,
    duration,
    velocity: clamp(velocity, 0.12, 1)
  };
}

/** Last bar (1-based) of section `A` before neighbour `B`. */
export function transitionBarFromOutgoingSection(barStart: number, barLength: number): number {
  return barStart + barLength - 1;
}

export function stableNoteId(seedBase: string, index: number): string {
  return hashStableId(`${seedBase}:${index}`);
}

/** Skip incoming when an existing hit is too close in time on the same pitch. */
export function mergeNotesDedup(existing: MidiNoteEvent[], incoming: MidiNoteEvent[]): MidiNoteEvent[] {
  if (incoming.length === 0) {
    return existing;
  }

  const out = [...existing];
  incoming.forEach((n) => {
    const overlaps = existing.some(
      (e) => Math.abs(e.time - n.time) < NOTE_TIME_EPSILON && e.midi === n.midi
    );
    if (!overlaps) {
      out.push(n);
    }
  });

  return out.sort((a, b) => a.time - b.time || a.midi - b.midi);
}

/** Route GM drum pitches to consolidated `drums` or kick/snare/hihat tracks. */
export function routeCompositeDrumNotes(notes: MidiNoteEvent[], tracks: Track[]): Map<string, MidiNoteEvent[]> {
  const mapped = new Map<string, MidiNoteEvent[]>();

  const drumsTrack = tracks.find((t) => t.type === 'drums');
  if (drumsTrack) {
    mapped.set(drumsTrack.id, notes.map((n) => ({ ...n })));
    return mapped;
  }

  const kick = tracks.find((t) => t.type === 'kick');
  const snare = tracks.find((t) => t.type === 'snare');
  const hihat = tracks.find((t) => t.type === 'hihat');
  const clap = tracks.find((t) => t.type === 'clap');
  const perc = tracks.find((t) => t.type === 'percussion');
  const fallbackPerc = perc ?? clap ?? snare ?? kick;

  for (const n of notes) {
    let targetId: string | undefined;

    if (kick && [35, 36].includes(n.midi)) {
      targetId = kick.id;
    } else if (snare && (n.midi >= 37 && n.midi <= 40)) {
      targetId = snare.id;
    } else if (hihat && ((n.midi >= 41 && n.midi <= 46) || n.midi === 54)) {
      targetId = hihat.id;
    } else if (fallbackPerc) {
      targetId = fallbackPerc.id;
    }

    if (!targetId) {
      continue;
    }

    const list = mapped.get(targetId) ?? [];
    list.push({ ...n });
    mapped.set(targetId, list);
  }

  return mapped;
}

function pickRiserTargetTrack(tracks: Track[]): Track | undefined {
  return (
    tracks.find((t) => t.type === 'riser') ??
    tracks.find((t) => t.type === 'fx') ??
    tracks.find((t) => t.type === 'ambient_pad')
  );
}

/** Remove drum-like hits landing in the last beat of transition bar `bar` (global 1-based). */
export function thinDrumsLastBeatInBar(
  tracks: Track[],
  bar: number,
  beatsPerBar: number
): Track[] {
  const baseTime = bar - 1;
  const lastBeatStartRel = beatsPerBar > 0 ? (beatsPerBar - 1) / beatsPerBar : 0.75;
  const t0 = baseTime + lastBeatStartRel;
  const t1 = baseTime + 1;

  return tracks.map((track) => {
    if (!DRUM_LIKE_TRACK_TYPES.includes(track.type)) {
      return track;
    }

    const clips = (track.midiData?.clips ?? track.clips).map((clip) => {
      const inBar = clip.startBar <= bar && bar < clip.startBar + clip.lengthBars;
      if (!inBar) {
        return clip;
      }

      const nextNotes = clip.notes.filter((n) => !(n.time >= t0 && n.time < t1 - 1e-6));

      return { ...clip, notes: nextNotes };
    });

    return {
      ...track,
      clips,
      midiData: { ...(track.midiData ?? {}), clips }
    };
  });
}

/** Merge keyed notes into the best single clip covering global bar `bar` (prefer longest overlapping span to avoid doubling into phrase slices). */
export function injectNotesIntoClipsAtBar(track: Track, bar: number, notes: MidiNoteEvent[]): Track {
  const { track: next } = injectNotesIntoClipsAtBarWithOverlap(track, bar, notes);
  return next;
}

export function injectNotesIntoClipsAtBarWithOverlap(
  track: Track,
  bar: number,
  notes: MidiNoteEvent[]
): { track: Track; didOverlap: boolean } {
  if (notes.length === 0) {
    return { track, didOverlap: false };
  }

  const clips = [...(track.midiData?.clips ?? track.clips)];
  const overlappingIndices = clips
    .map((clip, idx) =>
      clip.startBar <= bar && bar < clip.startBar + clip.lengthBars ? idx : -1
    )
    .filter((idx): idx is number => idx >= 0);

  if (overlappingIndices.length === 0) {
    return { track, didOverlap: false };
  }

  overlappingIndices.sort((ia, ib) => clips[ib]!.lengthBars - clips[ia]!.lengthBars);

  const targetIdx = overlappingIndices[0]!;
  const target = clips[targetIdx]!;
  const merged = mergeNotesDedup(target.notes, notes);
  clips[targetIdx] = { ...target, notes: merged, trackId: target.trackId || track.id };

  return {
    track: {
      ...track,
      clips,
      midiData: { ...(track.midiData ?? {}), clips }
    },
    didOverlap: true
  };
}

/** 1-bar clip when drums have no content on the transition bar (e.g. verse clip starts bar 7, bridge lands on bar 6). User-facing \"bar N½\" = same global bar index with local offset +0.5 in note times. */
export function ensureTransitionClip(
  track: Track,
  bar: number,
  section: ArrangementSection,
  sectionId: string | undefined,
  notes: MidiNoteEvent[],
  clipSeed: string,
  pattern: string
): Track {
  if (notes.length === 0) {
    return track;
  }

  const clipId = hashStableId(`transition-clip:${clipSeed}:${track.id}:${bar}`);
  const synced = syncClipFields({
    id: clipId,
    trackId: track.id,
    ...(sectionId ? { sectionId } : {}),
    section,
    startBar: bar,
    length: 1,
    pattern,
    notes: [...notes],
    updatedAt: new Date().toISOString()
  });

  const prev = [...(track.midiData?.clips ?? track.clips)];
  const clips = [...prev, synced].sort((left, right) => left.startBar - right.startBar);

  return {
    ...track,
    clips,
    midiData: { ...(track.midiData ?? {}), clips }
  };
}

function injectOrEnsureBridgeClip(
  track: Track,
  transitionBar: number,
  section: ArrangementSection,
  sectionId: string | undefined,
  notes: MidiNoteEvent[],
  clipSeed: string
): Track {
  if (notes.length === 0) {
    return track;
  }

  const { track: afterInject, didOverlap } = injectNotesIntoClipsAtBarWithOverlap(track, transitionBar, notes);
  if (didOverlap) {
    return afterInject;
  }

  return ensureTransitionClip(
    afterInject,
    transitionBar,
    section,
    sectionId,
    notes,
    clipSeed,
    `transition:${section}:${transitionBar}`
  );
}

export interface GenerateTransitionParams {
  fromSection: ArrangementSection;
  toSection: ArrangementSection;
  /** 1-based global bar — last bar of outgoing section */
  bar: number;
  genToken: string;
  beatsPerBar?: number;
  intensity?: number;
}

export function generateTransition(params: GenerateTransitionParams): MidiTransition {
  const { fromSection, toSection, bar, genToken } = params;
  const beatsPerBar = Math.max(1, params.beatsPerBar ?? 4);
  const intensity = clamp(params.intensity ?? 0.78, 0.2, 1);
  const baseSeed = `${genToken}:transition:${fromSection}:${toSection}:${bar}`;
  const id = hashStableId(baseSeed);

  /** Start of transition bar in global fractional bars (`bar` is 1-based). */
  const baseTime = bar - 1;
  /** true = first audible bridge material from midpoint of bar (step 2.0 quarters); false = from bar downbeat onward (pickups from ~beat 2). */
  const bridgeFromHalfBar = deterministicBoolean(`${baseSeed}:bridge-half`, 0.5);

  const makeChorusFill = (): MidiTransition => {
    const noteSeed = `${baseSeed}:drum-fill:chorus`;
    const notes: MidiNoteEvent[] = [];
    let idx = 0;

    /** Quarter-note step indices within the bar [0–4); convert with beatStepToBars. */
    if (bridgeFromHalfBar) {
      const rolls = [2.0, 2.25, 2.5, 2.75, 3.0, 3.25, 3.5, 3.75] as const;
      rolls.forEach((step, ri) => {
        const escalation = ri * 0.07;
        notes.push(
          buildMidiNote(
            noteSeed,
            idx++,
            38,
            baseTime + beatStepToBars(step),
            0.065,
            clamp(0.58 * intensity + escalation, 0.48, 0.96)
          )
        );
      });
    } else {
      notes.push(buildMidiNote(noteSeed, idx++, 42, baseTime + beatStepToBars(1.0), 0.04, clamp(0.38 * intensity, 0.22, 0.55)));
      notes.push(buildMidiNote(noteSeed, idx++, 38, baseTime + beatStepToBars(2.0), 0.065, clamp(0.56 * intensity, 0.45, 0.78)));
      const rolls = [2.5, 3.0, 3.25, 3.5, 3.75] as const;
      rolls.forEach((step, ri) => {
        const escalation = ri * 0.08;
        notes.push(
          buildMidiNote(
            noteSeed,
            idx++,
            38,
            baseTime + beatStepToBars(step),
            ri >= 3 ? 0.065 : 0.07,
            clamp(0.6 * intensity + escalation, 0.5, 0.96)
          )
        );
      });
      notes.push(
        buildMidiNote(noteSeed, idx++, 36, baseTime + beatStepToBars(2.0), 0.085, clamp(0.62 * intensity, 0.45, 0.88))
      );
    }

    notes.push(
      buildMidiNote(
        noteSeed,
        idx++,
        36,
        baseTime + beatStepToBars(3.0),
        0.1,
        clamp(0.82 * intensity, 0.52, 1)
      )
    );

    const sorted = notes.sort((left, right) => left.time - right.time || left.midi - right.midi);
    return { id, fromSection, toSection, bar, type: 'drum_fill', notes: sorted };
  };

  const makeLightFill = (): MidiTransition => {
    const noteSeed = `${baseSeed}:drum-fill:light`;
    const notes: MidiNoteEvent[] = [];

    /** Build from midpoint vs earlier pickups in transition bar only. */
    if (bridgeFromHalfBar) {
      const steps = [2.25, 2.625, 3.125, 3.375, 3.625] as const;
      steps.forEach((step, li) =>
        notes.push(
          buildMidiNote(
            noteSeed,
            li,
            38,
            baseTime + beatStepToBars(step),
            0.058,
            clamp(0.5 * intensity + li * 0.04, 0.42, 0.82)
          )
        )
      );
    } else {
      notes.push(buildMidiNote(noteSeed, 0, 42, baseTime + beatStepToBars(1.125), 0.035, clamp(0.34 * intensity, 0.2, 0.5)));
      const steps = [2.125, 2.875, 3.375, 3.625] as const;
      steps.forEach((step, li) =>
        notes.push(
          buildMidiNote(
            noteSeed,
            li + 1,
            38,
            baseTime + beatStepToBars(step),
            0.055,
            clamp(0.48 * intensity + li * 0.045, 0.42, 0.8)
          )
        )
      );
    }

    const sorted = notes.sort((left, right) => left.time - right.time || left.midi - right.midi);
    return { id, fromSection, toSection, bar, type: 'drum_fill', notes: sorted };
  };

  const makeRiser = (): MidiTransition => {
    const rs = `${baseSeed}:riser`;
    const midiMidi = Math.round(deterministicRange(`${rs}:pitch`, 64, 80));
    const barSpan = clamp(Math.min(beatsPerBar, 4) / beatsPerBar, 0.5, 1);
    /** Do not swell before bridge onset — respect downbeat vs midpoint of transition bar. */
    const onsetLocal = deterministicRange(`${rs}:local-onset`, bridgeFromHalfBar ? 0.52 : 0.02, bridgeFromHalfBar ? 0.62 : 0.18);
    const start = baseTime + onsetLocal;
    const remainder = Math.max(baseTime + 1 - start - 2e-3, barSpan * 0.55);
    const durMin = clamp(Math.min(remainder * 0.72, remainder * 0.88), 0.06, remainder);
    const durMax = clamp(Math.max(durMin + 0.015, remainder * 0.9), durMin + 1e-3, remainder);
    const duration = deterministicRange(`${rs}:dur`, durMin, durMax);
    const velocity = deterministicRange(`${rs}:vel`, 0.38, 0.62);

    const notes = [buildMidiNote(`${rs}`, 0, midiMidi, start, duration, velocity)];

    return { id, fromSection, toSection, bar, type: 'riser', notes };
  };

  const makeSilence = (): MidiTransition => ({
    id,
    fromSection,
    toSection,
    bar,
    type: 'silence',
    notes: []
  });

  if (toSection === 'chorus') {
    return makeChorusFill();
  }

  const branch = deterministicUnit(`${baseSeed}:branch`);

  if (branch < 0.5) {
    return makeLightFill();
  }
  if (branch < 0.75) {
    return makeRiser();
  }

  return makeSilence();
}

export function summarizeTransition(t: MidiTransition): MidiTransitionSummary {
  const { id, fromSection, toSection, bar, type } = t;
  return { id, fromSection, toSection, bar, type };
}

export interface ArrangeSectionTiming {
  section: ArrangementSection;
  barStart: number;
  barLength: number;
  /** Outgoing section id for synthetic transition clips. */
  id?: string;
}

export interface ApplyTransitionsOptions {
  genToken: string;
  beatsPerBar: number;
  intensity?: number;
  /** Skip when doing partial section regen — avoids injecting on incomplete timelines. */
  skip?: boolean;
}

export function maybeThinChorusLastBeat(
  tracks: Track[],
  transition: MidiTransition,
  genToken: string,
  beatsPerBar: number
): Track[] {
  if (transition.toSection !== 'chorus' || transition.type !== 'drum_fill') {
    return tracks;
  }

  const thin = deterministicBoolean(`${genToken}:thin-last-beat:${transition.bar}`, 0.35);
  if (!thin) {
    return tracks;
  }

  return thinDrumsLastBeatInBar(tracks, transition.bar, beatsPerBar);
}

/** Apply transitions for each adjacent arrangement pair and merge routed notes into clips. */
export function applySectionTransitions(
  tracks: Track[],
  arrangement: ArrangeSectionTiming[],
  options: ApplyTransitionsOptions
): { tracks: Track[]; transitions: MidiTransition[]; summaries: MidiTransitionSummary[] } {
  if (options.skip || arrangement.length < 2) {
    return { tracks, transitions: [], summaries: [] };
  }

  const transitions: MidiTransition[] = [];

  let nextTracks = tracks;

  for (let i = 0; i < arrangement.length - 1; i += 1) {
    const a = arrangement[i]!;
    const b = arrangement[i + 1]!;
    const bar = transitionBarFromOutgoingSection(a.barStart, a.barLength);

    const t = generateTransition({
      fromSection: a.section,
      toSection: b.section,
      bar,
      genToken: options.genToken,
      beatsPerBar: options.beatsPerBar,
      ...(typeof options.intensity === 'number' && Number.isFinite(options.intensity)
        ? { intensity: options.intensity }
        : {})
    });
    transitions.push(t);

    nextTracks = maybeThinChorusLastBeat(nextTracks, t, options.genToken, options.beatsPerBar);

    if (t.type === 'silence') {
      continue;
    }

    const clipSeedBase = `${options.genToken}:${bar}:${a.section}:${b.section}`;

    if (t.type === 'riser') {
      const riserTrack = pickRiserTargetTrack(nextTracks);
      if (riserTrack) {
        nextTracks = nextTracks.map((tr) =>
          tr.id === riserTrack.id
            ? injectOrEnsureBridgeClip(tr, bar, a.section, a.id, t.notes, `${clipSeedBase}:riser:${tr.id}`)
            : tr
        );
      }
      continue;
    }

    if (t.type === 'drum_fill' && t.notes.length > 0) {
      const byTrack = routeCompositeDrumNotes(t.notes, nextTracks);

      nextTracks = nextTracks.map((tr) => {
        const add = byTrack.get(tr.id);
        if (!add?.length) {
          return tr;
        }
        return injectOrEnsureBridgeClip(tr, bar, a.section, a.id, add, `${clipSeedBase}:drums:${tr.id}`);
      });
    }
  }

  const summaries = transitions.map(summarizeTransition);
  return { tracks: nextTracks, transitions, summaries };
}
