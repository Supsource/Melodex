/**
 * The verified account of what a turn actually changed, computed from the
 * real before/after MusicProject. The model's own commentary never feeds this.
 */
import type { MusicProject, Track } from '../common/types';
import { PPQ, placeTrackNotes, type PlacedNote } from './midiAnalysis';

export interface TrackDiff {
  trackId: string;
  name: string;
  status: 'added' | 'removed' | 'changed';
  changedBarRanges: Array<[number, number]>;
  notesBefore: number;
  notesAfter: number;
  notesRemoved: number;
  notesAdded: number;
  /** In the changed bars: identical multiset of (onset, length) before and after. */
  rhythmPreserved: boolean;
  /** In the changed bars: identical ordered pitch sequence before and after. */
  pitchesPreserved: boolean;
  otherChanges: string[];
}

export interface VerifiedDiff {
  project: string[];
  tracks: TrackDiff[];
  lines: string[];
}

function ranges(bars: number[]): Array<[number, number]> {
  const sorted = [...new Set(bars)].sort((a, b) => a - b);
  const out: Array<[number, number]> = [];
  for (const b of sorted) {
    const last = out[out.length - 1];
    if (last && b === last[1] + 1) last[1] = b;
    else out.push([b, b]);
  }
  return out;
}

function barSignature(notes: PlacedNote[]): Map<number, string> {
  const by = new Map<number, string[]>();
  for (const n of notes) {
    by.set(n.bar, [...(by.get(n.bar) ?? []), `${n.tickInBar}:${n.durationTicks}:${n.pitch}:${n.velocity}`]);
  }
  return new Map([...by.entries()].map(([bar, sigs]) => [bar, sigs.sort().join('|')]));
}

function multisetDiff(a: string[], b: string[]): { removed: number; added: number } {
  const counts = new Map<string, number>();
  for (const s of a) counts.set(s, (counts.get(s) ?? 0) + 1);
  let added = 0;
  for (const s of b) {
    const c = counts.get(s) ?? 0;
    if (c > 0) counts.set(s, c - 1);
    else added += 1;
  }
  let removed = 0;
  for (const c of counts.values()) removed += c;
  return { removed, added };
}

function stripNotes(track: Track): string {
  const { midiData: _m, clips: _c, id: _i, ...rest } = track as Track & { clips?: unknown };
  return JSON.stringify(rest);
}

function otherTrackChanges(before: Track, after: Track): string[] {
  const out: string[] = [];
  if (before.instrumentId !== after.instrumentId) out.push(`instrument ${before.instrumentId ?? 'default'} → ${after.instrumentId ?? 'default'}`);
  if (before.volume !== after.volume) out.push(`volume ${before.volume} → ${after.volume}`);
  if (before.pan !== after.pan) out.push(`pan ${before.pan} → ${after.pan}`);
  if (before.muted !== after.muted) out.push(after.muted ? 'muted' : 'unmuted');
  if (before.solo !== after.solo) out.push(after.solo ? 'soloed' : 'unsoloed');
  if (before.name !== after.name) out.push(`renamed "${before.name}" → "${after.name}"`);
  if (out.length === 0 && stripNotes(before) !== stripNotes(after)) {
    // Anything else on the track record (effects, sends, ...): report only that something non-note changed.
    const kb = JSON.parse(stripNotes(before)) as Record<string, unknown>;
    const ka = JSON.parse(stripNotes(after)) as Record<string, unknown>;
    const keys = Object.keys({ ...kb, ...ka }).filter((k) => JSON.stringify(kb[k]) !== JSON.stringify(ka[k]));
    if (keys.length) out.push(`changed ${keys.join(', ')}`);
  }
  return out;
}

