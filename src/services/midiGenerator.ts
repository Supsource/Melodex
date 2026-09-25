/**
 * MIDI generation bridge — delegates to /core-music with bounded scoping.
 *
 * Previously a thin shim that dropped all targeting options. Now supports:
 * - targetTrackIds / targetSections → scoped merge instead of full replace
 * - generateMidiPatch → velocity/density/note-level patch operations
 * - applyMidiPatchWithStats → applies patch ops to existing clip notes
 */

import type { MusicProject, MusicStyle, MidiNoteEvent, Track, Section, JsonValue, ClipExpressiveEvent } from '../common/types';
import { barsToTicks, rebaseNoteTicksToClip, syncClipFields } from '../common/clips';
import {
  generateSongFromParams,
  regenerateFromIntent,
  generateClipsForProjectTrack,
} from '../core-music/bridge/generationService';
import type { MusicPlanCompileInput, ExistingTrackRef } from '../core-music/bridge/compileMusicPlan';
import { polishGeneratedProject } from './mixBrain/polish';
import { finalizeLaunchGeneration, LAUNCH_GENERATION_BASELINE } from './launchGenerationBaseline';
import type { ContextualGenerationInput } from './musicalEditContext';
import { buildSongIntent } from '../core-music/song-brain/SongBrain';
import type { SongIntent, GenNote } from '../core-music/types';
import { parseMusicalIntentFromUnknown } from './musicPlan';
import { deterministicInt } from '../core-music/prng';
import { getTrackClips, setTrackClips } from '../common/tracks';

function finishGeneratedProject(project: MusicProject, style: string): MusicProject {
  const polished = polishGeneratedProject(project, style, {
    neuralDrums: !LAUNCH_GENERATION_BASELINE,
  });
  const stamped = {
    ...polished,
    metadata: {
      ...polished.metadata,
      generationSource: polished.metadata?.generationSource ?? 'core-music',
      polishApplied: true,
      performanceBrainApplied: true,
    },
  };
  if (LAUNCH_GENERATION_BASELINE) {
    return finalizeLaunchGeneration(stamped);
  }
  return stamped;
}

export interface GenerateMidiOptions {
  seed?: number | undefined;
  durationBars?: number | undefined;
  style?: string;
  mood?: string;
  targetTrackIds?: string[];
  userPrompt?: string;
  harmonicStyle?: string;
  intensity?: number;
  noteDensity?: number;
  drumComplexity?: number;
  recipe?: unknown;
  generationToken?: string;
  targetSections?: string[];
  musicPlan?: MusicPlanCompileInput;
  contextualInput?: ContextualGenerationInput;
  signal?: AbortSignal;
}

function generationSignal(options: GenerateMidiOptions): { signal: AbortSignal } | undefined {
  return options.signal ? { signal: options.signal } : undefined;
}

function resolveStyle(project: MusicProject): MusicStyle {
  const s = project.metadata?.style;
  if (
    s === 'lofi' || s === 'hiphop' || s === 'cinematic' || s === 'bollywood' ||
    s === 'edm' || s === 'jazz' || s === 'rock' || s === 'ambient' || s === 'world'
  ) return s;
  return 'lofi';
}

function resolveMood(project: MusicProject): string {
  const m = project.metadata?.mood;
  if (m === 'focused' || m === 'emotional' || m === 'energetic' || m === 'chill') return m;
  return 'chill';
}

function isMusicPlanCompileInput(value: unknown): value is MusicPlanCompileInput {
  if (!value || typeof value !== 'object') return false;
  const o = value as Record<string, unknown>;
  const harmony = o.harmony;
  return (
    typeof o.tempo === 'number' &&
    typeof o.key === 'string' &&
    typeof o.genre === 'string' &&
    typeof o.mood === 'string' &&
    Array.isArray(o.structure) &&
    Array.isArray(o.tracks) &&
    Boolean(harmony) &&
    typeof harmony === 'object' &&
    Array.isArray((harmony as { progression?: unknown }).progression)
  );
}

