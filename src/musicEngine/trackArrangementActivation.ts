/**
 * Compositional layering: when each strip “arrives” and how dense it reads per section.
 * Drives gated evolution (post-generation) alongside continuity.
 */

import type { ArrangementSection, MidiNoteEvent, Track, TrackContinuityTier, TrackType } from '../common/types';
import { deterministicBoolean, deterministicRange, deterministicUnit } from './grooveHumanizer';
import { arrangementDeterministicNoteKey, midiToPitchShort, stableNoteId } from './sectionTransitions';
import { resolveTrackContinuityTier } from './trackContinuity';

export function clamp01(v: number): number {
  return Math.min(1, Math.max(0, v));
}

/** Never return total silence when the source had notes — thin + quiet instead of delete-all. */
function salvageAudibleSubset(
  original: readonly MidiNoteEvent[],
  seed: string,
  kind: 'foundation' | 'rhythm',
  activation: number
): MidiNoteEvent[] {
  const ratio = kind === 'foundation' ? 0.22 : 0.28;
  const ranked = [...original]
    .map((n, i) => ({ n, i, s: n.velocity * Math.sqrt(Math.max(0.04, n.duration)) }))
    .sort((a, b) => (b.s - a.s !== 0 ? b.s - a.s : a.i - b.i));
  const take = Math.max(2, Math.ceil(ranked.length * ratio));
  return ranked.slice(0, Math.min(take, ranked.length)).map(({ n }, idx) => ({
    ...n,
    id: stableNoteId(`${seed}:slv`, idx),
    velocity: clamp01(
      n.velocity * (kind === 'foundation' ? 0.4 : 0.5) * (0.48 + clamp01(activation) * 0.44)
    ),
    pitch: midiToPitchShort(n.midi)
  }));
}

function isBassType(t: TrackType): boolean {
  return t === 'bass' || t === 'sub_bass' || t === 'synth_bass';
}

function isChordalBed(t: TrackType): boolean {
  return (
    t === 'piano'
    || t === 'electric_piano'
    || t === 'organ'
    || t === 'guitar'
    || t === 'acoustic_guitar'
    || t === 'electric_guitar'
    || t === 'strings'
    || t === 'pads'
    || t === 'ambient_pad'
    || t === 'choir_pad'
    || t === 'synth'
  );
}

function isKick(m: number): boolean {
  return m === 35 || m === 36;
}

function isSnareClap(m: number): boolean {
  return (m >= 37 && m <= 40) || m === 56 || m === 82;
}

/** Strict intro groove: hh + cymbals + light aux (not kick/snare/toms). */
function introStrictPercussionWhitelist(m: number): boolean {
  if (m === 42 || m === 44 || m === 46) return true;
  if (m >= 49 && m <= 57) return true;
  return m === 54 || m === 70 || m === 69;
}

/** Strip low drum kit shells that fight a “hat-only” pulse. */
function isKickSnareOrTomShell(m: number): boolean {
  if (isKick(m) || isSnareClap(m)) return true;
  if (m === 41 || m === 43 || m === 45 || m === 47 || m === 48 || m === 50) return true;
  return false;
}

export function isBackbeatDrumMidi(m: number): boolean {
  return isKick(m) || (m >= 37 && m <= 40);
}

const FALLBACK: ArrangementSection[] = ['verse', 'intro', 'chorus', 'bridge', 'build', 'break', 'outro'];

/** Staged arrival: hats → backbeat → full kit → release. Defaults; `activation` / `activationProfile` override. */
const RHYTHM_ACTIVATION: Partial<Record<ArrangementSection, number>> = {
  intro: 0,
  verse: 0.44,
  chorus: 1,
  bridge: 0.52,
  build: 0.72,
  break: 0.28,
  outro: 0.38
};

const LEAD_ACTIVATION: Partial<Record<ArrangementSection, number>> = {
  intro: 0,
  verse: 0.32,
  chorus: 1,
  bridge: 0.48,
  build: 0.42,
  break: 0.14,
  outro: 0.1
};

