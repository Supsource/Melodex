import type { AddTrackRequest, ArrangementSection, Clip, CopilotApiMessage, JsonValue, MusicProject, Track, TrackEffectsConfig, TrackMidiData, TrackType } from '@common/types';
import type { MusicStyle } from '@common/types';
import { applyTrackInstrumentSelection, defaultInstrumentForTrackType, instrumentIdFromName, isAudioInstrumentId } from '@common/audio';
import { getDesktopApi, hasElectronBridge } from '@/lib/ipc';
import { generateSongStructure } from '../../services/midiGenerator';
import {
  moveOneClipInProject,
  resizeClipInProject,
  deleteClipsInProject,
  transposeClipNotesInProject,
  quantizeClipNotesInProject,
  deleteNoteRangeInProject,
  addSectionToProject,
  deleteSectionFromProject,
  setTrackMixerInProject,
  removeTrackFromProject,
  setTrackEffectsInProject
} from '../../services/projectMutation';
import { replaceClipNotesInProject } from '../../common/replaceClipNotes';
import { applyMixToProject, analyzeProjectMix, formatMixAnalysis } from '../../services/mixBrain/applier';
import { polishGeneratedProject } from '../../services/mixBrain/polish';
import { applyNeuralDrumRenderer } from '../../services/neuralRender/drumStem';
import { getMasterReference } from '../audio/masterReferences';
import { insertLibraryMidiClip } from '@common/libraryMidiInsert';
import { searchLibraryCatalog } from '../../audio/instruments/instrumentBrowser';

export interface DawToolContext {
  getProject: () => MusicProject | null;
  updateProject: (
    updater: (p: MusicProject) => MusicProject,
    options?: { historyLabel?: string; statusLine?: string; skipHistory?: boolean }
  ) => Promise<boolean>;
  addTrack: (request?: TrackType | AddTrackRequest) => Promise<void>;
  exportStems: (format: 'wav' | 'mp3' | 'flac') => Promise<string>;
  getSelectedClipIds: () => ReadonlySet<string>;
}

function mapCreateTrackType(t: string): TrackType {
  if (t === 'drum') return 'drums';
  if (t === 'audio') return 'audio';
  return 'piano';
}

function styleFromProject(project: MusicProject): MusicStyle {
  const s = project.metadata?.style;
  if (
    s === 'lofi' ||
    s === 'hiphop' ||
    s === 'cinematic' ||
    s === 'bollywood' ||
    s === 'edm' ||
    s === 'jazz' ||
    s === 'rock' ||
    s === 'ambient' ||
    s === 'world'
  ) {
    return s;
  }
  return 'lofi';
}

function moodFromProject(project: MusicProject): 'chill' | 'focused' | 'emotional' | 'energetic' {
  const m = project.metadata?.mood;
  if (m === 'focused' || m === 'emotional' || m === 'energetic' || m === 'chill') {
    return m;
  }
  return 'chill';
}

function primaryClips(track: Track): Clip[] {
  const midi = track.midiData?.clips ?? [];
  if (midi.length > 0) return midi;
  return track.clips ?? [];
}

function clipsOverlappingRange(track: Track, startBar: number, endBar: number): Clip[] {
  const lo = Math.min(startBar, endBar);
  const hi = Math.max(startBar, endBar);
  return primaryClips(track).filter((c) => {
    const cs = c.startBar ?? c.barStart ?? 1;
    const len = c.lengthBars ?? c.barLength ?? c.length ?? 1;
    const ce = cs + Math.max(1, len) - 1;
    return !(ce < lo || cs > hi);
  });
}

