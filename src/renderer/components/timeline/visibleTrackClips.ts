import { clipHasTimelineNotes } from '@common/midiSchedule';
import { resolveClipNotes } from '@common/patterns';
import { getTrackClipsFromProjectGraph } from '@common/projectGraphClips';
import { getTrackClips } from '@common/tracks';
import type { MidiClip, MusicProject, Track } from '@common/types';

function clipLabel(clip: MidiClip): string {
  return `${clip.name ?? ''} ${clip.pattern ?? ''}`.toLowerCase();
}

/** Placeholder / rest regions — rest is just empty lane, not a clip. */
export function isSilentArrangementClip(
  clip: MidiClip,
  project?: Pick<MusicProject, 'patterns'> | null
): boolean {
  if (clip.kind === 'audio') {
    return false;
  }
  const label = clipLabel(clip);
  if (/\bsilence\b/.test(label) || clip.pattern.startsWith('empty-')) {
    return true;
  }
  return !clipHasTimelineNotes(clip, project);
}

/** Clips shown in the arrangement: musical MIDI/audio only, never empty rest blocks. */
export function visibleTrackClips(project: MusicProject | null, track: Track): MidiClip[] {
  const fromGraph = project ? getTrackClipsFromProjectGraph(project, track) : [];
  const clips = fromGraph.length > 0 ? fromGraph : getTrackClips(track);
  return clips
    .map((clip) =>
      clip.kind === 'audio' || !clip.patternRef
        ? clip
        : { ...clip, notes: resolveClipNotes(clip, project) }
    )
    .filter((clip) => !isSilentArrangementClip(clip, project))
    .sort((a, b) => a.startBar - b.startBar);
}
