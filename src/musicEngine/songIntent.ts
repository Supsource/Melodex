/**
 * Planned emotional arc for a song: which transition is the “main moment”, buildup/cooldown sections, and per-section energy weights.
 * Computed before musical-brain mutations (deterministic from arrangement + genToken).
 */

import type { ArrangementSection } from '../common/types';
import { getEnergyJump } from './arrangementSectionEnergy';
import { chordAtGlobalBar } from './chordIntentUtils';
import { deterministicBoolean, deterministicUnit } from './grooveHumanizer';
import { transitionBarFromOutgoingSection } from './sectionTransitions';

export type ResolutionType = 'strong' | 'soft';

/** Planned harmonic payoff at the primary chorus — drives tension vs resolve shaping in musical brain. */
export interface HarmonicIntent {
  targetChord: string;
  tensionBefore: boolean;
  resolutionType: ResolutionType;
}

export interface SongIntentIdentity {
  /** 0–1 — relative melodic/harmonic “busyness”; scales lead/harm durations & harmony density deterministically from genToken. */
  melodicComplexity: number[];
  rhythmDensityBias: number[];
  harmonicRichness: number[];
}

export interface SongIntentArrangementSection {
  id: string;
  section: ArrangementSection;
  barStart: number;
  barLength: number;
}

/** One highlighted boundary per song — strongest intentional “main moment”. */
export interface PrimaryTransitionPick {
  pairIndex: number;
  bar: number;
}

export interface SongIntent {
  /** Same as `primaryTransition.pairIndex` — index of outgoing section for the hero hit. */
  primaryMomentIndex: number;
  primaryTransition: PrimaryTransitionPick;
  /** Section indices to thin before the primary (tension / contrast). */
  buildupSectionIndices: number[];
  /** Section indices after the primary chorus for emotional decay. */
  cooldownSectionIndices: number[];
  /** Per arrangement slot, 0–1 emotional weight (planned arc, not bar-level). */
  energyCurve: number[];
  /** Primary chorus resolution chord + tension cues; null when chord progression unavailable. */
  harmonicIntent: HarmonicIntent | null;
  identity: SongIntentIdentity;
}

function clamp(value: number, min: number, max: number): number {
  return Math.min(Math.max(value, min), max);
}

/**
 * Picks the single primary transition: prefers verse→chorus with high energy jump, else best jump into chorus, else max energy jump overall.
 */
export function pickPrimaryTransition(
  arrangement: SongIntentArrangementSection[],
  genToken: string
): PrimaryTransitionPick | null {
  if (arrangement.length < 2) {
    return null;
  }

  type Scored = { pairIndex: number; bar: number; score: number };
  const scored: Scored[] = [];

  for (let i = 0; i < arrangement.length - 1; i += 1) {
    const from = arrangement[i]!;
    const to = arrangement[i + 1]!;
    const bar = transitionBarFromOutgoingSection(from.barStart, from.barLength);
    const jump = getEnergyJump(from.section, to.section);
    let score = jump * 10;
    if (to.section === 'chorus') {
      score += 4;
    }
    if (from.section === 'verse' && to.section === 'chorus') {
      score += 3;
    }
    if (from.section === 'bridge' && to.section === 'chorus') {
      score += 1.5;
    }
    if (from.section === 'build' && to.section === 'chorus') {
      score += 2;
    }
    score += deterministicUnit(`${genToken}:primaryPick:${i}:${from.section}:${to.section}`) * 0.02;
    scored.push({ pairIndex: i, bar, score });
  }

  scored.sort((a, b) => b.score - a.score || a.pairIndex - b.pairIndex);
  const best = scored[0]!;
  return { pairIndex: best.pairIndex, bar: best.bar };
}

function buildHarmonicIntent(
  arrangement: SongIntentArrangementSection[],
  p: number,
  genToken: string,
  chordProgression: readonly string[]
): HarmonicIntent | null {
  const incoming = arrangement[p + 1];
  const outgoing = arrangement[p];
  if (!incoming || incoming.section !== 'chorus' || !outgoing) {
    return null;
  }

  const sym = chordAtGlobalBar([...chordProgression], incoming.barStart);
  const targetChord = sym?.trim()?.length ? sym.trim() : 'C';

  /** Build-up vs resolve: thin stable tones before the chorus so the payoff reads. */
  const tensionBefore =
    outgoing.section !== 'chorus' &&
    (outgoing.section === 'build' ||
      deterministicBoolean(`${genToken}:harmonic:tension:${p}:${outgoing.section}`, 0.78));

  const jump = getEnergyJump(outgoing.section, incoming.section);
  let resolutionType: ResolutionType = 'soft';
  if (jump >= 2.85 && ['verse', 'build', 'bridge'].includes(outgoing.section)) {
    resolutionType = 'strong';
  } else if (deterministicBoolean(`${genToken}:harmonic:resStrong:${p}`, 0.22)) {
    resolutionType = 'strong';
  }

  return { targetChord, tensionBefore, resolutionType };
}

