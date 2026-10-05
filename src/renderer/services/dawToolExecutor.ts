import type { AddTrackRequest, ArrangementSection, Clip, CopilotApiMessage, JsonValue, MidiNoteEvent, MusicProject, Track, TrackEffectsConfig, TrackMidiData, TrackType } from '@common/types';
import type { MusicStyle } from '@common/types';
import { applyTrackInstrumentSelection, defaultInstrumentForTrackType, instrumentIdFromName, isAudioInstrumentId } from '@common/audio';
import { getDesktopApi, hasElectronBridge } from '@/lib/ipc';
import { describeProtection, protectionViolations, type Protection } from '../../services/protections';
import { Text2MidiProvider } from '../../services/midiGeneration/providers/text2midi';
import { storeCandidate, getCandidate } from '../../services/midiGeneration/candidates';
import { ticksPerBar as midiTicksPerBar } from '../../services/midiGeneration/midiValidate';
import { MidiGenerationCapabilityError, MidiGenerationUnavailableError, MidiValidationError, type MidiCaptionDetails, type MidiGenerationMode, type MidiGenerationProvider } from '../../services/midiGeneration/types';
import {
  analyzePitchMotion,
  formatCompareTracks,
  describeNoteStats,
  formatMidiListing,
  formatPitchMotion,
  formatRangeAndVelocity,
  formatSectionEnergy,
  placeTrackNotes,
  type NoteFilter
} from '../../services/midiAnalysis';
import { transformTrackMidi, type NoteSelector, type PreserveKind, type TransformOp } from '../../services/transformMidi';
import { computeVerifiedDiff } from '../../services/verifiedDiff';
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
import { buildProjectSnapshot } from '@common/aiCopilotShared';
import { getTrackClips, setTrackClips } from '@common/tracks';
import { resolveClipNotes } from '@common/patterns';
import { getClipStartBar } from '@common/project';
import {
  barLoopRepetition,
  findSectionsByName,
  findTracksByName,
  notesInSection,
  repetitionIndex,
  ticksPerBarFromTimeSignature
} from '../../services/projectLookup';
import { formatRecentOperationForPrompt } from '../../services/aiOperationRecord';
import {
  applyAgentMemory,
  emptyScratchpad,
  parseAgentMemoryAction,
  type AgentScratchpad
} from '../../common/agentScratchpad';

export interface DawToolContext {
  getProject: () => MusicProject | null;
  /** Test seam; production uses the Text2MIDI sidecar over IPC. */
  midiGenerationProvider?: MidiGenerationProvider;
  /** Ask the UI to bring these bars into view (viewport only; never changes playback or the project). */
  focusTimeline?: (startBar: number, endBar: number) => void;
  getStatusLine?: () => string;
  updateProject: (
    updater: (p: MusicProject) => MusicProject,
    options?: { historyLabel?: string; statusLine?: string; skipHistory?: boolean }
  ) => Promise<boolean>;
  addTrack: (request?: TrackType | AddTrackRequest) => Promise<void>;
  exportStems: (format: 'wav' | 'mp3' | 'flac') => Promise<string>;
  getSelectedClipIds: () => ReadonlySet<string>;

  // -----------------------------------------------------------------------
  // Extended agent-context accessors (Phase 2/3). All optional so callers
  // that don't need them (tests, non-Electron surfaces) don't have to wire
  // them up.
  // -----------------------------------------------------------------------
  /** Selected track id from the timeline store. */
  getSelectedTrackId?: () => string | null;
  /** Currently-focused section id from the timeline store. */
  getFocusedSectionId?: () => string | null;
  /** Current playback playhead position, in bars (1-based). */
  getPlayheadBar?: () => number;
  /**
   * The most recent committed AI operation used for coreference resolution.
   * See `LastAiOperation` in `src/services/aiOperationRecord.ts`.
   */
  getLastAiOperation?: () => import('../../services/aiOperationRecord').LastAiOperation | null;
  /** Undo the most recent history entry through `projectHistory` + store wiring. */
  undoLastOperation?: () => Promise<boolean>;
  redoLastOperation?: () => Promise<boolean>;
  /** The project as it was when the current user request started. */
  getTurnBaseline?: () => MusicProject | null;
  /** Scopes the agent asked the runtime to keep untouched (session-level). */
  getProtections?: () => Protection[];
  setProtections?: (next: Protection[]) => void;
  /** The most recent committed history entry and the project as it was before that entry. */
  getLastCommittedEntry?: () => { label: string; before: MusicProject; after: MusicProject } | null;
  /** startBar inclusive, endBar exclusive (1-based bars). */
  playSection?: (startBar: number, endBar: number) => Promise<void>;
  startTransport?: () => Promise<void>;
  stopTransport?: () => Promise<void>;

  // -----------------------------------------------------------------------
  // Agent working memory (scratchpad). Owned by the agent loop; mutated
  // only through the `agent_memory` tool. See src/common/agentScratchpad.ts.
  // -----------------------------------------------------------------------
  getScratchpad?: () => AgentScratchpad;
  setScratchpad?: (next: AgentScratchpad) => void;
}

const KNOWN_TRACK_TYPES: ReadonlySet<string> = new Set([
  'kick', 'snare', 'hihat', 'clap', 'percussion', 'bass', 'sub_bass', 'synth_bass', 'piano', 'electric_piano', 'organ',
  'guitar', 'acoustic_guitar', 'electric_guitar', 'strings', 'violin', 'cello', 'pads', 'ambient_pad', 'choir_pad', 'lead',
  'synth_lead', 'pluck', 'fx', 'riser', 'impact', 'noise', 'drums', 'synth', 'ambient', 'vocals', 'other', 'audio',
  'bansuri', 'flute', 'sitar'
]);