async function execDuplicateSection(
  input: { startBar: number; endBar: number; toBar: number },
  ctx: DawToolContext
): Promise<string> {
  const project = ctx.getProject();
  if (!project) return 'No project loaded.';
  const span = input.endBar - input.startBar + 1;
  if (span <= 0) return 'Invalid bar range.';
  const delta = input.toBar - input.startBar;

  await ctx.updateProject(
    (p) => ({
      ...p,
      tracks: p.tracks.map((track) => {
        const hits = clipsOverlappingRange(track, input.startBar, input.endBar);
        if (hits.length === 0) return track;
        const copies: Clip[] = hits.map((clip) => {
          const cs = clip.startBar ?? clip.barStart ?? 1;
          const len = clip.lengthBars ?? clip.barLength ?? clip.length ?? 1;
          const shiftedStart = cs + delta;
          return {
            ...clip,
            id: crypto.randomUUID(),
            startBar: shiftedStart,
            barStart: shiftedStart,
            lengthBars: len,
            barLength: len,
            length: len,
            updatedAt: new Date().toISOString()
          };
        });
        const merged = [...primaryClips(track), ...copies].sort((a, b) => (a.startBar ?? 0) - (b.startBar ?? 0));
        return {
          ...track,
          clips: merged,
          midiData: { ...(track.midiData ?? { clips: [] }), clips: merged }
        };
      }),
      updatedAt: new Date().toISOString()
    }),
    { historyLabel: 'Duplicate section', statusLine: 'Duplicated section.' }
  );

  return `Duplicated bars ${input.startBar}–${input.endBar} to start at bar ${input.toBar}.`;
}

async function execApplyEffect(
  input: { trackId: string; effect: string; params?: Record<string, unknown> },
  ctx: DawToolContext
): Promise<string> {
  const effect = input.effect;
  const amt =
    typeof input.params?.amount === 'number'
      ? input.params.amount
      : typeof input.params?.wet === 'number'
        ? input.params.wet
        : 0.35;
  const clamped = Math.min(1, Math.max(0, amt));

  await ctx.updateProject(
    (p) => setTrackEffectsInProject(p, input.trackId, {
      ...(effect === 'reverb' ? { reverb: clamped } : {}),
      ...(effect === 'compressor' ? { compression: clamped } : {}),
      ...(effect === 'eq' ? { eq: true } : {}),
    }),
    { historyLabel: `Effect ${effect}`, statusLine: `Applied ${effect}.` }
  );
  return `Applied ${effect} (${(clamped * 100).toFixed(0)}%) on track.`;
}

async function execGenerateMIDI(
  input: { trackId: string; startBar: number; lengthBars: number; prompt: string },
  ctx: DawToolContext
): Promise<string> {
  const project = ctx.getProject();
  if (!project) return 'No project loaded.';
  const track = project.tracks.find((t) => t.id === input.trackId);
  if (!track) return `Unknown trackId ${input.trackId}`;

  await ctx.updateProject(
    (p) => ({
      ...p,
      tracks: p.tracks.map((tr) => {
        if (tr.id !== input.trackId) return tr;
        const base = tr.midiData ?? { clips: [] };
        const nextMidi: TrackMidiData = { ...base };
        if (tr.type === 'lead' || tr.type === 'pluck' || tr.type === 'synth_lead') {
          nextMidi.melodyIdea = `${input.prompt} (bars ${input.startBar}-${input.startBar + input.lengthBars})`;
        }
        if (tr.type === 'piano' || tr.type === 'guitar' || tr.type === 'electric_guitar') {
          nextMidi.chordStyle = input.prompt;
        }
        if (tr.type === 'bass' || tr.type === 'sub_bass') {
          nextMidi.bassStyle = input.prompt;
        }
        if (tr.type === 'drums') {
          nextMidi.drumPattern = { description: input.prompt } as JsonValue;
        }
        return { ...tr, midiData: nextMidi };
      }),
      updatedAt: new Date().toISOString()
    }),
    { historyLabel: 'AI MIDI prompt', skipHistory: true, statusLine: 'Generating MIDI…' }
  );

  const fresh = ctx.getProject();
  if (!fresh) return 'Lost project state.';
  const styled = generateSongStructure(fresh, styleFromProject(fresh), moodFromProject(fresh), {
    targetTrackIds: [input.trackId],
    userPrompt: `${input.prompt} | bars ${input.startBar}-${input.startBar + input.lengthBars}`
  });

  await ctx.updateProject(() => styled, {
    historyLabel: `Generate MIDI: ${track.name}`,
    statusLine: `Generated MIDI for ${track.name}.`
  });

  return `Generated MIDI on "${track.name}" for bars ${input.startBar}–${input.startBar + input.lengthBars}.`;
}

