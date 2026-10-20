import { getTrackClips } from '@common/tracks';
import type { MidiClip, MusicProject, Track } from '@common/types';

function trackSignature(t: Track): string {
  const gm = t.gmProgram ?? t.midiData?.gmProgram;
  const gmStr = typeof gm === 'number' ? ` (GM ${gm})` : '';
  return `${t.name}${gmStr}`;
}

function noteMusicalKey(note: { pitch: number; startTick: number; velocity: number }): string {
  return `${note.pitch}:${note.startTick}:${note.velocity}`;
}

function clipNoteSignature(clip: MidiClip): string {
  return [...clip.notes]
    .map((note) => noteMusicalKey(note))
    .sort()
    .join('|');
}

function clipStructureSignature(clip: MidiClip): string {
  return [...clip.notes]
    .map((note) => `${note.pitch}:${note.startTick}`)
    .sort()
    .join('|');
}

function describeClipSpan(clip: MidiClip): string {
  const length = clip.length ?? clip.lengthBars ?? 1;
  const lastInclusive = clip.startBar + Math.max(1, length) - 1;
  if (clip.section) {
    return `the ${clip.section}`;
  }
  return `bars ${clip.startBar}–${lastInclusive}`;
}

function describeClipMutation(name: string, before: MidiClip, after: MidiClip): string | undefined {
  if (clipNoteSignature(before) === clipNoteSignature(after)) {
    return undefined;
  }
  const structureChanged = clipStructureSignature(before) !== clipStructureSignature(after);
  const countChanged = before.notes.length !== after.notes.length;
  const place = describeClipSpan(after);
  if (countChanged || structureChanged) {
    return `${name} rhythm changed in ${place}.`;
  }
  return `${name} changed in ${place}.`;
}

/**
 * Short human-readable lines describing project changes (for Copilot chat diff).
 */
export function summarizeProjectDelta(before: MusicProject | null, after: MusicProject | null): string[] {
  if (!before || !after) {
    return after ? ['Project initialized.'] : [];
  }

  const lines: string[] = [];

  if (before.bpm !== after.bpm) {
    lines.push(`Changed BPM from ${before.bpm} to ${after.bpm}.`);
  }

  if (before.key !== after.key) {
    lines.push(`Changed key from ${before.key} to ${after.key}.`);
  }

  const beforeIds = new Set(before.tracks.map((t) => t.id));
  const afterIds = new Set(after.tracks.map((t) => t.id));
  const added = after.tracks.filter((t) => !beforeIds.has(t.id));
  const removed = before.tracks.filter((t) => !afterIds.has(t.id));

  if (added.length) {
    lines.push(`Added ${added.length} track(s): ${added.map(trackSignature).join(', ')}.`);
  }
  if (removed.length) {
    lines.push(`Removed ${removed.length} track(s): ${removed.map((t) => t.name).join(', ')}.`);
  }

  for (const tAfter of after.tracks) {
    const tBefore = before.tracks.find((t) => t.id === tAfter.id);
    if (!tBefore) continue;

    const swaps: string[] = [];
    const gmB = tBefore.gmProgram ?? tBefore.midiData?.gmProgram;
    const gmA = tAfter.gmProgram ?? tAfter.midiData?.gmProgram;
    if (gmB !== gmA && (typeof gmA === 'number' || typeof gmB === 'number')) {
      swaps.push(`GM ${gmB ?? '?'} → ${gmA ?? '?'}`);
    }
    if (tBefore.instrumentId !== tAfter.instrumentId && tAfter.instrumentId) {
      swaps.push(`instrument → ${tAfter.instrumentId}`);
    }
    if (tBefore.muted !== tAfter.muted) {
      swaps.push(tAfter.muted ? 'muted' : 'unmuted');
    }
    if (tBefore.solo !== tAfter.solo) {
      swaps.push(tAfter.solo ? 'solo on' : 'solo off');
    }
    if (tBefore.volume !== tAfter.volume) {
      swaps.push(`volume ${tBefore.volume} → ${tAfter.volume} dB`);
    }
    if (swaps.length) {
      lines.push(`${tAfter.name}: ${swaps.join(', ')}.`);
    }
  }

  for (const tAfter of after.tracks) {
    const tBefore = before.tracks.find((t) => t.id === tAfter.id);
    if (!tBefore) continue;
    const clipsB = getTrackClips(tBefore);
    const clipsA = getTrackClips(tAfter);
    if (clipsB.length !== clipsA.length) {
      const diff = clipsA.length - clipsB.length;
      lines.push(`${tAfter.name}: ${diff > 0 ? `+${diff}` : diff} clip(s) (${clipsB.length} → ${clipsA.length}).`);
      continue;
    }
    for (const ca of clipsA) {
      const cb = clipsB.find((c) => c.id === ca.id) ?? clipsB.find((c) => c.sectionId === ca.sectionId && c.startBar === ca.startBar);
      if (!cb) {
        lines.push(`${tAfter.name} changed in ${describeClipSpan(ca)}.`);
        continue;
      }
      const described = describeClipMutation(tAfter.name, cb, ca);
      if (described) {
        lines.push(described);
      }
    }
  }

  const beforeSectionIds = new Set(before.arrangement.map((s) => s.id));
  const afterSectionIds = new Set(after.arrangement.map((s) => s.id));
  const addedSections = after.arrangement.filter((s) => !beforeSectionIds.has(s.id));
  const removedSections = before.arrangement.filter((s) => !afterSectionIds.has(s.id));
  if (addedSections.length) lines.push(`Added section(s): ${addedSections.map((s) => s.type).join(', ')}.`);
  if (removedSections.length) lines.push(`Removed section(s): ${removedSections.map((s) => s.type).join(', ')}.`);

  // Honest empty diff. Callers must treat `[]` as "no musical change happened"
  // and refuse to commit or claim success. We intentionally do NOT emit a
  // placeholder line here — the previous "Project metadata updated (no
  // structural changes detected)" text was a fake-success sentinel that
  // reached the chat as "Done." even when nothing musical had happened.
  // Collapse identical lines (e.g. the same section type repeated) into "(×N)".
  const counts = new Map<string, number>();
  for (const line of lines) counts.set(line, (counts.get(line) ?? 0) + 1);
  return [...counts].map(([line, n]) => (n > 1 ? line.replace(/\.$/, '') + ` (×${n}).` : line));
}
