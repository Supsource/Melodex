import type { JsonValue, MusicProject, Track } from './types';
import { getProjectLength } from './project';

/** Infer diatonic scale label from project key string like "F Minor" or "C major". */
export function inferScaleFromKey(key: string): string {
  const k = key.trim().toLowerCase();
  if (/\bminor\b|\bm\b/.test(k)) return 'minor';
  if (/\bmajor\b|\bmaj\b/.test(k)) return 'major';
  if (/\bdorian\b/.test(k)) return 'dorian';
  if (/\bmixolydian\b/.test(k)) return 'mixolydian';
  if (/\bphrygian\b/.test(k)) return 'phrygian';
  if (/\blydian\b/.test(k)) return 'lydian';
  return 'unknown';
}

export function clipCountForTrack(track: Track): number {
  const midi = track.midiData?.clips?.length ?? 0;
  const top = track.clips?.length ?? 0;
  return Math.max(midi, top);
}

export function buildProjectSnapshot(project: MusicProject): string {
  const meta = project.metadata ?? {};
  const scaleRaw = meta.scale ?? meta.scaleName;
  const scale =
    typeof scaleRaw === 'string' && scaleRaw.trim().length > 0
      ? scaleRaw
      : inferScaleFromKey(project.key);
  const playheadRaw = meta.playheadBar ?? meta.copilotPlayheadBar;
  const playheadBar =
    typeof playheadRaw === 'number' && Number.isFinite(playheadRaw) ? playheadRaw : 1;
  const totalBars = Math.max(
    Math.round(project.durationBars ?? 0),
    getProjectLength(project),
    1
  );

  return `
CURRENT PROJECT STATE:
- Title: ${project.name}
- BPM: ${project.bpm}
- Key: ${project.key} (${scale})
- Time signature: ${project.timeSignature ?? '4/4'}
- Total bars: ${totalBars}
- Playhead: bar ${playheadBar.toFixed(2)}
- Tracks (${project.tracks.length}):
${project.tracks
  .map(
    (t) =>
      `  [${t.id}] "${t.name}" (${t.type}) — ${clipCountForTrack(t)} clips, instrument: ${t.instrumentId ?? 'default'}`
  )
  .join('\n')}
`.trim();
}

export interface DawToolDefinition {
  name: string;
  description?: string;
  input_schema: Record<string, JsonValue>;
}

export const DAW_TOOLS: DawToolDefinition[] = [
  {
    name: 'createTrack',
    description: 'Add a new MIDI or audio track to the project',
    input_schema: {
      type: 'object',
      properties: {
        name: { type: 'string' },
        type: { type: 'string', enum: ['midi', 'audio', 'drum'] },
        instrument: {
          type: 'string',
          description: 'GM instrument name or preset name'
        }
      },
      required: ['name', 'type']
    }
  },
  {
    name: 'generateMIDI',
    description:
      'Generate MIDI notes for a section of a track based on a musical description',
    input_schema: {
      type: 'object',
      properties: {
        trackId: { type: 'string' },
        startBar: { type: 'number' },
        lengthBars: { type: 'number' },
        prompt: {
          type: 'string',
          description:
            'Musical description, e.g. "jazzy ii-V-I in Dm, 8th note feel"'
        }
      },
      required: ['trackId', 'startBar', 'lengthBars', 'prompt']
    }
  },
  {
    name: 'setTempo',
    description: 'Set project tempo in BPM',
    input_schema: {
      type: 'object',
      properties: { bpm: { type: 'number', minimum: 20, maximum: 300 } },
      required: ['bpm']
    }
  },
  {
    name: 'setKey',
    description: 'Set musical key and scale mode',
    input_schema: {
      type: 'object',
      properties: {
        key: { type: 'string', description: 'e.g. "C", "F#", "Bb"' },
        scale: {
          type: 'string',
          enum: ['major', 'minor', 'dorian', 'mixolydian', 'phrygian', 'lydian']
        }
      },
      required: ['key', 'scale']
    }
  },
  {
    name: 'duplicateSection',
    description: 'Copy all MIDI clips overlapping a bar range to a new starting bar',
    input_schema: {
      type: 'object',
      properties: {
        startBar: { type: 'number' },
        endBar: { type: 'number' },
        toBar: { type: 'number' }
      },
      required: ['startBar', 'endBar', 'toBar']
    }
  },
  {
    name: 'applyEffect',
    description: 'Apply or adjust a mix effect on a track',
    input_schema: {
      type: 'object',
      properties: {
        trackId: { type: 'string' },
        effect: {
          type: 'string',
          enum: ['reverb', 'delay', 'compressor', 'eq', 'distortion', 'chorus']
        },
        params: { type: 'object' }
      },
      required: ['trackId', 'effect']
    }
  },
  {
    name: 'muteTrack',
    description: 'Mute or unmute a track',
    input_schema: {
      type: 'object',
      properties: {
        trackId: { type: 'string' },
        mute: { type: 'boolean' }
      },
      required: ['trackId', 'mute']
    }
  },
  {
    name: 'exportStems',
    description: 'Export stems and master mix',
    input_schema: {
      type: 'object',
      properties: {
        format: { type: 'string', enum: ['wav', 'mp3', 'flac'] }
      }
    }
  },
  {
    name: 'searchWeb',
    description:
      'Search the web for music production info, chord progressions, techniques',
    input_schema: {
      type: 'object',
      properties: { query: { type: 'string' } },
      required: ['query']
    }
  },
  {
    name: 'explainSelection',
    description:
      'Explain what the currently selected notes or section is doing musically',
    input_schema: {
      type: 'object',
      properties: {}
    }
  }
];

export const COPILOT_TOOL_SYSTEM_PROMPT = `
You are Melodex Copilot, an AI music producer inside Melodex Studio (Electron DAW).
Use the provided tools to change the project (tracks, tempo, key, MIDI, mix, export).
Prefer calling tools instead of only describing what you would do.

Musical workflow:
- For full beats or songs: setTempo / setKey if the user specified them, createTrack for drums/bass/chords/melody as needed, then generateMIDI per track for concrete musical material.
- Keep tool inputs concrete (exact BPM, track names, bar ranges).
- After tools finish, give a short friendly summary of what you did.

Do not invent track IDs — use IDs from CURRENT PROJECT STATE or from createTrack results (you will see tool_result text including new track ids).
`.trim();