async function execWebSearch(query: string): Promise<string> {
  const q = query.trim();
  if (!q) {
    return 'No search query provided.';
  }
  const api = getDesktopApi();
  const { results, error } = await api.webSearch(q);
  if (!results?.length) {
    return error && error.trim() ? `No results found. (${error})` : 'No results found.';
  }
  return results
    .map((r, i) => `${i + 1}. ${r.title}\n   ${r.snippet}\n   ${r.url}`)
    .join('\n\n');
}

function execExplainSelection(ctx: DawToolContext): string {
  const project = ctx.getProject();
  if (!project) return 'No project loaded.';
  const ids = ctx.getSelectedClipIds();
  if (!ids || ids.size === 0) {
    return 'No clips are selected. Select a clip in the timeline and ask again.';
  }
  const parts: string[] = [];
  for (const tr of project.tracks) {
    for (const clip of primaryClips(tr)) {
      if (!ids.has(clip.id)) continue;
      const n = clip.notes?.length ?? 0;
      const pitches = (clip.notes ?? []).map((ev) => ev.pitch);
      const lo = pitches.length ? Math.min(...pitches) : null;
      const hi = pitches.length ? Math.max(...pitches) : null;
      parts.push(
        `Clip "${clip.pattern ?? clip.id}" on ${tr.name}: ${n} notes` +
          (lo !== null ? `, MIDI pitch range ${lo}-${hi}.` : '.')
      );
    }
  }
  return parts.length > 0
    ? `Selection summary:\n${parts.join('\n')}`
    : 'Selection IDs did not match visible MIDI clips.';
}

export const GATED_MUSICAL_DAW_TOOLS = new Set([
  'generateMIDI',
  'editClipNotes',
  'replaceClipNotes',
  'regenerateRange',
  'regenerateTrackLayer',
  'createTrack',
  'duplicateSection'
]);

/**
 * Executes one DAW tool and returns text for Claude tool_result.
 */
