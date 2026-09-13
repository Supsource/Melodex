import { defaultInstrumentForTrackType } from '../common/audio';
import { arrangementFromUnknown, ensureProjectArrangement } from '../common/project';
import { barsToTicks, midiChannelForTrackType } from '../common/clips';
import { TRACK_COLORS } from '../common/trackColors';
import { cleanupProjectTracks, getTrackClips, syncProjectTracks, syncTrackClips } from '../common/tracks';
import { PROJECT_VERSION } from '../common/types';
import type {
  ArrangementSection,
  JsonValue,
  MidiNoteEvent,
  MusicAction,
  MusicProject,
  MusicStyle,
  Track,
  TrackMidiData,
  TrackType
} from '../common/types';
import { applyActionsToProject, humanizeLabel, type ApplyActionsOptions } from './projectComposer';
import { suggestBpmForGenre, getChordStyle } from '../music/genreTemplates';

export interface AIPlanNote {
  id?: string;
  pitch: number | string;
  midi?: number;
  time: number;
  velocity: number;
  duration: number;
  startTick?: number;
  durationTicks?: number;
}

export interface AIPlanClip {
  id?: string;
  startBar: number;
  length: number;
  lengthBars?: number;
  section?: ArrangementSection;
  sectionId?: string;
  pattern?: string;
  notes: AIPlanNote[];
}

export interface AIPlanTrack {
  id?: string;
  trackType: TrackType;
  name?: string;
  clips: AIPlanClip[];
  instrumentId?: Track['instrumentId'];
  color?: string;
  volume?: number;
  pan?: number;
  muted?: boolean;
  solo?: boolean;
  userCreated?: boolean;
  midiData?: Partial<TrackMidiData>;
}

export interface AIProjectPlan {
  tracks: AIPlanTrack[];
}

export interface AIPlanExecutionResult {
  plan: AIProjectPlan;
  project: MusicProject;
}

const DEFAULT_BPM = 85;
const DEFAULT_KEY = 'A Minor';
const DEFAULT_TIME_SIGNATURE = '4/4';
const DEFAULT_DURATION_BARS = 32;

const DEFAULT_TRACK_COLORS = TRACK_COLORS;

const TRACK_LABELS: Record<TrackType, string> = {
  drums: 'Drums',
  kick: 'Kick',
  snare: 'Snare',
  hihat: 'Hi-Hat',
  clap: 'Clap',
  percussion: 'Percussion',
  bass: 'Bass',
  sub_bass: 'Sub Bass',
  synth_bass: 'Synth Bass',
  piano: 'Piano',
  electric_piano: 'Electric Piano',
  organ: 'Organ',
  pads: 'Pads',
  ambient_pad: 'Ambient Pad',
  choir_pad: 'Choir Pad',
  lead: 'Lead',
  synth_lead: 'Synth Lead',
  pluck: 'Pluck',
  guitar: 'Guitar',
  acoustic_guitar: 'Acoustic Guitar',
  electric_guitar: 'Electric Guitar',
  synth: 'Synth',
  strings: 'Strings',
  violin: 'Violin',
  cello: 'Cello',
  ambient: 'Ambient',
  vocals: 'Vocals',
  fx: 'FX',
  riser: 'Riser',
  impact: 'Impact',
  noise: 'Noise',
  other: 'Track',
  audio: 'Audio',
  bansuri: 'Bansuri',
  flute: 'Flute',
  sitar: 'Sitar'
};

function defaultTemplateForTrack(type: TrackType): NonNullable<TrackMidiData['template']> {
  if (type === 'drums' || type === 'percussion' || type === 'lead') {
    return 'hiphop';
  }

  if (type === 'strings' || type === 'ambient') {
    return 'cinematic';
  }

  return 'lofi';
}

function normalizeStyle(value: JsonValue | undefined): MusicStyle | undefined {
  if (typeof value !== 'string') {
    return undefined;
  }

  const normalized = value.toLowerCase();
  if (normalized.includes('bollywood') || normalized.includes('desi') || normalized.includes('indian')) return 'bollywood';
  if (normalized.includes('edm') || normalized.includes('house') || normalized.includes('trance') || normalized.includes('electro') || normalized.includes('dubstep')) return 'edm';
  if (normalized.includes('jazz') || normalized.includes('swing') || normalized.includes('bebop')) return 'jazz';
  if (normalized.includes('rock') || normalized.includes('metal') || normalized.includes('punk') || normalized.includes('grunge')) return 'rock';
  if (normalized.includes('ambient') || normalized.includes('drone') || normalized.includes('space')) return 'ambient';
  if (normalized.includes('world') || normalized.includes('ethnic') || normalized.includes('folk') || normalized.includes('tribal')) return 'world';
  if (normalized.includes('cinematic') || normalized.includes('orchestra') || normalized.includes('score') || normalized.includes('epic')) return 'cinematic';
  if (normalized.includes('hip') || normalized.includes('trap') || normalized.includes('boom')) return 'hiphop';
  return 'lofi';
}

