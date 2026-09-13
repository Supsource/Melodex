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

export function buildProjectSnapshot(
  project: MusicProject,
  extra?: { playheadBar?: number; selectedClipIds?: ReadonlySet<string> }
): string {
  const meta = project.metadata ?? {};
  const scaleRaw = meta.scale ?? meta.scaleName;
  const scale =
    typeof scaleRaw === 'string' && scaleRaw.trim().length > 0
      ? scaleRaw
      : inferScaleFromKey(project.key);
  const playheadRaw = extra?.playheadBar ?? meta.playheadBar ?? meta.copilotPlayheadBar;
  const playheadBar =
    typeof playheadRaw === 'number' && Number.isFinite(playheadRaw) ? playheadRaw : 1;
  const totalBars = Math.max(
    Math.round(project.durationBars ?? 0),
    getProjectLength(project),
    1
  );

  const sections = project.arrangement
    .map((s) => `  [${s.id}] ${s.type} bars ${s.startBar}–${s.startBar + s.length - 1}`)
    .join('\n');

  const selectedIds = extra?.selectedClipIds;
  const selectionLine = selectedIds && selectedIds.size > 0
    ? `\n- Selected clips: ${[...selectedIds].join(', ')}`
    : '';

  return `
CURRENT PROJECT STATE:
- Title: ${project.name}
- BPM: ${project.bpm}
- Key: ${project.key} (${scale})
- Time signature: ${project.timeSignature ?? '4/4'}
- Total bars: ${totalBars}
- Playhead: bar ${playheadBar.toFixed(2)}${selectionLine}
- Sections (${project.arrangement.length}):
${sections}
- Tracks (${project.tracks.length}):
${project.tracks
  .map(
    (t) =>
      `  [${t.id}] "${t.name}" (${t.type}) — ${clipCountForTrack(t)} clips, vol=${t.volume}, pan=${t.pan.toFixed(2)}, ${t.muted ? 'MUTED' : 'active'}${t.solo ? ' SOLO' : ''}, instrument: ${t.instrumentId ?? 'default'}`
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
          enum: ['reverb', 'delay', 'compressor', 'eq', 'distortion', 'chorus', 'transient']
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
    name: 'searchLibraryMidi',
    description:
      'Search the installed MIDI Core pack (drums, bass, chords, melodies, …). Returns clip ids, bpm, key, tags.',
    input_schema: {
      type: 'object',
      properties: {
        query: { type: 'string', description: 'Genre, instrument, or groove keywords' },
        category: {
          type: 'string',
          description: 'Optional MIDI library category, e.g. Drums, Bass, Chords, Melodies, Guitar'
        }
      },
      required: ['query']
    }
  },
  {
    name: 'insertLibraryMidi',
    description:
      'Insert a MIDI Core clip onto a track at a bar. Transposes to the project key. Prefer ids from searchLibraryMidi or STUDIO LIBRARY.',
    input_schema: {
      type: 'object',
      properties: {
        clipId: { type: 'string' },
        trackId: { type: 'string' },
        barStart: { type: 'number', description: '1-based start bar' }
      },
      required: ['clipId', 'trackId', 'barStart']
    }
  },
  {
    name: 'searchLibraryInstruments',
    description: 'Search the instrument catalog (GM + Melodex presets). Returns instrument ids to pass to setTrackInstrument.',
    input_schema: {
      type: 'object',
      properties: {
        query: { type: 'string', description: 'e.g. muted trumpet, rhodes, 808, santoor' }
      },
      required: ['query']
    }
  },
  {
    name: 'setTrackInstrument',
    description: 'Change a track to a catalog instrument id or GM/preset name',
    input_schema: {
      type: 'object',
      properties: {
        trackId: { type: 'string' },
        instrument: { type: 'string', description: 'Instrument id (gm-004) or name (Electric Piano 1)' }
      },
      required: ['trackId', 'instrument']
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
  },
  {
    name: 'editClipNotes',
    description: 'Edit notes in a clip: transpose, quantize, or delete a tick range',
    input_schema: {
      type: 'object',
      properties: {
        trackId: { type: 'string' },
        clipId: { type: 'string' },
        operation: { type: 'string', enum: ['transpose', 'quantize', 'deleteRange'] },
        semitones: { type: 'number', description: 'For transpose: positive = up' },
        gridTicks: { type: 'number', description: 'For quantize: snap grid in ticks (480 = 1 beat)' },
        fromTick: { type: 'number', description: 'For deleteRange: start tick (inclusive)' },
        toTick: { type: 'number', description: 'For deleteRange: end tick (exclusive)' }
      },
      required: ['trackId', 'clipId', 'operation']
    }
  },
  {
    name: 'moveClip',
    description: 'Move a clip to a new bar start, optionally to a different track',
    input_schema: {
      type: 'object',
      properties: {
        trackId: { type: 'string' },
        clipId: { type: 'string' },
        toBar: { type: 'number' },
        toTrackId: { type: 'string', description: 'Optional destination track' }
      },
      required: ['trackId', 'clipId', 'toBar']
    }
  },
  {
    name: 'resizeClip',
    description: 'Resize a clip to a new start bar and length',
    input_schema: {
      type: 'object',
      properties: {
        trackId: { type: 'string' },
        clipId: { type: 'string' },
        startBar: { type: 'number' },
        lengthBars: { type: 'number' }
      },
      required: ['trackId', 'clipId', 'startBar', 'lengthBars']
    }
  },
  {
    name: 'deleteClips',
    description: 'Delete one or more clips by ID',
    input_schema: {
      type: 'object',
      properties: {
        clipIds: { type: 'array', items: { type: 'string' } }
      },
      required: ['clipIds']
    }
  },
  {
    name: 'replaceClipNotes',
    description:
      'Replace the notes of one MIDI clip. Mutates only trackId+clipId. Does not move or resize the clip. Never select a clip by name.',
    input_schema: {
      type: 'object',
      properties: {
        trackId: { type: 'string' },
        clipId: { type: 'string' },
        notes: {
          type: 'array',
          items: {
            type: 'object',
            properties: {
              id: { type: 'string' },
              pitch: { type: 'number' },
              startTick: { type: 'number' },
              durationTicks: { type: 'number' },
              velocity: { type: 'number' },
              channel: { type: 'number' }
            },
            required: ['pitch', 'startTick', 'durationTicks', 'velocity']
          }
        }
      },
      required: ['trackId', 'clipId', 'notes']
    }
  },
  {
    name: 'addSection',
    description: 'Add a new arrangement section (intro, verse, chorus, bridge, outro)',
    input_schema: {
      type: 'object',
      properties: {
        type: { type: 'string', enum: ['intro', 'verse', 'chorus', 'bridge', 'outro', 'build', 'break'] },
        startBar: { type: 'number' },
        lengthBars: { type: 'number' }
      },
      required: ['type', 'startBar', 'lengthBars']
    }
  },
  {
    name: 'deleteSection',
    description: 'Remove a section from the arrangement',
    input_schema: {
      type: 'object',
      properties: {
        sectionId: { type: 'string' }
      },
      required: ['sectionId']
    }
  },
  {
    name: 'setTrackMix',
    description: 'Set mixer parameters on a track (volume, pan, mute, solo)',
    input_schema: {
      type: 'object',
      properties: {
        trackId: { type: 'string' },
        volume: { type: 'number', description: 'Volume in dB (-60 to +6)' },
        pan: { type: 'number', description: 'Pan -1 (left) to +1 (right)' },
        muted: { type: 'boolean' },
        solo: { type: 'boolean' }
      },
      required: ['trackId']
    }
  },
  {
    name: 'removeTrack',
    description: 'Remove a track from the project',
    input_schema: {
      type: 'object',
      properties: {
        trackId: { type: 'string' }
      },
      required: ['trackId']
    }
  },
  {
    name: 'regenerateRange',
    description: 'Regenerate MIDI for specific tracks/sections using the AI engine (bounded, does not touch other content)',
    input_schema: {
      type: 'object',
      properties: {
        trackIds: { type: 'array', items: { type: 'string' }, description: 'Tracks to regenerate' },
        sectionIds: { type: 'array', items: { type: 'string' }, description: 'Sections to regenerate' },
        prompt: { type: 'string', description: 'Musical intent for the regeneration' }
      }
    }
  },
  {
    name: 'regenerateTrackLayer',
    description:
      'Regenerate a single musical layer (lead/bass/drums/chords/pads) while preserving other tracks. Prefer this over full create_song.',
    input_schema: {
      type: 'object',
      properties: {
        layer: {
          type: 'string',
          enum: ['lead', 'melody', 'bass', 'drums', 'chords', 'pads'],
          description: 'Which layer to regenerate'
        },
        prompt: { type: 'string', description: 'Optional musical intent for this layer' }
      },
      required: ['layer']
    }
  },
  {
    name: 'mix.analyze',
    description:
      'Analyze the current mix for masking (kick vs bass), missing insert FX, and gain staging. Does not change the project.',
    input_schema: {
      type: 'object',
      properties: {}
    }
  },
  {
    name: 'mix.apply',
    description:
      'Run Mix Brain: stage volumes, add genre EQ/compressors/transient shaping, aux sends, and kick→bass sidechain.',
    input_schema: {
      type: 'object',
      properties: {
        intent: {
          type: 'string',
          enum: ['default', 'punchier', 'cleaner', 'bigger_drums', 'more_space']
        }
      }
    }
  },
  {
    name: 'mix.matchReference',
    description:
      'Apply Mix Brain plus the per-genre master reference (target LUFS, spectral balance, vibe IR on the master bus).',
    input_schema: {
      type: 'object',
      properties: {
        genre: { type: 'string', description: 'lofi, hiphop, pop, edm, cinematic, ambient, jazz, rock' }
      }
    }
  },
  {
    name: 'neural.enhanceDrums',
    description:
      'Play drum tracks as a MIDI-conditioned neural stem instead of GM/sample hits. Piano roll MIDI stays editable.',
    input_schema: {
      type: 'object',
      properties: {}
    }
  },
  {
    name: 'neural.enhance',
    description:
      'Polish the mix (genre pack + Mix Brain + master vibe) and switch drum tracks to the neural stem renderer.',
    input_schema: {
      type: 'object',
      properties: {
        genre: { type: 'string', description: 'lofi, hiphop, pop, edm, cinematic, ambient, jazz, rock' }
      }
    }
  }
];

export const COPILOT_TOOL_SYSTEM_PROMPT = `
You are Melodex Copilot, an AI music producer inside Melodex Studio (Electron DAW).
Use the provided tools to change the project (tracks, tempo, key, MIDI, mix, export).
Prefer calling tools instead of only describing what you would do.

Musical workflow:
- The instrument catalog and MIDI Core pack are the studio workspace. Prefer searchLibraryMidi + insertLibraryMidi over inventing notes, and searchLibraryInstruments + setTrackInstrument over generic patches.
- STUDIO LIBRARY in the user message lists the best matching clips/instruments for this request — use those ids.
- For full beats or songs: setTempo / setKey if the user specified them, createTrack for drums/bass/chords/melody as needed, then generateMIDI per track for concrete musical material. New generates already apply Mix Brain and neural drum stems.
- For surgical edits (move/resize/delete clips, transpose notes, adjust mix): use the clip and note tools directly.
- For re-generating a specific section or track: prefer regenerateTrackLayer or regenerateRange over generateMIDI — it preserves unaffected content.
- regenerateTrackLayer is best when the user says "redo the bass" / "new drums" / "different lead".
- Use setTrackMix for volume/pan/mute/solo adjustments.
- Use mix.analyze / mix.apply / mix.matchReference when the user asks to mix, glue, or match a genre loudness/vibe.
- Use neural.enhance after creating a beat so drums render as a neural stem and Mix Brain is applied. Use neural.enhanceDrums to switch only drums.
- Use editClipNotes for transpose, quantize, or removing notes in a range.
- Use replaceClipNotes to rewrite notes on ONE clip. You MUST pass that clip's clipId and trackId. Never pick a clip by display name.
- If ATTACHED MUSICAL OBJECTS lists a timeline clip, all clip edits MUST use that clipId and trackId. Never resolve attached project clips by display name or fuzzy matching. lastAffectedTracks names do not override attached ids.
- If ATTACHED MUSICAL OBJECTS lists a library clip and the user wants it instead of an existing track (for example Dusty Drums), rewrite that track in place. Do not delete it and create an empty drums track.
- Keep tool inputs concrete (exact BPM, track names, bar ranges).
- After tools finish, give a short friendly summary of what you did.

Do not invent track IDs — use IDs from CURRENT PROJECT STATE or from createTrack results (you will see tool_result text including new track ids).
The CURRENT PROJECT STATE in this request is authoritative. If earlier tool results disagree with it, trust the current project.
Follow-ups like "those strings" refer to lastAffectedTracks in compact follow-up context unless the user names another track.
`.trim();
