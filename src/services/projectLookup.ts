/**
 * Read-only lookups and MIDI statistics over a real MusicProject.
 *
 * Nothing here interprets the user's message. `findTracksByName` / `findSectionsByName`
 * match a name the AGENT supplied against real project entities and return every
 * candidate; the agent chooses when there is more than one.
 */
import { getTrackClips } from '../common/tracks';
import type { MidiNoteEvent, MusicProject, Section, Track } from '../common/types';

function tokens(text: string): string[] {
  return text
    .toLowerCase()
    .split(/[^a-z0-9#]+/)
    .filter((t) => t.length >= 2);
}

/** Tracks whose name, type or instrument shares a token with `query`, best match first. */
export function findTracksByName(project: MusicProject, query: string): Track[] {
  const q = tokens(query);
  if (q.length === 0) return [];
  const scored = project.tracks
    .map((track) => {
      const hay = new Set([...tokens(track.name), ...tokens(track.type), ...tokens(String(track.instrumentId ?? ''))]);
      const exact = track.name.trim().toLowerCase() === query.trim().toLowerCase() ? 10 : 0;
      const hits = q.filter((t) => hay.has(t)).length;
      return { track, score: exact + hits };
    })
    .filter((row) => row.score > 0)
    .sort((a, b) => b.score - a.score);
  if (scored.length === 0) return [];
  const best = scored[0]!.score;
  return scored.filter((row) => row.score === best).map((row) => row.track);
}

/** Sections whose type or id shares a token with `query`, in arrangement order. */
export function findSectionsByName(project: MusicProject, query: string): Section[] {
  const q = tokens(query);
  return project.arrangement
    .filter((section) => q.includes(section.type.toLowerCase()) || q.includes(section.id.toLowerCase()))
    .sort((a, b) => a.startBar - b.startBar);
}

export function notesInSection(track: Track, section: Section): MidiNoteEvent[] {
  return getTrackClips(track)
    .filter((clip) => {
      // sectionId is the authoritative id-first link; two sections can share a type.
      if (clip.sectionId) {
        return clip.sectionId === section.id;
      }
      return clip.section === section.type;
    })
    .flatMap((clip) => clip.notes);
}

/** Uniqueness ratio 0..1 across pitch/onset pairs: 1 = every hit distinct. */
export function repetitionIndex(notes: MidiNoteEvent[]): number {
  if (notes.length <= 1) {
    return 1;
  }
  const signatures = new Set(notes.map((note) => `${note.pitch}:${note.startTick}`));
  return signatures.size / notes.length;
}

/** Bar-modulo signature: how often the same beat pattern repeats. */
export function barLoopRepetition(notes: MidiNoteEvent[], ticksPerBar: number): number {
  if (notes.length <= 1 || ticksPerBar <= 0) {
    return 1;
  }
  const perBar = new Set(notes.map((note) => `${note.pitch}:${note.startTick % ticksPerBar}`));
  return perBar.size / notes.length;
}

const TICKS_PER_QUARTER = 480;

export function ticksPerBarFromTimeSignature(timeSignature: string): number {
  const [numRaw, denRaw] = timeSignature.split('/');
  const numerator = Number(numRaw);
  const denominator = Number(denRaw);
  if (!Number.isFinite(numerator) || !Number.isFinite(denominator) || numerator <= 0 || denominator <= 0) {
    return TICKS_PER_QUARTER * 4;
  }
  return Math.round((TICKS_PER_QUARTER * 4 * numerator) / denominator);
}
