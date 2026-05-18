/**
 * Post-transition musical coherence: melodic carryover, bass resolution, chorus drop, energy-aware tweaks.
 * Deterministic (genToken seeds only). Mutates project.tracks in place.
 */

import { barsToTicks, ticksToBars } from '../common/clips';
import { getPrimaryClipsUnmerged } from '../common/project';
import { clipStart0 } from '../common/midiViewLayout';
import type { ArrangementSection, MidiNoteEvent, MusicProject, Track, TrackType } from '../common/types';
import { getEnergyJump, transitionStrengthFromJump } from './arrangementSectionEnergy';
import { deterministicBoolean, deterministicRange, deterministicUnit } from './grooveHumanizer';
import {
  arrangementDeterministicNoteKey,
  injectNotesIntoClipsAtBar,
  mergeNotesDedup,
  midiToPitchShort,
  stableNoteId,
  transitionBarFromOutgoingSection
} from './sectionTransitions';
import {
  chordAtGlobalBar as chordSymAtGlobalBar,
  chordSymbolToPitchClasses,
  parseChordRootPc as parseChordSymRootPc,
  pitchClassFromMidi
} from './chordIntentUtils';
import { buildSongIntent, pickPrimaryTransition, type HarmonicIntent, type SongIntent } from './songIntent';
import type { GenreConfig } from './genreEngine';

export { getEnergyJump, getSectionEnergy } from './arrangementSectionEnergy';
export { buildSongIntent, pickPrimaryTransition } from './songIntent';
export type { HarmonicIntent, PrimaryTransitionPick, ResolutionType, SongIntent, SongIntentIdentity } from './songIntent';

/** Root pitch-class only — same helper as harmonic intent chord parsing. */
export { parseChordRootPc } from './chordIntentUtils';

export interface MusicalBrainArrangementSection {
  id: string;
  section: ArrangementSection;
  barStart: number;
  barLength: number;
}

function clamp(value: number, min: number, max: number): number {
  return Math.min(Math.max(value, min), max);
}

function beatStepToBars(step: number): number {
  return step / 4;
}

function bassMidiFromPc(pc: number): number {
  return 36 + ((pc % 12) + 12) % 12;
}

function resolveChordProgression(project: MusicProject): string[] {
  const fromMeta = project.metadata.chordProgression;
  if (Array.isArray(fromMeta) && fromMeta.length > 0 && fromMeta.every((c) => typeof c === 'string')) {
    return fromMeta as string[];
  }
  for (const tr of project.tracks) {
    const p = tr.midiData?.chordProgression;
    if (Array.isArray(p) && p.length > 0 && p.every((c) => typeof c === 'string')) {
      return p as string[];
    }
  }
  return [];
}

export function getLastMelodyNotes(track: Track, section: MusicalBrainArrangementSection, count: number): MidiNoteEvent[] {
  const lastBar1 = section.barStart + section.barLength - 1;
  const t0 = lastBar1 - 1;
  const t1 = lastBar1;
  const clips = getPrimaryClipsUnmerged(track);
  const pool: MidiNoteEvent[] = [];

  for (const clip of clips) {
    const clipEnd = clip.startBar + clip.lengthBars;
    if (clip.startBar <= lastBar1 && lastBar1 < clipEnd) {
      for (const n of clip.notes) {
        if (n.time >= t0 && n.time < t1 - 1e-9) {
          pool.push(n);
        }
      }
    }
  }

  pool.sort((a, b) => b.time - a.time);
  return pool.slice(0, count);
}

const DRUM_AMPLIFY_TYPES = new Set([
  'drums',
  'kick',
  'snare',
  'hihat',
  'clap',
  'percussion'
]);

const HARMONY_OVERLAP_TYPES = new Set([
  'piano',
  'electric_piano',
  'pads',
  'ambient_pad',
  'strings',
  'choir_pad',
  'guitar',
  'acoustic_guitar',
  'electric_guitar',
  'organ'
]);

function isHatPitch(midi: number): boolean {
  return (midi >= 41 && midi <= 46) || midi === 54;
}

function sectionIndexForGlobalTime(
  arrangement: MusicalBrainArrangementSection[],
  globalTime: number
): number | undefined {
  for (let i = 0; i < arrangement.length; i += 1) {
    const s = arrangement[i]!;
    const t0 = s.barStart - 1;
    const t1 = s.barStart + s.barLength;
    if (globalTime >= t0 && globalTime < t1 - 1e-9) {
      return i;
    }
  }
  return undefined;
}

/** Pull velocity (and light drum density) back in buildup sections before the primary hit. */
function applyIntentBuildupPreshape(
  tracks: Track[],
  arrangement: MusicalBrainArrangementSection[],
  intent: SongIntent,
  genToken: string
): Track[] {
  const densityEligible = DRUM_AMPLIFY_TYPES;
  const velEligible = new Set<TrackType>([
    ...(Array.from(DRUM_AMPLIFY_TYPES) as TrackType[]),
    'bass',
    'sub_bass',
    'synth_bass',
    'lead',
    'piano',
    'electric_piano',
    'pluck',
    'pads',
    'ambient_pad',
    'strings',
    'guitar'
  ]);

  return tracks.map((track) => {
    const clips = [...getPrimaryClipsUnmerged(track)].map((clip) => {
      const notes = clip.notes
        .map((n) => {
          const si = sectionIndexForGlobalTime(arrangement, n.time);
          if (si === undefined || !intent.buildupSectionIndices.includes(si)) {
            return n;
          }
          const curve = intent.energyCurve[si] ?? 0.82;
          const velMul = clamp(0.72 + curve * 0.26, 0.68, 0.96);
          if (densityEligible.has(track.type)) {
            if (deterministicUnit(`${genToken}:buildupThin:${si}:${n.midi}:${n.time.toFixed(4)}`) < 0.11) {
              return null;
            }
          }
          if (!velEligible.has(track.type)) {
            return n;
          }
          return { ...n, velocity: clamp(n.velocity * velMul, 0.05, 1) };
        })
        .filter((n): n is MidiNoteEvent => n !== null);
      return { ...clip, notes };
    });
    return { ...track, clips, midiData: { ...(track.midiData ?? {}), clips } };
  });
}