const FX_ACTIVATION: Partial<Record<ArrangementSection, number>> = {
  intro: 0.35,
  verse: 0.48,
  chorus: 0.74,
  bridge: 0.5,
  build: 0.68,
  break: 0.55,
  outro: 0.42
};

const FOUNDATION_DEFAULT: Partial<Record<ArrangementSection, number>> = {
  intro: 0.48,
  verse: 0.64,
  chorus: 1,
  bridge: 0.7,
  build: 0.78,
  break: 0.26,
  outro: 0.44
};

const FOUNDATION_BASS: Partial<Record<ArrangementSection, number>> = {
  intro: 0,
  verse: 0.52,
  chorus: 1,
  bridge: 0.62,
  build: 0.58,
  break: 0.12,
  outro: 0.36
};

const FOUNDATION_CHORDAL: Partial<Record<ArrangementSection, number>> = {
  intro: 0.52,
  verse: 0.58,
  chorus: 1,
  bridge: 0.68,
  build: 0.8,
  break: 0.2,
  outro: 0.44
};

function pickTierTable(
  tier: TrackContinuityTier,
  trackType: TrackType
): Partial<Record<ArrangementSection, number>> {
  if (tier === 'rhythm') {
    return RHYTHM_ACTIVATION;
  }
  if (tier === 'lead') {
    return LEAD_ACTIVATION;
  }
  if (tier === 'fx') {
    return FX_ACTIVATION;
  }

  /** foundation */
  if (isBassType(trackType)) {
    return FOUNDATION_BASS;
  }
  if (isChordalBed(trackType)) {
    return FOUNDATION_CHORDAL;
  }
  return FOUNDATION_DEFAULT;
}

/**
 * Resolved 0–1 depth for `section`: `track.activation` overrides `activationProfile`, then tier defaults.
 */
export function resolveEffectiveActivation(
  track: Pick<Track, 'type' | 'activation' | 'activationProfile' | 'continuityTier'>,
  section: ArrangementSection
): number {
  const a = track.activation?.[section];
  const fromProfile = track.activationProfile?.[section];
  const override =
    typeof a === 'number' && Number.isFinite(a) ? a
    : typeof fromProfile === 'number' && Number.isFinite(fromProfile) ? fromProfile
    : undefined;

  const tier = resolveTrackContinuityTier(track);
  const table = pickTierTable(tier, track.type);

  let v =
    override !== undefined
      ? clamp01(override)
      : table[section]
        ?? (() => {
          for (const s of FALLBACK) {
            if (table[s] !== undefined) {
              return table[s]!;
            }
          }
          return 0.72;
        })();

  return clamp01(v);
}

/** Minimum activation before snapshot-to-snapshot continuity runs; below this we only thin in-place (“arrange, don’t morph”). */
export function memoryMorphActivationFloor(
  tier: TrackContinuityTier,
  section: ArrangementSection
): number {
  const MAP: Partial<Record<ArrangementSection, Partial<Record<TrackContinuityTier, number>>>> = {
    intro: { foundation: 0.2, rhythm: 0.22, lead: 0.04, fx: 0.12 },
    verse: { foundation: 0.28, rhythm: 0.32, lead: 0.22, fx: 0.12 },
    chorus: { foundation: 0.18, rhythm: 0.2, lead: 0.14, fx: 0.1 },
    bridge: { foundation: 0.26, rhythm: 0.3, lead: 0.2, fx: 0.12 },
    build: { foundation: 0.3, rhythm: 0.34, lead: 0.22, fx: 0.14 },
    break: { foundation: 0.18, rhythm: 0.2, lead: 0.12, fx: 0.1 },
    outro: { foundation: 0.22, rhythm: 0.26, lead: 0.16, fx: 0.1 }
  };
  return MAP[section]?.[tier] ?? 0.22;
}

export function applyHeroChorusBoost(
  activation: number,
  tier: TrackContinuityTier,
  isHeroIncomingChorus: boolean
): number {
  if (!isHeroIncomingChorus || tier === 'fx') {
    return activation;
  }

  if (tier === 'foundation' || tier === 'rhythm') {
    return Math.max(activation, 0.99);
  }

  if (tier === 'lead') {
    return Math.max(activation, 0.98);
  }

  return activation;
}

