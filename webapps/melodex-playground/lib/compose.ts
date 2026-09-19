import type { MusicAction, MusicProject } from "../../../src/common/types";
import { PROJECT_VERSION, type JsonValue, type MidiNoteEvent, type Track } from "../../../src/common/types";
import { getTrackClips } from "../../../src/common/tracks";
import { genSongToMusicProject } from "../../../src/core-music/bridge/adapter";
import {
  compileMusicPlanToSongIntent,
  type MusicPlanCompileInput,
} from "../../../src/core-music/bridge/compileMusicPlan";
import { generateSongFromIntent } from "../../../src/core-music/generator/SongGenerator";
import { applyProductionAutomationToProject } from "../../../src/core-music/production-brain/applyProductionPlan";
import { buildSongIntent } from "../../../src/core-music/song-brain/SongBrain";
import type { InstrumentRole, SongIntent } from "../../../src/core-music/types/song";
import { finalizeLaunchGeneration } from "../../../src/services/launchGenerationBaseline";

import { applyPlaygroundEdit, inferPromptHints } from "./edit-intent";
import { parseMusicProject } from "./music-project-schema";
import {
  PLAYGROUND_MAX_TRACKS,
  PLAYGROUND_ROLE_PRIORITY,
  clampPlaygroundBars,
} from "./playground-limits";
import { isDrumTrack } from "./track-roles";

const STYLES = [
  "lofi",
  "hiphop",
  "cinematic",
  "bollywood",
  "edm",
  "jazz",
  "rock",
  "ambient",
  "world",
] as const;

export type PlaygroundComposeMode = "generate" | "edit";

export type PlaygroundComposeInput = {
  prompt: string;
  actions: MusicAction[];
  currentProject?: MusicProject | null;
  seed?: number;
  mode?: PlaygroundComposeMode;
};

function asRecord(value: unknown): Record<string, unknown> | null {
  if (!value || typeof value !== "object" || Array.isArray(value)) {
    return null;
  }
  return value as Record<string, unknown>;
}

function readString(value: unknown): string | undefined {
  return typeof value === "string" && value.trim().length > 0 ? value.trim() : undefined;
}

function readNumber(value: unknown): number | undefined {
  return typeof value === "number" && Number.isFinite(value) ? value : undefined;
}

function normalizeStyle(value: unknown): string {
  const raw = readString(value)?.toLowerCase().replace("lo-fi", "lofi").replace("hip-hop", "hiphop");
  if (raw && (STYLES as readonly string[]).includes(raw)) {
    return raw;
  }
  return "lofi";
}

function isMusicPlan(value: unknown): value is MusicPlanCompileInput {
  const record = asRecord(value);
  if (!record) return false;
  return Array.isArray(record.structure) && Array.isArray(record.tracks) && Boolean(asRecord(record.harmony));
}

function capMusicPlan(plan: MusicPlanCompileInput, durationBars: number): MusicPlanCompileInput {
  const structure = plan.structure.map((entry) => ({
    ...entry,
    bars: Math.max(2, Math.round(entry.bars)),
  }));
  const total = structure.reduce((sum, entry) => sum + entry.bars, 0);
  const scaled =
    total <= durationBars || total === 0
      ? structure
      : structure.map((entry) => ({
          ...entry,
          bars: Math.max(2, Math.round((entry.bars * durationBars) / total)),
        }));
  return {
    ...plan,
    structure: scaled,
    tracks: plan.tracks.slice(0, PLAYGROUND_MAX_TRACKS),
  };
}

function capInstrumentRoles(roles: InstrumentRole[]): InstrumentRole[] {
  if (roles.length <= PLAYGROUND_MAX_TRACKS) {
    return roles;
  }
  const ranked = [...roles].sort((left, right) => {
    const leftRank = PLAYGROUND_ROLE_PRIORITY.indexOf(
      left.role as (typeof PLAYGROUND_ROLE_PRIORITY)[number]
    );
    const rightRank = PLAYGROUND_ROLE_PRIORITY.indexOf(
      right.role as (typeof PLAYGROUND_ROLE_PRIORITY)[number]
    );
    return (leftRank === -1 ? 99 : leftRank) - (rightRank === -1 ? 99 : rightRank);
  });
  return ranked.slice(0, PLAYGROUND_MAX_TRACKS);
}