function durationBarsFromCreateSongParams(
  params: Record<string, JsonValue>,
  existingProject?: MusicProject
): number {
  if (typeof params.lengthBars === 'number' && Number.isFinite(params.lengthBars)) {
    return Math.max(8, Math.round(params.lengthBars));
  }
  const musicPlan = params.musicPlan;
  if (musicPlan && typeof musicPlan === 'object' && !Array.isArray(musicPlan)) {
    const plan = musicPlan as Record<string, JsonValue>;
    if (Array.isArray(plan.structure)) {
      const structureBars = plan.structure.reduce((sum: number, entry: unknown) => {
        if (entry && typeof entry === 'object' && !Array.isArray(entry)) {
          const bars = (entry as { bars?: unknown }).bars;
          if (typeof bars === 'number' && Number.isFinite(bars)) {
            return sum + Math.max(1, Math.round(bars));
          }
        }
        return sum;
      }, 0);
      if (structureBars > 0) return Math.max(8, structureBars);
    }
    const tempo =
      typeof plan.tempo === 'number'
        ? plan.tempo
        : typeof params.bpm === 'number'
          ? params.bpm
          : 0;
    if (typeof plan.durationMinutes === 'number' && tempo > 0) {
      return Math.max(8, Math.round((plan.durationMinutes * tempo) / 4));
    }
  }
  return existingProject?.durationBars ?? DEFAULT_DURATION_BARS;
}

export function createProject(
  params: Record<string, JsonValue>,
  existingProject?: MusicProject
): MusicProject {
  const now = new Date().toISOString();
  const style = normalizeStyle(params.genre ?? params.style) ?? existingProject?.metadata.style ?? 'lofi';
  const token = style + ':' + Date.now();
  
  let bpmValue: number;
  if (typeof params.bpm === 'number') {
    bpmValue = params.bpm;
  } else if (existingProject?.bpm) {
    bpmValue = existingProject.bpm;
  } else {
    bpmValue = suggestBpmForGenre(style as string, token);
  }
  
  const key = typeof params.key === 'string' && params.key.trim().length > 0 ? params.key : existingProject?.key ?? DEFAULT_KEY;
  const timeSignature =
    typeof params.timeSignature === 'string' && params.timeSignature.trim().length > 0
      ? params.timeSignature
      : existingProject?.timeSignature ?? DEFAULT_TIME_SIGNATURE;
  const durationBars = durationBarsFromCreateSongParams(params, existingProject);

  return {
    version: existingProject?.version ?? PROJECT_VERSION,
    id: crypto.randomUUID(),
    name: existingProject?.name ?? 'Untitled Project',
    createdAt: now,
    updatedAt: now,
    bpm: bpmValue,
    key,
    timeSignature,
    arrangement: arrangementFromUnknown(params.arrangement).length > 0
      ? arrangementFromUnknown(params.arrangement)
      : existingProject?.arrangement ?? [
        { id: 'section-1-intro', type: 'intro', startBar: 1, length: 4 },
        { id: 'section-2-verse', type: 'verse', startBar: 5, length: 8 },
        { id: 'section-3-chorus', type: 'chorus', startBar: 13, length: 8 },
        { id: 'section-4-outro', type: 'outro', startBar: 21, length: 4 }
      ],
    tracks: [],
    metadata: {
      template: 'default',
      style,
      sceneLabels: ['intro', 'verse', 'chorus', 'bridge', 'outro']
    },
    durationBars,
    ...(existingProject?.filePath ? { filePath: existingProject.filePath } : {})
  };
}

function midiToPitch(midi: number): string {
  const noteNames = ['C', 'C#', 'D', 'D#', 'E', 'F', 'F#', 'G', 'G#', 'A', 'A#', 'B'];
  const note = noteNames[((midi % 12) + 12) % 12] ?? 'C';
  const octave = Math.floor(midi / 12) - 1;
  return `${note}${octave}`;
}

