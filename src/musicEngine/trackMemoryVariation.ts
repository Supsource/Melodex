/**
 * Post MIDI generation: evolves each arrangement section from the previous section snapshot.
 * Deterministic seeds: `${genToken}:${track.id}:${sectionIndex}`.
 */

import { ticksToBars } from '../common/clips';
import { getClipLength, getPrimaryClipsUnmerged } from '../common/project';
import type { ArrangementSection, MidiClip, MidiNoteEvent, Track, TrackMemory } from '../common/types';
import { clipStart0 } from '../common/midiViewLayout';
import {
  applyArrangementGateToNotes,
  applyHeroChorusBoost,
  applyHeroChorusSpectralBump,
  applyIntroSectionEconomy,
  clamp01,
  isBackbeatDrumMidi,
  layeredMergeProbability,
  memoryMorphActivationFloor,
  minimalRhythmFallback,
  resolveEffectiveActivation
} from './trackArrangementActivation';
import { parseChordRootPc } from './chordIntentUtils';
import { deterministicBoolean, deterministicRange, deterministicUnit } from './grooveHumanizer';
import { arrangementDeterministicNoteKey, mergeNotesDedup, midiToPitchShort, stableNoteId } from './sectionTransitions';
import { resolveTrackContinuityTier } from './trackContinuity';
import type { GenreConfig } from './genreEngine';
import type { GenreArrangementProfile } from './genreArrangementProfile';
import { isTierActiveInGenreSection } from './genreArrangementProfile';

export type ArrangementSpan = {
  id: string;
  section: ArrangementSection;
  barStart: number;
  barLength: number;
};

const T_EPS = 1e-9;

export function sectionTimeRange(sec: { barStart: number; barLength: number }): { t0: number; t1: number } {
  const t0 = sec.barStart - 1;
  const t1 = t0 + sec.barLength;
  return { t0, t1 };
}

export function getNotesInSection(track: Track, sec: { barStart: number; barLength: number }): MidiNoteEvent[] {
  const { t0, t1 } = sectionTimeRange(sec);
  const paired: { note: MidiNoteEvent; abs: number }[] = [];
  for (const clip of getPrimaryClipsUnmerged(track)) {
    const c0 = clipStart0(clip);
    for (const n of clip.notes) {
      const abs =
        typeof n.startTick === 'number' && Number.isFinite(n.startTick)
          ? c0 + ticksToBars(n.startTick)
          : typeof n.time === 'number' && Number.isFinite(n.time)
            ? n.time
            : Number.NaN;
      if (!Number.isFinite(abs)) {
        continue;
      }
      if (abs >= t0 && abs < t1 - T_EPS) {
        paired.push({ note: n, abs });
      }
    }
  }
  paired.sort((a, b) => a.abs - b.abs || a.note.pitch - b.note.pitch);
  return paired.map((p) => p.note);
}

export function getLastNotes(notes: MidiNoteEvent[], count: number): MidiNoteEvent[] {
  if (notes.length === 0) {
    return [];
  }
  const n = Math.max(1, count);
  return notes.slice(-n);
}

export function getMotif(notes: MidiNoteEvent[], max = 5): MidiNoteEvent[] {
  if (notes.length === 0) {
    return [];
  }
  const scored = [...notes]
    .map((n) => ({
      n,
      s: n.velocity * Math.sqrt(Math.max(0.04, ticksToBars(n.durationTicks)))
    }))
    .sort((a, b) => b.s - a.s || b.n.durationTicks - a.n.durationTicks);
  const picked: MidiNoteEvent[] = [];
  const seen = new Set<number>();
  for (const { n } of scored) {
    if (picked.length >= max) {
      break;
    }
    if (seen.has(n.pitch)) {
      continue;
    }
    seen.add(n.pitch);
    picked.push(n);
  }
  return picked.sort((a, b) => a.startTick - b.startTick);
}

export function extractRhythm(notes: MidiNoteEvent[], sectionT0: number, beatsPerBar: number): number[] {
  if (notes.length === 0) {
    return [];
  }
  const sorted = [...notes].sort((a, b) => a.time - b.time);
  const take = Math.min(32, sorted.length);
  return sorted.slice(0, take).map((n) => {
    const rel = (n.time - sectionT0) * beatsPerBar;
    return Math.round(rel * 16) / 16;
  });
}

export function cloneNote(n: MidiNoteEvent, seed: string, idx: number): MidiNoteEvent {
  return {
    ...n,
    id: stableNoteId(`${seed}:cl`, idx)
  };
}

export function extractTrackMemory(
  notes: MidiNoteEvent[],
  sec: { barStart: number; barLength: number },
  beatsPerBar: number,
  seed: string
): TrackMemory {
  const { t0 } = sectionTimeRange(sec);
  return {
    lastNotes: getLastNotes(notes, 4).map((n, i) => cloneNote(n, `${seed}:ln`, i)),
    motif: getMotif(notes).map((n, i) => cloneNote(n, `${seed}:mf`, i)),
    rhythmPattern: extractRhythm(notes, t0, beatsPerBar),
    sectionSnapshot: notes.map((n, i) => cloneNote(n, `${seed}:sn`, i))
  };
}