/** Emotional decay after the main moment (post-chorus / bridge tail). */
function applyIntentCooldownPostshape(
  tracks: Track[],
  arrangement: MusicalBrainArrangementSection[],
  intent: SongIntent,
  genToken: string
): Track[] {
  const eligible = new Set<TrackType>([
    ...(Array.from(DRUM_AMPLIFY_TYPES) as TrackType[]),
    'bass',
    'sub_bass',
    'synth_bass',
    'lead',
    'piano',
    'pluck',
    'pads',
    'ambient_pad',
    'strings'
  ]);

  return tracks.map((track) => {
    const clips = [...getPrimaryClipsUnmerged(track)].map((clip) => {
      const notes = clip.notes.map((n) => {
        const si = sectionIndexForGlobalTime(arrangement, n.time);
        if (si === undefined || !intent.cooldownSectionIndices.includes(si)) {
          return n;
        }
        const curve = intent.energyCurve[si] ?? 0.78;
        const velMul = clamp(0.84 + curve * 0.12, 0.78, 0.96);
        void genToken;
        if (!eligible.has(track.type)) {
          return n;
        }
        return { ...n, velocity: clamp(n.velocity * velMul, 0.06, 1) };
      });
      return { ...clip, notes };
    });
    return { ...track, clips, midiData: { ...(track.midiData ?? {}), clips } };
  });
}

const SECTION_MELODY_TYPES = new Set<TrackType>(['lead', 'piano', 'pluck', 'electric_piano']);

/** Rhythm / melodic / harmonic “busyness” by section identity (paired with raw energy shaping). */
function applySectionIdentityFromIntent(
  tracks: Track[],
  arrangement: MusicalBrainArrangementSection[],
  intent: SongIntent,
  genToken: string
): Track[] {
  void genToken;
  return tracks.map((track) => {
    const clips = [...getPrimaryClipsUnmerged(track)].map((clip) => {
      const notes = clip.notes.map((n) => {
        const si = sectionIndexForGlobalTime(arrangement, n.time);
        if (si === undefined) {
          return n;
        }
        const mc = intent.identity.melodicComplexity[si] ?? 0.55;
        const har = intent.identity.harmonicRichness[si] ?? 0.55;
        const dens = intent.identity.rhythmDensityBias[si] ?? 0.55;

        if (SECTION_MELODY_TYPES.has(track.type)) {
          const durMul = clamp(0.82 + mc * 0.36, 0.84, 1.28);
          return { ...n, duration: clamp(n.duration * durMul, 0.04, 2.6) };
        }
        if (HARMONY_OVERLAP_TYPES.has(track.type)) {
          const v = clamp(n.velocity * (0.74 + har * 0.34), 0.06, 1);
          const durHarm = clamp(0.9 + har * 0.22, 0.92, 1.18);
          return {
            ...n,
            velocity: v,
            duration: clamp(n.duration * durHarm, 0.04, 2.8)
          };
        }
        if (track.type === 'hihat' || track.type === 'percussion') {
          return {
            ...n,
            velocity: clamp(n.velocity * (0.86 + dens * 0.28), 0.06, 1)
          };
        }
        return n;
      });
      return { ...clip, notes };
    });
    return { ...track, clips, midiData: { ...(track.midiData ?? {}), clips } };
  });
}

/** Before the hero chorus, pull stable chord tones quieter so landing feels unresolved. */
function applyHarmonicBuildupBias(tracks: Track[], arrangement: MusicalBrainArrangementSection[], intent: SongIntent): Track[] {
  const hi = intent.harmonicIntent;
  if (!hi?.tensionBefore) {
    return tracks;
  }
  const parsed = chordSymbolToPitchClasses(hi.targetChord);
  if (!parsed) {
    return tracks;
  }
  const rootPc = parsed.rootPc % 12;
  const thirdPc = inferThirdPitchClass(rootPc, parsed.pcs);
  const buildup = [...intent.buildupSectionIndices].sort((a, b) => a - b);
  const maxDepth = Math.max(buildup.length - 1, 1);

  return tracks.map((track) => {
    if (!(HARMONY_OVERLAP_TYPES.has(track.type) || SECTION_MELODY_TYPES.has(track.type))) {
      return track;
    }
    const clips = [...getPrimaryClipsUnmerged(track)].map((clip) => {
      const notes = clip.notes.map((n) => {
        const si = sectionIndexForGlobalTime(arrangement, n.time);
        if (si === undefined || arrangement[si]!.section === 'chorus' || !intent.buildupSectionIndices.includes(si)) {
          return n;
        }
        const pos = buildup.indexOf(si);
        const depth = pos < 0 ? 0 : pos / maxDepth;
        const pcNote = pitchClassFromMidi(n.midi);
        const rootFade = clamp(1 - depth * 0.18, 0.62, 1);
        let vel = n.velocity;
        let dur = n.duration;
        if (pcNote === rootPc) {
          vel *= clamp(0.74 + depth * 0.12, 0.62, 0.93) * rootFade;
        }
        if (thirdPc !== undefined && pcNote === thirdPc % 12) {
          vel *= clamp(0.76 + depth * 0.1, 0.66, 0.95);
        }
        const fifth = (rootPc + 7) % 12;
        if (pcNote === fifth) {
          vel *= clamp(1.02 + depth * 0.06, 1, 1.12);
          dur *= clamp(1.02 + depth * 0.04, 1, 1.1);
        }
        return {
          ...n,
          velocity: clamp(vel, 0.05, 1),
          duration: clamp(dur, 0.04, 2.8)
        };
      });
      return { ...clip, notes };
    });
    return { ...track, clips, midiData: { ...(track.midiData ?? {}), clips } };
  });
}