function normalizePlanNote(note: AIPlanNote, channelOverride?: number): MidiNoteEvent {
  const midi =
    typeof note.midi === 'number'
      ? note.midi
      : typeof note.pitch === 'number'
        ? note.pitch
        : 60;

  const time = typeof note.time === 'number' && Number.isFinite(note.time) ? note.time : undefined;
  const duration =
    typeof note.duration === 'number' && Number.isFinite(note.duration) && note.duration > 0
      ? note.duration
      : undefined;
  const velocity =
    typeof note.velocity === 'number' && Number.isFinite(note.velocity) ? note.velocity : 100;

  const resolvedTime = time ?? 0;
  const resolvedDuration = duration ?? 0.2;

  return {
    id: note.id ?? crypto.randomUUID(),
    midi,
    pitch: midi,
    ...(time !== undefined ? { time } : {}),
    velocity,
    ...(duration !== undefined ? { duration } : {}),
    startTick: typeof note.startTick === 'number' ? note.startTick : barsToTicks(resolvedTime),
    durationTicks: typeof note.durationTicks === 'number' ? note.durationTicks : Math.max(1, barsToTicks(resolvedDuration)),
    channel: channelOverride ?? 0
  };
}

function normalizePlanTrack(
  trackPlan: AIPlanTrack,
  existingTrack?: Track
): Track {
  const type = trackPlan.trackType;
  const midiData: TrackMidiData = {
    clips: [],
    template: trackPlan.midiData?.template ?? existingTrack?.midiData?.template ?? defaultTemplateForTrack(type),
    noteDensity: trackPlan.midiData?.noteDensity ?? existingTrack?.midiData?.noteDensity ?? 0.58,
    intensity: trackPlan.midiData?.intensity ?? existingTrack?.midiData?.intensity ?? 0.72,
    registerHint: trackPlan.midiData?.registerHint ?? existingTrack?.midiData?.registerHint ?? 'mid'
  };

  const drumComplexity = trackPlan.midiData?.drumComplexity ?? existingTrack?.midiData?.drumComplexity;
  const mood = trackPlan.midiData?.mood ?? existingTrack?.midiData?.mood;
  const harmonicStyle = trackPlan.midiData?.harmonicStyle ?? existingTrack?.midiData?.harmonicStyle;
  const chordProgression = trackPlan.midiData?.chordProgression ?? existingTrack?.midiData?.chordProgression;
  const drumPattern = trackPlan.midiData?.drumPattern ?? existingTrack?.midiData?.drumPattern;
  const velocityProfile = trackPlan.midiData?.velocityProfile ?? existingTrack?.midiData?.velocityProfile;
  const sections = trackPlan.midiData?.sections ?? existingTrack?.midiData?.sections;
  const bassStyle = trackPlan.midiData?.bassStyle ?? existingTrack?.midiData?.bassStyle;
  const padStyle = trackPlan.midiData?.padStyle ?? existingTrack?.midiData?.padStyle;
  const chordStyle = trackPlan.midiData?.chordStyle ?? existingTrack?.midiData?.chordStyle;
  const melodyIdea = trackPlan.midiData?.melodyIdea ?? existingTrack?.midiData?.melodyIdea;

  if (drumComplexity !== undefined) {
    midiData.drumComplexity = drumComplexity;
  }
  if (mood !== undefined) {
    midiData.mood = mood;
  }
  if (harmonicStyle !== undefined) {
    midiData.harmonicStyle = harmonicStyle;
  }
  if (chordProgression !== undefined) {
    midiData.chordProgression = chordProgression;
  }
  if (drumPattern !== undefined) {
    midiData.drumPattern = drumPattern;
  }
  if (velocityProfile !== undefined) {
    midiData.velocityProfile = velocityProfile;
  }
  if (sections !== undefined) {
    midiData.sections = sections;
  }
  if (bassStyle !== undefined) {
    midiData.bassStyle = bassStyle;
  }
  if (padStyle !== undefined) {
    midiData.padStyle = padStyle;
  }
  if (chordStyle !== undefined) {
    midiData.chordStyle = chordStyle;
  }
  if (melodyIdea !== undefined) {
    midiData.melodyIdea = melodyIdea;
  }

  return syncTrackClips({
    id: trackPlan.id ?? existingTrack?.id ?? crypto.randomUUID(),
    name: trackPlan.name ?? existingTrack?.name ?? TRACK_LABELS[type] ?? humanizeLabel(type),
    type,
    clips: [],
    instrumentId: trackPlan.instrumentId ?? existingTrack?.instrumentId ?? defaultInstrumentForTrackType(type),
    color: trackPlan.color ?? existingTrack?.color ?? DEFAULT_TRACK_COLORS[type],
    volume: trackPlan.volume ?? existingTrack?.volume ?? (type === 'drums' ? -3 : type === 'bass' ? -4 : -6),
    pan: trackPlan.pan ?? existingTrack?.pan ?? 0,
    muted: trackPlan.muted ?? existingTrack?.muted ?? false,
    solo: trackPlan.solo ?? existingTrack?.solo ?? false,
    userCreated: trackPlan.userCreated ?? existingTrack?.userCreated ?? false,
    midiData
  });
}