/** Density / strip reduction after evolution (deterministic thresholds). */
export function applyArrangementGateToNotes(
  notes: MidiNoteEvent[],
  trackType: TrackType,
  tier: TrackContinuityTier,
  section: ArrangementSection,
  activation: number,
  seed: string
): MidiNoteEvent[] {
  if (notes.length === 0) {
    return [];
  }

  let out = [...notes];

  /* Lead off on intro tier; faint hints only once activation climbs. */
  if (tier === 'lead') {
    if (activation < 0.08 || (section === 'intro' && activation < 0.18)) {
      return [];
    }
    out = out.map((n, idx) => ({
      ...n,
      id: stableNoteId(`${seed}:lg`, idx),
      velocity: clamp01(n.velocity * (0.55 + activation * 0.52)),
      duration: Math.max(
        0.06,
        n.duration * (0.92 + deterministicUnit(`${seed}:ld:${idx}`) * 0.08 * activation)
      ),
      pitch: midiToPitchShort(n.midi)
    }));
    return out;
  }

  if (tier === 'rhythm') {
    /** Intro: no kit — bass and drums “arrive” in the verse. */
    if (section === 'intro' && activation < 0.14) {
      return [];
    }
    let kept = out;
    /** Pre-chorus / lift: tension without four-on-the-floor (kick stripped). */
    if (section === 'build') {
      kept = kept.filter((n) => !isKick(n.midi));
    }
    /** Intro-first: cymbal/hat lattice only — no backbeat shells. */
    if (section === 'intro' && activation < 0.28) {
      kept = kept.filter((n) => introStrictPercussionWhitelist(n.midi));
    } else if (section === 'intro' && activation < 0.42) {
      kept = kept.filter((n) => !isKickSnareOrTomShell(n.midi));
    }
    if (activation < 0.42) {
      kept = kept.filter(
        (n) =>
          !(isKick(n.midi) && deterministicUnit(`${seed}:kr:${arrangementDeterministicNoteKey(n)}`) > 0.12 + activation * 2)
      );
      /* Hard strip remaining kicks below threshold intro-hat feel */
      if (activation < 0.38) {
        kept = kept.filter((n) => !isKick(n.midi));
      }
    }
    if (activation < 0.36) {
      kept = kept.filter(
        (n) =>
          !isSnareClap(n.midi)
          || deterministicUnit(`${seed}:sn:${arrangementDeterministicNoteKey(n)}`) < 0.15 + activation * 1.4
      );
    }
    if (kept.length === 0 && notes.length > 0 && !(section === 'intro' && activation < 0.14)) {
      kept = salvageAudibleSubset(notes, `${seed}:rhSal`, 'rhythm', activation);
    }
    out = kept.map((n, idx) => ({
      ...n,
      id: stableNoteId(`${seed}:rh`, idx),
      velocity: clamp01(n.velocity * (0.68 + activation * 0.34)),
      pitch: midiToPitchShort(n.midi)
    }));
    return out;
  }

  if (tier === 'fx') {
    return out.map((n, idx) => ({
      ...n,
      id: stableNoteId(`${seed}:fxg`, idx),
      velocity: clamp01(n.velocity * (0.78 + activation * 0.24)),
      pitch: midiToPitchShort(n.midi)
    }));
  }

  /** foundation */
  if (tier === 'foundation' && isBassType(trackType) && section === 'intro' && activation < 0.12) {
    return [];
  }

  const introChoke = section === 'intro' && isChordalBed(trackType);
  const bassChoke = isBassType(trackType) && section === 'intro';

  if (bassChoke || (section === 'intro' && isChordalBed(trackType))) {
    out = out.map((n, idx) => ({
      ...n,
      id: stableNoteId(`${seed}:fd`, idx),
      velocity: clamp01(
        n.velocity * (bassChoke ? 0.42 + activation * 0.48 : 0.52 + activation * 0.4)
      ),
      duration: Math.max(
        0.06,
        n.duration * (bassChoke ? 0.88 + activation * 0.12 : 0.9 + activation * 0.1)
      ),
      pitch: midiToPitchShort(n.midi)
    }));
  }

  if (introChoke && activation < 0.52) {
    const sorted = [...out].sort((a, b) => a.velocity * a.duration - b.velocity * b.duration);
    const dropCount = Math.min(
      Math.floor(sorted.length * (0.35 + (0.52 - activation) * 1.15)),
      Math.max(sorted.length - 1, 0)
    );
    const drop = new Set(sorted.slice(0, Math.max(0, dropCount)).map((n) => arrangementDeterministicNoteKey(n)));
    out = out.filter((n) => !drop.has(arrangementDeterministicNoteKey(n)));
  }

  if (tier === 'foundation') {
    out = out
      .map((n, idx) => {
        const allowRandomThin =
          section !== 'verse' &&
          section !== 'chorus' &&
          activation <= 0.55 &&
          deterministicUnit(`${seed}:fdn:${arrangementDeterministicNoteKey(n)}`) >= 0.18 + activation * 1.1;
        if (allowRandomThin) {
          return null;
        }
        return {
          ...n,
          id: stableNoteId(`${seed}:fnd`, idx),
          velocity: clamp01(n.velocity * (0.62 + activation * 0.38)),
          duration: Math.max(0.06, n.duration * (0.92 + activation * 0.1)),
          pitch: midiToPitchShort(n.midi)
        };
      })
      .filter((n): n is MidiNoteEvent => n !== null);
  }

  if (out.length === 0 && notes.length > 0) {
    out = salvageAudibleSubset(notes, `${seed}:fdSal`, 'foundation', activation);
  }

  return out;
}