function buildSongIntentIdentity(
  arrangementLength: number,
  genToken: string,
  arrangement: SongIntentArrangementSection[]
): SongIntentIdentity {
  const melodicComplexity = new Array(arrangementLength);
  const rhythmDensityBias = new Array(arrangementLength);
  const harmonicRichness = new Array(arrangementLength);

  for (let i = 0; i < arrangementLength; i += 1) {
    const sec = arrangement[i]!.section;
    const baseMel =
      sec === 'verse'
        ? 0.35
        : sec === 'intro'
          ? 0.32
          : sec === 'build'
            ? 0.55
            : sec === 'bridge'
              ? 0.6
              : sec === 'chorus'
                ? 0.78
                : 0.44;
    melodicComplexity[i] = clamp(
      baseMel + deterministicUnit(`${genToken}:id:mel:${i}`) * 0.18,
      0.2,
      0.92
    );

    const baseRhythm =
      sec === 'chorus' || sec === 'build' ? 0.74 : sec === 'verse' ? 0.52 : sec === 'bridge' ? 0.58 : 0.48;
    rhythmDensityBias[i] = clamp(baseRhythm + deterministicUnit(`${genToken}:id:rh:${i}`) * 0.16, 0.28, 0.94);

    const baseHar =
      sec === 'chorus' ? 0.82 : sec === 'build' ? 0.72 : sec === 'bridge' ? 0.68 : sec === 'verse' ? 0.5 : 0.45;
    harmonicRichness[i] = clamp(baseHar + deterministicUnit(`${genToken}:id:har:${i}`) * 0.14, 0.3, 0.95);
  }

  return { melodicComplexity, rhythmDensityBias, harmonicRichness };
}

/**
 * Build a single intent object: hero transition, buildup/cooldown section indices, and a smooth energy curve over sections.
 * `chordProgression` fills `harmonicIntent` when non-empty — same bar-spanning convention as midiGenerator.
 */
export function buildSongIntent(
  arrangement: SongIntentArrangementSection[],
  genToken: string,
  chordProgression?: readonly string[]
): SongIntent | null {
  if (arrangement.length < 2) {
    return null;
  }
  const primaryTransition = pickPrimaryTransition(arrangement, genToken);
  if (!primaryTransition) {
    return null;
  }

  const p = primaryTransition.pairIndex;
  const buildupSectionIndices: number[] = [];
  for (let i = 0; i <= p; i += 1) {
    buildupSectionIndices.push(i);
  }

  const cooldownSectionIndices: number[] = [];
  if (p + 2 < arrangement.length) {
    cooldownSectionIndices.push(p + 2);
  }
  if (p + 3 < arrangement.length && deterministicBoolean(`${genToken}:intent:longCooldown`, 0.4)) {
    cooldownSectionIndices.push(p + 3);
  }

  const n = arrangement.length;
  const energyCurve: number[] = new Array(n);
  for (let i = 0; i < n; i += 1) {
    let w: number;
    if (i < p) {
      w = 0.7 + deterministicUnit(`${genToken}:curve:pre:${i}`) * 0.12;
    } else if (i === p) {
      w = 0.74 + deterministicUnit(`${genToken}:curve:preHit:${i}`) * 0.1;
    } else if (i === p + 1) {
      w = 0.96 + deterministicUnit(`${genToken}:curve:hit`) * 0.04;
    } else if (cooldownSectionIndices.includes(i)) {
      w = 0.72 + deterministicUnit(`${genToken}:curve:cool:${i}`) * 0.14;
    } else {
      w = 0.82 + deterministicUnit(`${genToken}:curve:rest:${i}`) * 0.14;
    }
    energyCurve[i] = clamp(w, 0.58, 1);
  }

  const prog =
    chordProgression && chordProgression.length && chordProgression.every((c) => typeof c === 'string')
      ? chordProgression
      : [];
  const harmonicIntent = prog.length > 0 ? buildHarmonicIntent(arrangement, p, genToken, prog) : null;
  const identity = buildSongIntentIdentity(n, genToken, arrangement);

  return {
    primaryMomentIndex: p,
    primaryTransition,
    buildupSectionIndices: [...new Set(buildupSectionIndices)].sort((a, b) => a - b),
    cooldownSectionIndices: [...new Set(cooldownSectionIndices)].sort((a, b) => a - b),
    energyCurve,
    harmonicIntent,
    identity
  };
}