/** First bar of primary chorus — reinforce chord tones (payoff density). */
function applyPrimaryChorusHarmonicLift(
  tracks: Track[],
  chorusSlot: MusicalBrainArrangementSection,
  harmonic: HarmonicIntent,
  seed: string
): Track[] {
  const parsed = chordSymbolToPitchClasses(harmonic.targetChord);
  if (!parsed) {
    return tracks;
  }

  const t0 = chorusSlot.barStart - 1;
  const t1 = chorusSlot.barStart;
  const strong = harmonic.resolutionType === 'strong';
  const chordMul = clamp(strong ? 1.12 : 1.06, 1.03, 1.18);
  const rootMul = clamp(strong ? 1.08 : 1.04, 1.01, 1.14);

  const thirdPc = inferThirdPitchClass(parsed.rootPc, parsed.pcs);

  return tracks.map((track) => {
    if (!(HARMONY_OVERLAP_TYPES.has(track.type) || SECTION_MELODY_TYPES.has(track.type))) {
      return track;
    }
    const clips = [...getPrimaryClipsUnmerged(track)].map((clip) => {
      if (!(clip.startBar <= chorusSlot.barStart && chorusSlot.barStart < clip.startBar + clip.lengthBars)) {
        return clip;
      }
      const notes = clip.notes.map((n) => {
        if (!(n.time >= t0 && n.time < t1 - 1e-9)) {
          return n;
        }
        const pc = pitchClassFromMidi(n.midi);
        let v = n.velocity;
        if (parsed.pcs.has(pc)) {
          v *= chordMul + deterministicUnit(`${seed}:cht:${track.id}:${arrangementDeterministicNoteKey(n)}`) * 0.04;
        }
        if (pc === parsed.rootPc % 12) {
          v *= rootMul;
        }
        if (thirdPc !== undefined && pc === thirdPc % 12) {
          v *= strong ? 1.05 + deterministicUnit(`${seed}:3:${arrangementDeterministicNoteKey(n)}`) * 0.04 : 1.025;
        }
        return {
          ...n,
          velocity: clamp(v, 0.06, 1)
        };
      });
      return { ...clip, notes };
    });
    return { ...track, clips, midiData: { ...(track.midiData ?? {}), clips } };
  });
}

function pickPrimaryMelodyTrack(tracks: Track[]): Track | undefined {
  const flagged = tracks.find((t) => t.isPrimaryMelody === true);
  if (flagged) {
    return flagged;
  }
  return tracks.find((t) => t.type === 'lead') ?? tracks.find((t) => t.type === 'piano');
}

export function generateBassTransition(
  prevRoot: number,
  nextRoot: number,
  baseTime: number,
  beatsPerBar: number,
  seed: string,
  intensity: number,
  primaryBoost = 1
): MidiNoteEvent[] {
  void beatsPerBar;
  const r0 = clamp(prevRoot, 36, 48);
  const r3 = clamp(nextRoot, 36, 48);
  const p1 = clamp(Math.round((r0 * 2 + r3) / 3), 36, 48);
  const p2 = clamp(Math.round((r0 + r3 * 2) / 3), 36, 48);
  const velScale = clamp(0.92 + intensity * 0.14, 0.82, 1.12) * clamp(primaryBoost, 0.85, 2.05);
  const steps = [2.5, 3.0, 3.5, 4.0] as const;
  const mids = [r0, p1, p2, r3];
  const dur = clamp(0.2 * (primaryBoost > 1.35 ? 1.12 : 1), 0.16, 0.32);
  const vels = [0.72 * velScale, 0.84 * velScale, 0.93 * velScale, 1.0 * velScale];
  return steps.map((step, i) => ({
    id: stableNoteId(`${seed}:bass-trans`, i),
    midi: mids[i]!,
    pitch: mids[i]!,
    time: baseTime + beatStepToBars(step),
    duration: dur,
    velocity: clamp(vels[i]!, 0.14, 1)
  }) as unknown as MidiNoteEvent);
}

function findBassTrack(tracks: Track[]): Track | undefined {
  return tracks.find((t) => t.type === 'bass' || t.type === 'sub_bass' || t.type === 'synth_bass');
}

function inferThirdPitchClass(rootPc: number, pcs: Set<number>): number | undefined {
  const maj = (rootPc + 4) % 12;
  const min = (rootPc + 3) % 12;
  const hasM = pcs.has(min);
  const hasJ = pcs.has(maj);
  if (hasM && !hasJ) {
    return min;
  }
  if (hasJ && !hasM) {
    return maj;
  }
  if (hasM) {
    return min;
  }
  if (hasJ) {
    return maj;
  }
  return undefined;
}

function snapMidiTowardChordTone(
  midi: number,
  pcs: Set<number>,
  options: { preferRootThirdStrong: boolean; rootPc: number; thirdPc?: number }
): number {
  let bestMidi = midi;
  let best = Infinity;

  const third = options.thirdPc;
  const rootPc = options.rootPc;

  for (let d = -5; d <= 5; d += 1) {
    const m = midi + d;
    const pc = pitchClassFromMidi(m);
    if (!pcs.has(pc)) {
      continue;
    }
    let penalty = Math.abs(d);
    if (options.preferRootThirdStrong) {
      if (pc === rootPc % 12) {
        penalty -= 0.5;
      }
      if (third !== undefined && pc === third % 12) {
        penalty -= 0.32;
      }
    }
    if (penalty < best) {
      best = penalty;
      bestMidi = m;
    }
  }
  return bestMidi;
}