function resolveMusicPlan(
  project: MusicProject,
  options: GenerateMidiOptions
): MusicPlanCompileInput | undefined {
  const raw =
    (options.musicPlan && isMusicPlanCompileInput(options.musicPlan) ? options.musicPlan : undefined) ??
    (isMusicPlanCompileInput(project.metadata?.musicPlan) ? (project.metadata?.musicPlan as MusicPlanCompileInput) : undefined);
  if (!raw) return undefined;
  if (raw.expressive) return raw;
  const fromMeta = parseMusicalIntentFromUnknown(project.metadata?.musicalIntent);
  if (!fromMeta) return raw;
  return {
    ...raw,
    expressive: {
      ...(fromMeta.melodicContour ? { melodicContour: fromMeta.melodicContour } : {}),
      ...(fromMeta.phraseLengthBars ? { phraseLengthBars: fromMeta.phraseLengthBars } : {}),
      ...(fromMeta.repetitionVsVariation !== undefined
        ? { repetitionVsVariation: fromMeta.repetitionVsVariation }
        : {})
    }
  };
}

function existingTrackRefs(project: MusicProject): ExistingTrackRef[] {
  return project.tracks.map((track) => ({
    id: track.id,
    type: track.type,
    name: track.name,
    ...(track.instrumentId ? { instrumentId: track.instrumentId } : {}),
    ...(typeof track.gmProgram === 'number'
      ? { gmProgram: track.gmProgram }
      : typeof track.midiData?.gmProgram === 'number'
        ? { gmProgram: track.midiData.gmProgram }
        : {}),
    ...(track.midiData?.orchestrationActiveIn && track.midiData.orchestrationActiveIn.length > 0
      ? { activeIn: track.midiData.orchestrationActiveIn }
      : {}),
  }));
}

function getStoredIntent(project: MusicProject): SongIntent | null {
  const raw = project.metadata?.coreMusicIntent;
  if (raw && typeof raw === 'object' && 'sections' in (raw as object)) {
    return raw as unknown as SongIntent;
  }
  return null;
}

function mergeGeneratedClipsIntoProject(
  project: MusicProject,
  generatedProject: MusicProject,
  targetTrackIds?: string[],
  targetSectionIds?: string[]
): MusicProject {
  const generatedTrackMap = new Map(generatedProject.tracks.map((t) => [t.id, t]));

  return {
    ...project,
    metadata: {
      ...(project.metadata ?? {}),
      ...(generatedProject.metadata ?? {}),
    },
    tracks: project.tracks.map((track) => {
      const genTrack = generatedTrackMap.get(track.id);
      if (!genTrack) return track;
      if (targetTrackIds && !targetTrackIds.includes(track.id)) return track;

      const existingClips = track.midiData?.clips ?? [];
      const genClips = genTrack.midiData?.clips ?? genTrack.clips ?? [];

      if (!targetSectionIds) {
        return {
          ...track,
          clips: genClips,
          midiData: { ...(track.midiData ?? {}), clips: genClips },
          ...(genTrack.insertFx ? { insertFx: genTrack.insertFx } : {}),
          ...(genTrack.sends ? { sends: genTrack.sends } : {}),
          ...(genTrack.rendererId ? { rendererId: genTrack.rendererId } : {}),
          volume: typeof genTrack.volume === 'number' ? genTrack.volume : track.volume
        };
      }

      const sectionSet = new Set(targetSectionIds);
      const kept = existingClips.filter((c) => !sectionSet.has(c.sectionId ?? ''));
      const merged = [...kept, ...genClips].sort((a, b) => a.startBar - b.startBar);

      return {
        ...track,
        clips: merged,
        midiData: { ...(track.midiData ?? {}), clips: merged },
      };
    }),
  };
}

function trackIsAudioLane(track: Track): boolean {
  if (track.type === 'audio') return true;
  if (typeof track.stemPath === 'string' && track.stemPath.length > 0) return true;
  return getTrackClips(track).some((clip) => clip.kind === 'audio' || Boolean(clip.audioSource));
}

function trackHasPlayableNotes(track: Track): boolean {
  return getTrackClips(track).some((clip) => (clip.notes?.length ?? 0) > 0);
}

function isIntentionalTextureLane(track: Track): boolean {
  if (!track.midiData?.orchestrationActiveIn?.length) return false;
  return (
    track.type === 'pads' ||
    track.type === 'ambient' ||
    track.type === 'ambient_pad' ||
    track.type === 'synth' ||
    /pad|ambient|texture/i.test(`${track.name} ${track.instrumentId ?? ''}`)
  );
}

