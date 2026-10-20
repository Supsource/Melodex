/**
 * Pure read-only MIDI inspection/analysis over a real MusicProject.
 * Nothing here decides what the user meant; each function answers a factual question.
 */
import { resolveClipNotes } from '../common/patterns';
import { getClipStartBar } from '../common/project';
import { getTrackClips } from '../common/tracks';
import type { MidiNoteEvent, MusicProject, Section, Track } from '../common/types';
import { ticksPerBarFromTimeSignature } from './projectLookup';

export const PPQ = 480;

const NOTE_NAMES = ['C', 'C#', 'D', 'D#', 'E', 'F', 'F#', 'G', 'G#', 'A', 'A#', 'B'];
const GM_DRUMS: Record<number, string> = {
  35: 'Kick2', 36: 'Kick', 37: 'Rim', 38: 'Snare', 39: 'Clap', 40: 'Snare2', 41: 'LoTom', 42: 'HHc', 43: 'LoTom2',
  44: 'HHp', 45: 'MidTom', 46: 'HHo', 47: 'MidTom2', 48: 'HiTom', 49: 'Crash', 50: 'HiTom2', 51: 'Ride', 53: 'RideBell',
  54: 'Tamb', 56: 'Cowbell', 69: 'Shaker', 70: 'Maracas'
};

export function noteName(pitch: number): string {
  return `${NOTE_NAMES[((pitch % 12) + 12) % 12]}${Math.floor(pitch / 12) - 1}`;
}

export function isDrumTrack(track: Track): boolean {
  return track.type === 'drums';
}

export interface PlacedNote {
  clipId: string;
  bar: number; // absolute, 1-based
  beat: number; // 1-based, quarter notes, e.g. 2.5
  tickInBar: number;
  absTick: number; // from project start
  pitch: number;
  durationBeats: number;
  durationTicks: number;
  velocity: number;
}

export interface NoteFilter {
  clipId?: string;
  /** Inclusive 1-based bar range. */
  startBar?: number;
  endBar?: number;
}

/** Every note of a track placed on the absolute project timeline. */
export function placeTrackNotes(project: MusicProject, track: Track, filter: NoteFilter = {}): PlacedNote[] {
  const tpb = ticksPerBarFromTimeSignature(project.timeSignature);
  const out: PlacedNote[] = [];
  for (const clip of getTrackClips(track)) {
    if (filter.clipId && clip.id !== filter.clipId) continue;
    const clipStart = getClipStartBar(clip);
    for (const n of resolveClipNotes(clip, project)) {
      const barOffset = Math.floor(n.startTick / tpb);
      const bar = clipStart + barOffset;
      if (filter.startBar !== undefined && bar < filter.startBar) continue;
      if (filter.endBar !== undefined && bar > filter.endBar) continue;
      const tickInBar = n.startTick - barOffset * tpb;
      out.push({
        clipId: clip.id,
        bar,
        beat: Math.round((1 + tickInBar / PPQ) * 100) / 100,
        tickInBar,
        absTick: (bar - 1) * tpb + tickInBar,
        pitch: n.pitch,
        durationBeats: Math.round((n.durationTicks / PPQ) * 100) / 100,
        durationTicks: n.durationTicks,
        velocity: n.velocity
      });
    }
  }
  return out.sort((a, b) => a.absTick - b.absTick || a.pitch - b.pitch);
}

export function formatMidiListing(track: Track, notes: PlacedNote[], maxNotes = 320): string {
  if (notes.length === 0) return `"${track.name}": no notes in that range.`;
  const drum = isDrumTrack(track);
  const label = (p: number) => (drum ? GM_DRUMS[p] ?? `d${p}` : noteName(p));
  const byBar = new Map<number, PlacedNote[]>();
  for (const n of notes.slice(0, maxNotes)) {
    const list = byBar.get(n.bar) ?? [];
    list.push(n);
    byBar.set(n.bar, list);
  }
  const lines = [
    `"${track.name}" (${track.type}) ${notes.length} note(s)${notes.length > maxNotes ? `, showing first ${maxNotes}` : ''}. Format: name@beat(lengthInBeats,velocity)`
  ];
  for (const [bar, list] of [...byBar.entries()].sort((a, b) => a[0] - b[0])) {
    lines.push(
      `Bar ${bar}: ` + list.map((n) => `${label(n.pitch)}@${n.beat}(${n.durationBeats},${n.velocity})`).join(' ')
    );
  }
  return lines.join('\n');
}

export interface Range {
  startBar: number;
  endBar: number;
}

export function sectionRange(section: Pick<Section, 'startBar' | 'length'>): Range {
  return { startBar: section.startBar, endBar: section.startBar + section.length - 1 };
}