function shiftPickupEvadeChordRoot(midi: number, chordRootPc: number, seed: string): number {
  if (pitchClassFromMidi(midi) !== ((chordRootPc % 12) + 12) % 12) {
    return midi;
  }
  const bump = deterministicBoolean(`${seed}:ev`, 0.52) ? 2 : -2;
  return midi + bump;
}

function transformMotif(
  chronological: MidiNoteEvent[],
  fromSection: ArrangementSection,
  toSection: ArrangementSection,
  isPrimaryTransition: boolean,
  targetChordSymbol: string,
  seedBase: string
): MidiNoteEvent[] {
  if (toSection !== 'chorus' || chronological.length === 0) {
    return chronological;
  }

  const parsed = chordSymbolToPitchClasses(targetChordSymbol);
  const rootPcFallback = pitchClassFromMidi(chronological[0]!.midi);
  const rootPc = parsed?.rootPc ?? rootPcFallback;
  const pcs = parsed?.pcs ?? new Set<number>([(rootPc + 12) % 12, ((rootPc + 4) % 12), ((rootPc + 7) % 12)]);
  const thirdPc = inferThirdPitchClass(rootPc, pcs);

  const out = chronological.map((n) => ({ ...n }));

  if (fromSection === 'verse' && out.length >= 2) {
    const spread = deterministicRange(`${seedBase}:wid`, isPrimaryTransition ? 1 : 1, isPrimaryTransition ? 3 : 2);
    const a = out[0]!.midi;
    const bIdx = out.length - 1;
    const dir = Math.sign(out[bIdx]!.midi - a) || 1;
    out[bIdx] = {
      ...out[bIdx]!,
      midi: clamp(Math.round(out[bIdx]!.midi + dir * Math.round(spread)), 52, 96)
    };
  }

  if (fromSection === 'bridge' && isPrimaryTransition && deterministicBoolean(`${seedBase}:oct`, 0.58)) {
    const liftIdx = out.length >= 2 ? 1 : 0;
    out[liftIdx] = { ...out[liftIdx]!, midi: clamp(out[liftIdx]!.midi + 12, 60, 100) };
  }

  const preferStrongResolution = fromSection !== 'build' ? isPrimaryTransition : false;

  for (let i = 0; i < out.length; i += 1) {
    const snapOptsStrong: { preferRootThirdStrong: boolean; rootPc: number; thirdPc?: number } = {
      preferRootThirdStrong: preferStrongResolution,
      rootPc,
      ...(thirdPc !== undefined ? { thirdPc } : {})
    };

    let m = snapMidiTowardChordTone(out[i]!.midi, pcs, snapOptsStrong);

    if (fromSection === 'build') {
      m = shiftPickupEvadeChordRoot(m, rootPc, `${seedBase}:build:${i}`);
      const snapNeutral: { preferRootThirdStrong: boolean; rootPc: number; thirdPc?: number } = {
        preferRootThirdStrong: false,
        rootPc,
        ...(thirdPc !== undefined ? { thirdPc } : {})
      };
      m = snapMidiTowardChordTone(m, pcs, snapNeutral);
    }

    let durMul =
      fromSection === 'chorus'
        ? 1
        : fromSection === 'verse'
          ? 1.06 + deterministicUnit(`${seedBase}:dur:v`) * 0.06
          : fromSection === 'build'
            ? 1.1 + deterministicUnit(`${seedBase}:dur:b`) * 0.08
            : 1.04 + deterministicUnit(`${seedBase}:dur`) * 0.06;

    let velMul = fromSection === 'verse' ? 1.02 : 1;

    if (fromSection === 'intro') {
      durMul *= 0.96 + deterministicUnit(`${seedBase}:dintro`) * 0.06;
      velMul *= 0.92 + deterministicUnit(`${seedBase}:vintro`) * 0.08;
    }

    out[i] = {
      ...out[i]!,
      midi: m,
      pitch: m,
      duration: clamp(out[i]!.duration * durMul, 0.06, 2.35),
      velocity: clamp(out[i]!.velocity * velMul, 0.06, 1)
    };
  }

  return out;
}

function notesInBarWindow(track: Track, bar1: number, t0: number, t1: number): MidiNoteEvent[] {
  const out: MidiNoteEvent[] = [];
  for (const clip of getPrimaryClipsUnmerged(track)) {
    if (clip.startBar <= bar1 && bar1 < clip.startBar + clip.lengthBars) {
      for (const n of clip.notes) {
        if (n.time >= t0 && n.time < t1 - 1e-9) {
          out.push(n);
        }
      }
    }
  }
  return out;
}

function lastBassMidiInWindow(track: Track | undefined, bar1: number, t0: number, t1: number): number | undefined {
  if (!track) {
    return undefined;
  }
  const ns = notesInBarWindow(track, bar1, t0, t1).filter((n) => n.midi >= 24 && n.midi <= 64);
  if (ns.length === 0) {
    return undefined;
  }
  ns.sort((a, b) => b.time - a.time);
  return ns[0]!.midi;
}

function firstBassMidiInWindow(track: Track | undefined, bar1: number, t0: number, t1: number): number | undefined {
  if (!track) {
    return undefined;
  }
  const ns = notesInBarWindow(track, bar1, t0, t1).filter((n) => n.midi >= 24 && n.midi <= 64);
  if (ns.length === 0) {
    return undefined;
  }
  ns.sort((a, b) => a.time - b.time);
  return ns[0]!.midi;
}