/** Drop composed MIDI shells that received no notes. Keep audio lanes. */
export function cullEmptyGeneratedTracks(project: MusicProject): MusicProject {
  const kept = project.tracks.filter((track) => (
    trackIsAudioLane(track) || trackHasPlayableNotes(track) || isIntentionalTextureLane(track)
  ));
  if (kept.length === 0 || kept.length === project.tracks.length) {
    return project;
  }
  return { ...project, tracks: kept };
}

function preserveExistingMixer(source: MusicProject, next: MusicProject): MusicProject {
  const prior = new Map(source.tracks.map((track) => [track.id, track]));
  return {
    ...next,
    tracks: next.tracks.map((track) => {
      const existing = prior.get(track.id);
      if (!existing) return track;
      const hasUserMix =
        (existing.insertFx?.length ?? 0) > 0
        || (existing.sends?.length ?? 0) > 0
        || Boolean(existing.effects);
      return {
        ...track,
        volume: hasUserMix ? existing.volume : track.volume,
        pan: existing.pan,
        muted: existing.muted,
        solo: existing.solo,
        ...(existing.effects ? { effects: existing.effects } : {}),
      };
    }),
  };
}

function buildIntentFromProject(project: MusicProject, options: GenerateMidiOptions): SongIntent {
  const stored = getStoredIntent(project);
  if (stored) {
    return stored;
  }

  const style = options.style ?? resolveStyle(project);
  const mood = options.mood ?? resolveMood(project);
  const seedToken = options.generationToken ?? `${project.id}:${project.updatedAt ?? project.createdAt}`;

  return buildSongIntent({
    tempo: project.bpm,
    key: project.key,
    genre: style,
    mood,
    seed: deterministicInt(seedToken, 1, 999999),
    durationBars: options.durationBars ?? project.durationBars,
  });
}

function genNoteToMidiEvent(note: GenNote, clipStartBar: number, channel: number): MidiNoteEvent {
  const clipLocalBeat = note.startBeat - (clipStartBar - 1) * 4;
  return {
    id: note.id ?? crypto.randomUUID().slice(0, 16),
    pitch: note.pitch,
    midi: note.pitch,
    startTick: 0,
    durationTicks: 1,
    velocity: Math.max(1, Math.min(127, Math.round(note.velocity * 127))),
    channel: note.channel ?? channel,
    time: clipLocalBeat / 4,
    duration: note.duration / 4,
  };
}

function genExpressiveEventsToClip(
  events: Array<{ startBeat: number; durationBeats: number; fromPitch: number; toPitch: number }> | undefined,
  clipStartBar: number
): ClipExpressiveEvent[] | undefined {
  if (!events || events.length === 0) return undefined;
  const t0 = Math.max(0, Math.round(clipStartBar) - 1);
  return events.map((event) => {
    const localBars = event.startBeat / 4 - t0;
    return {
      type: 'pitch_bend' as const,
      startTick: Math.max(0, barsToTicks(localBars)),
      durationTicks: Math.max(1, barsToTicks(event.durationBeats / 4)),
      fromPitch: event.fromPitch,
      toPitch: event.toPitch,
    };
  });
}

/** Generate and merge clips for a newly added instrument via the core-music pipeline. */
export function generateAddedInstrumentClips(
  project: MusicProject,
  track: Track,
  sections: Section[],
  options: GenerateMidiOptions = {}
): MusicProject {
  const intent = buildIntentFromProject(project, options);
  const densityMultiplier = typeof options.noteDensity === 'number' ? options.noteDensity : undefined;
  let nextClips = [...getTrackClips(track)];

  for (const section of sections) {
    const generated = generateClipsForProjectTrack({
      intent,
      track,
      section: {
        id: section.id,
        type: section.type,
        startBar: section.startBar,
        length: section.length,
      },
      ...(densityMultiplier !== undefined ? { densityMultiplier } : {}),
      seed: options.generationToken ?? `${track.id}:${section.id}`,
      ...(options.userPrompt ? { prompt: options.userPrompt } : {}),
      ...(options.contextualInput && options.contextualInput.targetSection.id === section.id
        ? { contextualInput: options.contextualInput }
        : options.contextualInput
          ? { contextualInput: { ...options.contextualInput, targetSection: {
              id: section.id,
              type: section.type,
              startBar: section.startBar,
              length: section.length,
            } } }
          : {}),
    });

    for (const genClip of generated) {
      const notes = genClip.notes
        .map((note) => genNoteToMidiEvent(note, genClip.startBar, 0))
        .map((note) => rebaseNoteTicksToClip(note, genClip.startBar));
      const expressiveEvents = genExpressiveEventsToClip(genClip.expressiveEvents, genClip.startBar);
      const existing = nextClips.find((clip) => clip.sectionId === section.id);
      const patchedClip = syncClipFields({
        ...(existing ?? {
          id: crypto.randomUUID(),
          trackId: track.id,
          sectionId: section.id,
          startBar: section.startBar,
          section: section.type,
          pattern: `generated-${section.type}-${track.type}`,
        }),
        trackId: track.id,
        sectionId: section.id,
        startBar: section.startBar,
        section: section.type,
        length: section.length,
        pattern: existing?.pattern ?? `generated-${section.type}-${track.type}`,
        notes,
        ...(expressiveEvents ? { expressiveEvents } : {}),
        updatedAt: new Date().toISOString(),
      });
      nextClips = nextClips
        .filter((clip) => clip.id !== existing?.id)
        .concat(patchedClip);
    }
  }

  const updatedTrack = setTrackClips(track, nextClips.sort((left, right) => left.startBar - right.startBar));
  return finishGeneratedProject({
    ...project,
    metadata: {
      ...(project.metadata ?? {}),
      coreMusicIntent: intent as unknown as JsonValue,
    },
    tracks: project.tracks.map((candidate) => (candidate.id === updatedTrack.id ? updatedTrack : candidate)),
  }, resolveStyle(project));
}