function clampVel(v: number): number {
  return Math.min(1, Math.max(0.05, v));
}

function clipBars(c: Pick<MidiClip, 'lengthBars' | 'length' | 'barLength'>): number {
  return getClipLength(c);
}

/** Global bar-time window [t0,t1) for a clip (same convention as `clipStart0` + length). */
function clipBarWindow(c: Pick<MidiClip, 'startBar' | 'lengthBars' | 'length'> & { barStart?: number }): {
  t0: number;
  t1: number;
} {
  const sb = Math.max(1, Math.round(c.startBar ?? c.barStart ?? 1));
  const lb = clipBars(c);
  const t0 = sb - 1;
  return { t0, t1: t0 + lb };
}

/** When a note falls in a section but clip tiles partition the timeline, pick the owning clip (or nearest that overlaps the section). */
function pickClipIndexForSectionNote(
  clips: readonly MidiClip[],
  nt: number,
  secT0: number,
  secT1: number
): number {
  for (let i = 0; i < clips.length; i += 1) {
    const w = clipBarWindow(clips[i]!);
    if (w.t1 <= secT0 || w.t0 >= secT1) {
      continue;
    }
    if (nt >= w.t0 - T_EPS && nt < w.t1 - T_EPS) {
      return i;
    }
  }
  let best = -1;
  let bestD = Infinity;
  for (let i = 0; i < clips.length; i += 1) {
    const w = clipBarWindow(clips[i]!);
    if (w.t1 <= secT0 || w.t0 >= secT1) {
      continue;
    }
    let d: number;
    if (nt < w.t0) {
      d = w.t0 - nt;
    } else if (nt >= w.t1 - T_EPS) {
      d = nt - w.t1 + T_EPS;
    } else {
      return i;
    }
    if (d < bestD) {
      bestD = d;
      best = i;
    }
  }
  return best;
}

function fallbackClipIndexForSection(clips: readonly MidiClip[], secT0: number, secT1: number): number {
  let best = 0;
  let bestOv = -1;
  for (let i = 0; i < clips.length; i += 1) {
    const w = clipBarWindow(clips[i]!);
    const ov = Math.min(w.t1, secT1) - Math.max(w.t0, secT0);
    if (ov > bestOv) {
      bestOv = ov;
      best = i;
    }
  }
  return best;
}