function readStoredIntent(project: MusicProject | null | undefined): SongIntent | null {
  const raw = project?.metadata?.coreMusicIntent;
  const record = asRecord(raw);
  if (!record || !Array.isArray(record.sections) || !Array.isArray(record.instrumentRoles)) {
    return null;
  }
  return raw as unknown as SongIntent;
}

function intentFromProject(project: MusicProject, prompt: string, seed: number): SongIntent {
  const hints = inferPromptHints(prompt);
  return buildSongIntent({
    tempo: project.bpm || hints.bpm || 90,
    key: project.key || hints.key || "A Minor",
    genre: normalizeStyle(project.metadata?.style ?? hints.style),
    mood: readString(project.metadata?.mood) ?? hints.mood ?? "chill",
    seed,
    durationBars: clampPlaygroundBars(project.durationBars),
  });
}

function scaleDrumVelocities(project: MusicProject, factor: number): MusicProject {
  const scaleNotes = (notes: MidiNoteEvent[]): MidiNoteEvent[] =>
    notes.map((note) => ({
      ...note,
      velocity: Math.max(1, Math.min(127, Math.round(note.velocity * factor))),
    }));

  const tracks = project.tracks.map((track) => {
    if (!isDrumTrack(track)) {
      return track;
    }
    const clips = getTrackClips(track).map((clip) => ({
      ...clip,
      notes: scaleNotes(clip.notes ?? []),
    }));
    return {
      ...track,
      clips,
      midiData: {
        ...(track.midiData ?? {}),
        clips,
      },
    };
  });

  return { ...project, tracks };
}

function applyPromptPerformance(project: MusicProject, prompt: string): MusicProject {
  const lower = prompt.toLowerCase();
  if (/\b(punchier|punchy|punch|harder)\b/.test(lower)) {
    return scaleDrumVelocities(project, 1.28);
  }
  if (/\bwarmer\b/.test(lower) && /\bbass\b/.test(lower)) {
    const tracks = project.tracks.map((track) => {
      if (track.type !== "bass" && track.role !== "bass") {
        return track;
      }
      return { ...track, gmProgram: track.gmProgram === 33 ? 34 : track.gmProgram };
    });
    return { ...project, tracks };
  }
  return project;
}

function trimProjectToPlaygroundLimits(project: MusicProject): MusicProject {
  const maxBars = clampPlaygroundBars(project.durationBars);
  const ranked = [...project.tracks].sort((left, right) => {
    const rank = (track: Track) => {
      if (isDrumTrack(track)) return 0;
      if (track.type === "bass" || track.role === "bass") return 1;
      if (track.role === "harmony" || track.type === "piano") return 2;
      if (track.role === "lead" || track.type === "lead") return 3;
      return 4;
    };
    return rank(left) - rank(right);
  });
  const tracks = ranked.slice(0, PLAYGROUND_MAX_TRACKS).map((track) => {
    const clips = getTrackClips(track)
      .filter((clip) => (clip.startBar ?? clip.barStart ?? 1) <= maxBars)
      .map((clip) => ({
        ...clip,
        notes: (clip.notes ?? []).filter((note) => {
          const start = (clip.startBar ?? 1) + (note.startTick ?? 0) / (480 * 4);
          return start < maxBars + 1;
        }),
      }));
    return {
      ...track,
      clips,
      midiData: {
        ...(track.midiData ?? {}),
        clips,
      },
    };
  });
  const arrangement = (project.arrangement ?? []).filter((section) => section.startBar <= maxBars);
  return {
    ...project,
    tracks,
    arrangement,
    durationBars: Math.min(maxBars, project.durationBars ?? maxBars),
  };
}