/** Hard cap strip count + velocity ceiling on intros so later sections contrast. */
export function applyIntroSectionEconomy(
  notes: MidiNoteEvent[],
  section: ArrangementSection,
  tier: TrackContinuityTier,
  activation: number,
  seed: string
): MidiNoteEvent[] {
  if (section !== 'intro' || notes.length === 0) {
    return notes;
  }
  const dens = clamp01(0.26 + activation * 0.34);
  const velCap = clamp01(0.46 + activation * 0.4);
  const target = Math.max(
    tier === 'lead' ? 1 : 2,
    Math.ceil(notes.length * dens)
  );
  const ranked = [...notes]
    .map((n, i) => ({ n, i, s: n.velocity * Math.sqrt(Math.max(0.04, n.duration)) }))
    .sort((a, b) => (b.s - a.s !== 0 ? b.s - a.s : a.i - b.i));
  const keep = ranked.slice(0, Math.min(target, ranked.length));
  keep.sort((a, b) => a.n.time - b.n.time);
  return keep.map(({ n }, idx) => ({
    ...n,
    id: stableNoteId(`${seed}:eco`, idx),
    velocity: clamp01(Math.min(n.velocity * (0.86 + deterministicUnit(`${seed}:ec:${idx}`) * 0.12), velCap)),
    pitch: midiToPitchShort(n.midi)
  }));
}