function resolveBassRootsFromChords(
  project: MusicProject,
  from: MusicalBrainArrangementSection,
  to: MusicalBrainArrangementSection
): { prev: number; next: number } | undefined {
  const prog = resolveChordProgression(project);
  const lastBarFrom = from.barStart + from.barLength - 1;
  const symPrev = chordSymAtGlobalBar(prog, lastBarFrom);
  const symNext = chordSymAtGlobalBar(prog, to.barStart);
  let prevPc = symPrev ? parseChordSymRootPc(symPrev) : undefined;
  let nextPc = symNext ? parseChordSymRootPc(symNext) : undefined;
  const bass = findBassTrack(project.tracks);
  const tPrev0 = lastBarFrom - 1;
  const tPrev1 = lastBarFrom;
  const tNext0 = to.barStart - 1;
  const tNext1 = to.barStart;
  if (prevPc === undefined) {
    const fb = lastBassMidiInWindow(bass, lastBarFrom, tPrev0, tPrev1);
    if (fb === undefined) {
      return undefined;
    }
    prevPc = ((fb % 12) + 12) % 12;
  }
  if (nextPc === undefined) {
    const fb = firstBassMidiInWindow(bass, to.barStart, tNext0, tNext1);
    if (fb === undefined) {
      return undefined;
    }
    nextPc = ((fb % 12) + 12) % 12;
  }
  return { prev: bassMidiFromPc(prevPc), next: bassMidiFromPc(nextPc) };
}

export function applyMelodicCarryover(
  tracks: Track[],
  from: MusicalBrainArrangementSection,
  to: MusicalBrainArrangementSection,
  genToken: string,
  bar: number,
  isPrimaryTransition: boolean,
  intent: SongIntent | null = null
): Track[] {
  if (to.section !== 'chorus') {
    return tracks;
  }
  const melody = pickPrimaryMelodyTrack(tracks);
  if (!melody) {
    return tracks;
  }
  const raw = getLastMelodyNotes(melody, from, 2);
  if (raw.length === 0) {
    return tracks;
  }
  const chronological = [...raw].sort((a, b) => a.time - b.time);
  const targetChordSym = intent?.harmonicIntent?.targetChord ?? 'C';
  const evolved = transformMotif(
    chronological,
    from.section,
    to.section,
    isPrimaryTransition,
    targetChordSym,
    `${genToken}:motif:${from.section}:${to.section}:${bar}`
  );
  const tBase = to.barStart - 1;
  const seedBase = `${genToken}:carry:${from.section}:${to.section}:${bar}`;
  const off0 =
    deterministicRange(`${seedBase}:o0`, isPrimaryTransition ? 0.12 : 0.08, isPrimaryTransition ? 0.22 : 0.18) +
    deterministicRange(`${seedBase}:leadIn`, isPrimaryTransition ? 0.045 : 0.015, isPrimaryTransition ? 0.13 : 0.06);
  const intraPhrase =
    evolved.length >= 2
      ? deterministicRange(`${seedBase}:gap`, isPrimaryTransition ? 0.04 : 0.02, isPrimaryTransition ? 0.13 : 0.07)
      : 0;
  const off1 = off0 + deterministicRange(`${seedBase}:o1`, 0.08, 0.16) + intraPhrase;
  const offsets = evolved.length === 1 ? [off0] : [off0, off1];
  const incoming: MidiNoteEvent[] = [];
  let noteIdx = 0;
  const echoProbability = isPrimaryTransition ? 1 : 0.3;
  const velMul = isPrimaryTransition ? 1.18 : 1.08;
  const durMul = isPrimaryTransition ? 1.28 : 1.15;
  for (let i = 0; i < evolved.length; i += 1) {
    const n = evolved[i]!;
    const gratificationDelay = isPrimaryTransition ? 0.25 : 0;
    const t = clamp(tBase + (offsets[i] ?? off0) + gratificationDelay, tBase, tBase + 0.98);
    const vel = clamp(n.velocity * velMul, 0.1, 1);
    const dur = clamp(n.duration * durMul, 0.06, 2.4);
    const main: MidiNoteEvent = {
      ...n,
      id: stableNoteId(`${seedBase}:n`, noteIdx++),
      pitch: n.midi,
      time: t,
      duration: dur,
      velocity: vel
    };
    incoming.push(main);
    const useEcho = echoProbability >= 0.999 ? true : deterministicBoolean(`${seedBase}:echo:${i}`, echoProbability);
    if (useEcho) {
      const echoLag = deterministicRange(`${seedBase}:echoLag:${i}`, 0.06, 0.14);
      incoming.push({
        ...main,
        id: stableNoteId(`${seedBase}:echo`, noteIdx++),
        time: clamp(t + echoLag, tBase, tBase + 0.95),
        duration: clamp(dur * 0.85, 0.05, 2),
        velocity: clamp(vel * 0.88, 0.08, 1)
      });
    }
  }

  return tracks.map((tr) => (tr.id === melody.id ? injectNotesIntoClipsAtBar(tr, to.barStart, incoming) : tr));
}

export function applyBassResolution(
  tracks: Track[],
  project: MusicProject,
  from: MusicalBrainArrangementSection,
  to: MusicalBrainArrangementSection,
  genToken: string,
  beatsPerBar: number,
  intensity: number,
  bar: number,
  primaryBoost = 1
): Track[] {
  const bass = findBassTrack(tracks);
  if (!bass) {
    return tracks;
  }
  const roots = resolveBassRootsFromChords(project, from, to);
  if (!roots) {
    return tracks;
  }
  const baseTime = bar - 1;
  const notes = generateBassTransition(
    roots.prev,
    roots.next,
    baseTime,
    beatsPerBar,
    `${genToken}:bass:${bar}`,
    intensity,
    primaryBoost
  );
  const updated = injectNotesIntoClipsAtBar(bass, bar, notes);
  return tracks.map((tr) => (tr.id === bass.id ? updated : tr));
}

function lastBeatWindow(bar: number, beatsPerBar: number): { t0: number; t1: number } {
  const baseTime = bar - 1;
  const lastBeatStartRel = beatsPerBar > 0 ? (beatsPerBar - 1) / beatsPerBar : 0.75;
  return { t0: baseTime + lastBeatStartRel, t1: baseTime + 1 };
}