export function generateProjectMidi(
  project: MusicProject,
  options: GenerateMidiOptions = {}
): MusicProject {
  const style = resolveStyle(project);
  const mood = resolveMood(project);
  const hasTargets = (options.targetTrackIds?.length ?? 0) > 0 || (options.targetSections?.length ?? 0) > 0;
  const musicPlan = resolveMusicPlan(project, options);

  if (musicPlan) {
    const seed = options.seed
      ?? (options.generationToken ? deterministicInt(options.generationToken, 1, 999999) : 1);
    const { project: generated, intent } = generateSongFromParams({
      tempo: project.bpm,
      key: project.key,
      genre: style,
      mood,
      seed,
      durationBars: options.durationBars ?? project.durationBars,
      musicPlan,
      existingTracks: existingTrackRefs(project),
      ...generationSignal(options),
    });
    const targetTrackIds = intent.instrumentRoles.map((role) => role.trackId);
    const merged = mergeGeneratedClipsIntoProject(
      project,
      generated as unknown as MusicProject,
      targetTrackIds,
      options.targetSections
    );
    const culled = options.targetSections || options.targetTrackIds
      ? merged
      : cullEmptyGeneratedTracks(merged);
    const polished = finishGeneratedProject({
      ...culled,
      id: project.id,
      arrangement: project.arrangement,
      durationBars: intent.totalBars,
      metadata: {
        ...(project.metadata ?? {}),
        ...(merged.metadata ?? {}),
        coreMusicIntent: intent as unknown as JsonValue,
        coreMusicDNA: (intent.dna ?? merged.metadata?.coreMusicDNA) as unknown as JsonValue,
        ...(intent.harmonyFallbackReason
          ? { harmonyFallbackReason: intent.harmonyFallbackReason }
          : {}),
      },
    }, style);
    return preserveExistingMixer(project, polished);
  }

  const storedIntent = getStoredIntent(project);
  if (hasTargets && storedIntent) {
    const regenParams: Parameters<typeof regenerateFromIntent>[0] = {
      intent: storedIntent,
      ...generationSignal(options)
    };
    if (options.targetTrackIds) regenParams.targetTrackIds = options.targetTrackIds;
    if (options.targetSections) regenParams.targetSectionIds = options.targetSections;
    const { project: genResult } = regenerateFromIntent(regenParams);
    return finishGeneratedProject(
      mergeGeneratedClipsIntoProject(
        project, genResult as unknown as MusicProject,
        options.targetTrackIds, options.targetSections
      ),
      style,
    );
  }

  const { project: result, intent } = generateSongFromParams({
    tempo: project.bpm,
    key: project.key,
    genre: style,
    mood,
    seed: options.seed,
    durationBars: options.durationBars ?? project.durationBars,
    ...generationSignal(options),
  });

  const fullResult = {
    ...(result as unknown as MusicProject),
    metadata: {
      ...(project.metadata ?? {}),
      ...((result as unknown as MusicProject).metadata ?? {}),
      coreMusicIntent: intent as unknown as Record<string, unknown>,
      coreMusicDNA: (intent.dna ?? (result as any).metadata?.coreMusicDNA) as unknown as Record<string, unknown>,
    },
  } as unknown as MusicProject;

  if (!hasTargets) return finishGeneratedProject(fullResult, style);

  return finishGeneratedProject(
    mergeGeneratedClipsIntoProject(
      project, fullResult,
      options.targetTrackIds, options.targetSections
    ),
    style
  );
}

