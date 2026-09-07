import { TRACK_COLORS } from '../../common/trackColors';
import { secondsToBars } from '../../common/timeCoordinates';
import { syncProjectTracks } from '../../common/tracks';
import type { Clip, JsonValue, MusicProject, Track } from '../../common/types';
import { createProject } from '../aiPlan';

export interface LyriaAudioAttachment {
  filePath: string;
  durationSec: number;
  model: string;
  lyrics?: string;
}

function roundBars(seconds: number, bpm: number): number {
  return Math.max(1, Math.ceil(secondsToBars(seconds, bpm)));
}

/**
 * Attach Lyria audio as a normal timeline audio clip.
 * BPM/key from create_song are project metadata / intent for the grid, not a lock to MIDI structure.
 */
export function buildLyriaAudioProject(
  existingProject: MusicProject | undefined,
  createSongParams: Record<string, JsonValue>,
  audio: LyriaAudioAttachment
): MusicProject {
  const shell = createProject(createSongParams, existingProject);
  const durationBars = roundBars(audio.durationSec, shell.bpm);
  const now = new Date().toISOString();
  const trackId = crypto.randomUUID();

  const clip: Clip = {
    id: crypto.randomUUID(),
    trackId,
    section: 'verse',
    startBar: 1,
    lengthBars: durationBars,
    barStart: 1,
    barLength: durationBars,
    pattern: 'audio',
    name: 'Lyria',
    notes: [],
    kind: 'audio',
    audioSource: audio.filePath,
    audioOffsetSec: 0,
    audioDurationSec: audio.durationSec,
    updatedAt: now
  };

  const track: Track = {
    id: trackId,
    name: 'Lyria',
    type: 'audio',
    clips: [clip],
    color: TRACK_COLORS.audio,
    volume: -6,
    pan: 0,
    muted: false,
    solo: false,
    userCreated: true,
    midiData: {
      clips: [clip]
    }
  };

  const intentBpm = typeof createSongParams.bpm === 'number' ? createSongParams.bpm : shell.bpm;
  const intentKey = typeof createSongParams.key === 'string' ? createSongParams.key : shell.key;

  return syncProjectTracks({
    ...shell,
    name: existingProject?.name ?? shell.name,
    arrangement: [{ id: 'lyria-audio', type: 'verse', startBar: 1, length: durationBars }],
    tracks: [track],
    durationBars,
    updatedAt: now,
    metadata: {
      ...shell.metadata,
      generationSource: 'lyria',
      lyriaModel: audio.model,
      ...(audio.lyrics ? { lyriaLyrics: audio.lyrics } : {}),
      generationIntent: {
        bpm: intentBpm,
        key: intentKey
      }
    }
  });
}