export function buildAIPlan(project: MusicProject): AIProjectPlan {
  return {
    tracks: project.tracks
      .map((track) => {
        const { clips: _ignoredClips, ...midiData } = track.midiData ?? { clips: [] };
        void _ignoredClips;

        return {
          id: track.id,
          trackType: track.type,
          name: track.name,
          ...(track.instrumentId ? { instrumentId: track.instrumentId } : {}),
          color: track.color,
          volume: track.volume,
          pan: track.pan,
          muted: track.muted,
          solo: track.solo,
          ...(typeof track.userCreated === 'boolean' ? { userCreated: track.userCreated } : {}),
          midiData,
          clips: getTrackClips(track).map((clip) => ({
            id: clip.id,
            startBar: clip.startBar,
            length: clip.length ?? clip.lengthBars,
            lengthBars: clip.lengthBars,
            ...(clip.sectionId ? { sectionId: clip.sectionId } : {}),
            section: clip.section,
            pattern: clip.pattern,
            notes: clip.notes.map((note) => ({
              id: note.id,
              pitch: note.pitch,
              midi: note.midi,
              time: note.time,
              velocity: note.velocity,
              duration: note.duration,
              startTick: note.startTick,
              durationTicks: note.durationTicks
            }))
          }))
        };
      })
  };
}

export function applyAIPlan(project: MusicProject, plan: AIProjectPlan): MusicProject {
  const existingTrackMap = new Map(project.tracks.map((track) => [track.id, track]));

  const plannedTracks = plan.tracks.map((trackPlan) => {
    const existingTrack = trackPlan.id ? existingTrackMap.get(trackPlan.id) : undefined;
    const normalizedTrack = normalizePlanTrack(trackPlan, existingTrack);
    const clipChannel = midiChannelForTrackType(trackPlan.trackType);
    const clips = trackPlan.clips.map((clip) => ({
      id: clip.id ?? crypto.randomUUID(),
      trackId: normalizedTrack.id,
      ...(clip.sectionId ? { sectionId: clip.sectionId } : {}),
      startBar: Math.max(1, Math.round(clip.startBar)),
      length: Math.max(1, Math.round(clip.length ?? clip.lengthBars ?? 1)),
      lengthBars: Math.max(1, Math.round(clip.length ?? clip.lengthBars ?? 1)),
      barStart: Math.max(1, Math.round(clip.startBar)),
      barLength: Math.max(1, Math.round(clip.length ?? clip.lengthBars ?? 1)),
      section: clip.section ?? 'verse',
      pattern: clip.pattern ?? 'generated',
      notes: clip.notes.map((n) => normalizePlanNote(n, clipChannel)),
      updatedAt: new Date().toISOString()
    }));

    const existingClipsForTrack: import('@common/types').Clip[] = existingTrack ? getTrackClips(existingTrack) : [];

    const mergedById = new Map<string, import('@common/types').Clip>();
    const noIdClips: import('@common/types').Clip[] = [];

    const considerClip = (c: import('@common/types').Clip) => {
      if (!c.id) {
        noIdClips.push(c);
        return;
      }
      const prev = mergedById.get(c.id);
      if (!prev || c.notes.length > prev.notes.length) {
        mergedById.set(c.id, c);
      }
    };

    for (const c of clips) {
      considerClip(c);
    }
    for (const c of existingClipsForTrack) {
      considerClip(c);
    }

    const uniqueClips = [...mergedById.values(), ...noIdClips].sort((a, b) => a.startBar - b.startBar);

    const planClipCount = trackPlan.clips.length;
    const clipNoteCounts = uniqueClips.map(c => c.notes.length).join(',');
    console.log(`[applyAIPlan] track="${trackPlan.name}" planClips=${planClipCount} uniqueClips=${uniqueClips.length} notesPerClip=[${clipNoteCounts}]`);

    return syncTrackClips({
      ...normalizedTrack,
      clips: uniqueClips,
      midiData: {
        ...(normalizedTrack.midiData ?? {
          clips: [],
          template: 'lofi' as const,
          noteDensity: 0.58,
          intensity: 0.72,
          registerHint: 'mid' as const
        }),
        clips: uniqueClips
      }
    });
  });

  const plannedTrackIds = new Set(plannedTracks.map((track) => track.id));
  
  const preservedTracks = project.tracks.filter((track) => {
    if (!plannedTrackIds.has(track.id)) {
      return true;
    }
    return false;
  });

  return cleanupProjectTracks({
    ...project,
    tracks: [...preservedTracks, ...plannedTracks]
  });
}