export function generateSongStructure(
  project: MusicProject,
  style: MusicStyle,
  mood: string,
  options: GenerateMidiOptions = {}
): MusicProject {
  if (resolveMusicPlan(project, options)) {
    return generateProjectMidi(project, { ...options, style, mood });
  }

  const hasTargets = (options.targetTrackIds?.length ?? 0) > 0 || (options.targetSections?.length ?? 0) > 0;

  const { project: result, intent } = generateSongFromParams({
    tempo: project.bpm,
    key: project.key,
    genre: style,
    mood,
    seed: options.seed ?? Date.now(),
    durationBars: options.durationBars ?? project.durationBars,
    ...generationSignal(options),
  });

  const fullResult = {
    ...(result as unknown as MusicProject),
    metadata: {
      ...(project.metadata ?? {}),
      ...((result as unknown as MusicProject).metadata ?? {}),
      coreMusicIntent: intent as unknown as Record<string, unknown>,
      coreMusicDNA: (intent.dna ?? (result as any).metadata?.coreMusicDNA) as unknown as Record<string, unknown>,
    },
  } as unknown as MusicProject;

  if (!hasTargets) return finishGeneratedProject(fullResult, style);

  return finishGeneratedProject(
    mergeGeneratedClipsIntoProject(
      project, fullResult,
      options.targetTrackIds, options.targetSections
    ),
    style
  );
}

export function ensureArrangement(_project: MusicProject): void {
  // Arrangement is handled by core-music internally
}

// ---------------------------------------------------------------------------
// MIDI patch system — ported from archive with self-contained helpers
// ---------------------------------------------------------------------------

interface MidiPatchRange {
  startBar?: number;
  lengthBars?: number;
  endBar?: number;
  midi?: number[];
}

interface MidiPatchOperationRemoveNotes { type: 'remove_notes'; range: MidiPatchRange }
interface MidiPatchOperationAddNotes { type: 'add_notes'; notes: MidiNoteEvent[] }
interface MidiPatchOperationChangeVelocity { type: 'change_velocity'; range?: MidiPatchRange; delta: number }
interface MidiPatchOperationChangeDensity { type: 'change_density'; range?: MidiPatchRange; percent: number }
interface MidiPatchOperationMuteRange { type: 'mute_range'; range: MidiPatchRange }

type MidiPatchOperation =
  | MidiPatchOperationRemoveNotes
  | MidiPatchOperationAddNotes
  | MidiPatchOperationChangeVelocity
  | MidiPatchOperationChangeDensity
  | MidiPatchOperationMuteRange;

interface PatchSectionConfig {
  id: string;
  section: string;
  barStart: number;
  barLength: number;
}

export interface GenerateMidiPatchInput {
  track: Track;
  section: PatchSectionConfig;
  existingNotes: MidiNoteEvent[];
  changes: Record<string, unknown>;
}

export interface GenerateMidiPatchResult {
  operations: MidiPatchOperation[];
  operation: string;
  barsModified: number;
}

interface MidiPatchBounds {
  startBar: number;
  lengthBars: number;
}

interface MidiPatchApplicationStats {
  notesAdded: number;
  notesRemoved: number;
  velocityChanges: number;
}

function clamp(v: number, lo: number, hi: number): number {
  return Math.min(Math.max(v, lo), hi);
}

function normalizePatchPercent(value: unknown): number {
  if (typeof value !== 'number' || !Number.isFinite(value)) return 0;
  return Math.abs(value) > 1 ? value / 100 : value;
}

function normalizePatchRange(range: unknown): MidiPatchRange | undefined {
  if (typeof range !== 'object' || range === null) return undefined;
  const r = range as Record<string, unknown>;
  const midi = Array.isArray(r.midi) ? r.midi.filter((v): v is number => typeof v === 'number') : undefined;
  return {
    ...(typeof r.startBar === 'number' ? { startBar: r.startBar } : {}),
    ...(typeof r.lengthBars === 'number' ? { lengthBars: r.lengthBars } : {}),
    ...(typeof r.endBar === 'number' ? { endBar: r.endBar } : {}),
    ...(midi && midi.length > 0 ? { midi } : {}),
  };
}