function scalePitchClasses(key: string): Set<number> {
  const minor = /minor|min\b/i.test(key);
  const m = key.trim().match(/^([A-G][#b♯♭]?)/i);
  const sym = (m?.[1] ?? 'C').replace('♯', '#').replace('♭', 'b');
  const root = parseChordRootPc(sym) ?? 0;
  const intervals = minor ? [0, 2, 3, 5, 7, 8, 10] : [0, 2, 4, 5, 7, 9, 11];
  return new Set(intervals.map((x) => (root + x) % 12));
}

function snapToScale(midi: number, scale: Set<number>): number {
  const pc = ((midi % 12) + 12) % 12;
  if (scale.has(pc)) {
    return midi;
  }
  for (let d = 1; d <= 3; d += 1) {
    if (scale.has((pc + d) % 12)) {
      return midi + d;
    }
    if (scale.has((pc - d + 12) % 12)) {
      return midi - d;
    }
  }
  return midi;
}

function isHatMidi(m: number): boolean {
  return (m >= 41 && m <= 46) || m === 54;
}

/** Intro grid was hat-only → fold in downbeats/snare from generator so verse actually “lands” drums. */
function blendVerseBackbeatFromStem(
  evolved: MidiNoteEvent[],
  generatedInSection: MidiNoteEvent[],
  prevSec: ArrangementSpan,
  nextSec: ArrangementSpan,
  activation: number,
  seed: string
): MidiNoteEvent[] {
  if (prevSec.section !== 'intro') {
    return evolved;
  }
  const nextIsArrivalSlot =
    nextSec.section === 'verse'
    || nextSec.section === 'bridge'
    || nextSec.section === 'build'
    || nextSec.section === 'chorus';
  if (!nextIsArrivalSlot || clamp01(activation) < 0.41) {
    return evolved;
  }
  const anchors = generatedInSection.filter((n) => isBackbeatDrumMidi(n.midi));
  if (anchors.length === 0) {
    return evolved;
  }
  const thin = anchors.filter((_, idx) => deterministicUnit(`${seed}:${idx}`) < 0.58 + clamp01(activation) * 0.36);
  const pick = thin.length > 0 ? thin : anchors.slice(0, Math.max(6, Math.ceil(anchors.length * 0.5)));
  return mergeNotesDedup(evolved, pick).sort((a, b) => a.time - b.time || a.midi - b.midi);
}

/** Accent first phrase when leaving intro so bass/chords register as intentional entries. */
function accentFoundationArrivalPhrase(
  notes: MidiNoteEvent[],
  prevSec: ArrangementSpan,
  nextSec: ArrangementSpan,
  tier: ReturnType<typeof resolveTrackContinuityTier>,
  activation: number,
  seed: string
): MidiNoteEvent[] {
  if (
    tier !== 'foundation'
    || prevSec.section !== 'intro'
    || !(nextSec.section === 'verse' || nextSec.section === 'bridge' || nextSec.section === 'build')
    || clamp01(activation) < 0.32
    || notes.length === 0
  ) {
    return notes;
  }
  const bumps = deterministicBoolean(`${seed}:ph`, 0.41) ? 2 : 1;
  const { t1 } = sectionTimeRange(nextSec);
  const sorted = [...notes].sort((a, b) => a.time - b.time || a.midi - b.midi);
  return sorted.map((n, idx) =>
    idx >= bumps ? n :
    ({
      ...n,
      id: stableNoteId(`${seed}:arv`, idx),
      velocity: clampVel(n.velocity * deterministicRange(`${seed}:arvv:${idx}`, 1.14, 1.31)),
      duration: clampDur(
        n.duration * deterministicRange(`${seed}:ard:${idx}`, 1.02, 1.12),
        n.time,
        t1
      ),
      pitch: n.midi
    })
  );
}

export type ReplaceNotesInSectionOptions = {
  /**
   * When true, empty `newNotes` strips the section time span (e.g. muted lead).
   * Default false: empty payload is a no-op so we never wipe playable MIDI by mistake.
   */
  allowEmptyClear?: boolean;
};

/**
 * Drops notes inside [t0,t1) from every clip, then merges replacement notes into **each** clip that owns that bar range.
 * (Single-target merge breaks tiled clips: notes for bar 10 stored on a 2-bar clip starting at bar 7 are invisible in the editor.)
 */
export function replaceNotesInSectionRange(
  track: Track,
  sec: ArrangementSpan,
  newNotes: MidiNoteEvent[],
  options?: ReplaceNotesInSectionOptions
): Track {
  if (newNotes.length === 0 && !options?.allowEmptyClear) {
    return track;
  }

  const { t0, t1 } = sectionTimeRange(sec);
  const clips = [...getPrimaryClipsUnmerged(track)] as MidiClip[];
  if (clips.length === 0) {
    return track;
  }

  const buckets: MidiNoteEvent[][] = clips.map(() => []);
  if (newNotes.length > 0) {
    for (const n of newNotes) {
      if (n.time < t0 - T_EPS || n.time >= t1 - T_EPS) {
        continue;
      }
      const direct = clips.findIndex((c) => {
        const w = clipBarWindow(c);
        return n.time >= w.t0 - T_EPS && n.time < w.t1 - T_EPS;
      });
      let idx = direct >= 0 ? direct : pickClipIndexForSectionNote(clips, n.time, t0, t1);
      if (idx < 0) {
        idx = fallbackClipIndexForSection(clips, t0, t1);
      }
      if (idx >= 0 && idx < buckets.length) {
        buckets[idx]!.push(n);
      }
    }
  }

  const nextClips = clips.map((c, idx) => {
    const stripped = c.notes.filter((n) => !(n.time >= t0 && n.time < t1 - T_EPS));
    const merged =
      newNotes.length > 0 ? mergeNotesDedup(stripped, buckets[idx] ?? []) : stripped;
    merged.sort((a, b) => a.time - b.time || a.midi - b.midi);
    return { ...c, notes: merged, trackId: c.trackId || track.id };
  });

  return {
    ...track,
    clips: nextClips,
    midiData: { ...(track.midiData ?? {}), clips: nextClips }
  };
}

function shiftSnapshot(
  snapshot: readonly MidiNoteEvent[],
  deltaT: number,
  nextT0: number,
  nextT1: number,
  seed: string,
  midiMutate?: (midi: number, idx: number) => number,
  velocityScale = 1,
  durScale = 1
): MidiNoteEvent[] {
  const out: MidiNoteEvent[] = [];

  snapshot.forEach((n, idx) => {
    const rawT = n.time + deltaT;
    if (rawT < nextT0 - T_EPS || rawT >= nextT1 - T_EPS) {
      return;
    }
    let midi = n.midi;
    if (midiMutate) {
      midi = midiMutate(n.midi, idx);
    }
    const maxDur = Math.max(0.06, Math.min(n.duration * durScale, nextT1 - rawT));
    const v = clampVel(n.velocity * velocityScale);

    out.push({
      ...n,
      id: stableNoteId(`${seed}:mv`, idx),
      midi,
      pitch: midi,
      time: rawT,
      duration: maxDur,
      velocity: v
    });
  });

  return out;
}

function addFoundationExtras(
  notes: MidiNoteEvent[],
  nextT1: number,
  seed: string,
  scale: Set<number>,
  activation: number
): MidiNoteEvent[] {
  if (notes.length === 0) {
    return notes;
  }
  if (!deterministicBoolean(`${seed}:xtra`, 0.09 + clamp01(activation) * 0.42)) {
    return notes;
  }
  const src = notes[Math.floor(deterministicRange(`${seed}:pick`, 0, Math.max(notes.length - 1 - T_EPS, 0.001)))];
  if (!src) {
    return notes;
  }
  const bump = deterministicRange(`${seed}:bump`, 0.375, 0.875) / Math.max(...[4, deterministicRange(`${seed}:bp`, 4, 5.99)]);
  let t = src.time + bump;
  if (t >= nextT1 - T_EPS) {
    t = nextT1 - 0.22;
  }
  const midi = snapToScale(src.midi + (deterministicBoolean(`${seed}:up`, 0.5) ? 2 : -2), scale);
  const ghost = {
    id: stableNoteId(`${seed}:x`, 0),
    midi,
    pitch: midi,
    time: clampT(t),
    duration: clampDur(src.duration * 0.85, t, nextT1),
    velocity: clampVel(src.velocity * deterministicRange(`${seed}:vx`, 0.72, 0.94))
  } as unknown as MidiNoteEvent;
  return mergeNotesDedup(notes, [ghost]);
}

function clampT(x: number): number {
  return Math.max(0, x);
}

function clampDur(d: number, t: number, t1: number): number {
  return Math.max(0.06, Math.min(d, t1 - t - T_EPS));
}

function evolveFoundation(
  memory: TrackMemory,
  prevSec: ArrangementSpan,
  nextSec: ArrangementSpan,
  track: Track,
  scaledIntensity: number,
  projectKey: string,
  seed: string,
  activation: number
): MidiNoteEvent[] {
  const { t0: p0 } = sectionTimeRange(prevSec);
  const { t0: n0, t1: n1 } = sectionTimeRange(nextSec);
  const delta = n0 - p0;
  const si = clamp01(scaledIntensity);
  const vMul = clampVel(1 + si * deterministicRange(`${seed}:v`, 0.08, 0.22));
  const dMul = 1 + si * deterministicRange(`${seed}:d`, 0.06, 0.18);

  const scale = scalePitchClasses(projectKey);

  const isBass = track.type === 'bass' || track.type === 'sub_bass' || track.type === 'synth_bass';

  const mutate =
    !isBass
      ? undefined
      : (midi: number, idx: number) => {
          if (!deterministicBoolean(`${seed}:pass:${idx}`, 0.28)) {
            return snapToScale(midi, scale);
          }
          const bump = deterministicBoolean(`${seed}:pdir:${idx}`, 0.52) ? 2 : -1;
          return snapToScale(midi + bump, scale);
        };

  let shifted = shiftSnapshot(memory.sectionSnapshot, delta, n0, n1, seed, mutate, vMul, dMul);

  if (resolveTrackContinuityTier(track) === 'foundation' || shifted.length > 0) {
    shifted = addFoundationExtras(shifted, n1, `${seed}:fx`, scale, activation);
  }

  return shifted;
}

function isKickGm(m: number): boolean {
  return m === 35 || m === 36;
}

function evolveRhythm(
  memory: TrackMemory,
  prevSec: ArrangementSpan,
  nextSec: ArrangementSpan,
  track: Track,
  scaledIntensity: number,
  _beatsPerBar: number,
  seed: string,
  activation: number,
  isHeroChorus: boolean
): MidiNoteEvent[] {
  const { t0: p0 } = sectionTimeRange(prevSec);
  const { t0: n0, t1: n1 } = sectionTimeRange(nextSec);
  const delta = n0 - p0;
  const si = clamp01(scaledIntensity);
  const dens = deterministicRange(`${seed}:dens`, 0.92, 1.08 + si * 0.06);

  /** Memory intro → next section (usually verse): avoid ghosts/fills that flatten the “arrival” curve. */
  const introHangover = prevSec.section === 'intro';

  let out = shiftSnapshot(memory.sectionSnapshot, delta, n0, n1, seed, undefined, dens, 1);

  if (activation < 0.42) {
    out = out.filter(
      (n) =>
        !isKickGm(n.midi)
        || deterministicUnit(`${seed}:kkeep:${arrangementDeterministicNoteKey(n)}`) < 0.08 + clamp01(activation) * 1.35
    );
  }
  if (activation < 0.36) {
    out = out.filter((n) => !isKickGm(n.midi));
  }

  const hatAdds: MidiNoteEvent[] = [];
  const hatRunProb = clamp01(
    (introHangover ? 0.015 : 0.05)
      + clamp01(activation) * (introHangover ? 0.12 : isHeroChorus ? 0.62 : 0.5)
  );
  if (!introHangover && clamp01(activation) >= 0.28 && deterministicBoolean(`${seed}:hatrun`, hatRunProb)) {
    let hi = 0;
    out.forEach((n) => {
      if (!isHatMidi(n.midi)) {
        return;
      }
      const off = deterministicRange(`${seed}:ho:${hi}`, 0.015625, 0.14);
      const tn = Math.min(n1 - 0.04, Math.max(n0, n.time + off));
      if (tn >= n1 - T_EPS || tn <= n.time + T_EPS) {
        return;
      }
      hatAdds.push({
        id: stableNoteId(`${seed}:hh`, hi),
        midi: n.midi,
        pitch: n.midi,
        time: tn,
        duration: clampDur(Math.min(n.duration * 0.55, n1 - tn), tn, n1),
        velocity: clampVel(n.velocity * deterministicRange(`${seed}:hv`, 0.38, 0.62))
      } as unknown as MidiNoteEvent);
      hi += 1;
    });
  }

  out = mergeNotesDedup(out, hatAdds).sort((a, b) => a.time - b.time);

  if (
    !introHangover
    && deterministicBoolean(`${seed}:ghost`, 0.08 + clamp01(activation) * 0.46 + (isHeroChorus ? 0.2 : 0))
  ) {
    const tGhost = Math.max(n0, n1 - deterministicRange(`${seed}:gpos`, 0.22, 0.62));
    if (tGhost < n1 - 0.12) {
      out = mergeNotesDedup(out, [
        {
          id: stableNoteId(`${seed}:gs`, 0),
          midi: 38,
          pitch: 38,
          time: tGhost,
          duration: clampDur(0.08, tGhost, n1),
          velocity: clampVel(deterministicRange(`${seed}:gv`, 0.22, 0.42))
        } as unknown as MidiNoteEvent
      ]);
    }
  }

  if (
    !introHangover
    && deterministicBoolean(`${seed}:fill`, 0.06 + clamp01(activation) * 0.36 + (isHeroChorus ? 0.24 : 0))
  ) {
    const tFill = Math.max(n0, n1 - 0.375);
    if (track.type === 'drums' || track.type === 'kick') {
      out = mergeNotesDedup(out, [
        {
          id: stableNoteId(`${seed}:fk`, 0),
          midi: 36,
          pitch: 36,
          time: tFill,
          duration: clampDur(0.12, tFill, n1),
          velocity: clampVel(deterministicRange(`${seed}:kv`, 0.55, 0.82))
        } as unknown as MidiNoteEvent
      ]);
    }
  }

  return out;
}

function stretchTimeRel(tRel: number, stretch: number, span: number): number {
  if (span < T_EPS) {
    return tRel;
  }
  const frac = Math.min(1, Math.max(0, tRel / span));
  return frac * stretch * span;
}

function evolveLead(
  memory: TrackMemory,
  nextSec: ArrangementSpan,
  existing: MidiNoteEvent[],
  projectKey: string,
  scaledIntensity: number,
  seed: string,
  activation: number,
  isHeroChorus: boolean
): MidiNoteEvent[] {
  if (activation < 0.085) {
    return [];
  }

  const { t0: n0, t1: n1 } = sectionTimeRange(nextSec);
  const span = n1 - n0;
  const scale = scalePitchClasses(projectKey);
  const tr = deterministicBoolean(`${seed}:up`, 0.5)
    ? Math.round(deterministicRange(`${seed}:tr`, 1, 2))
    : -Math.round(deterministicRange(`${seed}:tr`, 1, 2));
  const si = clamp01(scaledIntensity);
  const timeStretch =
    1 + deterministicRange(`${seed}:ts`, -0.04, 0.055) + si * 0.035 + clamp01(activation) * 0.02;

  if (memory.motif.length > 0) {
    let baseT = Number.POSITIVE_INFINITY;
    memory.motif.forEach((m) => {
      baseT = Math.min(baseT, m.time);
    });
    if (!Number.isFinite(baseT)) {
      baseT = n0;
    }

    const motifSpanRaw =
      Math.max(...memory.motif.map((m) => m.time)) - Math.min(...memory.motif.map((m) => m.time)) + T_EPS;

    const built: MidiNoteEvent[] = memory.motif.map((n, idx) => {
      const rel = n.time - baseT;
      const denom = motifSpanRaw * 4 || span;
      const st = stretchTimeRel(rel * timeStretch, timeStretch / Math.max(0.92, deterministicUnit(`${seed}:ms`)), denom);
      const tn = clampT(Math.min(n0 + st, n1 - 0.08));
      const midi = snapToScale(n.midi + tr, scale);
      return {
        id: stableNoteId(`${seed}:mot`, idx),
        midi,
        pitch: midi,
        time: tn,
        duration: clampDur(Math.max(0.08, n.duration * deterministicRange(`${seed}:du`, 0.9, 1.16)), tn, n1),
        velocity: clampVel(
          n.velocity * deterministicRange(`${seed}:vm`, 0.88, 1.06) * (0.65 + clamp01(activation) * 0.5)
        )
      } as unknown as MidiNoteEvent;
    });

    let merged = mergeNotesDedup(built.sort((a, b) => a.time - b.time), []);

    if (
      isHeroChorus
      && merged.length > 0
      && deterministicBoolean(`${seed}:heroRep`, 0.58)
    ) {
      const last = merged[merged.length - 1]!;
      const t2 = Math.min(n1 - 0.06, last.time + deterministicRange(`${seed}:lag`, 0.35, 0.75));
      if (t2 > last.time + 0.06) {
        merged = mergeNotesDedup(merged, [
          {
            id: stableNoteId(`${seed}:rep`, 99),
            midi: last.midi,
            pitch: last.midi,
            time: t2,
            duration: clampDur(last.duration * 0.88, t2, n1),
            velocity: clampVel(last.velocity * deterministicRange(`${seed}:rv`, 0.78, 0.92))
          } as unknown as MidiNoteEvent
        ]);
      }
    }

    if (deterministicBoolean(`${seed}:accent`, 0.12 + clamp01(activation) * 0.38) && merged.length > 0) {
      const pick = merged[Math.floor(deterministicRange(`${seed}:ac`, 0, merged.length - T_EPS))]!;
      const mid = snapToScale(pick.midi + (deterministicBoolean(`${seed}:hd`, 0.52) ? 4 : -3), scale);
      const tt = clampT(Math.min(pick.time + deterministicRange(`${seed}:at`, 0.08, 0.22), n1 - 0.06));
      merged = mergeNotesDedup(merged, [
        {
          id: stableNoteId(`${seed}:acc`, 0),
          midi: mid,
          pitch: mid,
          time: tt,
          duration: clampDur(0.1, tt, n1),
          velocity: clampVel(deterministicRange(`${seed}:av`, 0.42, 0.74))
        } as unknown as MidiNoteEvent
      ]);
    }

    return merged.sort((a, b) => a.time - b.time);
  }

  if (deterministicBoolean(`${seed}:fromLast`, 0.32 + clamp01(activation) * 0.22) && memory.lastNotes.length >= 2) {
    const motifLike = [...memory.lastNotes].sort((a, b) => a.time - b.time);
    return evolveLead(
      { ...memory, motif: motifLike },
      nextSec,
      [],
      projectKey,
      scaledIntensity,
      `${seed}:ln`,
      activation,
      false
    );
  }

  if (existing.length === 0) {
    return [];
  }

  return existing.map((n, idx) => {
    const jitter = deterministicRange(`${seed}:jt:${idx}`, -0.02, 0.03);
    const tn = clampT(Math.min(Math.max(n0, n.time + jitter), n1 - T_EPS));
    return {
      ...n,
      id: stableNoteId(`${seed}:lite`, idx),
      time: tn,
      duration: clampDur(n.duration * deterministicRange(`${seed}:dlt`, 0.92, 1.08), tn, n1),
      velocity: clampVel(n.velocity * deterministicRange(`${seed}:vlt`, 0.9, 1.05)),
      pitch: n.midi
    };
  });
}

function tweakFx(
  existing: MidiNoteEvent[],
  scaledIntensity: number,
  activation: number,
  seed: string
): MidiNoteEvent[] {
  if (existing.length === 0) {
    return [];
  }
  const si = clamp01(scaledIntensity) * clamp01(activation);
  return existing.map((n, idx) => ({
    ...n,
    id: stableNoteId(`${seed}:fx`, idx),
    velocity: clampVel(n.velocity * (1 + deterministicRange(`${seed}:f`, -0.12, 0.12) * si)),
    pitch: n.midi
  }));
}

/** Main evolution dispatcher for `sectionIndex >= 1`. */
export function evolveTrackFromMemory(
  track: Track,
  tier: ReturnType<typeof resolveTrackContinuityTier>,
  memory: TrackMemory,
  prevSec: ArrangementSpan,
  nextSec: ArrangementSpan,
  existingNotes: MidiNoteEvent[],
  opts: {
    intensity: number;
    beatsPerBar: number;
    projectKey: string;
    seed: string;
    activation: number;
    isHeroChorus: boolean;
    genre?: GenreConfig;
  }
): MidiNoteEvent[] {
  const { intensity, beatsPerBar, projectKey, seed, activation, isHeroChorus, genre } = opts;
  const scaledIntensity =
    clamp01(intensity) * clamp01(activation) * (isHeroChorus && tier !== 'fx' ? 1.12 : 1);

  const morphFloor = memoryMorphActivationFloor(tier, nextSec.section);
  if (
    tier !== 'fx'
    && clamp01(activation) < morphFloor
  ) {
    let gated = applyArrangementGateToNotes(
      existingNotes,
      track.type,
      tier,
      nextSec.section,
      activation,
      `${seed}:thinMorph`
    );
    if (gated.length === 0 && existingNotes.length > 0) {
      if (tier === 'lead' && clamp01(activation) < 0.085) {
        return [];
      }
      if (tier === 'rhythm' && nextSec.section === 'intro' && clamp01(activation) < 0.15) {
        return [];
      }
      const isBassT =
        track.type === 'bass' || track.type === 'sub_bass' || track.type === 'synth_bass';
      if (tier === 'foundation' && isBassT && nextSec.section === 'intro' && clamp01(activation) < 0.18) {
        return [];
      }
      const whisper = 0.34 + clamp01(activation) * 0.28;
      gated = existingNotes.map((n, idx) => ({
        ...n,
        id: stableNoteId(`${seed}:morphLite`, idx),
        velocity: clampVel(n.velocity * whisper),
        duration: clampDur(n.duration * 0.94, n.time, sectionTimeRange(nextSec).t1),
        pitch: n.midi
      }));
    }
    return gated;
  }

  if (tier === 'fx') {
    return tweakFx(existingNotes, scaledIntensity, activation, seed);
  }

  if (tier === 'rhythm') {
    if (memory.sectionSnapshot.length === 0) {
      return existingNotes;
    }
    return evolveRhythm(
      memory,
      prevSec,
      nextSec,
      track,
      scaledIntensity,
      beatsPerBar,
      seed,
      activation,
      isHeroChorus
    );
  }

  if (tier === 'lead') {
    if (clamp01(activation) < 0.085) {
      return [];
    }
    const ev = evolveLead(
      memory,
      nextSec,
      existingNotes,
      projectKey,
      scaledIntensity,
      seed,
      activation,
      isHeroChorus
    );
    return ev.length > 0 ? ev : clamp01(activation) > 0.35 ? existingNotes : [];
  }

  if (memory.sectionSnapshot.length === 0) {
    return existingNotes.length > 0 ? existingNotes : [];
  }

  let ev = evolveFoundation(
    memory,
    prevSec,
    nextSec,
    track,
    scaledIntensity,
    projectKey,
    seed,
    activation
  );
  const { t0: nest0, t1: nest1 } = sectionTimeRange(nextSec);

  if (tier === 'foundation' && ev.length === 0 && existingNotes.length > 0) {
    return existingNotes.map((n, idx) => ({
      ...n,
      id: stableNoteId(`${seed}:fb`, idx),
      velocity: clampVel(n.velocity * clampVel(1 + scaledIntensity * 0.075)),
      duration: clampDur(
        n.duration * (1 + scaledIntensity * deterministicRange(`${seed}:fbd`, 0.03, 0.11)),
        n.time,
        nest1
      ),
      pitch: n.midi
    }));
  }

  if (tier === 'foundation' && ev.length === 0) {
    return [];
  }

  const layerDensityMul = genre ? 0.82 + 0.18 * clamp01(genre.drumDensity) : 1;
  const layerProb = clamp01(layeredMergeProbability(nextSec.section, clamp01(activation)) * layerDensityMul);
  if (
    tier === 'foundation'
    && deterministicBoolean(`${seed}:layer`, layerProb)
    && existingNotes.some((x) => !ev.some((e) => Math.abs(e.time - x.time) < 0.02 && e.midi === x.midi))
  ) {
    const thin = existingNotes.slice(0, Math.min(existingNotes.length, 6));
    ev = mergeNotesDedup(ev, thin)
      .filter((nn) => nn.time >= nest0 - T_EPS && nn.time < nest1 - T_EPS)
      .sort((a, b) => a.time - b.time);
  }

  return ev;
}

/** Ephemeral storage for one generation sweep (explicit map per docs). */
export function createTrackMemoryMap(): Map<string, TrackMemory> {
  return new Map<string, TrackMemory>();
}

/** Run after MIDI merge, before transitions. */
export function applyTrackMemorySectionVariation(
  tracks: Track[],
  arrangement: ArrangementSpan[],
  genToken: string,
  options: {
    intensity: number;
    beatsPerBar: number;
    projectKey: string;
    skip?: boolean;
    heroIncomingSectionIndex?: number;
    genre?: GenreConfig;
    genreArrangementProfile?: GenreArrangementProfile;
  }
): Track[] {
  const { intensity, beatsPerBar, projectKey, skip, heroIncomingSectionIndex, genre, genreArrangementProfile } = options;
  if (skip || arrangement.length === 0) {
    return tracks;
  }

  const memIntensity = genre ? intensity * (0.9 + 0.1 * clamp01(genre.drumDensity)) : intensity;

  const trackMemoryMap = createTrackMemoryMap();
  let current = [...tracks];

  arrangement.forEach((sec, si) => {
    current = current.map((track) => {
      const seedBase = `${genToken}:${track.id}:${si}`;
      const tier = resolveTrackContinuityTier(track);
      let notesHere = getNotesInSection(track, sec);

      let act = resolveEffectiveActivation(track, sec.section);
      const isHeroChorus =
        heroIncomingSectionIndex !== undefined &&
        heroIncomingSectionIndex === si &&
        sec.section === 'chorus';

      act = applyHeroChorusBoost(act, tier, isHeroChorus);

      if (
        genreArrangementProfile &&
        !isTierActiveInGenreSection(genreArrangementProfile, sec.section, tier)
      ) {
        trackMemoryMap.set(track.id, extractTrackMemory(notesHere, sec, beatsPerBar, `${seedBase}:mem`));
        return track;
      }

      if (si === 0) {
        let gated = applyArrangementGateToNotes(notesHere, track.type, tier, sec.section, act, `${seedBase}:gate0`);
        gated =
          sec.section === 'intro'
            ? applyIntroSectionEconomy(gated, sec.section, tier, act, `${seedBase}:eco0`)
            : gated;
        if (
          gated.length === 0
          && tier === 'rhythm'
          && notesHere.length > 0
          && !(sec.section === 'intro' && act < 0.15)
        ) {
          gated = minimalRhythmFallback(notesHere, act, `${seedBase}:mf`);
        }

        const shouldRewrite = gated.length > 0 || tier === 'lead';
        const nextTr = shouldRewrite
          ? replaceNotesInSectionRange(track, sec, gated, {
              allowEmptyClear: tier === 'lead' && gated.length === 0
            })
          : track;

        notesHere = getNotesInSection(nextTr, sec);

        trackMemoryMap.set(track.id, extractTrackMemory(notesHere, sec, beatsPerBar, `${seedBase}:mem`));

        return nextTr;
      }

      const memory = trackMemoryMap.get(track.id);
      if (!memory) {
        trackMemoryMap.set(track.id, extractTrackMemory(notesHere, sec, beatsPerBar, `${seedBase}:mem`));
        return track;
      }

      const prevSec = arrangement[si - 1]!;

      let payload = evolveTrackFromMemory(track, tier, memory, prevSec, sec, notesHere, {
        intensity: memIntensity,
        beatsPerBar,
        projectKey,
        seed: `${seedBase}:evo`,
        activation: act,
        isHeroChorus,
        ...(genre ? { genre } : {})
      });

      if (tier === 'rhythm') {
        payload = blendVerseBackbeatFromStem(payload, notesHere, prevSec, sec, act, `${seedBase}:bv`);
      }
      payload = accentFoundationArrivalPhrase(payload, prevSec, sec, tier, act, `${seedBase}:fa`);

      payload = applyArrangementGateToNotes(payload, track.type, tier, sec.section, act, `${seedBase}:gateP`);

      if (isHeroChorus && payload.length > 0) {
        payload = applyHeroChorusSpectralBump(payload, tier, `${seedBase}:spectral`);
      }

      if (
        tier === 'rhythm'
        && payload.length === 0
        && notesHere.length > 0
        && !(sec.section === 'intro' && act < 0.15)
      ) {
        payload = minimalRhythmFallback(notesHere, act, `${seedBase}:mf2`);
      }

      const isBassTrack =
        track.type === 'bass' || track.type === 'sub_bass' || track.type === 'synth_bass';

      if (
        tier === 'foundation'
        && payload.length === 0
        && notesHere.length > 0
        && !(sec.section === 'intro' && isBassTrack && act < 0.18)
      ) {
        payload = notesHere.map((n, idx) => ({
          ...n,
          id: stableNoteId(`${seedBase}:preserve`, idx),
          velocity: clampVel(n.velocity * clampVel(1 + clamp01(act) * (0.06 + clamp01(memIntensity) * 0.05))),
          duration: clampDur(
            n.duration * (1 + clamp01(act) * deterministicRange(`${seedBase}:pd`, 0.02, 0.09)),
            n.time,
            sectionTimeRange(sec).t1
          ),
          pitch: n.midi
        }));
      }

      if (
        tier === 'foundation'
        && payload.length === 0
        && memory.sectionSnapshot.length > 0
      ) {
        const { t0: nextT0, t1: nextT1 } = sectionTimeRange(sec);
        const { t0: prevT0 } = sectionTimeRange(prevSec);
        payload = shiftSnapshot(
          memory.sectionSnapshot,
          nextT0 - prevT0,
          nextT0,
          nextT1,
          `${seedBase}:reco`,
          undefined,
          1 + clamp01(act) * 0.08,
          1
        );
      }

      if (payload.length === 0) {
        trackMemoryMap.set(track.id, extractTrackMemory(notesHere, sec, beatsPerBar, `${seedBase}:mem`));
        return track;
      }

      const nextTrack = replaceNotesInSectionRange(track, sec, payload);

      trackMemoryMap.set(
        track.id,
        extractTrackMemory(getNotesInSection(nextTrack, sec), sec, beatsPerBar, `${seedBase}:mem`)
      );
      return nextTrack;
    });
  });

  return current;
}