function materializePlanProject(generatedProject: MusicProject): AIPlanExecutionResult {
  console.log('[TrackSystem] materializePlanProject START');
  console.log('  generatedProject tracks:', generatedProject.tracks.length);
  for (const track of generatedProject.tracks) {
    console.log(`    - ${track.name} (${track.type}) clips=${track.midiData?.clips?.length ?? 0}`);
  }

  const plan = buildAIPlan(generatedProject);

  return {
    plan,
    project: generatedProject
  };
}

export function createSong(
  project: MusicProject,
  params: Record<string, JsonValue>,
  additionalActions: MusicAction[] = [],
  options: ApplyActionsOptions = {},
  createSongAction?: MusicAction
): AIPlanExecutionResult {
  console.log('[TRACE:aiPlan.createSong] START');
  console.log('[TRACE:aiPlan.createSong] params.tracks:', JSON.stringify(params.tracks));
  console.log('[TRACE:aiPlan.createSong] params.instruments:', JSON.stringify(params.instruments));
  console.log('[TRACE:aiPlan.createSong] createSongAction:', JSON.stringify({
    type: createSongAction?.type,
    instrumentMode: createSongAction?.instrumentMode,
    allowedInstruments: createSongAction?.allowedInstruments
  }));
  
  const baseProject = createProject(params, project);
  console.log('[TRACE:aiPlan.createSong] baseProject created, tracks:', baseProject.tracks.length);
  
  const createSongWithExclusivity: MusicAction = createSongAction ?? { type: 'create_song', parameters: params };
  
  const generatedProject = applyActionsToProject(baseProject, [
    createSongWithExclusivity,
    ...additionalActions
  ], options);
  
  console.log('[TRACE:aiPlan.createSong] after applyActionsToProject:');
  console.log('  tracks count:', generatedProject.tracks.length);
  for (const track of generatedProject.tracks) {
    const clipCount = getTrackClips(track).length;
    const noteCount = getTrackClips(track).reduce((sum, c) => sum + c.notes.length, 0);
    console.log(`  - "${track.name}" (type=${track.type}) clips=${clipCount} notes=${noteCount}`);
  }

  const result = materializePlanProject(generatedProject);
  
  console.log('[TRACE:aiPlan.createSong] final result project tracks:', result.project.tracks.length);
  for (const track of result.project.tracks) {
    const clipCount = getTrackClips(track).length;
    const noteCount = getTrackClips(track).reduce((sum, c) => sum + c.notes.length, 0);
    console.log(`  - "${track.name}" (type=${track.type}) clips=${clipCount} notes=${noteCount}`);
  }
  console.log('[TRACE:aiPlan.createSong] END');

  return result;
}

export function executeAIPlan(
  project: MusicProject,
  actions: MusicAction[],
  options: ApplyActionsOptions = {}
): AIPlanExecutionResult {
  const createSongIndex = actions.findIndex((action) => action.type === 'create_song');

  if (createSongIndex >= 0) {
    const createSongAction = actions[createSongIndex];
    const remainingActions = actions.filter((_, index) => index !== createSongIndex);

    if (createSongAction) {
      const fullCreateSongAction: MusicAction = {
        ...createSongAction,
        type: 'create_song',
        parameters: createSongAction.parameters
      };
      
      return createSong(
        project,
        createSongAction.parameters,
        remainingActions,
        options,
        fullCreateSongAction
      );
    }
  }

  const generatedProject = applyActionsToProject(project, actions, options);
  return materializePlanProject(generatedProject);
}