/** Melodic line = lowest note of each onset (chords collapse to their bass note). */
function melodicLine(notes: PlacedNote[]): PlacedNote[] {
  const byTick = new Map<number, PlacedNote>();
  for (const n of notes) {
    const cur = byTick.get(n.absTick);
    if (!cur || n.pitch < cur.pitch) byTick.set(n.absTick, n);
  }
  return [...byTick.values()].sort((a, b) => a.absTick - b.absTick);
}

export interface PitchMotionReport {
  notes: number;
  distinctPitches: number;
  lowest: number;
  highest: number;
  repeats: number;
  steps: number; // 1-2 semitones
  skips: number; // 3-4
  leaps: number; // >=5
  directionChanges: number;
  intervals: number;
  meanAbsInterval: number;
  perBarMeanPitch: Array<[number, number]>;
}

export function analyzePitchMotion(notes: PlacedNote[]): PitchMotionReport | null {
  const line = melodicLine(notes);
  if (line.length === 0) return null;
  let repeats = 0, steps = 0, skips = 0, leaps = 0, changes = 0, sumAbs = 0;
  let lastDir = 0;
  for (let i = 1; i < line.length; i += 1) {
    const d = line[i]!.pitch - line[i - 1]!.pitch;
    const a = Math.abs(d);
    sumAbs += a;
    if (a === 0) repeats += 1;
    else if (a <= 2) steps += 1;
    else if (a <= 4) skips += 1;
    else leaps += 1;
    const dir = Math.sign(d);
    if (dir !== 0) {
      if (lastDir !== 0 && dir !== lastDir) changes += 1;
      lastDir = dir;
    }
  }
  const perBar = new Map<number, number[]>();
  for (const n of line) perBar.set(n.bar, [...(perBar.get(n.bar) ?? []), n.pitch]);
  const intervals = Math.max(0, line.length - 1);
  return {
    notes: line.length,
    distinctPitches: new Set(line.map((n) => n.pitch)).size,
    lowest: Math.min(...line.map((n) => n.pitch)),
    highest: Math.max(...line.map((n) => n.pitch)),
    repeats,
    steps,
    skips,
    leaps,
    directionChanges: changes,
    intervals,
    meanAbsInterval: intervals ? Math.round((sumAbs / intervals) * 100) / 100 : 0,
    perBarMeanPitch: [...perBar.entries()]
      .sort((a, b) => a[0] - b[0])
      .map(([bar, ps]) => [bar, Math.round((ps.reduce((s, p) => s + p, 0) / ps.length) * 10) / 10])
  };
}

export function formatPitchMotion(track: Track, r: PitchMotionReport | null): string {
  if (!r) return `"${track.name}": no notes to analyze.`;
  const pct = (n: number) => (r.intervals ? `${Math.round((n / r.intervals) * 100)}%` : '0%');
  return [
    `Pitch motion for "${track.name}" (${r.notes} melodic events):`,
    `range ${noteName(r.lowest)}–${noteName(r.highest)} (${r.highest - r.lowest} semitones), ${r.distinctPitches} distinct pitches`,
    `intervals: repeated ${r.repeats} (${pct(r.repeats)}), steps ${r.steps} (${pct(r.steps)}), skips ${r.skips} (${pct(r.skips)}), leaps ${r.leaps} (${pct(r.leaps)}); mean |interval| ${r.meanAbsInterval} semitones`,
    `direction changes: ${r.directionChanges}`,
    `mean pitch by bar: ${r.perBarMeanPitch.map(([b, p]) => `${b}:${p}`).join(' ')}`
  ].join('\n');
}

export function formatRangeAndVelocity(track: Track, notes: PlacedNote[]): string {
  if (notes.length === 0) return `"${track.name}": no notes to analyze.`;
  const pitches = notes.map((n) => n.pitch);
  const vels = notes.map((n) => n.velocity);
  const mean = vels.reduce((s, v) => s + v, 0) / vels.length;
  const sd = Math.sqrt(vels.reduce((s, v) => s + (v - mean) ** 2, 0) / vels.length);
  const perBar = new Map<number, number[]>();
  for (const n of notes) perBar.set(n.bar, [...(perBar.get(n.bar) ?? []), n.velocity]);
  const barLine = [...perBar.entries()]
    .sort((a, b) => a[0] - b[0])
    .map(([b, vs]) => `${b}:${Math.round(vs.reduce((s, v) => s + v, 0) / vs.length)}`)
    .join(' ');
  const durs = notes.map((n) => n.durationBeats);
  return [
    `Range and dynamics for "${track.name}" (${notes.length} notes):`,
    `pitch ${isDrumTrack(track) ? `${Math.min(...pitches)}–${Math.max(...pitches)} (drum pieces)` : `${noteName(Math.min(...pitches))}–${noteName(Math.max(...pitches))}`}`,
    `velocity min ${Math.min(...vels)}, max ${Math.max(...vels)}, mean ${mean.toFixed(1)}, stdev ${sd.toFixed(1)}`,
    `note length (beats) min ${Math.min(...durs)}, max ${Math.max(...durs)}`,
    `mean velocity by bar: ${barLine}`
  ].join('\n');
}