function toMusicProject(
  generated: ReturnType<typeof genSongToMusicProject>,
  intent: SongIntent,
  name: string,
  existing?: MusicProject | null
): MusicProject {
  const now = new Date().toISOString();
  const tracks = (generated.tracks as Track[]).map((track) => ({
    ...track,
    volume: track.volume === 0 ? 1 : track.volume,
    midiData: {
      ...(track.midiData ?? {}),
      clips: getTrackClips(track),
    },
  }));
  return finalizeLaunchGeneration({
    version: existing?.version ?? PROJECT_VERSION,
    id: existing?.id ?? generated.id,
    name,
    createdAt: existing?.createdAt ?? generated.createdAt,
    updatedAt: now,
    bpm: generated.bpm,
    key: generated.key,
    timeSignature: generated.timeSignature,
    arrangement: generated.arrangement as MusicProject["arrangement"],
    tracks,
    metadata: {
      ...(existing?.metadata ?? {}),
      ...generated.metadata,
      style: intent.genre,
      mood: intent.mood,
      playground: true,
      coreMusicIntent: intent as unknown as JsonValue,
    },
    durationBars: generated.durationBars,
  });
}

function capIntentToPlayground(intent: SongIntent): SongIntent {
  const maxBars = clampPlaygroundBars(intent.totalBars);
  const sections: SongIntent["sections"] = [];
  let used = 0;
  for (const section of intent.sections) {
    if (used >= maxBars) break;
    const remaining = maxBars - used;
    if (remaining < 4 && sections.length > 0) break;
    const length = Math.min(section.length, Math.max(4, remaining));
    sections.push({
      ...section,
      startBar: used + 1,
      length,
    });
    used += length;
  }
  return {
    ...intent,
    sections: sections.length > 0 ? sections : intent.sections.slice(0, 1),
    instrumentRoles: capInstrumentRoles(intent.instrumentRoles),
    totalBars: sections.reduce((sum, section) => sum + section.length, 0) || maxBars,
  };
}

function generateFromIntent(intent: SongIntent, name: string, existing?: MusicProject | null): MusicProject {
  const capped = capIntentToPlayground(intent);
  const song = generateSongFromIntent(capped);
  const raw = genSongToMusicProject(song, name);
  const withProduction = applyProductionAutomationToProject(raw as unknown as MusicProject, capped);
  return toMusicProject(withProduction as ReturnType<typeof genSongToMusicProject>, capped, name, existing);
}

function buildCreateIntent(input: PlaygroundComposeInput): { intent: SongIntent; name: string } {
  const createSong = input.actions.find((action) => action.type === "create_song");
  const parameters = createSong?.parameters ?? {};
  const current = input.currentProject ?? null;
  const hints = inferPromptHints(input.prompt);
  const genre = normalizeStyle(parameters.style ?? parameters.genre ?? current?.metadata?.style ?? hints.style);
  const mood = readString(parameters.mood) ?? readString(current?.metadata?.mood) ?? hints.mood ?? "chill";
  const tempo = readNumber(parameters.bpm) ?? hints.bpm ?? current?.bpm ?? 90;
  const key = readString(parameters.key) ?? hints.key ?? current?.key ?? "A Minor";
  const durationBars = clampPlaygroundBars(readNumber(parameters.lengthBars) ?? current?.durationBars);
  const seed = input.seed ?? Date.now() % 1_000_000;
  const planValue = parameters.musicPlan;
  const intent = isMusicPlan(planValue)
    ? compileMusicPlanToSongIntent(capMusicPlan(planValue, durationBars), seed)
    : buildSongIntent({
        tempo,
        key,
        genre,
        mood,
        seed,
        durationBars,
      });
  return { intent, name: readString(parameters.name) ?? "Playground song" };
}

export function composePlaygroundProject(input: PlaygroundComposeInput): MusicProject {
  const mode: PlaygroundComposeMode = input.mode ?? (input.currentProject?.tracks.length ? "edit" : "generate");
  const current = input.currentProject ?? null;

  if (mode === "edit") {
    if (!current || current.tracks.length === 0) {
      throw new Error("Load a generated project before editing.");
    }
    const seed = input.seed ?? Date.now() % 1_000_000;
    const base = readStoredIntent(current) ?? intentFromProject(current, input.prompt, seed);
    const { intent } = applyPlaygroundEdit(base, input.prompt, input.actions);
    const generated = generateFromIntent(intent, current.name ?? "Playground song", current);
    return parseMusicProject(
      trimProjectToPlaygroundLimits(applyPromptPerformance(generated, input.prompt))
    );
  }

  const { intent, name } = buildCreateIntent(input);
  const generated = generateFromIntent(intent, name, mode === "generate" ? null : current);
  return parseMusicProject(trimProjectToPlaygroundLimits(applyPromptPerformance(generated, input.prompt)));
}
