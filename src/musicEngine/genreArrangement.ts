import type { ArrangementSection, MidiNoteEvent, Track, TrackContinuityTier } from '../common/types';
import { barsToTicks, ticksToBars } from '../common/clips';
import { getPrimaryClipsUnmerged } from '../common/project';
import { clipStart0 } from '../common/midiViewLayout';
import { deterministicRange } from './grooveHumanizer';
import { getGenreArrangement, resolveSectionRule } from './genreArrangementProfile';
import type { SectionArrangementRule } from './genreArrangementProfile';
import { resolveTrackContinuityTier } from './trackContinuity';
import { getNotesInSection, replaceNotesInSectionRange, sectionTimeRange, type ArrangementSpan } from './trackMemoryVariation';
import { stableNoteId } from './sectionTransitions';

export type { GenreArrangementProfile, SectionArrangementRule } from './genreArrangementProfile';
export {
  getGenreArrangement,
  LOFI_ARRANGEMENT,
  PUNJABI_ARRANGEMENT,
  isTierActiveInGenreSection,
  resolveSectionRule
} from './genreArrangementProfile';

function clamp01(x: number): number {
  return Math.min(1, Math.max(0, x));
}

function clampVelMidi(v: number): number {
  return Math.min(127, Math.max(1, v));
}

function clampDurTicks(durTicks: number, absStartBars: number, t1Bars: number): number {
  const maxDurBars = Math.max(4 / 480, t1Bars - absStartBars - 1e-6);
  const durBars = ticksToBars(durTicks);
  const next = Math.min(maxDurBars, Math.max(4 / 480, durBars));
  return Math.max(1, barsToTicks(next));
}

function absStartForNoteOnTrack(track: Track, note: MidiNoteEvent): number | null {
  for (const clip of getPrimaryClipsUnmerged(track)) {
    if (clip.notes.some((x) => x === note)) {
      return clipStart0(clip) + ticksToBars(note.startTick);
    }
  }
  return null;
}

function roleActive(rule: SectionArrangementRule, tier: TrackContinuityTier): boolean {
  return rule.activeRoles.includes(tier);
}

function sortNotesDeterministic(notes: MidiNoteEvent[]): MidiNoteEvent[] {
  return [...notes].sort(
    (a, b) => a.startTick - b.startTick || a.pitch - b.pitch || a.id.localeCompare(b.id)
  );
}

function applyDensityScaling(
  notes: MidiNoteEvent[],
  density: number,
  section: ArrangementSection,
  seedBase: string,
  trackId: string
): MidiNoteEvent[] {
  if (notes.length === 0) {
    return [];
  }
  const effDensity = section === 'intro' ? Math.max(density, 0.14) : density;
  const maxNotes = Math.max(1, Math.ceil(notes.length * clamp01(effDensity)));
  const sorted = sortNotesDeterministic(notes);
  const kept = sorted.slice(0, maxNotes);
  const velMul = effDensity < 0.5 ? 0.62 + 0.38 * (effDensity / 0.5) : 1;

  return kept.map((n, i) => ({
    ...n,
    id: stableNoteId(`${seedBase}:dens:${trackId}:${i}`, i),
    velocity: clampVelMidi(n.velocity * velMul),
    pitch: n.pitch
  }));
}

function boostFirstNotes(
  track: Track,
  notes: MidiNoteEvent[],
  sec: ArrangementSpan,
  genToken: string,
  trackId: string
): MidiNoteEvent[] {
  if (notes.length === 0) {
    return [];
  }
  const sorted = sortNotesDeterministic(notes);
  const take = Math.min(6, sorted.length);
  const { t1 } = sectionTimeRange(sec);

  return sorted.map((n, i) => {
    const absStart = absStartForNoteOnTrack(track, n) ?? 0;
    const boosted = i < take;
    const mul = boosted
      ? deterministicRange(`${genToken}:boost:${sec.section}:${trackId}:${i}`, 1.2, 1.38)
      : 1;
    return {
      ...n,
      id: stableNoteId(`${genToken}:b1:${trackId}:${i}`, i),
      velocity: clampVelMidi(n.velocity * mul),
      durationTicks: boosted
        ? clampDurTicks(Math.round(n.durationTicks * 1.1), absStart, t1)
        : clampDurTicks(n.durationTicks, absStart, t1),
      pitch: n.pitch
    };
  });
}

function countFoundationNotesInSection(tracks: Track[], sec: ArrangementSpan, excludeId?: string): number {
  let sum = 0;
  for (const t of tracks) {
    if (excludeId !== undefined && t.id === excludeId) {
      continue;
    }
    if (resolveTrackContinuityTier(t) !== 'foundation') {
      continue;
    }
    sum += getNotesInSection(t, sec).length;
  }
  return sum;
}

function clearSection(track: Track, sec: ArrangementSpan): Track {
  return replaceNotesInSectionRange(track, sec, [], { allowEmptyClear: true });
}

/**
 * Per-genre section roles + density pass. Deterministic (genToken in seeds).
 * Run after memory variation, before section transitions.
 */
export function applyGenreArrangement(
  tracks: Track[],
  arrangement: ArrangementSpan[],
  genreId: string,
  genToken: string
): Track[] {
  const profile = getGenreArrangement(genreId);
  let current = [...tracks];

  for (const sec of arrangement) {
    const rule = resolveSectionRule(profile, sec.section);
    current = current.map((track) => {
      const tier = resolveTrackContinuityTier(track);
      const seedBase = `${genToken}:genreArr:${track.id}:${sec.section}`;

      if (!roleActive(rule, tier)) {
        const others = countFoundationNotesInSection(current, sec, track.id);
        const mine = getNotesInSection(track, sec).length;
        if (tier === 'foundation' && others === 0 && mine > 0) {
          const thinned = applyDensityScaling(getNotesInSection(track, sec), 0.28, sec.section, seedBase, track.id);
          return replaceNotesInSectionRange(track, sec, thinned, { allowEmptyClear: thinned.length === 0 });
        }
        // Intro: do not fully wipe a foundation layer just because another foundation (e.g. bass) is present —
        // that leaves clips on the timeline with zero MIDI. Thin instead; full mutes belong in mix, not data loss.
        if (tier === 'foundation' && sec.section === 'intro' && mine > 0) {
          const thinFactor = others > 0 ? 0.18 : 0.28;
          const thinned = applyDensityScaling(getNotesInSection(track, sec), thinFactor, sec.section, seedBase, track.id);
          return replaceNotesInSectionRange(track, sec, thinned, { allowEmptyClear: false });
        }
        return clearSection(track, sec);
      }

      const notes = getNotesInSection(track, sec);
      let next = applyDensityScaling(notes, rule.density, sec.section, seedBase, track.id);
      if (rule.introduceRoles?.includes(tier)) {
        next = boostFirstNotes(track, next, sec, genToken, track.id);
      }
      return replaceNotesInSectionRange(track, sec, next, {
        allowEmptyClear: tier === 'lead' && next.length === 0
      });
    });
  }

  return current;
}