function patchBaselineNumber(changes: Record<string, unknown>, key: 'patchBaselineIntensity' | 'patchBaselineNoteDensity', fallback: number): number {
  const raw = changes[key];
  return typeof raw === 'number' && Number.isFinite(raw) ? raw : fallback;
}

function normalizePatchVelocityDelta(changes: Record<string, unknown>, track: Track): number {
  if (typeof changes.velocityDelta === 'number' && Number.isFinite(changes.velocityDelta)) {
    // Accept 0–1 deltas from NL patches and scale to MIDI 1–127
    const d = changes.velocityDelta;
    return Math.abs(d) <= 1 ? Math.round(d * 127) : d;
  }
  if (track.type === 'drums' || track.type === 'percussion') {
    if (changes.punchier === true || changes.operation === 'punchier') return Math.round(0.14 * 127);
    if (typeof changes.intensity === 'number' && Number.isFinite(changes.intensity)) {
      const current = patchBaselineNumber(changes, 'patchBaselineIntensity', typeof track.midiData?.intensity === 'number' ? track.midiData.intensity : 0.72);
      return Math.round((changes.intensity - current) * 0.24 * 127);
    }
  }
  return 0;
}

function normalizePatchDensityDelta(changes: Record<string, unknown>, track: Track): number {
  if (typeof changes.densityDelta === 'number' && Number.isFinite(changes.densityDelta)) {
    return normalizePatchPercent(changes.densityDelta);
  }
  if (typeof changes.noteDensity === 'number' && Number.isFinite(changes.noteDensity)) {
    const current = patchBaselineNumber(changes, 'patchBaselineNoteDensity', typeof track.midiData?.noteDensity === 'number' ? track.midiData.noteDensity : 0.58);
    return changes.noteDensity - current;
  }
  if ((track.type === 'drums' || track.type === 'percussion') && (changes.punchier === true || changes.operation === 'punchier')) {
    return 0.14;
  }
  return 0;
}

function noteInPatchRange(note: MidiNoteEvent, range: MidiPatchRange | undefined, bounds: MidiPatchBounds): boolean {
  if (!range) return true;
  const startBar = range.startBar ?? bounds.startBar;
  const endBar = range.endBar ?? (range.lengthBars !== undefined ? startBar + range.lengthBars : bounds.startBar + bounds.lengthBars);
  const startTime = startBar - 1;
  const endTime = endBar - 1;
  const noteTime = typeof note.time === 'number' ? note.time : startTime;
  if (noteTime < startTime || noteTime >= endTime) return false;
  if (range.midi?.length) return range.midi.includes(typeof note.midi === 'number' ? note.midi : note.pitch);
  return true;
}

function noteExists(notes: MidiNoteEvent[], candidate: MidiNoteEvent): boolean {
  return notes.some(
    (n) =>
      (typeof n.midi === 'number' ? n.midi : n.pitch) === (typeof candidate.midi === 'number' ? candidate.midi : candidate.pitch) &&
      Math.abs((typeof n.time === 'number' ? n.time : 0) - (typeof candidate.time === 'number' ? candidate.time : 0)) < 0.001
  );
}

function sortPatchedNotes(notes: MidiNoteEvent[]): MidiNoteEvent[] {
  return [...notes].sort(
    (a, b) =>
      (typeof a.time === 'number' ? a.time : 0) - (typeof b.time === 'number' ? b.time : 0) ||
      (typeof a.midi === 'number' ? a.midi : a.pitch) - (typeof b.midi === 'number' ? b.midi : b.pitch)
  );
}