function mapCreateTrackType(t: string): TrackType {
  const v = t.trim().toLowerCase();
  if (v === 'drum') return 'drums';
  if (KNOWN_TRACK_TYPES.has(v)) return v as TrackType;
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
  if (!project) throw new ToolFailure('No project loaded.');
  const span = input.endBar - input.startBar + 1;
  if (span <= 0) throw new ToolFailure('Invalid bar range.');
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

function defaultMidiProvider(ctx: DawToolContext): MidiGenerationProvider {
  return ctx.midiGenerationProvider ?? new Text2MidiProvider((req) => getDesktopApi().midiGen.generate(req));
}

async function execGenerateMidiTool(input: Record<string, unknown>, ctx: DawToolContext): Promise<string> {
  const project = ctx.getProject();
  if (!project) throw new ToolFailure('No project loaded.');
  const prompt = typeof input.prompt === 'string' ? input.prompt.trim() : '';
  if (!prompt) throw new ToolFailure('generate_midi needs a prompt (the caption for the model).');
  const bars = Math.round(Number(input.bars));
  if (!Number.isFinite(bars) || bars < 1 || bars > 32) throw new ToolFailure('generate_midi needs bars between 1 and 32.');
  const mode = (['create', 'continue', 'variation', 'replace'].includes(String(input.mode)) ? input.mode : 'create') as MidiGenerationMode;
  const track = typeof input.targetTrackId === 'string' ? project.tracks.find((t) => t.id === input.targetTrackId) : undefined;
  if (typeof input.targetTrackId === 'string' && !track) throw new ToolFailure(`Unknown targetTrackId ${input.targetTrackId}`);
  const startBar = typeof input.startBar === 'number' ? Math.max(1, Math.round(input.startBar)) : undefined;
  const tpb = midiTicksPerBar(project.timeSignature ?? '4/4');
  let result;
  try {
    result = await defaultMidiProvider(ctx).generate({
      prompt,
      details: readCaptionDetails(input),
      maxTokens: typeof input.maxTokens === 'number' ? input.maxTokens : undefined,
      tempo: project.bpm,
      key: project.key,
      timeSignature: project.timeSignature ?? '4/4',
      bars,
      mode,
      seed: typeof input.seed === 'number' ? input.seed : undefined,
      context: {
        referenceTracks: project.tracks.map((t) => ({ name: `${t.name} (${t.instrumentId ?? t.type})`, notes: [] })),
        targetTrackId: track?.id,
        targetTrackName: track?.name,
        startBar,
        endBar: startBar ? startBar + bars - 1 : undefined,
        existingMidi: track && startBar ? placeTrackNotes(project, track, { startBar, endBar: startBar + bars - 1 }).map((n, i) => ({ id: `e${i.toString(36)}`, pitch: n.pitch, startTick: n.absTick - (startBar - 1) * tpb, durationTicks: n.durationTicks, velocity: n.velocity, channel: track.type === 'drums' ? 9 : 0 })) : undefined
      }
    });
  } catch (err) {
    if (err instanceof MidiGenerationUnavailableError || err instanceof MidiValidationError || err instanceof MidiGenerationCapabilityError) throw new ToolFailure(err.message);
    throw err;
  }
  const cand = storeCandidate({ prompt, mode, bars, result, targetTrackId: track?.id, startBar });
  const g = result.generation;
  const lines = result.parts.map((p) => {
    const pitches = p.notes.map((n) => n.pitch);
    const vel = p.notes.map((n) => n.velocity);
    return `- part ${p.index}: ${p.instrument}${p.isDrum ? '' : ` (GM ${p.program})`}${p.name ? ` "${p.name}"` : ''}: ${p.notes.length} notes, pitch ${Math.min(...pitches)}–${Math.max(...pitches)}, velocity ${Math.min(...vel)}–${Math.max(...vel)}, covers ${p.bars} bar(s)`;
  });
  return [
    `candidate: ${cand.id} (source ${result.source} on ${result.device}, ${(result.elapsedMs / 1000).toFixed(1)}s, mode ${mode})`,
    `generation: requested ${g.requestedBars} bars, notes cover ${g.actualBars} (model wrote ${g.generatedBars}); requested tempo ${Math.round(g.requestedTempo)} BPM, model wrote ${g.generatedTempo !== undefined ? Math.round(g.generatedTempo) + ' BPM' : 'no tempo'}; requested ${g.requestedTimeSignature}, model wrote ${g.generatedTimeSignature ?? 'none'}`,
    `caption sent: ${g.caption}`,
    `parts:`,
    ...lines,
    ...result.warnings.map((w) => `warning: ${w}`),
    `Nothing is in the project yet. Call place_generated_midi with this candidate id to put parts on tracks.`
  ].join('\n');
}

function readCaptionDetails(input: Record<string, unknown>): MidiCaptionDetails {
  const str = (v: unknown) => (typeof v === 'string' && v.trim() ? v : undefined);
  const parts = Array.isArray(input.parts)
    ? (input.parts as Array<Record<string, unknown>>)
        .filter((p) => typeof p?.name === 'string')
        .map((p) => ({ name: String(p.name), role: str(p.role) }))
    : undefined;
  return {
    parts,
    style: str(input.style),
    mood: str(input.mood),
    rhythm: str(input.rhythm),
    harmony: str(input.harmony),
    section: str(input.section),
    relationships: str(input.relationships)
  };
}

async function execPlaceGeneratedMidiTool(input: Record<string, unknown>, ctx: DawToolContext): Promise<string> {
  const project = ctx.getProject();
  if (!project) throw new ToolFailure('No project loaded.');
  const cand = getCandidate(String(input.candidateId ?? ''));
  if (!cand) throw new ToolFailure(`Unknown candidateId "${String(input.candidateId ?? '')}". Call generate_midi first (candidates are kept for the last few generations only).`);
  const placements = Array.isArray(input.placements) ? (input.placements as Array<Record<string, unknown>>) : [];
  if (placements.length === 0) throw new ToolFailure('place_generated_midi needs at least one placement.');
  const replaceExisting = typeof input.replaceExisting === 'boolean' ? input.replaceExisting : false;
  const tpb = midiTicksPerBar(project.timeSignature ?? '4/4');

  // 1. Validate everything against the current project before changing it.
  interface Plan { part: (typeof cand.result.parts)[number]; track?: Track | undefined; newTrack?: { name: string; type: string; instrument?: string | undefined } | undefined; startBar: number; lengthBars: number }
  const plans: Plan[] = [];
  for (const [i, raw] of placements.entries()) {
    const part = cand.result.parts.find((p) => p.index === Number(raw.part));
    if (!part) throw new ToolFailure(`Placement ${i}: the candidate has no part ${String(raw.part)} (parts: ${cand.result.parts.map((p) => p.index).join(', ')}).`);
    const track = typeof raw.trackId === 'string' ? project.tracks.find((t) => t.id === raw.trackId) : undefined;
    if (typeof raw.trackId === 'string' && !track) throw new ToolFailure(`Placement ${i}: unknown trackId ${raw.trackId}.`);
    const nt = raw.newTrack as { name?: unknown; type?: unknown; instrument?: unknown } | undefined;
    if (!track && !(nt && typeof nt.name === 'string' && typeof nt.type === 'string')) {
      throw new ToolFailure(`Placement ${i}: give a trackId or a newTrack {name,type}.`);
    }
    const defaultStart = cand.startBar ?? 1;
    const startBar = Math.max(1, Math.round(Number(raw.startBar ?? defaultStart)));
    const lengthBars = Math.max(1, Math.min(cand.bars, Math.round(Number(raw.lengthBars ?? cand.bars))));
    if (track && !replaceExisting) {
      const hits = getTrackClips(track).filter((c) => c.startBar < startBar + lengthBars && c.startBar + c.lengthBars > startBar);
      if (hits.length) {
        throw new ToolFailure(`Placement ${i}: "${track.name}" already has clip(s) in bars ${startBar}–${startBar + lengthBars - 1} (${hits.map((c) => c.id).join(', ')}). Nothing placed. Use another range, or set replaceExisting true.`);
      }
    }
    plans.push({ part, track, newTrack: nt && typeof nt.name === 'string' ? { name: nt.name, type: String(nt.type), instrument: typeof nt.instrument === 'string' ? nt.instrument : undefined } : undefined, startBar, lengthBars });
  }

  const restore = () => ctx.updateProject(() => project, { historyLabel: 'Place MIDI (undone)', skipHistory: true });
  try {
    // 2. Create any new tracks.
    const trackIds: string[] = [];
    for (const plan of plans) {
      if (plan.track) { trackIds.push(plan.track.id); continue; }
      const nt = plan.newTrack!;
      const type = mapCreateTrackType(nt.type);
      const req: AddTrackRequest = { type, name: nt.name };
      if (nt.instrument?.trim()) req.instrumentId = instrumentIdFromName(nt.instrument, type) ?? defaultInstrumentForTrackType(type);
      const known = new Set((ctx.getProject()?.tracks ?? []).map((t) => t.id));
      await ctx.addTrack(req);
      const created = ctx.getProject()?.tracks.find((t) => !known.has(t.id));
      if (!created) throw new ToolFailure(`Track "${nt.name}" was NOT created. ${ctx.getStatusLine?.() ?? ''}`);
      trackIds.push(created.id);
    }

    // 3. Build the clips from the candidate notes (technical trim to the placement window).
    const clipsByTrack = new Map<string, Clip[]>();
    const expected: Array<{ trackId: string; startBar: number; endBar: number; count: number }> = [];
    plans.forEach((plan, i) => {
      const trackId = trackIds[i]!;
      const winTicks = plan.lengthBars * tpb;
      const notes = plan.part.notes
        .filter((n) => n.startTick < winTicks)
        .map((n, k) => ({ ...n, id: `p${Date.now().toString(36)}${i}${k.toString(36)}`.slice(0, 16), durationTicks: Math.min(n.durationTicks, winTicks - n.startTick) }));
      if (notes.length === 0) throw new ToolFailure(`Placement ${i}: part ${plan.part.index} has no notes in its first ${plan.lengthBars} bar(s).`);
      const target = ctx.getProject()!.tracks.find((t) => t.id === trackId)!;
      const channel = target.type === 'drums' ? 9 : 0;
      const section = (project.arrangement.find((sec) => plan.startBar >= sec.startBar && plan.startBar < sec.startBar + sec.length)?.type ?? 'verse') as ArrangementSection;
      const clipId = crypto.randomUUID();
      const clip = {
        id: clipId, trackId, section,
        startBar: plan.startBar, lengthBars: plan.lengthBars, barStart: plan.startBar, barLength: plan.lengthBars,
        pattern: `t2m-${clipId.slice(0, 8)}`,
        name: `${target.name} ${plan.startBar}–${plan.startBar + plan.lengthBars - 1}`,
        notes: notes.map((n) => ({ ...n, channel })),
        updatedAt: new Date().toISOString()
      } as Clip;
      clipsByTrack.set(trackId, [...(clipsByTrack.get(trackId) ?? []), clip]);
      expected.push({ trackId, startBar: plan.startBar, endBar: plan.startBar + plan.lengthBars - 1, count: notes.length });
    });
    const maxEnd = Math.max(...expected.map((e) => e.endBar));
    await ctx.updateProject(
      (p) => ({
        ...p,
        durationBars: Math.max(p.durationBars ?? 0, maxEnd),
        tracks: p.tracks.map((t) => {
          const add = clipsByTrack.get(t.id);
          if (!add) return t;
          const keep = getTrackClips(t).filter((c) => !add.some((a) => c.startBar < a.startBar + a.lengthBars && c.startBar + c.lengthBars > a.startBar));
          return setTrackClips(t, [...keep, ...add].sort((x, y) => x.startBar - y.startBar));
        }),
        updatedAt: new Date().toISOString()
      }),
      { historyLabel: 'Place generated MIDI', statusLine: `Placed ${expected.length} generated part(s).` }
    );

    // 4. Read back from the real project.
    const after = ctx.getProject();
    const report: string[] = [];
    for (const e of expected) {
      const t = after?.tracks.find((x) => x.id === e.trackId);
      const got = after && t ? placeTrackNotes(after, t, { startBar: e.startBar, endBar: e.endBar }) : [];
      if (got.length < e.count) throw new ToolFailure(`Placement did not take effect on "${t?.name ?? e.trackId}": expected ${e.count} notes in bars ${e.startBar}–${e.endBar}, found ${got.length}.`);
      const st = describeNoteStats(got);
      report.push(`- "${t!.name}" id=${t!.id} bars ${e.startBar}–${e.endBar}: ${st.count} notes confirmed, pitch ${st.pitch}, velocity ${st.velocity}`);
    }
    ctx.focusTimeline?.(Math.min(...expected.map((x) => x.startBar)), Math.max(...expected.map((x) => x.endBar)));
    return [`Placed ${expected.length} part(s) from ${cand.id}:`, ...report, `(Use inspect_midi to read them back.)`].join('\n');
  } catch (err) {
    await restore();
    throw err;
  }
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
  if (!project) throw new ToolFailure('No project loaded.');
  const ids = ctx.getSelectedClipIds();
  if (!ids || ids.size === 0) {
    throw new ToolFailure('No clips are selected. Select a clip in the timeline and ask again.');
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


// ============================================================================
// INSPECTION / ANALYSIS HELPERS (Phase 2)
// ---------------------------------------------------------------------------
// These are pure, testable functions over a real MusicProject. They form the
// backend of the inspect_* and analyze_* tools. Nothing here mutates state.
// ============================================================================

function resolveTrackFromInput(
  project: MusicProject,
  input: Record<string, unknown>
): Track | null {
  const trackId = typeof input.trackId === 'string' ? input.trackId.trim() : '';
  if (trackId.length > 0) {
    const byId = project.tracks.find((track) => track.id === trackId);
    if (byId) return byId;
  }
  const trackQuery = typeof input.trackQuery === 'string' ? input.trackQuery.trim() : '';
  if (trackQuery.length > 0 || trackId.length > 0) {
    const found = trackQuery.length > 0 ? findTracksByName(project, trackQuery) : [];
    if (found.length === 1) return found[0]!;
    const list = (found.length > 1 ? found : project.tracks)
      .map((t) => `${t.id} "${t.name}" (${t.type})`)
      .join('; ');
    throw new ToolFailure(
      found.length > 1
        ? `"${trackQuery}" matches several tracks; pass trackId. Candidates: ${list}`
        : `No track matches ${trackId ? `trackId=${trackId}` : `"${trackQuery}"`}. Tracks: ${list || '(none)'}`
    );
  }
  return null;
}

function resolveSectionFromInput(
  project: MusicProject,
  input: Record<string, unknown>,
  idKey = 'sectionId',
  queryKey = 'sectionQuery'
): { id: string; type: string; startBar: number; length: number } | null {
  const sid = typeof input[idKey] === 'string' ? String(input[idKey]).trim() : '';
  if (sid.length > 0) {
    const byId = project.arrangement.find((section) => section.id === sid);
    if (byId) return byId;
  }
  const query = typeof input[queryKey] === 'string' ? String(input[queryKey]).trim() : '';
  if (query.length > 0 || sid.length > 0) {
    const found = query.length > 0 ? findSectionsByName(project, query) : [];
    if (found.length === 1) return found[0]!;
    const list = (found.length > 1 ? found : project.arrangement)
      .map((x) => `${x.id} ${x.type} (bars ${x.startBar}–${x.startBar + x.length - 1})`)
      .join('; ');
    throw new ToolFailure(
      found.length > 1
        ? `"${query}" matches several sections; pass sectionId. Candidates: ${list}`
        : `No section matches ${sid ? `sectionId=${sid}` : `"${query}"`}. Sections: ${list || '(none)'}`
    );
  }
  return null;
}


function resolveNoteScope(
  project: MusicProject,
  input: Record<string, unknown>,
  trackOverride?: Track
): { track: Track; filter: NoteFilter } {
  const track = trackOverride ?? resolveTrackFromInput(project, input);
  if (!track) {
    throw new ToolFailure(
      `Pass trackId or trackQuery. Tracks: ${project.tracks.map((t) => `${t.id} "${t.name}" (${t.type})`).join('; ') || '(none)'}`
    );
  }
  const filter: NoteFilter = {};
  if (typeof input.clipId === 'string' && input.clipId.trim()) filter.clipId = input.clipId.trim();
  const section = resolveSectionFromInput(project, input);
  if (section) {
    filter.startBar = section.startBar;
    filter.endBar = section.startBar + section.length - 1;
  }
  if (typeof input.startBar === 'number') filter.startBar = Math.max(1, Math.round(input.startBar));
  if (typeof input.endBar === 'number') filter.endBar = Math.round(input.endBar);
  return { track, filter };
}

function formatSectionRef(section: { type: string; startBar: number; length: number }): string {
  return `${section.type} (bars ${section.startBar}–${section.startBar + section.length - 1})`;
}

function trackClipsInSection(
  track: Track,
  section: { id: string; type: string; startBar: number; length: number },
  project: MusicProject
): Array<{ clip: Clip; notes: ReturnType<typeof resolveClipNotes> }> {
  return getTrackClips(track)
    .filter((clip) => {
      if (clip.sectionId) return clip.sectionId === section.id;
      return clip.section === section.type;
    })
    .map((clip) => ({ clip, notes: resolveClipNotes(clip, project) }));
}

/**
 * Real per-track detail. Pitch stats and section membership come from the
 * actual MIDI notes on disk, not from LLM guesses.
 */
function describeTrackDetail(project: MusicProject, track: Track): string {
  const clips = getTrackClips(track);
  const allNotes = clips.flatMap((clip) => resolveClipNotes(clip, project));
  if (clips.length === 0) {
    return `Track [${track.id}] "${track.name}" (${track.type}) — no clips yet.`;
  }
  const pitches = allNotes.map((note) => note.pitch);
  const pitchMin = pitches.length > 0 ? Math.min(...pitches) : null;
  const pitchMax = pitches.length > 0 ? Math.max(...pitches) : null;
  const avgVelocity =
    allNotes.length > 0
      ? Math.round(allNotes.reduce((sum, note) => sum + note.velocity, 0) / allNotes.length)
      : 0;
  const perSection = new Map<string, number>();
  for (const clip of clips) {
    const key = clip.sectionId ?? clip.section ?? '(none)';
    const notes = resolveClipNotes(clip, project);
    perSection.set(key, (perSection.get(key) ?? 0) + notes.length);
  }
  const sectionLines = [...perSection.entries()]
    .map(([key, count]) => `    - ${key}: ${count} note${count === 1 ? '' : 's'}`)
    .join('\n');
  const clipLines = clips
    .map((clip) => {
      const notes = resolveClipNotes(clip, project);
      const start = getClipStartBar(clip);
      const len = clip.lengthBars ?? clip.length ?? 0;
      return `    - clip [${clip.id}] bars ${start}–${start + len - 1} (${notes.length} note${notes.length === 1 ? '' : 's'})`;
    })
    .join('\n');
  return [
    `Track [${track.id}] "${track.name}" (${track.type}) — role: ${track.role ?? track.type}`,
    `Mixer: vol=${track.volume}, pan=${track.pan}, ${track.muted ? 'MUTED' : 'active'}${track.solo ? ' SOLO' : ''}`,
    `${clips.length} clip${clips.length === 1 ? '' : 's'}, ${allNotes.length} note${allNotes.length === 1 ? '' : 's'} total.`,
    pitchMin !== null ? `Pitch range: MIDI ${pitchMin}–${pitchMax}, avg velocity ${avgVelocity}.` : 'No notes.',
    'Per-section note counts:',
    sectionLines || '    (none)',
    'Clips:',
    clipLines || '    (none)'
  ].join('\n');
}

function describeSectionDetail(
  project: MusicProject,
  section: { id: string; type: string; startBar: number; length: number }
): string {
  const lines: string[] = [`Section [${section.id}] ${formatSectionRef(section)}`];
  const active: string[] = [];
  for (const track of project.tracks) {
    const notes = notesInSection(track, section as any);
    if (notes.length === 0) continue;
    active.push(`  - [${track.id}] "${track.name}" (${track.type}) — ${notes.length} note${notes.length === 1 ? '' : 's'}`);
  }
  if (active.length === 0) {
    lines.push('No tracks are active in this section yet.');
  } else {
    lines.push(`${active.length} active track${active.length === 1 ? '' : 's'}:`);
    lines.push(...active);
  }
  return lines.join('\n');
}

/** 16-step-per-bar rhythmic hit map. Real onsets from real notes. */
function describeRhythm(project: MusicProject, track: Track, sectionFilter: { id: string; type: string; startBar: number; length: number } | null): string {
  const clips = getTrackClips(track).filter((clip) => {
    if (!sectionFilter) return true;
    if (clip.sectionId) return clip.sectionId === sectionFilter.id;
    return clip.section === sectionFilter.type;
  });
  const allNotes = clips.flatMap((clip) => resolveClipNotes(clip, project));
  if (allNotes.length === 0) {
    return `Track "${track.name}" has no notes${sectionFilter ? ` in the ${sectionFilter.type}` : ''}.`;
  }
  const ticksPerBar = ticksPerBarFromTimeSignature(project.timeSignature);
  const stepsPerBar = 16;
  const ticksPerStep = ticksPerBar / stepsPerBar;
  const hits = Array<number>(stepsPerBar).fill(0);
  for (const note of allNotes) {
    const stepIndex = Math.floor((note.startTick % ticksPerBar) / ticksPerStep);
    const bucket = Math.min(stepsPerBar - 1, Math.max(0, stepIndex));
    hits[bucket] = (hits[bucket] ?? 0) + 1;
  }
  const grid = hits.map((count) => (count > 0 ? 'x' : '.')).join('');
  const counts = hits.map((count, index) => (count > 0 ? `${index + 1}:${count}` : '')).filter(Boolean).join(' ');
  return [
    `Rhythm for "${track.name}"${sectionFilter ? ` in ${formatSectionRef(sectionFilter)}` : ''}:`,
    `Onset grid (16 steps/bar, bar-wrapped): ${grid}`,
    `Per-step counts: ${counts || '(silent)'}`
  ].join('\n');
}

function describeDensity(project: MusicProject, track: Track, sectionFilter: { id: string; type: string; startBar: number; length: number } | null): string {
  const clips = getTrackClips(track).filter((clip) => {
    if (!sectionFilter) return true;
    if (clip.sectionId) return clip.sectionId === sectionFilter.id;
    return clip.section === sectionFilter.type;
  });
  if (clips.length === 0) {
    return `Track "${track.name}" has no clips${sectionFilter ? ` in the ${sectionFilter.type}` : ''}.`;
  }
  const ticksPerBar = ticksPerBarFromTimeSignature(project.timeSignature);
  const perBar = new Map<number, number>();
  for (const clip of clips) {
    const startBar = getClipStartBar(clip);
    const notes = resolveClipNotes(clip, project);
    for (const note of notes) {
      const barOffset = Math.floor(note.startTick / ticksPerBar);
      const absBar = startBar + barOffset;
      perBar.set(absBar, (perBar.get(absBar) ?? 0) + 1);
    }
  }
  const barCounts = [...perBar.entries()].sort((a, b) => a[0] - b[0]);
  if (barCounts.length === 0) {
    return `Track "${track.name}" has clips but no notes${sectionFilter ? ` in the ${sectionFilter.type}` : ''}.`;
  }
  const counts = barCounts.map(([, count]) => count);
  const min = Math.min(...counts);
  const max = Math.max(...counts);
  const total = counts.reduce((sum, count) => sum + count, 0);
  const avg = total / counts.length;
  const perBarLines = barCounts.map(([bar, count]) => `    bar ${bar}: ${count}`).join('\n');
  return [
    `Density for "${track.name}"${sectionFilter ? ` in ${formatSectionRef(sectionFilter)}` : ''}:`,
    `min=${min}, max=${max}, avg=${avg.toFixed(1)} notes/bar across ${counts.length} active bar${counts.length === 1 ? '' : 's'}.`,
    perBarLines
  ].join('\n');
}

function describeRepetition(
  project: MusicProject,
  track: Track,
  sectionFilter: { id: string; type: string; startBar: number; length: number } | null
): string {
  const notes = sectionFilter
    ? notesInSection(track, sectionFilter as any)
    : getTrackClips(track).flatMap((clip) => resolveClipNotes(clip, project));
  if (notes.length === 0) {
    return `Track "${track.name}" has no notes${sectionFilter ? ` in the ${sectionFilter.type}` : ''}.`;
  }
  const ticksPerBar = ticksPerBarFromTimeSignature(project.timeSignature);
  const barLoop = barLoopRepetition(notes, ticksPerBar);
  const overall = repetitionIndex(notes);
  const pitchSet = new Set(notes.map((note) => note.pitch));
  const hint = barLoop < 0.4
    ? 'Bar loop is very tight — the same bar pattern is dominating.'
    : pitchSet.size <= 2
      ? `Only ${pitchSet.size} distinct pitch${pitchSet.size === 1 ? '' : 'es'} — melodic variation is the main lever.`
      : overall < 0.5
        ? 'Many duplicate pitch/onset pairs — thinning duplicates would add movement.'
        : 'This part already carries meaningful variation.';
  return [
    `Repetition for "${track.name}"${sectionFilter ? ` in ${formatSectionRef(sectionFilter)}` : ''}:`,
    `Notes: ${notes.length}. Distinct pitches: ${pitchSet.size}.`,
    `Bar-loop uniqueness: ${(barLoop * 100).toFixed(0)}% (lower = repeats more).`,
    `Overall onset uniqueness: ${(overall * 100).toFixed(0)}%.`,
    `Analyst hint: ${hint}`
  ].join('\n');
}

function describeHarmony(
  project: MusicProject,
  sectionFilter: { id: string; type: string; startBar: number; length: number } | null
): string {
  const pcNames = ['C', 'C#', 'D', 'D#', 'E', 'F', 'F#', 'G', 'G#', 'A', 'A#', 'B'];
  const harmonicTypes = new Set(['piano', 'electric_piano', 'pads', 'ambient_pad', 'choir_pad', 'guitar', 'acoustic_guitar', 'electric_guitar', 'strings', 'organ']);
  const bassTypes = new Set(['bass', 'sub_bass', 'synth_bass']);
  const ticksPerBar = ticksPerBarFromTimeSignature(project.timeSignature);

  // Collect notes per bar from harmonic tracks (root = most-common pitch class)
  // and bass tracks (root = lowest pitch).
  const harmonicPerBar = new Map<number, number[]>();
  const bassPerBar = new Map<number, number[]>();

  for (const track of project.tracks) {
    const clips = getTrackClips(track).filter((clip) => {
      if (!sectionFilter) return true;
      if (clip.sectionId) return clip.sectionId === sectionFilter.id;
      return clip.section === sectionFilter.type;
    });
    for (const clip of clips) {
      const startBar = getClipStartBar(clip);
      const notes = resolveClipNotes(clip, project);
      for (const note of notes) {
        const barOffset = Math.floor(note.startTick / ticksPerBar);
        const absBar = startBar + barOffset;
        if (harmonicTypes.has(track.type)) {
          const arr = harmonicPerBar.get(absBar) ?? [];
          arr.push(note.pitch);
          harmonicPerBar.set(absBar, arr);
        } else if (bassTypes.has(track.type)) {
          const arr = bassPerBar.get(absBar) ?? [];
          arr.push(note.pitch);
          bassPerBar.set(absBar, arr);
        }
      }
    }
  }

  const allBars = new Set<number>([...harmonicPerBar.keys(), ...bassPerBar.keys()]);
  if (allBars.size === 0) {
    return `No harmonic or bass material found${sectionFilter ? ` in the ${sectionFilter.type}` : ''}.`;
  }
  const sortedBars = [...allBars].sort((a, b) => a - b);
  const lines = sortedBars.map((bar) => {
    const harmonic = harmonicPerBar.get(bar) ?? [];
    const bass = bassPerBar.get(bar) ?? [];
    const modeCounts = new Map<number, number>();
    for (const pitch of harmonic) {
      const pc = ((pitch % 12) + 12) % 12;
      modeCounts.set(pc, (modeCounts.get(pc) ?? 0) + 1);
    }
    const topPc = [...modeCounts.entries()].sort((a, b) => b[1] - a[1])[0]?.[0];
    const bassRoot = bass.length > 0 ? Math.min(...bass) : null;
    const bassPc = bassRoot !== null ? ((bassRoot % 12) + 12) % 12 : null;
    const parts: string[] = [`bar ${bar}:`];
    if (bassPc !== null) parts.push(`bass root ${pcNames[bassPc]}${bassRoot !== null ? ` (MIDI ${bassRoot})` : ''}`);
    if (topPc !== undefined) parts.push(`harmony centre ${pcNames[topPc]}`);
    return `    ${parts.join(' · ')}`;
  });
  return [
    `Harmonic outline${sectionFilter ? ` for ${formatSectionRef(sectionFilter)}` : ''} (bass root + most-common pitch-class per bar):`,
    ...lines,
    `Project key context: ${project.key}, ${project.timeSignature}.`
  ].join('\n');
}

function describeSectionForComparison(
  project: MusicProject,
  section: { id: string; type: string; startBar: number; length: number }
): { activeTrackIds: Set<string>; noteCountByTrack: Map<string, number>; totalNotes: number } {
  const activeTrackIds = new Set<string>();
  const noteCountByTrack = new Map<string, number>();
  let totalNotes = 0;
  for (const track of project.tracks) {
    const notes = notesInSection(track, section as any);
    if (notes.length > 0) {
      activeTrackIds.add(track.id);
      noteCountByTrack.set(track.id, notes.length);
      totalNotes += notes.length;
    }
  }
  return { activeTrackIds, noteCountByTrack, totalNotes };
}

function describeCompareSections(
  project: MusicProject,
  a: { id: string; type: string; startBar: number; length: number },
  b: { id: string; type: string; startBar: number; length: number }
): string {
  const A = describeSectionForComparison(project, a);
  const B = describeSectionForComparison(project, b);
  const onlyA = [...A.activeTrackIds].filter((id) => !B.activeTrackIds.has(id));
  const onlyB = [...B.activeTrackIds].filter((id) => !A.activeTrackIds.has(id));
  const both = [...A.activeTrackIds].filter((id) => B.activeTrackIds.has(id));
  const trackName = (id: string) => project.tracks.find((t) => t.id === id)?.name ?? id;
  const diffLines: string[] = [];
  for (const id of both) {
    const na = A.noteCountByTrack.get(id) ?? 0;
    const nb = B.noteCountByTrack.get(id) ?? 0;
    if (na !== nb) {
      diffLines.push(`    ${trackName(id)}: ${na} vs ${nb} notes (${nb > na ? '+' : ''}${nb - na})`);
    }
  }
  return [
    `Comparing ${formatSectionRef(a)} vs ${formatSectionRef(b)}:`,
    `Total notes: ${A.totalNotes} vs ${B.totalNotes}.`,
    onlyA.length > 0 ? `Only in ${a.type}: ${onlyA.map(trackName).join(', ')}.` : '',
    onlyB.length > 0 ? `Only in ${b.type}: ${onlyB.map(trackName).join(', ')}.` : '',
    diffLines.length > 0 ? `Note-count differences on shared tracks:\n${diffLines.join('\n')}` : 'Shared tracks have identical note counts.'
  ].filter((line) => line.length > 0).join('\n');
}

/**
 * Executes one DAW tool and returns text for Claude tool_result.
 */
/** Thrown by tools when the requested change did not happen. The agent loop marks the card as failed and feeds the message back to the model. */
export class ToolFailure extends Error {
  constructor(message: string) {
    super(message);
    this.name = 'ToolFailure';
  }
}

const HISTORY_NAVIGATION_TOOLS = new Set(['undo_last_agent_op', 'redo_last_operation', 'revert_working_changes', 'revert_previous_operation']);

/**
 * Runs one tool. Protections the agent has set (protect_scope) are enforced mechanically here:
 * if a tool would change anything inside a protected scope, the change is rolled back and the tool fails,
 * so the agent sees the refusal and decides what to do. Undo/redo/revert are user-level history moves and exempt.
 */
export async function executeDawTool(
  toolName: string,
  input: Record<string, unknown>,
  ctx: DawToolContext
): Promise<string> {
  if (toolName === 'agent_memory') {
    if (!ctx.getScratchpad || !ctx.setScratchpad) {
      throw new ToolFailure('Working memory is not available in this surface.');
    }
    const action = parseAgentMemoryAction(input.action);
    if (!action) {
      throw new ToolFailure(
        "agent_memory needs action to be one of: set_goal, set_plan, log_tried, set_next, note, show, clear."
      );
    }
    const current = ctx.getScratchpad() ?? emptyScratchpad();
    const { next, summary } = applyAgentMemory(current, action, input);
    if (next !== current) ctx.setScratchpad(next);
    return summary;
  }
  if (toolName === 'protect_scope') {
    const project = ctx.getProject();
    if (!project) throw new ToolFailure('No project loaded.');
    if (!ctx.setProtections || !ctx.getProtections) throw new ToolFailure('Protections are not available here.');
    const hasTrack = Boolean(input.trackId || input.trackQuery);
    const startBar = input.startBar !== undefined ? Math.round(Number(input.startBar)) : undefined;
    const endBar = input.endBar !== undefined ? Math.round(Number(input.endBar)) : undefined;
    if (!hasTrack && startBar === undefined && endBar === undefined) {
      throw new ToolFailure('protect_scope needs a track (trackId/trackQuery), a bar range (startBar/endBar), or both.');
    }
    const track = hasTrack ? resolveTrackFromInput(project, input) : null;
    if (hasTrack && !track) {
      throw new ToolFailure(`Could not resolve the track. Tracks: ${project.tracks.map((t) => `${t.id} "${t.name}"`).join('; ') || '(none)'}`);
    }
    const entry: Protection = {
      id: `prot-${(ctx.getProtections().length + 1).toString(36)}${Date.now().toString(36).slice(-3)}`,
      ...(track ? { trackId: track.id, trackName: track.name } : {}),
      ...(startBar !== undefined ? { startBar } : {}),
      ...(endBar !== undefined ? { endBar } : {}),
      ...(typeof input.note === 'string' && input.note.trim() ? { note: input.note.trim().slice(0, 80) } : {})
    };
    ctx.setProtections([...ctx.getProtections(), entry]);
    return `Protection set: ${describeProtection(entry)}. Tool calls that would change it will be refused and rolled back until you call clear_protection.`;
  }
  if (toolName === 'clear_protection') {
    if (!ctx.setProtections || !ctx.getProtections) throw new ToolFailure('Protections are not available here.');
    const id = typeof input.id === 'string' && input.id.trim() ? input.id.trim() : null;
    const current = ctx.getProtections();
    const next = id ? current.filter((p) => p.id !== id) : [];
    if (id && next.length === current.length) throw new ToolFailure(`No protection with id ${id}. Active: ${current.map(describeProtection).join('; ') || '(none)'}`);
    ctx.setProtections(next);
    return id ? `Removed protection ${id}.` : `Removed ${current.length} protection(s).`;
  }

  const protections = ctx.getProtections?.() ?? [];
  const before = ctx.getProject();
  const result = await executeDawToolUnchecked(toolName, input, ctx);
  if (protections.length > 0 && before && !HISTORY_NAVIGATION_TOOLS.has(toolName)) {
    const after = ctx.getProject();
    if (after && after !== before) {
      const violations = protectionViolations(before, after, protections);
      if (violations.length > 0) {
        await ctx.updateProject(() => before, { historyLabel: 'Refused (protected)', skipHistory: true, statusLine: 'Change refused: protected scope.' });
        throw new ToolFailure(
          `Refused and rolled back: ${violations.join('; ')}. Nothing was changed. Active protections: ${protections.map(describeProtection).join('; ')}. Choose a different target, or call clear_protection first if the user no longer wants it.`
        );
      }
    }
  }
  return result;
}

async function executeDawToolUnchecked(
  toolName: string,
  input: Record<string, unknown>,
  ctx: DawToolContext
): Promise<string> {
  switch (toolName) {
    // ---------------------------------------------------------------------
    // PHASE 2/3: INSPECTION, ANALYSIS, AGENT-CONTROL
    // ---------------------------------------------------------------------
    case 'inspect_project': {
      const project = ctx.getProject();
      if (!project) throw new ToolFailure('No project loaded.');
      const playhead = ctx.getPlayheadBar?.();
      const selectedClipIds = ctx.getSelectedClipIds();
      return buildProjectSnapshot(project, {
        ...(typeof playhead === 'number' ? { playheadBar: playhead } : {}),
        selectedClipIds
      });
    }
    case 'inspect_track': {
      const project = ctx.getProject();
      if (!project) throw new ToolFailure('No project loaded.');
      const track = resolveTrackFromInput(project, input);
      if (!track) {
        throw new ToolFailure(`Could not find a track matching trackId=${input.trackId ?? '(none)'} trackQuery=${input.trackQuery ?? '(none)'}. Call inspect_project for the current track list.`);
      }
      return describeTrackDetail(project, track);
    }
    case 'inspect_section': {
      const project = ctx.getProject();
      if (!project) throw new ToolFailure('No project loaded.');
      const section = resolveSectionFromInput(project, input);
      if (!section) {
        throw new ToolFailure(`Could not find a section matching sectionId=${input.sectionId ?? '(none)'} sectionQuery=${input.sectionQuery ?? '(none)'}. Call inspect_project for the current arrangement.`);
      }
      return describeSectionDetail(project, section);
    }
    case 'inspect_selection': {
      const project = ctx.getProject();
      if (!project) throw new ToolFailure('No project loaded.');
      const selectedClipIds = [...ctx.getSelectedClipIds()];
      const selectedTrackId = ctx.getSelectedTrackId?.() ?? null;
      const focusedSectionId = ctx.getFocusedSectionId?.() ?? null;
      const playhead = ctx.getPlayheadBar?.() ?? 1;
      const track = selectedTrackId
        ? project.tracks.find((t) => t.id === selectedTrackId) ?? null
        : null;
      const section = focusedSectionId
        ? project.arrangement.find((s) => s.id === focusedSectionId) ?? null
        : null;
      const lines: string[] = ['Current UI selection:'];
      lines.push(`- Selected track: ${track ? `[${track.id}] "${track.name}" (${track.type})` : '(none)'}`);
      lines.push(`- Focused section: ${section ? `[${section.id}] ${section.type} (bars ${section.startBar}–${section.startBar + section.length - 1})` : '(none)'}`);
      lines.push(`- Selected clips: ${selectedClipIds.length > 0 ? selectedClipIds.join(', ') : '(none)'}`);
      lines.push(`- Playhead: bar ${playhead.toFixed(2)}`);
      return lines.join('\n');
    }
    case 'inspect_recent_change': {
      const last = ctx.getLastAiOperation?.();
      if (!last) return 'No recent AI operation recorded in this session.';
      return formatRecentOperationForPrompt(last) ?? 'No recent AI operation recorded in this session.';
    }
    case 'analyze_track_repetition': {
      const project = ctx.getProject();
      if (!project) throw new ToolFailure('No project loaded.');
      const track = resolveTrackFromInput(project, input);
      if (!track) return 'Provide trackId or trackQuery. Call inspect_project for the current track list.';
      const section = resolveSectionFromInput(project, input);
      return describeRepetition(project, track, section);
    }
    case 'analyze_note_density': {
      const project = ctx.getProject();
      if (!project) throw new ToolFailure('No project loaded.');
      const track = resolveTrackFromInput(project, input);
      if (!track) return 'Provide trackId or trackQuery. Call inspect_project for the current track list.';
      const section = resolveSectionFromInput(project, input);
      return describeDensity(project, track, section);
    }
    case 'analyze_rhythm': {
      const project = ctx.getProject();
      if (!project) throw new ToolFailure('No project loaded.');
      const track = resolveTrackFromInput(project, input);
      if (!track) return 'Provide trackId or trackQuery. Call inspect_project for the current track list.';
      const section = resolveSectionFromInput(project, input);
      return describeRhythm(project, track, section);
    }
    case 'analyze_harmony': {
      const project = ctx.getProject();
      if (!project) throw new ToolFailure('No project loaded.');
      const section = resolveSectionFromInput(project, input);
      return describeHarmony(project, section);
    }
    case 'compare_sections': {
      const project = ctx.getProject();
      if (!project) throw new ToolFailure('No project loaded.');
      const a = resolveSectionFromInput(project, input, 'sectionAId', 'sectionAQuery');
      const b = resolveSectionFromInput(project, input, 'sectionBId', 'sectionBQuery');
      if (!a || !b) {
        throw new ToolFailure(`Could not resolve both sections. a=${a ? a.id : '(unresolved)'} b=${b ? b.id : '(unresolved)'}. Call inspect_project for the arrangement.`);
      }
      return describeCompareSections(project, a, b);
    }
    case 'inspect_midi': {
      const project = ctx.getProject();
      if (!project) throw new ToolFailure('No project loaded.');
      const scope = resolveNoteScope(project, input);
      return formatMidiListing(scope.track, placeTrackNotes(project, scope.track, scope.filter));
    }
    case 'analyze_pitch_motion': {
      const project = ctx.getProject();
      if (!project) throw new ToolFailure('No project loaded.');
      const scope = resolveNoteScope(project, input);
      return formatPitchMotion(scope.track, analyzePitchMotion(placeTrackNotes(project, scope.track, scope.filter)));
    }
    case 'analyze_range_velocity': {
      const project = ctx.getProject();
      if (!project) throw new ToolFailure('No project loaded.');
      const scope = resolveNoteScope(project, input);
      return formatRangeAndVelocity(scope.track, placeTrackNotes(project, scope.track, scope.filter));
    }
    case 'analyze_section_energy': {
      const project = ctx.getProject();
      if (!project) throw new ToolFailure('No project loaded.');
      return formatSectionEnergy(project);
    }
    case 'compare_tracks': {
      const project = ctx.getProject();
      if (!project) throw new ToolFailure('No project loaded.');
      const a = resolveTrackFromInput(project, { trackId: input.trackAId, trackQuery: input.trackAQuery });
      const b = resolveTrackFromInput(project, { trackId: input.trackBId, trackQuery: input.trackBQuery });
      if (!a || !b) throw new ToolFailure('compare_tracks needs two tracks (trackAId/trackAQuery and trackBId/trackBQuery).');
      const scope = resolveNoteScope(project, input, a);
      const range = scope.filter.startBar !== undefined && scope.filter.endBar !== undefined
        ? { startBar: scope.filter.startBar, endBar: scope.filter.endBar }
        : undefined;
      return formatCompareTracks(project, a, b, range);
    }
    case 'inspect_library_midi': {
      if (!hasElectronBridge()) throw new ToolFailure('MIDI library is only available in the desktop app.');
      const clipId = String(input.clipId ?? '');
      const detail = await getDesktopApi().content.midi.getClip(clipId);
      if (!detail) throw new ToolFailure(`Unknown library clip id ${clipId}. Use searchLibraryMidi to find ids.`);
      const tpb = 1920;
      const notes = [...detail.notes]
        .sort((x, y) => x.startTick - y.startTick || x.pitch - y.pitch)
        .map((n) => {
          const barOffset = Math.floor(n.startTick / tpb);
          const tickInBar = n.startTick - barOffset * tpb;
          return {
            clipId, bar: 1 + barOffset, beat: Math.round((1 + tickInBar / 480) * 100) / 100, tickInBar,
            absTick: n.startTick, pitch: n.pitch, durationBeats: Math.round((n.durationTicks / 480) * 100) / 100,
            durationTicks: n.durationTicks, velocity: n.velocity
          };
        });
      const meta = JSON.stringify(detail.clip);
      const asTrack = { name: String((detail.clip as { name?: string }).name ?? clipId), type: String((detail.clip as { category?: string }).category ?? '').includes('drum') ? 'drums' : 'piano' } as Track;
      return `Library clip metadata: ${meta}\n${formatMidiListing(asTrack, notes)}`;
    }
    case 'inspect_working_diff': {
      const project = ctx.getProject();
      const base = ctx.getTurnBaseline?.();
      if (!project || !base) throw new ToolFailure('No baseline available for this request.');
      const diff = computeVerifiedDiff(base, project);
      return diff.lines.length ? `Changes since this request started:\n${diff.lines.map((l) => `- ${l}`).join('\n')}` : 'No changes since this request started.';
    }
    case 'undo_last_agent_op': {
      if (typeof ctx.undoLastOperation !== 'function') {
        return 'Undo is not available in this environment.';
      }
      const ok = await ctx.undoLastOperation();
      if (!ok) throw new ToolFailure('Nothing to undo.');
      return 'Undid the last committed operation.';
    }
    case 'redo_last_operation': {
      if (typeof ctx.redoLastOperation !== 'function') {
        throw new ToolFailure('Redo is not available in this environment.');
      }
      if (!(await ctx.redoLastOperation())) throw new ToolFailure('Nothing to redo.');
      return 'Redid the last undone operation.';
    }
    case 'play_section': {
      const project = ctx.getProject();
      if (!project) throw new ToolFailure('No project loaded.');
      const section = resolveSectionFromInput(project, input);
      if (!section) {
        throw new ToolFailure(`Could not find a section matching ${String(input.sectionId ?? input.sectionQuery ?? '(none)')}. Call inspect_project for the arrangement.`);
      }
      if (typeof ctx.playSection !== 'function') throw new ToolFailure('Playback is not available here.');
      await ctx.playSection(section.startBar, section.startBar + section.length);
      return `Looping ${formatSectionRef(section)} and playing.`;
    }
    case 'start_transport': {
      if (typeof ctx.startTransport !== 'function') throw new ToolFailure('Playback is not available here.');
      await ctx.startTransport();
      return 'Playback started.';
    }
    case 'stop_transport': {
      if (typeof ctx.stopTransport !== 'function') throw new ToolFailure('Playback is not available here.');
      await ctx.stopTransport();
      return 'Playback stopped.';
    }
    // ---------------------------------------------------------------------
    // ORIGINAL 28 TOOLS BELOW.
    // ---------------------------------------------------------------------
    case 'generate_midi':
      return execGenerateMidiTool(input, ctx);
    case 'place_generated_midi':
      return execPlaceGeneratedMidiTool(input, ctx);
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
      if (!created) {
        throw new ToolFailure(
          `Track "${name}" was NOT created. ${ctx.getStatusLine?.() ?? 'The project rejected the change.'}`
        );
      }
      return [
        `track_created: true`,
        `track: "${created.name}" id=${created.id} type=${created.type} instrument=${created.instrumentId ?? 'default'}`,
        `notes: 0 (the track is empty until you populate it)`
      ].join('\n');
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
        throw new ToolFailure('MIDI library is only available in the desktop app.');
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
        throw new ToolFailure('MIDI library is only available in the desktop app.');
      }
      const clipId = String(input.clipId ?? '');
      const trackId = String(input.trackId ?? '');
      const barStart = Math.max(1, Math.round(Number(input.barStart ?? 1)));
      const detail = await getDesktopApi().content.midi.getClip(clipId);
      if (!detail) throw new ToolFailure(`Unknown library clip id ${clipId}. Search with searchLibraryMidi first.`);
      const project = ctx.getProject();
      if (!project) throw new ToolFailure('No project loaded.');
      if (!project.tracks.some((track) => track.id === trackId)) {
        throw new ToolFailure(`Unknown trackId ${trackId}.`);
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
      if (!project) throw new ToolFailure('No project loaded.');
      const track = project.tracks.find((entry) => entry.id === trackId);
      if (!track) throw new ToolFailure(`Unknown trackId ${trackId}.`);
      const resolved = isAudioInstrumentId(instrument)
        ? instrument
        : instrumentIdFromName(instrument, track.type);
      if (!resolved) throw new ToolFailure(`Unknown instrument "${instrument}". Search with searchLibraryInstruments.`);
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
      throw new ToolFailure(`Unknown editClipNotes operation: ${op}`);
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
      if (clipIds.length === 0) throw new ToolFailure('No clip IDs provided.');
      await ctx.updateProject(
        (p) => deleteClipsInProject(p, clipIds),
        { historyLabel: `Delete ${clipIds.length} clips`, statusLine: 'Clips deleted.' }
      );
      return `Deleted ${clipIds.length} clip(s).`;
    }
    case 'transform_midi': {
      const project = ctx.getProject();
      if (!project) throw new ToolFailure('No project loaded.');
      const scope = resolveNoteScope(project, input);
      const result = transformTrackMidi(project, scope.track, {
        startBar: scope.filter.startBar,
        endBar: scope.filter.endBar,
        clipIds: Array.isArray(input.clipIds)
          ? input.clipIds.map(String)
          : typeof input.clipId === 'string' && input.clipId.trim()
            ? [input.clipId.trim()]
            : undefined,
        select: (input.select ?? undefined) as NoteSelector | undefined,
        operations: (Array.isArray(input.operations) ? input.operations : []) as TransformOp[],
        preserve: (Array.isArray(input.preserve) ? input.preserve : []) as PreserveKind[]
      });
      if (!result.ok) throw new ToolFailure(result.error);
      await ctx.updateProject(() => result.project, {
        historyLabel: 'Transform MIDI',
        statusLine: 'MIDI transformed.'
      });
      return result.report;
    }
    case 'write_midi': {
      const project = ctx.getProject();
      if (!project) throw new ToolFailure('No project loaded.');
      const scope = resolveNoteScope(project, { trackId: input.trackId, trackQuery: input.trackQuery });
      const track = scope.track;
      const startBar = Math.round(Number(input.startBar));
      const lengthBars = Math.round(Number(input.lengthBars));
      if (!Number.isFinite(startBar) || startBar < 1 || !Number.isFinite(lengthBars) || lengthBars < 1) {
        throw new ToolFailure('write_midi needs startBar >= 1 and lengthBars >= 1.');
      }
      if (!Array.isArray(input.notes) || input.notes.length === 0) throw new ToolFailure('write_midi needs a non-empty notes array.');
      const tpb = ticksPerBarFromTimeSignature(project.timeSignature ?? '4/4');
      const endBar = startBar + lengthBars;
      const existing = getTrackClips(track).filter((c) => c.startBar < endBar && c.startBar + c.lengthBars > startBar);
      if (existing.length > 0) {
        throw new ToolFailure(`Bars ${startBar}–${endBar - 1} on "${track.name}" already contain clip(s) ${existing.map((c) => `${c.id} (bars ${c.startBar}–${c.startBar + c.lengthBars - 1})`).join(', ')}. Nothing written. Edit them with transform_midi or replaceClipNotes, or delete them with deleteClips first.`);
      }
      const channel = track.type === 'drums' ? 9 : 0;
      const stored: MidiNoteEvent[] = [];
      for (const [i, raw] of (input.notes as Array<Record<string, unknown>>).entries()) {
        const bar = Number(raw.bar), beat = Number(raw.beat), pitch = Number(raw.pitch), dur = Number(raw.durationBeats);
        if (![bar, beat, pitch, dur].every(Number.isFinite) || pitch < 0 || pitch > 127 || dur <= 0) {
          throw new ToolFailure(`Note ${i} is invalid (needs bar, beat, pitch 0-127, durationBeats > 0). Nothing written.`);
        }
        if (bar < startBar || bar >= endBar) {
          throw new ToolFailure(`Note ${i} is at bar ${bar}, outside the clip (bars ${startBar}–${endBar - 1}). Nothing written.`);
        }
        const startTick = Math.round((bar - startBar) * tpb + (beat - 1) * 480);
        if (startTick < 0 || startTick >= lengthBars * tpb) {
          throw new ToolFailure(`Note ${i} (bar ${bar}, beat ${beat}) falls outside the clip. Nothing written.`);
        }
        const v = Number(raw.velocity ?? 90);
        stored.push({
          id: `wm${Date.now().toString(36)}${i.toString(36)}`.slice(0, 16),
          pitch: Math.round(pitch),
          startTick,
          durationTicks: Math.max(1, Math.min(Math.round(dur * 480), lengthBars * tpb - startTick)),
          velocity: Math.max(1, Math.min(127, Math.round(Number.isFinite(v) ? v : 90))),
          channel
        });
      }
      stored.sort((a, b) => a.startTick - b.startTick || a.pitch - b.pitch);
      const sectionType = (project.arrangement.find((sec) => startBar >= sec.startBar && startBar < sec.startBar + sec.length)?.type ?? 'verse') as ArrangementSection;
      const clipId = crypto.randomUUID();
      const newClip = {
        id: clipId,
        trackId: track.id,
        section: sectionType,
        startBar,
        lengthBars,
        barStart: startBar,
        barLength: lengthBars,
        pattern: `agent-${clipId.slice(0, 8)}`,
        name: `${track.name} ${startBar}–${endBar - 1}`,
        notes: stored,
        updatedAt: new Date().toISOString()
      } as Clip;
      await ctx.updateProject(
        (p) => ({
          ...p,
          tracks: p.tracks.map((t) => (t.id === track.id ? setTrackClips(t, [...getTrackClips(t), newClip]) : t)),
          updatedAt: new Date().toISOString()
        }),
        { historyLabel: 'Write MIDI', statusLine: `Wrote ${stored.length} notes to ${track.name}.` }
      );
      const after = ctx.getProject();
      const afterTrack = after?.tracks.find((t) => t.id === track.id);
      const readBack = after && afterTrack ? placeTrackNotes(after, afterTrack, { startBar, endBar: endBar - 1 }) : [];
      if (readBack.length !== stored.length) {
        throw new ToolFailure(`Write did not take effect: expected ${stored.length} notes in bars ${startBar}–${endBar - 1} of "${track.name}" but found ${readBack.length}.`);
      }
      const st = describeNoteStats(readBack);
      return [
        `Wrote clip ${clipId} on "${track.name}" bars ${startBar}–${endBar - 1}.`,
        `notes confirmed in project: ${st.count} (submitted ${stored.length})`,
        `pitch range: ${st.pitch}`,
        `duration (beats): ${st.durationBeats}`,
        `velocity: ${st.velocity}`,
        `(Use inspect_midi to read the notes back.)`
      ].join('\n');
    }
    case 'revert_previous_operation': {
      const entry = ctx.getLastCommittedEntry?.();
      const current = ctx.getProject();
      if (!entry || !current) throw new ToolFailure('There is no committed operation to revert.');
      const removedByRevert = computeVerifiedDiff(current, entry.before).lines;
      await ctx.updateProject(() => entry.before, { historyLabel: 'Revert previous operation', statusLine: 'Previous operation reverted in the working project.' });
      return [
        `The working project now matches the state before the last committed operation ("${entry.label}"). Nothing is committed until this turn ends, and you can keep editing.`,
        `Effect of the revert: ${removedByRevert.join(' ') || '(no difference)'}`
      ].join('\n');
    }
    case 'revert_working_changes': {
      const baseline = ctx.getTurnBaseline?.();
      if (!baseline) throw new ToolFailure('No turn baseline is available to revert to.');
      await ctx.updateProject(() => baseline, { historyLabel: 'Revert', statusLine: 'Working changes discarded.' });
      return 'Project restored to the start of this turn. Nothing has been changed yet.';
    }
    case 'replaceClipNotes': {
      const project = ctx.getProject();
      if (!project) throw new ToolFailure('No project loaded.');
      const trackId = String(input.trackId ?? '');
      const clipId = String(input.clipId ?? '');
      const applied = replaceClipNotesInProject(project, trackId, clipId, input.notes);
      if (!applied.ok) {
        throw new ToolFailure(applied.error);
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
    case 'mix.analyze': {
      const project = ctx.getProject();
      if (!project) throw new ToolFailure('No project loaded.');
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
      if (!project) throw new ToolFailure('No project loaded.');
      await ctx.updateProject(
        (p) => applyMixToProject(p, { genre: styleFromProject(p), intent }),
        { historyLabel: 'Mix Brain', statusLine: 'Mix Brain applied.' }
      );
      return `Mix Brain applied (${intent}) on ${project.tracks.length} track(s).`;
    }
    case 'mix.matchReference': {
      const project = ctx.getProject();
      if (!project) throw new ToolFailure('No project loaded.');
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
      if (!project) throw new ToolFailure('No project loaded.');
      await ctx.updateProject((p) => applyNeuralDrumRenderer(p), {
        historyLabel: 'Neural drums',
        statusLine: 'Neural drum stem renderer on.'
      });
      return `Neural drum renderer enabled on drum/kit tracks. MIDI stays in the piano roll; playback uses the stem.`;
    }
    case 'neural.enhance': {
      const project = ctx.getProject();
      if (!project) throw new ToolFailure('No project loaded.');
      const genre = typeof input.genre === 'string' ? input.genre : styleFromProject(project);
      await ctx.updateProject(
        (p) => polishGeneratedProject(p, genre, { neuralDrums: true }),
        { historyLabel: 'Neural enhance', statusLine: 'Mix Brain + neural drums applied.' }
      );
      return `Enhanced ${project.tracks.length} track(s): genre pack, Mix Brain, and neural drum stems (${genre}).`;
    }
    default:
      throw new ToolFailure(`Unknown tool: ${toolName}`);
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