function getHarmonyNotesInLastBar(track: Track, section: MusicalBrainArrangementSection, maxNotes: number): MidiNoteEvent[] {
  const lastBar1 = section.barStart + section.barLength - 1;
  const t0 = lastBar1 - 1;
  const t1 = lastBar1;
  const pool: MidiNoteEvent[] = [];
  for (const clip of getPrimaryClipsUnmerged(track)) {
    const clipEnd = clip.startBar + clip.lengthBars;
    if (clip.startBar <= lastBar1 && lastBar1 < clipEnd) {
      for (const n of clip.notes) {
        if (n.time >= t0 && n.time < t1 - 1e-9) {
          pool.push(n);
        }
      }
    }
  }
  pool.sort((a, b) => a.time - b.time || a.midi - b.midi);
  return pool.slice(0, maxNotes);
}

function pickHarmonyOverlapTrack(tracks: Track[]): Track | undefined {
  return tracks.find((t) => HARMONY_OVERLAP_TYPES.has(t.type));
}

/** Copy last-bar harmony tones into the first bar of the next section (overlap bleed). */
export function applyHarmonicOverlap(
  tracks: Track[],
  from: MusicalBrainArrangementSection,
  to: MusicalBrainArrangementSection,
  genToken: string,
  bar: number
): Track[] {
  if (to.section !== 'chorus') {
    return tracks;
  }
  const harmony = pickHarmonyOverlapTrack(tracks);
  if (!harmony) {
    return tracks;
  }
  const src = getHarmonyNotesInLastBar(harmony, from, 8);
  if (src.length === 0) {
    return tracks;
  }
  const tBase = to.barStart - 1;
  const seedBase = `${genToken}:harmOverlap:${from.section}:${to.section}:${bar}`;
  const incoming: MidiNoteEvent[] = src.map((n, i) => {
    const local = deterministicRange(`${seedBase}:t:${i}`, 0.02, 0.1) + i * 0.035;
    return {
      ...n,
      id: stableNoteId(`${seedBase}:ov`, i),
      time: tBase + clamp(local, 0.01, 0.88),
      duration: clamp(n.duration * 1.55, 0.35, 1.75),
      velocity: clamp(n.velocity * 1.08, 0.12, 1)
    };
  });
  const updated = injectNotesIntoClipsAtBar(harmony, to.barStart, incoming);
  return tracks.map((tr) => (tr.id === harmony.id ? updated : tr));
}

/** Boost drum fill energy in the transition bar (before the last beat / drop). `momentMultiplier` ~2 for the primary hit. */
export function amplifyChorusApproachNotes(
  tracks: Track[],
  bar: number,
  beatsPerBar: number,
  seed: string,
  intensity: number,
  momentMultiplier = 1
): Track[] {
  const base = bar - 1;
  const { t0: lastBeatT0 } = lastBeatWindow(bar, beatsPerBar);
  const regionStart = base + deterministicRange(`${seed}:ampStart`, 0.26, 0.44);
  const regionEnd = lastBeatT0 - 1e-4;
  if (regionEnd <= regionStart) {
    return tracks;
  }
  const ampCore = clamp((1.32 + intensity * 0.22) * clamp(momentMultiplier, 0.72, 2.1), 1.05, 2.35);
  const mul = clamp(ampCore * (0.96 + deterministicUnit(`${seed}:ampMul`) * 0.28), 1.15, 2.2);

  return tracks.map((track) => {
    if (!DRUM_AMPLIFY_TYPES.has(track.type)) {
      return track;
    }
    const clips = [...getPrimaryClipsUnmerged(track)].map((clip) => {
      if (!(clip.startBar <= bar && bar < clip.startBar + clip.lengthBars)) {
        return clip;
      }
      return {
        ...clip,
        notes: clip.notes.map((n) => {
          if (n.time >= regionStart && n.time < regionEnd) {
            return { ...n, velocity: clamp(n.velocity * mul, 0.12, 1) };
          }
          return n;
        })
      };
    });
    return { ...track, clips, midiData: { ...(track.midiData ?? {}), clips } };
  });
}

/** Narrow silence pocket mid transition bar — forced on primary hit for anticipation. */
function applyMicroSilenceSpike(
  tracks: Track[],
  bar: number,
  genToken: string,
  toSection: ArrangementSection,
  options?: { forcePrimaryLeadIn?: boolean }
): Track[] {
  if (toSection !== 'chorus') {
    return tracks;
  }
  const force = options?.forcePrimaryLeadIn === true;
  if (!force && !deterministicBoolean(`${genToken}:spike:${bar}`, 0.14)) {
    return tracks;
  }
  const u0 = bar - 1 + (force ? 0.16 : 0.2);
  const u1 = bar - 1 + (force ? 0.42 : 0.34);
  return tracks.map((track) => {
    if (track.type !== 'drums' && track.type !== 'kick' && track.type !== 'snare') {
      return track;
    }
    const clips = [...getPrimaryClipsUnmerged(track)].map((clip) => {
      if (!(clip.startBar <= bar && bar < clip.startBar + clip.lengthBars)) {
        return clip;
      }
      return {
        ...clip,
        notes: clip.notes.filter((n) => !(n.time >= u0 && n.time < u1 - 1e-9))
      };
    });
    return { ...track, clips, midiData: { ...(track.midiData ?? {}), clips } };
  });
}

export type DropMode = 'normal' | 'primary';

