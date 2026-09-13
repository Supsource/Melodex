import { getClipStartBar } from '../common/project';
import { resolveClipNotes } from '../common/patterns';
import { getTrackClips } from '../common/tracks';
import type { MusicProject } from '../common/types';

/** Musical project hash. Excludes timestamps, UI, selection, zoom, and playhead. */
export function fingerprintProject(project: MusicProject): string {
  const musical = {
    bpm: project.bpm,
    key: project.key,
    timeSignature: project.timeSignature,
    durationBars: project.durationBars,
    arrangement: [...project.arrangement]
      .map((section) => ({
        id: section.id,
        type: section.type,
        startBar: section.startBar,
        length: section.length
      }))
      .sort((left, right) => left.startBar - right.startBar || left.id.localeCompare(right.id)),
    tracks: [...project.tracks]
      .map((track) => ({
        id: track.id,
        type: track.type,
        instrumentId: track.instrumentId ?? null,
        gmProgram: track.gmProgram ?? null,
        rendererId: track.rendererId ?? null,
        clips: getTrackClips(track)
          .map((clip) => ({
            id: clip.id,
            startBar: getClipStartBar(clip),
            lengthBars: clip.lengthBars ?? clip.length ?? 0,
            notes: [...resolveClipNotes(clip, project)]
              .map((note) => ({
                id: note.id,
                pitch: note.pitch,
                startTick: note.startTick,
                durationTicks: note.durationTicks,
                velocity: note.velocity,
                channel: note.channel
              }))
              .sort((left, right) => left.startTick - right.startTick || left.pitch - right.pitch || left.id.localeCompare(right.id))
          }))
          .sort((left, right) => left.startBar - right.startBar || left.id.localeCompare(right.id))
      }))
      .sort((left, right) => left.id.localeCompare(right.id))
  };
  return djb2Hex(JSON.stringify(musical));
}

export function shouldMarkProposalStale(
  committingAiEdit: boolean,
  pending: { status: string; baseFingerprint: string } | null,
  nextFingerprint: string
): boolean {
  if (committingAiEdit || !pending) {
    return false;
  }
  if (pending.status !== 'preview' && pending.status !== 'stale') {
    return false;
  }
  return nextFingerprint !== pending.baseFingerprint;
}

function djb2Hex(value: string): string {
  let hash = 5381;
  for (let index = 0; index < value.length; index += 1) {
    hash = (hash * 33) ^ value.charCodeAt(index);
  }
  return (hash >>> 0).toString(16).padStart(8, '0');
}