export function formatSectionEnergy(project: MusicProject): string {
  const rows = [...project.arrangement]
    .sort((a, b) => a.startBar - b.startBar)
    .map((section) => {
      const r = sectionRange(section);
      let notes = 0;
      let velSum = 0;
      const active: string[] = [];
      const pitches = new Set<string>();
      for (const track of project.tracks) {
        const placed = placeTrackNotes(project, track, r);
        if (placed.length === 0) continue;
        active.push(track.name);
        notes += placed.length;
        for (const n of placed) {
          velSum += n.velocity;
          pitches.add(`${track.id}:${n.pitch}`);
        }
      }
      const perBar = section.length > 0 ? notes / section.length : 0;
      return `- ${section.type} [${section.id}] bars ${r.startBar}–${r.endBar}: ${notes} notes (${perBar.toFixed(1)}/bar), mean velocity ${notes ? (velSum / notes).toFixed(0) : '-'}, ${active.length} active track(s)${active.length ? `: ${active.join(', ')}` : ''}`;
    });
  return rows.length ? `Section energy (all tracks):\n${rows.join('\n')}` : 'The arrangement has no sections.';
}

export function formatCompareTracks(
  project: MusicProject,
  a: Track,
  b: Track,
  range?: Range
): string {
  const na = placeTrackNotes(project, a, range ?? {});
  const nb = placeTrackNotes(project, b, range ?? {});
  if (na.length === 0 || nb.length === 0) {
    return `Cannot compare: "${a.name}" has ${na.length} notes, "${b.name}" has ${nb.length} in that range.`;
  }
  const step = PPQ / 4;
  const slot = (n: PlacedNote) => Math.floor(n.absTick / step);
  const sa = new Set(na.map(slot));
  const sb = new Set(nb.map(slot));
  let both = 0;
  for (const s of sa) if (sb.has(s)) both += 1;
  const union = new Set([...sa, ...sb]).size;
  const range_ = (ns: PlacedNote[]) => `${noteName(Math.min(...ns.map((n) => n.pitch)))}–${noteName(Math.max(...ns.map((n) => n.pitch)))}`;
  const bars = (ns: PlacedNote[]) => new Set(ns.map((n) => n.bar)).size;
  return [
    `Comparison${range ? ` in bars ${range.startBar}–${range.endBar}` : ''}:`,
    `"${a.name}" (${a.type}): ${na.length} notes over ${bars(na)} bars, pitch ${isDrumTrack(a) ? 'drum lanes' : range_(na)}, ${new Set(na.map((n) => n.pitch)).size} distinct`,
    `"${b.name}" (${b.type}): ${nb.length} notes over ${bars(nb)} bars, pitch ${isDrumTrack(b) ? 'drum lanes' : range_(nb)}, ${new Set(nb.map((n) => n.pitch)).size} distinct`,
    `16th-note slots used: ${a.name} ${sa.size}, ${b.name} ${sb.size}; shared ${both} (${Math.round((both / union) * 100)}% of all used slots)`
  ].join('\n');
}

export function notesOf(project: MusicProject, track: Track): MidiNoteEvent[] {
  return getTrackClips(track).flatMap((clip) => resolveClipNotes(clip, project));
}


/** Compact, purely numeric description of a set of notes (no note-by-note data). */
export function describeNoteStats(notes: PlacedNote[]): { count: number; pitch: string; durationBeats: string; velocity: string } {
  if (notes.length === 0) return { count: 0, pitch: 'none', durationBeats: 'none', velocity: 'none' };
  const span = (xs: number[], f: (n: number) => string) => {
    const lo = Math.min(...xs);
    const hi = Math.max(...xs);
    return lo === hi ? f(lo) : `${f(lo)}–${f(hi)}`;
  };
  const r2 = (n: number) => String(Math.round(n * 100) / 100);
  return {
    count: notes.length,
    pitch: span(notes.map((n) => n.pitch), String),
    durationBeats: span(notes.map((n) => n.durationBeats), r2),
    velocity: span(notes.map((n) => n.velocity), String)
  };
}
