import { z } from "zod";

import { getTrackClips } from "../../../src/common/tracks";
import type { MusicProject, Track } from "../../../src/common/types";

import { PLAYGROUND_MAX_BARS, PLAYGROUND_MAX_TRACKS } from "./playground-limits";

export class InvalidMusicProjectError extends Error {
  constructor(message: string) {
    super(message);
    this.name = "InvalidMusicProjectError";
  }
}

const jsonValueSchema: z.ZodType<unknown> = z.lazy(() =>
  z.union([
    z.string(),
    z.number(),
    z.boolean(),
    z.null(),
    z.array(jsonValueSchema),
    z.record(z.string(), jsonValueSchema),
  ])
);

const midiNoteSchema = z
  .object({
    pitch: z.number().int().min(0).max(127),
    velocity: z.number().min(0).max(127),
    startTick: z.number().optional(),
    durationTicks: z.number().optional(),
    time: z.number().optional(),
    duration: z.number().optional(),
    channel: z.number().optional(),
  })
  .passthrough();

const clipSchema = z
  .object({
    id: z.string().min(1),
    notes: z.array(midiNoteSchema).optional(),
  })
  .passthrough();

const trackSchema = z
  .object({
    id: z.string().min(1),
    name: z.string().min(1),
    type: z.string().min(1),
    clips: z.array(clipSchema).optional(),
    midiData: z
      .object({
        clips: z.array(clipSchema).optional(),
      })
      .passthrough()
      .optional(),
    muted: z.boolean().optional(),
  })
  .passthrough();

const musicProjectBoundarySchema = z
  .object({
    version: z.string().min(1),
    id: z.string().min(1),
    name: z.string().min(1),
    createdAt: z.string().min(1),
    updatedAt: z.string().min(1),
    bpm: z.number().finite().positive(),
    key: z.string().min(1),
    timeSignature: z.string().min(1),
    arrangement: z.array(z.unknown()),
    tracks: z.array(trackSchema).min(1).max(PLAYGROUND_MAX_TRACKS),
    metadata: z.record(z.string(), jsonValueSchema),
    durationBars: z.number().finite().positive().max(PLAYGROUND_MAX_BARS).optional(),
  })
  .passthrough();

function trackNoteCount(track: Track): number {
  return getTrackClips(track).reduce((sum, clip) => sum + (clip.notes?.length ?? 0), 0);
}

export function parseMusicProjectDocument(value: unknown): MusicProject {
  const parsed = musicProjectBoundarySchema.safeParse(value);
  if (!parsed.success) {
    const first = parsed.error.issues[0];
    throw new InvalidMusicProjectError(
      first ? `Invalid MusicProject: ${first.path.join(".") || "root"} ${first.message}` : "Invalid MusicProject."
    );
  }

  const project = parsed.data as unknown as MusicProject;
  const duration = project.durationBars ?? 0;
  if (duration > PLAYGROUND_MAX_BARS) {
    throw new InvalidMusicProjectError(`MusicProject exceeds ${PLAYGROUND_MAX_BARS} bars.`);
  }
  if (project.tracks.length > PLAYGROUND_MAX_TRACKS) {
    throw new InvalidMusicProjectError(`MusicProject exceeds ${PLAYGROUND_MAX_TRACKS} tracks.`);
  }
  return project;
}

export function parseMusicProject(value: unknown): MusicProject {
  const project = parseMusicProjectDocument(value);
  const notes = project.tracks.reduce((sum, track) => sum + trackNoteCount(track), 0);
  if (notes < 1) {
    throw new InvalidMusicProjectError("MusicProject has no playable MIDI notes.");
  }
  return project;
}

export function isMusicProject(value: unknown): value is MusicProject {
  try {
    parseMusicProject(value);
    return true;
  } catch {
    return false;
  }
}
