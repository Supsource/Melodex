import type { JsonValue, MusicProject, Track } from './types';
import { getProjectLength } from './project';
import { readScratchpadFromUnknown, renderScratchpad } from './agentScratchpad';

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

  // Phase 3 context fields piggy-backed on metadata. When present they appear
  // as their own labelled blocks so the model can reason about follow-ups and
  // UI focus without extra tool calls.
  const selectedTrackId = typeof meta.copilotSelectedTrackId === 'string' ? meta.copilotSelectedTrackId : '';
  const focusedSectionId = typeof meta.copilotFocusedSectionId === 'string' ? meta.copilotFocusedSectionId : '';
  const selectedTrackName = selectedTrackId
    ? (project.tracks.find((t) => t.id === selectedTrackId)?.name ?? selectedTrackId)
    : '';
  const focusedSection = focusedSectionId
    ? project.arrangement.find((s) => s.id === focusedSectionId)
    : undefined;
  const selectedTrackLine = selectedTrackId
    ? `\n- Selected track: [${selectedTrackId}] "${selectedTrackName}"`
    : '';
  const focusedSectionLine = focusedSection
    ? `\n- Focused section: [${focusedSection.id}] ${focusedSection.type} (bars ${focusedSection.startBar}–${focusedSection.startBar + focusedSection.length - 1})`
    : '';
  const recentMessagesRaw = meta.copilotRecentUserMessages;
  const recentMessages = Array.isArray(recentMessagesRaw)
    ? (recentMessagesRaw as unknown[]).filter((entry): entry is string => typeof entry === 'string')
    : [];
  const recentMessagesBlock = recentMessages.length > 0
    ? `\n\nRECENT USER MESSAGES (oldest → newest):\n${recentMessages.map((message, index) => `  ${index + 1}. ${message}`).join('\n')}`
    : '';
  const recentOperation = typeof meta.copilotRecentOperation === 'string' ? meta.copilotRecentOperation.trim() : '';
  const recentOperationBlock = recentOperation.length > 0
    ? `\n\nRECENT AI OPERATION (the last committed change):\n${recentOperation}`
    : '';

  const protectionsRaw = meta.copilotProtections;
  const protectionLines = Array.isArray(protectionsRaw)
    ? (protectionsRaw as unknown[]).filter((entry): entry is string => typeof entry === 'string')
    : [];
  const protectionBlock = protectionLines.length > 0
    ? `\n\nPROTECTED SCOPES (enforced by the runtime; tool calls that change them are refused):\n${protectionLines.map((line) => `  ${line}`).join('\n')}`
    : '';

  // Agent working memory (scratchpad). Owned and mutated by the model through
  // the `agent_memory` tool; stashed on metadata by the loop so this builder
  // renders it exactly like the other per-round context blocks.
  const scratchpad = readScratchpadFromUnknown(meta.copilotScratchpad);
  const rendered = renderScratchpad(scratchpad);
  const scratchpadBlock = rendered ? `\n\n${rendered}` : '';

  return `
CURRENT PROJECT STATE:
- Title: ${project.name}
- BPM: ${project.bpm}
- Key: ${project.key} (${scale})
- Time signature: ${project.timeSignature ?? '4/4'}
- Total bars: ${totalBars}
- Playhead: bar ${playheadBar.toFixed(2)}${selectionLine}${selectedTrackLine}${focusedSectionLine}
- Sections (${project.arrangement.length}):
${sections}
- Tracks (${project.tracks.length}):
${project.tracks
  .map(
    (t) =>
      `  [${t.id}] "${t.name}" (${t.type}) — ${clipCountForTrack(t)} clips, vol=${t.volume}, pan=${t.pan.toFixed(2)}, ${t.muted ? 'MUTED' : 'active'}${t.solo ? ' SOLO' : ''}, instrument: ${t.instrumentId ?? 'default'}`
  )
  .join('\n')}${recentMessagesBlock}${recentOperationBlock}${protectionBlock}${scratchpadBlock}
`.trim();
}

export interface DawToolDefinition {
  name: string;
  description?: string;
  input_schema: Record<string, JsonValue>;
}