/** Pre-chorus pocket: `primary` = full silence on drums/hat last beat (forced hero drop). */
export function applyDrop(
  tracks: Track[],
  bar: number,
  beatsPerBar: number,
  dropSeed: string,
  mode: DropMode = 'normal'
): Track[] {
  const { t0, t1 } = lastBeatWindow(bar, beatsPerBar);
  const dropOddHiHat = deterministicBoolean(`${dropSeed}:hihatParity`, 0.5);
  const dropOddDrumHat = deterministicBoolean(`${dropSeed}:drumHatParity`, 0.5);

  return tracks.map((track) => {
    if (track.type === 'kick' || track.type === 'bass' || track.type === 'sub_bass' || track.type === 'synth_bass') {
      const clips = [...getPrimaryClipsUnmerged(track)].map((clip) => {
        if (!(clip.startBar <= bar && bar < clip.startBar + clip.lengthBars)) {
          return clip;
        }
        return {
          ...clip,
          notes: clip.notes.filter((n) => !(n.time >= t0 && n.time < t1 - 1e-9))
        };
      });
      return { ...track, clips, midiData: { ...(track.midiData ?? {}), clips } };
    }

    if (track.type === 'hihat') {
      const clips = [...getPrimaryClipsUnmerged(track)].map((clip) => {
        if (!(clip.startBar <= bar && bar < clip.startBar + clip.lengthBars)) {
          return clip;
        }
        if (mode === 'primary') {
          return {
            ...clip,
            notes: clip.notes.filter((n) => !(n.time >= t0 && n.time < t1 - 1e-9))
          };
        }
        const inWin = clip.notes
          .map((n, idx) => ({ n, idx }))
          .filter(({ n }) => n.time >= t0 && n.time < t1 - 1e-9)
          .sort((a, b) => a.n.time - b.n.time || a.n.midi - b.n.midi);
        const dropIdx = new Set(
          inWin.filter((_, i) => (dropOddHiHat ? i % 2 === 1 : i % 2 === 0)).map((x) => x.idx)
        );
        return {
          ...clip,
          notes: clip.notes.filter((n, idx) => {
            if (!(n.time >= t0 && n.time < t1 - 1e-9)) {
              return true;
            }
            return !dropIdx.has(idx);
          })
        };
      });
      return { ...track, clips, midiData: { ...(track.midiData ?? {}), clips } };
    }

    if (track.type === 'drums') {
      const clips = [...getPrimaryClipsUnmerged(track)].map((clip) => {
        if (!(clip.startBar <= bar && bar < clip.startBar + clip.lengthBars)) {
          return clip;
        }
        if (mode === 'primary') {
          return {
            ...clip,
            notes: clip.notes.filter((n) => !(n.time >= t0 && n.time < t1 - 1e-9))
          };
        }
        const hatInWin = clip.notes
          .map((n, idx) => ({ n, idx }))
          .filter(({ n }) => n.time >= t0 && n.time < t1 - 1e-9 && isHatPitch(n.midi))
          .sort((a, b) => a.n.time - b.n.time || a.n.midi - b.n.midi);
        const dropHatIdx = new Set(
          hatInWin.filter((_, i) => (dropOddDrumHat ? i % 2 === 1 : i % 2 === 0)).map((x) => x.idx)
        );
        return {
          ...clip,
          notes: clip.notes.filter((n, idx) => {
            if (!(n.time >= t0 && n.time < t1 - 1e-9)) {
              return true;
            }
            if ([35, 36].includes(n.midi)) {
              return false;
            }
            if (isHatPitch(n.midi)) {
              return !dropHatIdx.has(idx);
            }
            return true;
          })
        };
      });
      return { ...track, clips, midiData: { ...(track.midiData ?? {}), clips } };
    }

    return track;
  });
}

const CHORUS_ENTRY_RHYTHM = new Set([
  'drums',
  'kick',
  'snare',
  'hihat',
  'clap',
  'percussion',
  'bass',
  'sub_bass',
  'synth_bass'
]);

/** Primary chorus downbeat: lift rhythm / bass, tuck harmony & melodic lead slightly (deterministic “focus shift”). */
function applyChorusEntryInstrumentFocus(tracks: Track[], chorusFirstBar1: number, seed: string): Track[] {
  const t0 = chorusFirstBar1 - 1;
  const dGain = deterministicRange(`${seed}:chorusDrumLift`, 1.06, 1.14);
  const hPull = deterministicRange(`${seed}:chorusHarmPull`, 0.86, 0.94);

  return tracks.map((track) => {
    const clips = [...getPrimaryClipsUnmerged(track)].map((clip) => {
      if (!(clip.startBar <= chorusFirstBar1 && chorusFirstBar1 < clip.startBar + clip.lengthBars)) {
        return clip;
      }
      return {
        ...clip,
        notes: clip.notes.map((n) => {
          if (!(n.time >= t0 && n.time < chorusFirstBar1 - 1e-9)) {
            return n;
          }
          if (CHORUS_ENTRY_RHYTHM.has(track.type)) {
            return { ...n, velocity: clamp(n.velocity * dGain, 0.12, 1) };
          }
          if (HARMONY_OVERLAP_TYPES.has(track.type) || track.type === 'lead' || track.type === 'pluck') {
            return { ...n, velocity: clamp(n.velocity * hPull, 0.08, 1) };
          }
          return n;
        })
      };
    });
    return { ...track, clips, midiData: { ...(track.midiData ?? {}), clips } };
  });
}

function applySubtleHatVariation(tracks: Track[], bar: number, beatsPerBar: number, seed: string): Track[] {
  const hat = tracks.find((t) => t.type === 'hihat');
  if (!hat) {
    return tracks;
  }
  const { t0, t1 } = lastBeatWindow(bar, beatsPerBar);
  const clips = [...getPrimaryClipsUnmerged(hat)].map((clip) => {
    if (!(clip.startBar <= bar && bar < clip.startBar + clip.lengthBars)) {
      return clip;
    }
    const notes = clip.notes.map((n) => {
      if (!(n.time >= t0 && n.time < t1 - 1e-9)) {
        return n;
      }
      const delta = deterministicRange(`${seed}:hat:${arrangementDeterministicNoteKey(n)}`, -0.06, 0.06);
      return { ...n, velocity: clamp(n.velocity + delta, 0.1, 1) };
    });
    return { ...clip, notes };
  });
  const updated = { ...hat, clips, midiData: { ...(hat.midiData ?? {}), clips } };
  return tracks.map((tr) => (tr.id === hat.id ? updated : tr));
}