export function computeVerifiedDiff(before: MusicProject, after: MusicProject): VerifiedDiff {
  const project: string[] = [];
  if (before.bpm !== after.bpm) project.push(`Tempo ${before.bpm} → ${after.bpm} BPM.`);
  if (before.key.trim().toLowerCase() !== after.key.trim().toLowerCase()) project.push(`Key ${before.key} → ${after.key}.`);
  if (before.timeSignature !== after.timeSignature) project.push(`Time signature ${before.timeSignature} → ${after.timeSignature}.`);
  const secSig = (p: MusicProject) => p.arrangement.map((s) => `${s.type}@${s.startBar}+${s.length}`).join(',');
  if (secSig(before) !== secSig(after)) {
    project.push(`Arrangement sections: ${secSig(before) || 'none'} → ${secSig(after) || 'none'}.`);
  }

  const tracks: TrackDiff[] = [];
  const beforeById = new Map(before.tracks.map((t) => [t.id, t]));
  const afterById = new Map(after.tracks.map((t) => [t.id, t]));

  for (const t of after.tracks) {
    const prev = beforeById.get(t.id);
    const nAfter = placeTrackNotes(after, t);
    if (!prev) {
      tracks.push({
        trackId: t.id, name: t.name, status: 'added', changedBarRanges: ranges(nAfter.map((n) => n.bar)),
        notesBefore: 0, notesAfter: nAfter.length, notesRemoved: 0, notesAdded: nAfter.length,
        rhythmPreserved: false, pitchesPreserved: false, otherChanges: []
      });
      continue;
    }
    const nBefore = placeTrackNotes(before, prev);
    const sa = barSignature(nBefore);
    const sb = barSignature(nAfter);
    const changedBars: number[] = [];
    for (const bar of new Set([...sa.keys(), ...sb.keys()])) {
      if ((sa.get(bar) ?? '') !== (sb.get(bar) ?? '')) changedBars.push(bar);
    }
    const other = otherTrackChanges(prev, t);
    if (changedBars.length === 0 && other.length === 0) continue;
    const inChanged = (ns: PlacedNote[]) => ns.filter((n) => changedBars.includes(n.bar));
    const cb = inChanged(nBefore);
    const ca = inChanged(nAfter);
    const key = (n: PlacedNote) => `${n.absTick}:${n.durationTicks}:${n.pitch}:${n.velocity}`;
    const { removed, added } = multisetDiff(cb.map(key), ca.map(key));
    const rhythm = (ns: PlacedNote[]) => ns.map((n) => `${n.absTick}:${n.durationTicks}`).sort().join('|');
    const pitchSeq = (ns: PlacedNote[]) => [...ns].sort((a, b) => a.absTick - b.absTick || a.pitch - b.pitch).map((n) => n.pitch).join(',');
    tracks.push({
      trackId: t.id, name: t.name, status: 'changed', changedBarRanges: ranges(changedBars),
      notesBefore: nBefore.length, notesAfter: nAfter.length, notesRemoved: removed, notesAdded: added,
      rhythmPreserved: changedBars.length > 0 && rhythm(cb) === rhythm(ca),
      pitchesPreserved: changedBars.length > 0 && pitchSeq(cb) === pitchSeq(ca),
      otherChanges: other
    });
  }
  for (const t of before.tracks) {
    if (afterById.has(t.id)) continue;
    const nb = placeTrackNotes(before, t);
    tracks.push({
      trackId: t.id, name: t.name, status: 'removed', changedBarRanges: ranges(nb.map((n) => n.bar)),
      notesBefore: nb.length, notesAfter: 0, notesRemoved: nb.length, notesAdded: 0,
      rhythmPreserved: false, pitchesPreserved: false, otherChanges: []
    });
  }

  const fmtRanges = (r: Array<[number, number]>) =>
    r.length === 0 ? '' : 'bars ' + r.map(([a, b]) => (a === b ? `${a}` : `${a}–${b}`)).join(', ');
  const lines: string[] = [...project];
  for (const d of tracks) {
    if (d.status === 'added') {
      const added = afterById.get(d.trackId);
      const emptyMusical = d.notesAfter === 0 && !!added && added.type !== 'audio';
      lines.push(
        emptyMusical
          ? `Added track ${d.name} — EMPTY: 0 notes, nothing to play yet.`
          : `Added track ${d.name} (${d.notesAfter} notes${d.changedBarRanges.length ? `, ${fmtRanges(d.changedBarRanges)}` : ''}).`
      );
    } else if (d.status === 'removed') {
      lines.push(`Removed track ${d.name} (${d.notesRemoved} notes).`);
    } else {
      const parts: string[] = [];
      if (d.changedBarRanges.length) {
        parts.push(
          `${fmtRanges(d.changedBarRanges)}: ${d.notesRemoved} note(s) removed, ${d.notesAdded} added`
        );
        const props: string[] = [];
        if (d.rhythmPreserved) props.push('rhythm identical');
        if (d.pitchesPreserved) props.push('pitches identical');
        if (props.length) parts.push(props.join(', '));
      }
      parts.push(...d.otherChanges);
      lines.push(`${d.name}: ${parts.join('; ')}.`);
    }
  }
  return { project, tracks, lines };
}

export { PPQ };