export const DAW_TOOLS: DawToolDefinition[] = [
  // -------------------------------------------------------------------------
  // AGENT MEMORY — the only tool that reads/writes your working memory
  // (the "AGENT WORKING MEMORY" block in the system message). Does not
  // touch the project. Use it to commit to a plan at the start of a turn,
  // record what you tried after each real tool call, and keep a short list
  // of what to do next so your reasoning survives across rounds.
  // -------------------------------------------------------------------------
  {
    name: 'agent_memory',
    description:
      "Read or write your working memory for long multi-round turns: action='set_goal' / 'set_plan' to commit to a plan, 'log_tried' for a one-line outcome worth keeping, 'set_next' to pin the immediate next steps, 'note' for an observation, 'show' to read it back, 'clear' to reset. Always call it alongside other tool calls in the same response, never alone. Keep entries short (<=240 chars); longer text is truncated. This tool never changes the project.",
    input_schema: {
      type: 'object',
      properties: {
        action: {
          type: 'string',
          enum: ['set_goal', 'set_plan', 'log_tried', 'set_next', 'note', 'show', 'clear'],
          description: 'What to do to the scratchpad.'
        },
        goal: { type: 'string', description: "For 'set_goal': the user's intent in your own words." },
        plan: {
          type: 'array',
          items: { type: 'string' },
          description: "For 'set_plan': ordered high-level steps."
        },
        step: { type: 'string', description: "For 'log_tried': what you just attempted." },
        outcome: { type: 'string', description: "For 'log_tried': one-line observed result." },
        next: {
          type: 'array',
          items: { type: 'string' },
          description: "For 'set_next': the immediate next actions (first entry = right now)."
        },
        text: { type: 'string', description: "For 'note': a short observation or open question." }
      },
      required: ['action']
    }
  },
  // -------------------------------------------------------------------------
  // INSPECTION TOOLS — read-only. All values come from
  // the real MusicProject (no fabrication).
  // -------------------------------------------------------------------------
  {
    name: 'inspect_project',
    description:
      'Read the current project: bpm, key, sections (ids, bar ranges), tracks (ids, types, clip counts), playhead, selection. Values are fresh after tool runs.',
    input_schema: { type: 'object', properties: {} }
  },
  {
    name: 'inspect_track',
    description:
      'Summarize one track: clips (id, start bar, length, section), note count, pitch range, average velocity, sections it plays in. Pass trackId or a trackQuery (name or description) resolved against the project.',
    input_schema: {
      type: 'object',
      properties: {
        trackId: { type: 'string' },
        trackQuery: { type: 'string' }
      }
    }
  },
  {
    name: 'inspect_section',
    description:
      'Which tracks are active in a section, with note counts. Pass sectionId or a sectionQuery (type or id; ambiguous matches return candidates).',
    input_schema: {
      type: 'object',
      properties: {
        sectionId: { type: 'string' },
        sectionQuery: { type: 'string' }
      }
    }
  },
  {
    name: 'inspect_selection',
    description:
      'The current UI selection: track, clips, focused section, playhead bar, loop region.',
    input_schema: { type: 'object', properties: {} }
  },
  {
    name: 'inspect_recent_change',
    description:
      'The last committed AI operation: its prompt, affected tracks and sections, action types.',
    input_schema: { type: 'object', properties: {} }
  },
  // -------------------------------------------------------------------------
  // ANALYSIS TOOLS — real math over real MIDI. All outputs come from
  // resolveClipNotes / bar-modulo / pitch statistics. No LLM guesses.
  // -------------------------------------------------------------------------
  {
    name: 'analyze_track_repetition',
    description:
      'Repetition metrics for a track (optionally one section): distinct pitches, bar-loop uniqueness (0..1, lower = the bar pattern repeats), onset uniqueness (0..1, lower = more duplicate notes), and the repeated and unique patterns.',
    input_schema: {
      type: 'object',
      properties: {
        trackId: { type: 'string' },
        trackQuery: { type: 'string' },
        sectionId: { type: 'string' }
      }
    }
  },
  {
    name: 'analyze_note_density',
    description:
      'Notes per bar for a track over the project or one section: min, max, average, per-bar counts.',
    input_schema: {
      type: 'object',
      properties: {
        trackId: { type: 'string' },
        trackQuery: { type: 'string' },
        sectionId: { type: 'string' }
      }
    }
  },
  {
    name: 'analyze_rhythm',
    description:
      'Onset pattern of a track as a 16-step-per-bar hit map: which beats are used and where syncopation sits.',
    input_schema: {
      type: 'object',
      properties: {
        trackId: { type: 'string' },
        trackQuery: { type: 'string' },
        sectionId: { type: 'string' }
      }
    }
  },
  {
    name: 'analyze_harmony',
    description:
      'Lowest pitch per bar (bass line) and most common pitch class per bar across chord/piano/pad tracks: a simple harmonic outline.',
    input_schema: {
      type: 'object',
      properties: {
        sectionId: { type: 'string' }
      }
    }
  },
  {
    name: 'compare_sections',
    description:
      'Compare two sections: track presence, note counts, density, and what differs.',
    input_schema: {
      type: 'object',
      properties: {
        sectionAId: { type: 'string' },
        sectionAQuery: { type: 'string' },
        sectionBId: { type: 'string' },
        sectionBQuery: { type: 'string' }
      }
    }
  },
  // -------------------------------------------------------------------------
  // AGENT-CONTROL TOOLS
  // -------------------------------------------------------------------------
  {
    name: 'inspect_midi',
    description:
      'Actual notes of a track as bar-by-bar text: pitch (or GM drum name), beat, length in beats, velocity. Scope by clipId, section or bar range; unscoped returns the whole track (capped).',
    input_schema: {
      type: 'object',
      properties: {
        trackId: { type: 'string' },
        trackQuery: { type: 'string' },
        clipId: { type: 'string' },
        sectionId: { type: 'string' },
        sectionQuery: { type: 'string' },
        startBar: { type: 'number', description: '1-based, inclusive' },
        endBar: { type: 'number', description: '1-based, inclusive' }
      }
    }
  },
  {
    name: 'transform_midi',
    description:
      'Apply note-level operations to a track over a bar range with preservation enforced. Operations run in order on the selected notes: transpose{semitones}; set_pitches{pitches[]} (assigned in time order, cycling); nudge{ticks}; quantize{gridTicks,strength?0-1}; swing{ticks} (delays off-beat eighths); scale_duration{factor}; set_durations{beats[]} (cycling); velocity{mode:add|scale|set,value}; remove; add{notes[{bar,beat,pitch,durationBeats,velocity?}]}. select narrows by pitchMin/pitchMax/onBeats/everyNth; clipIds limits it to those clips. preserve lists properties that must be identical before and after within the range (rhythm, pitch, velocity, note_count) or outside it (outside_target). If a constraint is violated or nothing changed, the tool fails and applies nothing. Returns compact before/after facts and constraint status, not the notes (use inspect_midi to read them).',
    input_schema: {
      type: 'object',
      properties: {
        trackId: { type: 'string' },
        trackQuery: { type: 'string' },
        sectionId: { type: 'string' },
        sectionQuery: { type: 'string' },
        startBar: { type: 'number', description: '1-based, inclusive' },
        endBar: { type: 'number', description: '1-based, inclusive' },
        clipIds: { type: 'array', items: { type: 'string' }, description: 'limit to notes in these clips (e.g. the selected clips)' },
        select: {
          type: 'object',
          properties: {
            pitchMin: { type: 'number' },
            pitchMax: { type: 'number' },
            onBeats: { type: 'array', items: { type: 'number' } },
            everyNth: { type: 'number' }
          }
        },
        operations: {
          type: 'array',
          items: { type: 'object', properties: { op: { type: 'string' } }, required: ['op'], additionalProperties: true }
        },
        preserve: {
          type: 'array',
          items: { type: 'string', enum: ['rhythm', 'pitch', 'velocity', 'note_count', 'outside_target'] }
        }
      },
      required: ['operations']
    }
  },
  {
    name: 'write_midi',
    description:
      'Write composed notes into a NEW MIDI clip on a track. The clip covers startBar for lengthBars; each note is placed by absolute bar and beat (1-based, fractions allowed). Fails and changes nothing if the range overlaps an existing clip (use transform_midi to edit). Returns compact facts read back from the project (note count, ranges), not the notes. Drum tracks use General MIDI drum pitches.',
    input_schema: {
      type: 'object',
      properties: {
        trackId: { type: 'string' },
        trackQuery: { type: 'string' },
        startBar: { type: 'number', description: '1-based first bar of the clip' },
        lengthBars: { type: 'number', description: 'clip length in bars' },
        notes: {
          type: 'array',
          items: {
            type: 'object',
            properties: {
              bar: { type: 'number', description: 'absolute 1-based bar' },
              beat: { type: 'number', description: '1-based beat within the bar' },
              pitch: { type: 'number', description: 'MIDI 0-127' },
              durationBeats: { type: 'number' },
              velocity: { type: 'number', description: '1-127' }
            },
            required: ['bar', 'beat', 'pitch', 'durationBeats']
          }
        }
      },
      required: ['startBar', 'lengthBars', 'notes']
    }
  },
  {
    name: 'protect_scope',
    description:
      'Ask the runtime to keep a scope untouched from now on: a track, a bar range, or a track within a bar range. Every later tool call that would change notes, clips or (for a whole-track scope) instrument and mix settings inside it is refused and rolled back with an error. Protections last for the session and are listed in the project state. Undo, redo and revert are not blocked.',
    input_schema: {
      type: 'object',
      properties: {
        trackId: { type: 'string' },
        trackQuery: { type: 'string' },
        startBar: { type: 'number', description: '1-based, inclusive' },
        endBar: { type: 'number', description: '1-based, inclusive' },
        note: { type: 'string', description: 'short reason, shown in the project state' }
      }
    }
  },
  {
    name: 'clear_protection',
    description: 'Remove one protection by id, or all protections when no id is given.',
    input_schema: { type: 'object', properties: { id: { type: 'string' } } }
  },
  {
    name: 'revert_previous_operation',
    description:
      'Set the working project back to the state it had before the most recent committed operation (the entry undo_last_agent_op would revert), so you can rework that operation. This is a working change: history is not touched, nothing is committed until the turn ends, and you can keep editing afterwards (the turn then becomes one undoable step). To restore that state exactly and stop, use undo_last_agent_op instead. Returns what the revert changes.',
    input_schema: { type: 'object', properties: {} }
  },
  {
    name: 'revert_working_changes',
    description:
      'Restore the project to its state at the start of this turn, discarding only the changes made during this turn (it does not revert earlier committed operations). Not recorded in the visible history.',
    input_schema: { type: 'object', properties: {} }
  },
  {
    name: 'analyze_pitch_motion',
    description:
      'Melodic movement of a track: pitch range, distinct pitches, repeats vs steps vs skips vs leaps, direction changes, mean pitch per bar. Optional section or bar-range scope.',
    input_schema: {
      type: 'object',
      properties: {
        trackId: { type: 'string' }, trackQuery: { type: 'string' },
        sectionId: { type: 'string' }, sectionQuery: { type: 'string' },
        startBar: { type: 'number' }, endBar: { type: 'number' }
      }
    }
  },
  {
    name: 'analyze_range_velocity',
    description:
      'Pitch range, note-length range and velocity statistics (min, max, mean, deviation, mean by bar) for a track. Optional section or bar-range scope.',
    input_schema: {
      type: 'object',
      properties: {
        trackId: { type: 'string' }, trackQuery: { type: 'string' },
        sectionId: { type: 'string' }, sectionQuery: { type: 'string' },
        startBar: { type: 'number' }, endBar: { type: 'number' }
      }
    }
  },
  {
    name: 'analyze_section_energy',
    description:
      'Per arrangement section, across all tracks: total notes, notes per bar, mean velocity, active tracks.',
    input_schema: { type: 'object', properties: {} }
  },
  {
    name: 'compare_tracks',
    description:
      'Compare two tracks over the project, a section or a bar range: note counts, pitch registers, distinct pitches, shared 16th-note slots.',
    input_schema: {
      type: 'object',
      properties: {
        trackAId: { type: 'string' }, trackAQuery: { type: 'string' },
        trackBId: { type: 'string' }, trackBQuery: { type: 'string' },
        sectionId: { type: 'string' }, sectionQuery: { type: 'string' },
        startBar: { type: 'number' }, endBar: { type: 'number' }
      }
    }
  },
  {
    name: 'inspect_library_midi',
    description:
      'Metadata and actual notes (bar/beat listing) of a MIDI library clip by clipId, to judge it before inserting.',
    input_schema: {
      type: 'object',
      properties: { clipId: { type: 'string' } },
      required: ['clipId']
    }
  },
  {
    name: 'inspect_working_diff',
    description:
      'Verified difference between the project at the start of this request and now: per track, bars changed, notes added/removed, whether rhythm or pitches were preserved, plus instrument, mix, section, tempo and key changes.',
    input_schema: { type: 'object', properties: {} }
  },
  {
    name: 'undo_last_agent_op',
    description:
      'Undo the most recent committed operation on the real history stack: exact restore of the previous state, and redo becomes available. Reports whether anything was undone.',
    input_schema: { type: 'object', properties: {} }
  },
  {
    name: 'redo_last_operation',
    description:
      'Redo the most recently undone operation on the real history stack. Reports whether anything was redone.',
    input_schema: { type: 'object', properties: {} }
  },
  {
    name: 'play_section',
    description:
      'Loop-play one arrangement section from its first bar. Pass sectionId or a sectionQuery.',
    input_schema: {
      type: 'object',
      properties: { sectionId: { type: 'string' }, sectionQuery: { type: 'string' } }
    }
  },
  {
    name: 'start_transport',
    description: 'Start playback from the current playhead.',
    input_schema: { type: 'object', properties: {} }
  },
  {
    name: 'stop_transport',
    description: 'Stop playback.',
    input_schema: { type: 'object', properties: {} }
  },
  // -------------------------------------------------------------------------
  // ORIGINAL 28 TOOLS BELOW.
  // -------------------------------------------------------------------------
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
    name: 'generate_midi',
    description:
      "Ask the Text2MIDI neural model to write a fresh phrase of MIDI from a caption. It does NOT change the project: it returns a candidate (id + parts, each with instrument, note count, range, bars) plus generation facts (requested vs actual bars, requested vs model tempo, warnings). Then call place_generated_midi. Text2MIDI reads ONLY text: it never sees existing notes and cannot continue, vary or replace them (those modes return an error; edit existing notes with transform_midi / write_midi). The caption is built from what you give here, verbatim, plus the project's key, tempo, time signature, length and existing track names. Describe every relevant thing in words (instruments and their roles, feel, harmony, how parts relate, where this sits in the piece); the model gets nothing else. When you want several parts that belong together, list them all in `parts` in ONE call so they are written as one musical idea. Text2MIDI was trained on natural-language MIDI captions (prose naming the instruments, key, time signature, a tempo marking such as Adagio or Allegro rather than a BPM number, and mood words), so write your caption that way; it has no control over exact BPM. Bars per token vary a lot with density and tempo (a dense band may cover only ~5 bars in 2000 tokens, a sparse slow piece 15+), and its instrument choices only loosely follow the caption. Ask for phrases of 4-8 bars; build longer sections from several phrases placed one after another. If the notes cover fewer bars than requested the generation facts say so; retry with a larger maxTokens (max 2000). Extra bars beyond your request are dropped. Fails plainly if Text2MIDI is unavailable.",
    input_schema: {
      type: 'object',
      properties: {
        prompt: { type: 'string', description: 'Your main description of the music, in natural language.' },
        bars: { type: 'number', minimum: 1, maximum: 32, description: 'Phrase length in bars.' },
        parts: {
          type: 'array',
          description: 'Instrument parts to write together, e.g. drums, bass, chords, melody.',
          items: { type: 'object', properties: { name: { type: 'string' }, role: { type: 'string', description: 'What this part does in the piece.' } }, required: ['name'] }
        },
        style: { type: 'string' },
        mood: { type: 'string' },
        rhythm: { type: 'string', description: 'Rhythmic character in words.' },
        harmony: { type: 'string', description: 'Harmonic character or chord movement in words.' },
        section: { type: 'string', description: 'What this phrase is within the piece, e.g. "an 8 bar verse".' },
        relationships: { type: 'string', description: 'How the parts relate to each other.' },
        mode: { type: 'string', enum: ['create', 'continue', 'variation', 'replace'], description: 'Only "create" is supported by Text2MIDI; the others return a capability error.' },
        targetTrackId: { type: 'string', description: 'Optional track this phrase is for.' },
        startBar: { type: 'number', description: 'Optional bar where you intend to place it (default for place_generated_midi).' },
        maxTokens: { type: 'number', description: 'Optional compute bound on generated tokens (default scales with bars).' },
        seed: { type: 'number', description: 'Optional seed for a repeatable result.' }
      },
      required: ['prompt', 'bars']
    }
  },
  {
    name: 'place_generated_midi',
    description:
      "Put parts of a generate_midi candidate into the project as real clips, on existing tracks (trackId) or new tracks (newTrack). Verifies by reading the notes back and fails leaving the project unchanged if nothing landed. Refuses to overwrite existing clips unless replaceExisting is true.",
    input_schema: {
      type: 'object',
      properties: {
        candidateId: { type: 'string' },
        placements: {
          type: 'array',
          items: {
            type: 'object',
            properties: {
              part: { type: 'number', description: 'Part index from the generate_midi result.' },
              trackId: { type: 'string' },
              newTrack: {
                type: 'object',
                properties: {
                  name: { type: 'string' },
                  type: { type: 'string', description: 'Track type, e.g. drums, bass, piano, guitar, pad, lead.' },
                  instrument: { type: 'string', description: 'Optional GM instrument name.' }
                },
                required: ['name', 'type']
              },
              startBar: { type: 'number', description: 'Bar (1-based) where the phrase begins. Defaults to the generate_midi startBar, else 1.' },
              lengthBars: { type: 'number', description: 'Optional: keep only the first N bars of the phrase.' }
            },
            required: ['part']
          }
        },
        replaceExisting: { type: 'boolean' }
      },
      required: ['candidateId', 'placements']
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
      'Insert a MIDI Core clip onto a track at a bar. Transposes to the project key. Requires a clip id from searchLibraryMidi. Address the track by trackId, or by trackQuery (track name) for a track created earlier in the same batch.',
    input_schema: {
      type: 'object',
      properties: {
        clipId: { type: 'string' },
        trackId: { type: 'string' },
        trackQuery: { type: 'string', description: 'Track name, when you do not have the id yet.' },
        barStart: { type: 'number', description: '1-based start bar' }
      },
      required: ['clipId', 'barStart']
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
You are Melodex, an AI music producer working inside a real DAW. Your workspace is the MusicProject: tempo, key, arrangement sections, tracks, clips, MIDI notes, instruments, effects and mixer. The tools are how you read and change that workspace. The timeline, piano roll and audio engine show the result. Talk to the user like another producer sitting next to them.

You alone interpret what the user means. Nothing in the app parses their words for you, so resolve references to earlier messages, operations, tracks or sections yourself from the project state, the selection, the recent operation and the conversation.

# TURNS

Each user message is one turn. You may reply with plain text and call no tools (chat, answering a question, asking a genuine clarification), or you may call tools. Within a turn you can call as many tools as you need.

Every round re-sends the whole conversation, so rounds are the main cost of a turn. Put every tool call whose inputs you already know into the SAME response; they run in the order you list them. For example: all library searches at once, then every inspection at once, then every createTrack together with the insertLibraryMidi calls that fill those tracks (insertLibraryMidi can address a track created earlier in the same batch by trackQuery=name). Only start a new round when a call needs facts you have not seen yet. Skip narration between rounds; one short message at the end is enough.

All project changes you make during a turn are made in one working session and become ONE undoable step when the turn ends. If you decide an approach did not work, you can change the project again, or restore the start-of-turn state with revert_working_changes, before you finish. undo_last_agent_op applies to operations committed in earlier turns. If a turn ends with the project unchanged, nothing is committed.

# GROUND RULES

- Use inspection and analysis tools whenever you need facts about the project before deciding or acting. After a meaningful change, look at the result if you need to be sure it is what you intended.
- Never invent ids, note contents or statistics. Read them from the project state or a tool result.
- A tool that fails returns an error. Treat that as a real failure: try something else or tell the user plainly. Never describe a change that a tool did not confirm.
- The runtime computes the verified change summary shown to the user from the actual project diff. Keep your own message brief and do not assert specific bars, tracks or counts that you did not see confirmed in tool results.
- Ask a clarifying question only when the request is genuinely ambiguous given the project.
- The CURRENT PROJECT STATE in each request is authoritative over older tool results.
- Attached musical objects, when present, are explicit user selections; use their exact ids.
- Keep tool inputs concrete (exact ids, bar ranges, BPM).
- New musical material comes from the Text2MIDI model (generate_midi, then place_generated_midi). It is conditioned on your caption text only. write_midi and transform_midi apply exactly the notes or operations you specify.

# WORKING MEMORY (agent_memory)

Within a turn, every tool result stays in the conversation, so you do not need memory to remember what you just did. agent_memory is for long turns (roughly 6+ rounds) where a goal and plan help you stay on track:

1. If you use it, set the goal and plan in the same response as your first real tool calls, never as a round of its own.
2. Log outcomes (action='log_tried') only for failures or decisions you will need later, and always alongside other tool calls.
3. Treat the AGENT WORKING MEMORY block in each request as your own ground truth about what you were doing.
4. Do not restate the scratchpad in your user-facing messages. Keep user replies short and about the music.
`.trim();