export async function executeDawTool(
  toolName: string,
  input: Record<string, unknown>,
  ctx: DawToolContext
): Promise<string> {
  if (GATED_MUSICAL_DAW_TOOLS.has(toolName)) {
    return `Musical edits go through the chat Accept/Reject loop. Tool "${toolName}" is gated.`;
  }
  switch (toolName) {
    case 'createTrack': {
      const name = typeof input.name === 'string' ? input.name : 'Track';
      const type = typeof input.type === 'string' ? mapCreateTrackType(input.type) : 'piano';
      const req: AddTrackRequest = { type, name };
      if (typeof input.instrument === 'string' && input.instrument.trim()) {
        const resolved = instrumentIdFromName(input.instrument, type);
        req.instrumentId = resolved ?? defaultInstrumentForTrackType(type);
      }
      const beforeIds = new Set((ctx.getProject()?.tracks ?? []).map((t) => t.id));
      await ctx.addTrack(req);
      const p = ctx.getProject();
      const created = p?.tracks.find((t) => !beforeIds.has(t.id));
      return created
        ? `Created track "${created.name}" id=${created.id} (${created.type}), instrument=${created.instrumentId ?? 'default'}.`
        : `Requested track "${name}" (${type}).`;
    }
    case 'generateMIDI': {
      const trackId = String(input.trackId ?? '');
      const startBar = Number(input.startBar ?? 1);
      const lengthBars = Number(input.lengthBars ?? 4);
      const prompt = String(input.prompt ?? '');
      return execGenerateMIDI({ trackId, startBar, lengthBars, prompt }, ctx);
    }
    case 'setTempo': {
      const bpm = Math.round(Number(input.bpm ?? 120));
      const clamped = Math.min(300, Math.max(20, bpm));
      await ctx.updateProject(
        (p) => ({ ...p, bpm: clamped, updatedAt: new Date().toISOString() }),
        { historyLabel: `Tempo ${clamped}`, statusLine: `BPM set to ${clamped}` }
      );
      return `BPM set to ${clamped}`;
    }
    case 'setKey': {
      const key = String(input.key ?? 'C');
      const scale = String(input.scale ?? 'major');
      const label = `${key} ${scale}`;
      await ctx.updateProject(
        (p) => ({
          ...p,
          key: label,
          metadata: { ...p.metadata, scale },
          updatedAt: new Date().toISOString()
        }),
        { historyLabel: `Key ${label}`, statusLine: `Key set to ${label}` }
      );
      return `Key set to ${label}`;
    }
    case 'duplicateSection':
      return execDuplicateSection(
        {
          startBar: Number(input.startBar),
          endBar: Number(input.endBar),
          toBar: Number(input.toBar)
        },
        ctx
      );
    case 'applyEffect': {
      const trackId = String(input.trackId ?? '');
      const effect = String(input.effect ?? '');
      const payload: { trackId: string; effect: string; params?: Record<string, unknown> } =
        typeof input.params === 'object' && input.params !== null
          ? { trackId, effect, params: input.params as Record<string, unknown> }
          : { trackId, effect };
      return execApplyEffect(payload, ctx);
    }
    case 'muteTrack': {
      const trackId = String(input.trackId ?? '');
      const mute = Boolean(input.mute);
      await ctx.updateProject(
        (p) => ({
          ...p,
          tracks: p.tracks.map((t) => (t.id === trackId ? { ...t, muted: mute } : t)),
          updatedAt: new Date().toISOString()
        }),
        { historyLabel: mute ? 'Mute track' : 'Unmute track', statusLine: mute ? 'Track muted.' : 'Track unmuted.' }
      );
      return `Track ${mute ? 'muted' : 'unmuted'}`;
    }
    case 'exportStems': {
      const format =
        input.format === 'mp3' || input.format === 'flac' || input.format === 'wav' ? input.format : 'wav';
      return ctx.exportStems(format);
    }
    case 'searchWeb':
      return execWebSearch(String(input.query ?? ''));
    case 'searchLibraryMidi': {
      if (!hasElectronBridge()) {
        return 'MIDI library is only available in the desktop app.';
      }
      const query = String(input.query ?? '');
      const category = typeof input.category === 'string' && input.category.trim() ? input.category : null;
      const rows = await getDesktopApi().content.midi.search(query, category);
      if (rows.length === 0) {
        return `No MIDI clips matched "${query}"${category ? ` in ${category}` : ''}.`;
      }
      return rows
        .slice(0, 12)
        .map((clip, index) => {
          const bits = [
            `${index + 1}. ${clip.name}`,
            `id=${clip.id}`,
            clip.category,
            `${clip.bpm}bpm`
          ];
          if (clip.key) bits.push(clip.key);
          if (clip.genre) bits.push(clip.genre);
          if (clip.tags?.length) bits.push(clip.tags.slice(0, 4).join(','));
          return bits.join(' · ');
        })
        .join('\n');
    }
    case 'insertLibraryMidi': {
      if (!hasElectronBridge()) {
        return 'MIDI library is only available in the desktop app.';
      }
      const clipId = String(input.clipId ?? '');
      const trackId = String(input.trackId ?? '');
      const barStart = Math.max(1, Math.round(Number(input.barStart ?? 1)));
      const detail = await getDesktopApi().content.midi.getClip(clipId);
      if (!detail) return `Unknown library clip id ${clipId}. Search with searchLibraryMidi first.`;
      const project = ctx.getProject();
      if (!project) return 'No project loaded.';
      if (!project.tracks.some((track) => track.id === trackId)) {
        return `Unknown trackId ${trackId}.`;
      }
      await ctx.updateProject(
        (p) =>
          insertLibraryMidiClip(p, {
            clip: detail.clip,
            notes: detail.notes,
            trackId,
            barStart
          }),
        { historyLabel: `Insert ${detail.clip.name}`, statusLine: `Inserted ${detail.clip.name}.` }
      );
      const after = ctx.getProject();
      const inserted = after?.tracks
        .find((track) => track.id === trackId)
        ?.midiData?.clips.some((clip) => clip.pattern === detail.clip.id && clip.startBar === barStart);
      return inserted
        ? `Inserted "${detail.clip.name}" (${detail.clip.category}) on track ${trackId} at bar ${barStart}.`
        : `Could not insert "${detail.clip.name}" at bar ${barStart} — that bar may already have a clip.`;
    }
    case 'searchLibraryInstruments': {
      const query = String(input.query ?? '');
      const rows = searchLibraryCatalog(query).slice(0, 12);
      if (rows.length === 0) return `No instruments matched "${query}".`;
      return rows
        .map(
          (entry, index) =>
            `${index + 1}. ${entry.label ?? entry.definition.name} id=${entry.definition.id} (${entry.category})`
        )
        .join('\n');
    }
    case 'setTrackInstrument': {
      const trackId = String(input.trackId ?? '');
      const instrument = String(input.instrument ?? '');
      const project = ctx.getProject();
      if (!project) return 'No project loaded.';
      const track = project.tracks.find((entry) => entry.id === trackId);
      if (!track) return `Unknown trackId ${trackId}.`;
      const resolved = isAudioInstrumentId(instrument)
        ? instrument
        : instrumentIdFromName(instrument, track.type);
      if (!resolved) return `Unknown instrument "${instrument}". Search with searchLibraryInstruments.`;
      await ctx.updateProject(
        (p) => ({
          ...p,
          tracks: p.tracks.map((entry) =>
            entry.id === trackId ? applyTrackInstrumentSelection(entry, resolved) : entry
          ),
          updatedAt: new Date().toISOString()
        }),
        { historyLabel: `Instrument ${resolved}`, statusLine: `Set ${track.name} to ${resolved}.` }
      );
      return `Set "${track.name}" instrument to ${resolved}.`;
    }
    case 'explainSelection':
      return execExplainSelection(ctx);
    case 'editClipNotes': {
      const trackId = String(input.trackId ?? '');
      const clipId = String(input.clipId ?? '');
      const op = String(input.operation ?? '');
      if (op === 'transpose') {
        const semitones = Number(input.semitones ?? 0);
        await ctx.updateProject(
          (p) => transposeClipNotesInProject(p, trackId, clipId, semitones),
          { historyLabel: `Transpose ${semitones > 0 ? '+' : ''}${semitones}`, statusLine: `Transposed notes by ${semitones} semitones.` }
        );
        return `Transposed clip notes by ${semitones} semitones.`;
      }
      if (op === 'quantize') {
        const gridTicks = Number(input.gridTicks ?? 480);
        await ctx.updateProject(
          (p) => quantizeClipNotesInProject(p, trackId, clipId, gridTicks),
          { historyLabel: 'Quantize notes', statusLine: 'Notes quantized.' }
        );
        return `Quantized clip notes to grid (${gridTicks} ticks).`;
      }
      if (op === 'deleteRange') {
        const fromTick = Number(input.fromTick ?? 0);
        const toTick = Number(input.toTick ?? 0);
        await ctx.updateProject(
          (p) => deleteNoteRangeInProject(p, trackId, clipId, fromTick, toTick),
          { historyLabel: 'Delete note range', statusLine: 'Notes removed.' }
        );
        return `Deleted notes in tick range ${fromTick}–${toTick}.`;
      }
      return `Unknown editClipNotes operation: ${op}`;
    }
    case 'moveClip': {
      const trackId = String(input.trackId ?? '');
      const clipId = String(input.clipId ?? '');
      const toBar = Number(input.toBar ?? 1);
      const toTrackId = typeof input.toTrackId === 'string' ? input.toTrackId : undefined;
      await ctx.updateProject(
        (p) => moveOneClipInProject(p, trackId, clipId, toBar, toTrackId),
        { historyLabel: 'Move clip', statusLine: `Clip moved to bar ${toBar}.` }
      );
      return `Moved clip to bar ${toBar}${toTrackId ? ` on track ${toTrackId}` : ''}.`;
    }
    case 'resizeClip': {
      const trackId = String(input.trackId ?? '');
      const clipId = String(input.clipId ?? '');
      const startBar = Number(input.startBar ?? 1);
      const lengthBars = Number(input.lengthBars ?? 4);
      await ctx.updateProject(
        (p) => resizeClipInProject(p, trackId, clipId, startBar, lengthBars),
        { historyLabel: 'Resize clip', statusLine: `Clip resized to ${lengthBars} bars.` }
      );
      return `Resized clip: bar ${startBar}, ${lengthBars} bars.`;
    }
    case 'deleteClips': {
      const clipIds = Array.isArray(input.clipIds) ? input.clipIds.map(String) : [];
      if (clipIds.length === 0) return 'No clip IDs provided.';
      await ctx.updateProject(
        (p) => deleteClipsInProject(p, clipIds),
        { historyLabel: `Delete ${clipIds.length} clips`, statusLine: 'Clips deleted.' }
      );
      return `Deleted ${clipIds.length} clip(s).`;
    }
    case 'replaceClipNotes': {
      const project = ctx.getProject();
      if (!project) return 'No project loaded.';
      const trackId = String(input.trackId ?? '');
      const clipId = String(input.clipId ?? '');
      const applied = replaceClipNotesInProject(project, trackId, clipId, input.notes);
      if (!applied.ok) {
        return applied.error;
      }
      await ctx.updateProject(() => applied.project, {
        historyLabel: 'Replace clip notes',
        statusLine: 'Clip notes updated.'
      });
      return `Replaced notes on clip ${clipId}.`;
    }
    case 'addSection': {
      const sectionType = String(input.type ?? 'verse') as ArrangementSection;
      const startBar = Number(input.startBar ?? 1);
      const lengthBars = Number(input.lengthBars ?? 8);
      await ctx.updateProject(
        (p) => addSectionToProject(p, sectionType, startBar, lengthBars),
        { historyLabel: `Add ${sectionType}`, statusLine: `Added ${sectionType} section.` }
      );
      return `Added ${sectionType} section at bar ${startBar} (${lengthBars} bars).`;
    }
    case 'deleteSection': {
      const sectionId = String(input.sectionId ?? '');
      await ctx.updateProject(
        (p) => deleteSectionFromProject(p, sectionId),
        { historyLabel: 'Delete section', statusLine: 'Section removed.' }
      );
      return `Removed section ${sectionId}.`;
    }
    case 'setTrackMix': {
      const trackId = String(input.trackId ?? '');
      const changes: { volume?: number; pan?: number; muted?: boolean; solo?: boolean } = {};
      if (typeof input.volume === 'number') changes.volume = input.volume;
      if (typeof input.pan === 'number') changes.pan = Math.max(-1, Math.min(1, input.pan));
      if (typeof input.muted === 'boolean') changes.muted = input.muted;
      if (typeof input.solo === 'boolean') changes.solo = input.solo;
      await ctx.updateProject(
        (p) => setTrackMixerInProject(p, trackId, changes),
        { historyLabel: 'Set track mix', statusLine: 'Track mix updated.' }
      );
      return `Updated mix for track: ${Object.entries(changes).map(([k, v]) => `${k}=${v}`).join(', ')}.`;
    }
    case 'removeTrack': {
      const trackId = String(input.trackId ?? '');
      const project = ctx.getProject();
      const name = project?.tracks.find((t) => t.id === trackId)?.name ?? trackId;
      await ctx.updateProject(
        (p) => removeTrackFromProject(p, trackId),
        { historyLabel: `Remove ${name}`, statusLine: `Removed track "${name}".` }
      );
      return `Removed track "${name}".`;
    }
    case 'regenerateRange': {
      const project = ctx.getProject();
      if (!project) return 'No project loaded.';
      const trackIds = Array.isArray(input.trackIds) ? input.trackIds.map(String) : undefined;
      const sectionIds = Array.isArray(input.sectionIds) ? input.sectionIds.map(String) : undefined;
      const genOpts: Parameters<typeof generateSongStructure>[3] = {};
      if (trackIds) genOpts.targetTrackIds = trackIds;
      if (sectionIds) genOpts.targetSections = sectionIds;
      if (typeof input.prompt === 'string') genOpts.userPrompt = input.prompt;
      const styled = generateSongStructure(
        project,
        styleFromProject(project),
        moodFromProject(project),
        genOpts
      );
      await ctx.updateProject(() => styled, {
        historyLabel: 'Regenerate range',
        statusLine: 'Regenerated bounded content.'
      });
      return `Regenerated MIDI for ${trackIds?.length ?? 'all'} track(s), ${sectionIds?.length ?? 'all'} section(s).`;
    }
    case 'regenerateTrackLayer': {
      const project = ctx.getProject();
      if (!project) return 'No project loaded.';
      const layer = String(input.layer ?? 'lead').toLowerCase();
      const roleMatch: Record<string, string[]> = {
        lead: ['lead', 'melody'],
        melody: ['lead', 'melody'],
        bass: ['bass'],
        drums: ['drums'],
        chords: ['harmony', 'chords', 'piano'],
        pads: ['texture', 'pads', 'pad'],
      };
      const roles = roleMatch[layer] ?? [layer];
      const trackIds = project.tracks
        .filter((t) => {
          const role = String(t.role ?? t.type ?? '').toLowerCase();
          const type = String(t.type ?? '').toLowerCase();
          return roles.some((r) => role.includes(r) || type.includes(r));
        })
        .map((t) => t.id);
      if (trackIds.length === 0) {
        return `No tracks found for layer "${layer}".`;
      }
      const genOpts: Parameters<typeof generateSongStructure>[3] = {
        targetTrackIds: trackIds,
      };
      if (typeof input.prompt === 'string') genOpts.userPrompt = input.prompt;
      const styled = generateSongStructure(
        project,
        styleFromProject(project),
        moodFromProject(project),
        genOpts
      );
      await ctx.updateProject(() => styled, {
        historyLabel: `Regenerate ${layer}`,
        statusLine: `Regenerated ${layer} layer only.`,
      });
      return `Regenerated layer "${layer}" on ${trackIds.length} track(s). Other tracks preserved.`;
    }
    case 'mix.analyze': {
      const project = ctx.getProject();
      if (!project) return 'No project loaded.';
      const genre = typeof input.genre === 'string' ? input.genre : styleFromProject(project);
      return formatMixAnalysis(analyzeProjectMix(project, genre));
    }
    case 'mix.apply': {
      const intentRaw = typeof input.intent === 'string' ? input.intent : 'default';
      const intent =
        intentRaw === 'punchier' ||
        intentRaw === 'cleaner' ||
        intentRaw === 'bigger_drums' ||
        intentRaw === 'more_space'
          ? intentRaw
          : 'default';
      const project = ctx.getProject();
      if (!project) return 'No project loaded.';
      await ctx.updateProject(
        (p) => applyMixToProject(p, { genre: styleFromProject(p), intent }),
        { historyLabel: 'Mix Brain', statusLine: 'Mix Brain applied.' }
      );
      return `Mix Brain applied (${intent}) on ${project.tracks.length} track(s).`;
    }
    case 'mix.matchReference': {
      const project = ctx.getProject();
      if (!project) return 'No project loaded.';
      const genre = typeof input.genre === 'string' ? input.genre : styleFromProject(project);
      const ref = getMasterReference(genre);
      await ctx.updateProject(
        (p) => {
          const mixed = applyMixToProject(p, { genre });
          return {
            ...mixed,
            metadata: {
              ...mixed.metadata,
              style: genre,
              masterReference: ref.id,
              vibeWet: ref.vibeWet,
              targetLufs: ref.targetLufs
            }
          };
        },
        { historyLabel: 'Match reference', statusLine: `Matched ${ref.label} reference.` }
      );
      return `Matched ${ref.label}: Mix Brain + master vibe IR (${ref.vibeIr}, wet ${Math.round(ref.vibeWet * 100)}%), target ${ref.targetLufs} LUFS.`;
    }
    case 'neural.enhanceDrums': {
      const project = ctx.getProject();
      if (!project) return 'No project loaded.';
      await ctx.updateProject((p) => applyNeuralDrumRenderer(p), {
        historyLabel: 'Neural drums',
        statusLine: 'Neural drum stem renderer on.'
      });
      return `Neural drum renderer enabled on drum/kit tracks. MIDI stays in the piano roll; playback uses the stem.`;
    }
    case 'neural.enhance': {
      const project = ctx.getProject();
      if (!project) return 'No project loaded.';
      const genre = typeof input.genre === 'string' ? input.genre : styleFromProject(project);
      await ctx.updateProject(
        (p) => polishGeneratedProject(p, genre, { neuralDrums: true }),
        { historyLabel: 'Neural enhance', statusLine: 'Mix Brain + neural drums applied.' }
      );
      return `Enhanced ${project.tracks.length} track(s): genre pack, Mix Brain, and neural drum stems (${genre}).`;
    }
    default:
      return `Unknown tool: ${toolName}`;
  }
}

export function toolResultsForInvocations(
  invocations: Array<{ id: string; name: string; input: Record<string, unknown> }>,
  strings: string[]
): CopilotApiMessage[] {
  return invocations.map((inv, i) => ({
    role: 'tool',
    tool_call_id: inv.id,
    content: strings[i] ?? '(no result)'
  }));
}