/** Chorus “new state”: lift velocity + deterministic doubles on strong hits so the hero section reads as an event. */
export function applyHeroChorusSpectralBump(
  notes: MidiNoteEvent[],
  tier: TrackContinuityTier,
  seed: string
): MidiNoteEvent[] {
  if (tier === 'fx' || notes.length === 0) {
    return notes;
  }
  const velMul =
    tier === 'lead'
      ? 1.26
      : tier === 'rhythm'
        ? 1.32
        : 1.24;
  const base = notes.map((n, idx) => ({
    ...n,
    id: stableNoteId(`${seed}:hb:${idx}`, idx),
    velocity: clamp01(n.velocity * velMul),
    pitch: midiToPitchShort(n.midi)
  }));

  const extras: MidiNoteEvent[] = [];
  let x = 0;
  base.forEach((n, idx) => {
    if (tier !== 'lead' && isBackbeatDrumMidi(n.midi) && deterministicUnit(`${seed}:hx:${idx}`) < 0.48) {
      const tuck = deterministicRange(`${seed}:ht:${idx}`, 0.048, 0.11);
      const t = n.time + tuck;
      if (t <= n.time + 0.32) {
        extras.push({
          ...n,
          id: stableNoteId(`${seed}:dbl:${x}`, x),
          time: t,
          duration: Math.max(0.06, n.duration * 0.74),
          velocity: clamp01(n.velocity * deterministicRange(`${seed}:hvx:${idx}`, 0.55, 0.78)),
          pitch: midiToPitchShort(n.midi)
        });
        x += 1;
      }
      return;
    }

    if (tier === 'foundation' && deterministicUnit(`${seed}:hx:${idx}`) < 0.22 && n.duration > 0.18) {
      const midi = Math.min(120, n.midi + 12);
      extras.push({
        ...n,
        id: stableNoteId(`${seed}:oct:${x}`, x),
        time: n.time + deterministicRange(`${seed}:hoc:${idx}`, 0.038, 0.09),
        midi,
        duration: clamp01(Math.max(0.06, n.duration * 0.45)),
        velocity: clamp01(n.velocity * 0.44),
        pitch: midiToPitchShort(midi)
      });
      x += 1;
    }

    if (tier === 'lead' && deterministicUnit(`${seed}:lux:${idx}`) < 0.18 && idx < 8) {
      extras.push({
        ...n,
        id: stableNoteId(`${seed}:lur:${x}`, x),
        time: n.time + deterministicRange(`${seed}:lut:${idx}`, 0.052, 0.14),
        duration: Math.max(0.06, n.duration * 0.62),
        velocity: clamp01(n.velocity * 0.66),
        pitch: midiToPitchShort(n.midi)
      });
      x += 1;
    }
  });

  let merged = [...base, ...extras].sort((a, b) => a.time - b.time || a.midi - b.midi);
  if ((tier === 'rhythm' || tier === 'foundation') && merged.length > 0) {
    const capMult = tier === 'rhythm' ? 1.52 : 1.34;
    const maxN = Math.max(notes.length, Math.ceil(notes.length * capMult));
    if (merged.length > maxN) {
      merged = merged
        .map((n, i) => ({ n, i, s: n.velocity * Math.sqrt(n.duration + 1e-4) }))
        .sort((a, b) => b.s - a.s)
        .slice(0, maxN)
        .sort((a, b) => a.n.time - b.n.time || a.i - b.i)
        .map(({ n }) => n);
    }
  }
  return merged;
}

/** If full gate removed all rhythm, keep a minimal hat / shaker line. */
export function minimalRhythmFallback(
  original: MidiNoteEvent[],
  activation: number,
  seed: string
): MidiNoteEvent[] {
  const hats = original.filter((n) => (n.midi >= 41 && n.midi <= 46) || n.midi === 54 || n.midi === 82);
  if (hats.length === 0) {
    const thin = [...original].sort((a, b) => a.velocity - b.velocity);
    const take = Math.max(4, Math.min(12, Math.round(activation * 16)));
    return thin.slice(0, take).map((n, idx) => ({
      ...n,
      id: stableNoteId(`${seed}:minr`, idx),
      velocity: clamp01(n.velocity * (0.55 + activation * 0.35)),
      pitch: midiToPitchShort(n.midi)
    }));
  }
  const cap = Math.max(8, Math.min(hats.length, Math.round(6 + activation * 14)));
  return hats.slice(0, cap).map((n, idx) => ({
    ...n,
    id: stableNoteId(`${seed}:hatfb`, idx),
    velocity: clamp01(n.velocity * (0.5 + activation * 0.45)),
    pitch: midiToPitchShort(n.midi)
  }));
}

export function layeredMergeProbability(section: ArrangementSection, activation: number): number {
  if (section === 'intro') {
    return clamp01(0.06 + activation * 0.14);
  }
  return clamp01(0.16 + activation * 0.26);
}
