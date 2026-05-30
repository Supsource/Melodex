import { getTrackClips } from '@common/tracks';
import type { MusicProject, Track } from '@common/types';

function clipCount(project: MusicProject): number {
  return project.tracks.reduce((n, t) => n + getTrackClips(t).length, 0);
}

function noteCount(project: MusicProject): number {
  return project.tracks.reduce(
    (n, t) => n + getTrackClips(t).reduce((m, c) => m + c.notes.length, 0),
    0
  );
}

function trackSignature(t: Track): string {
  const gm = t.gmProgram ?? t.midiData?.gmProgram;
  const gmStr = typeof gm === 'number' ? ` (GM ${gm})` : '';
  return `${t.name}${gmStr}`;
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
    if (clipsB.length === clipsA.length) {
      const modified = clipsA.filter((ca) => {
        const cb = clipsB.find((c) => c.id === ca.id);
        if (!cb) return true;
        return cb.notes.length !== ca.notes.length || cb.startBar !== ca.startBar || cb.lengthBars !== ca.lengthBars;
      });
      if (modified.length > 0) {
        lines.push(`${tAfter.name}: ${modified.length} clip(s) modified.`);
      }
    } else {
      const diff = clipsA.length - clipsB.length;
      lines.push(`${tAfter.name}: ${diff > 0 ? `+${diff}` : diff} clip(s) (${clipsB.length} → ${clipsA.length}).`);
    }
  }

  const beforeSectionIds = new Set(before.arrangement.map((s) => s.id));
  const afterSectionIds = new Set(after.arrangement.map((s) => s.id));
  const addedSections = after.arrangement.filter((s) => !beforeSectionIds.has(s.id));
  const removedSections = before.arrangement.filter((s) => !afterSectionIds.has(s.id));
  if (addedSections.length) lines.push(`Added section(s): ${addedSections.map((s) => s.type).join(', ')}.`);
  if (removedSections.length) lines.push(`Removed section(s): ${removedSections.map((s) => s.type).join(', ')}.`);

  if (lines.length === 0) {
    lines.push('Project metadata updated (no structural changes detected).');
  }

  return lines;
}