function applyMidiPatchDetailed(
  existingNotes: MidiNoteEvent[],
  patch: MidiPatchOperation[],
  bounds: MidiPatchBounds
): { notes: MidiNoteEvent[]; stats: MidiPatchApplicationStats } {
  let notes = [...existingNotes];
  let notesAdded = 0;
  let notesRemoved = 0;
  let velocityChanges = 0;

  for (const op of patch) {
    switch (op.type) {
      case 'remove_notes':
      case 'mute_range': {
        const before = notes.length;
        notes = notes.filter((n) => !noteInPatchRange(n, op.range, bounds));
        notesRemoved += before - notes.length;
        break;
      }
      case 'change_velocity': {
        notes = notes.map((n) => {
          if (!noteInPatchRange(n, op.range, bounds)) return n;
          velocityChanges += 1;
          return { ...n, velocity: clamp(n.velocity + op.delta, 1, 127) };
        });
        break;
      }
      case 'change_density': {
        const percent = normalizePatchPercent(op.percent);
        if (Math.abs(percent) < 0.001) break;
        const rangedNotes = sortPatchedNotes(notes.filter((n) => noteInPatchRange(n, op.range, bounds)));
        if (rangedNotes.length === 0) break;

        if (percent < 0) {
          const removalCount = Math.min(rangedNotes.length, Math.max(1, Math.round(rangedNotes.length * Math.abs(percent))));
          const step = Math.max(1, Math.floor(rangedNotes.length / removalCount));
          const removeIds = new Set(rangedNotes.filter((_, i) => i % step === 0).slice(0, removalCount).map((n) => n.id));
          const before = notes.length;
          notes = notes.filter((n) => !removeIds.has(n.id));
          notesRemoved += before - notes.length;
        } else {
          const addCount = Math.max(1, Math.round(rangedNotes.length * percent));
          const additions: MidiNoteEvent[] = [];
          for (let i = 0; i < addCount; i++) {
            const src = rangedNotes[i % rangedNotes.length]!;
            const offset = i % 2 === 0 ? 0.25 : 0.5;
            const candidate: MidiNoteEvent = {
              ...src,
              id: crypto.randomUUID().slice(0, 16),
              time: typeof src.time === 'number' ? Number((src.time + offset).toFixed(3)) : src.time,
              duration: typeof src.duration === 'number' ? clamp(src.duration * 0.75, 0.05, src.duration) : src.duration,
              velocity: clamp(Math.round(src.velocity * 0.92), 1, 127),
            };
            if (!noteExists(notes, candidate) && !noteExists(additions, candidate)) {
              additions.push(candidate);
            }
          }
          notesAdded += additions.length;
          notes = [...notes, ...additions];
        }
        break;
      }
      case 'add_notes': {
        const additions = op.notes
          .map((n, i) => ({ ...n, id: n.id || crypto.randomUUID().slice(0, 16), velocity: clamp(n.velocity, 1, 127) }))
          .filter((n) => !noteExists(notes, n));
        notesAdded += additions.length;
        notes = [...notes, ...additions];
        break;
      }
    }
  }

  const sorted = sortPatchedNotes(notes);
  const aligned = sorted.map((n) => rebaseNoteTicksToClip(n, bounds.startBar));
  return { notes: aligned, stats: { notesAdded, notesRemoved, velocityChanges } };
}

export function generateMidiPatch(input: GenerateMidiPatchInput): GenerateMidiPatchResult {
  const { track, section, existingNotes, changes } = input;
  const operations: MidiPatchOperation[] = [];

  const velocityDelta = normalizePatchVelocityDelta(changes, track);
  const densityDelta = normalizePatchDensityDelta(changes, track);
  const explicitRemoveRange = normalizePatchRange(changes.removeRange);
  const explicitMuteRange = normalizePatchRange(changes.muteRange);

  if (explicitRemoveRange) operations.push({ type: 'remove_notes', range: explicitRemoveRange });
  if (explicitMuteRange) operations.push({ type: 'mute_range', range: explicitMuteRange });
  if (Math.abs(velocityDelta) >= 0.001) operations.push({ type: 'change_velocity', delta: velocityDelta });
  if (Math.abs(densityDelta) >= 0.001) operations.push({ type: 'change_density', percent: densityDelta });

  const primaryOp = existingNotes.length === 0
    ? 'add_notes'
    : Math.abs(velocityDelta) >= Math.abs(densityDelta) ? 'change_velocity' : 'change_density';

  return { operations, operation: primaryOp, barsModified: section.barLength };
}

export function applyMidiPatchWithStats(
  existingNotes: MidiNoteEvent[],
  patch: unknown[] | undefined,
  bounds: { startBar: number; lengthBars: number }
): { notes: MidiNoteEvent[]; stats: MidiPatchApplicationStats } {
  if (!patch || patch.length === 0) {
    return { notes: existingNotes, stats: { notesAdded: 0, notesRemoved: 0, velocityChanges: 0 } };
  }
  return applyMidiPatchDetailed(existingNotes, patch as MidiPatchOperation[], bounds);
}