export function applyMusicalBrain({
  project,
  arrangement,
  genToken,
  beatsPerBar,
  intensity,
  skip,
  genre
}: {
  project: MusicProject;
  arrangement: MusicalBrainArrangementSection[];
  genToken: string;
  beatsPerBar: number;
  intensity: number;
  skip?: boolean;
  genre?: GenreConfig;
}): void {
  if (skip || arrangement.length < 2) {
    return;
  }

  const chorusAmpGenre = genre ? 0.88 + 0.12 * Math.min(1, Math.max(0, genre.chorusDensity)) : 1;

  let tracks = project.tracks;
  const chordProg = resolveChordProgression(project);
  const intent = buildSongIntent(arrangement, genToken, chordProg);
  const primaryPick = intent?.primaryTransition ?? pickPrimaryTransition(arrangement, genToken);
  if (intent) {
    tracks = applyIntentBuildupPreshape(tracks, arrangement, intent, genToken);
    tracks = applySectionIdentityFromIntent(tracks, arrangement, intent, genToken);
    tracks = applyHarmonicBuildupBias(tracks, arrangement, intent);
  }
  let fullChorusGlueCount = 0;

  for (let i = 0; i < arrangement.length - 1; i += 1) {
    const from = arrangement[i]!;
    const to = arrangement[i + 1]!;
    const bar = transitionBarFromOutgoingSection(from.barStart, from.barLength);
    const strength = transitionStrengthFromJump(getEnergyJump(from.section, to.section));
    const isPrimaryTransition = primaryPick !== null && primaryPick.pairIndex === i;

    const simplifyChorus =
      to.section === 'chorus' &&
      !isPrimaryTransition &&
      (deterministicBoolean(`${genToken}:simplifyChorus:${from.section}:${to.section}:${bar}`, 0.38) ||
        (fullChorusGlueCount >= 2 &&
          deterministicBoolean(`${genToken}:energyFatigue:${from.section}:${to.section}:${bar}`, 0.62)));

    const fatigueDown =
      to.section === 'chorus' &&
      !isPrimaryTransition &&
      fullChorusGlueCount >= 1 &&
      deterministicBoolean(`${genToken}:fatigueDown:${bar}`, 0.48);

    const primaryAmp = isPrimaryTransition ? 2 : fatigueDown ? 0.82 : 1;
    const bassPrimaryBoost = isPrimaryTransition ? 1.75 : fatigueDown ? 0.9 : 1;

    if (to.section === 'chorus' && !simplifyChorus) {
      tracks = applyHarmonicOverlap(tracks, from, to, genToken, bar);
      tracks = applyMelodicCarryover(tracks, from, to, genToken, bar, isPrimaryTransition, intent);

      if (strength === 'minimal') {
        const hatSeed = `${genToken}:energy:${from.section}:${to.section}:${bar}:minimal-hat`;
        if (deterministicBoolean(hatSeed, 0.5)) {
          tracks = applySubtleHatVariation(tracks, bar, beatsPerBar, hatSeed);
        }
      }
    } else if (to.section === 'chorus' && simplifyChorus) {
      if (deterministicBoolean(`${genToken}:simplifyStillCarry:${bar}`, 0.22)) {
        tracks = applyMelodicCarryover(tracks, from, to, genToken, bar, false, intent);
      }
    }

    const bassSeed = `${genToken}:energy:${from.section}:${to.section}:${bar}:bass`;
    const wantBass =
      to.section === 'chorus'
        ? !simplifyChorus || isPrimaryTransition || deterministicBoolean(bassSeed, 0.42)
        : strength === 'strong' || (strength === 'light' && deterministicBoolean(bassSeed, 0.55));
    if (wantBass) {
      const boost = to.section === 'chorus' ? bassPrimaryBoost : 1;
      tracks = applyBassResolution(tracks, project, from, to, genToken, beatsPerBar, intensity, bar, boost);
    }

    if (to.section === 'chorus' && !simplifyChorus) {
      tracks = amplifyChorusApproachNotes(
        tracks,
        bar,
        beatsPerBar,
        `${genToken}:chorusAmp:${from.section}:${to.section}:${bar}`,
        intensity,
        primaryAmp * chorusAmpGenre
      );
      tracks = applyMicroSilenceSpike(tracks, bar, genToken, to.section, {
        forcePrimaryLeadIn: isPrimaryTransition
      });
      tracks = applyDrop(
        tracks,
        bar,
        beatsPerBar,
        `${genToken}:drop:${from.section}:${to.section}:${bar}`,
        isPrimaryTransition ? 'primary' : 'normal'
      );
      if (isPrimaryTransition) {
        tracks = applyChorusEntryInstrumentFocus(tracks, to.barStart, `${genToken}:focus:${bar}`);
        if (intent?.harmonicIntent) {
          tracks = applyPrimaryChorusHarmonicLift(tracks, to, intent.harmonicIntent, `${genToken}:harLift:${bar}`);
        }
      }
    } else if (to.section === 'chorus' && simplifyChorus) {
      if (deterministicBoolean(`${genToken}:simplifyDrop:${bar}`, 0.58)) {
        tracks = applyDrop(
          tracks,
          bar,
          beatsPerBar,
          `${genToken}:dropLite:${from.section}:${to.section}:${bar}`,
          'normal'
        );
      }
    }

    if (to.section === 'chorus' && !simplifyChorus) {
      fullChorusGlueCount += 1;
    }
  }

  if (intent) {
    tracks = applyIntentCooldownPostshape(tracks, arrangement, intent, genToken);
  }

  project.tracks = tracks;
}
