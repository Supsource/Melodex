import { barsToSeconds, beatsPerBarFromProject } from '../../common/audioRender';
import { attackReleaseBarsInClipWindow } from '../../common/midiSchedule';
import { getProjectLength } from '../../common/project';
import { getTrackClips } from '../../common/tracks';
import { resolveClipNotes } from '../../common/patterns';
import type { MusicProject, Track, TrackType } from '../../common/types';

export const NEURAL_DRUMS_RENDERER = 'neural:drums:v1';
export const NEURAL_MODEL_VERSION = 'drums-v1';

const DRUM_TYPES = new Set<TrackType>(['drums', 'kick', 'snare', 'hihat', 'clap', 'percussion']);

export function isDrumFamilyTrack(track: Track): boolean {
  if (DRUM_TYPES.has(track.type)) return true;
  const id = (track.instrumentId ?? '').toLowerCase();
  const name = (track.name ?? '').toLowerCase();
  return (
    id.includes('drum') ||
    id.includes('kit') ||
    id.includes('vinyl') ||
    name.includes('drum') ||
    name.includes('kit') ||
    name.includes('vinyl')
  );
}

export function isNeuralDrumTrack(track: Track): boolean {
  return (track.rendererId ?? '').startsWith('neural:drums');
}

function mulberry32(seed: number): () => number {
  let a = seed >>> 0;
  return () => {
    a += 0x6d2b79f5;
    let t = a;
    t = Math.imul(t ^ (t >>> 15), t | 1);
    t ^= t + Math.imul(t ^ (t >>> 7), t | 61);
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
}

type HitKind = 'kick' | 'snare' | 'hat' | 'openhat' | 'clap' | 'perc';

function classifyHit(pitch: number): HitKind {
  const p = Math.round(pitch);
  if (p === 42 || p === 44) return 'hat';
  if (p === 46) return 'openhat';
  if (p === 39) return 'clap';
  if (p === 38 || p === 40 || p === 37) return 'snare';
  if (p === 35 || p === 36 || p < 40) return 'kick';
  if (p >= 41 && p <= 45) return 'snare';
  if (p >= 46 && p <= 51) return 'hat';
  return 'perc';
}

function addAt(buf: Float32Array, i: number, v: number): void {
  if (i >= 0 && i < buf.length) buf[i] = (buf[i] ?? 0) + v;
}

function synthKick(L: Float32Array, R: Float32Array, sr: number, t: number, vel: number, rng: () => number): void {
  const start = Math.floor(t * sr);
  const n = Math.floor(0.28 * sr);
  for (let i = 0; i < n; i++) {
    const u = i / sr;
    const env = Math.exp(-u * (5.2 - vel * 1.6));
    const freq = 52 + vel * 28 - u * (140 + vel * 40);
    const body = Math.sin(2 * Math.PI * Math.max(28, freq) * u) * env;
    const click = (rng() * 2 - 1) * Math.exp(-u * 90) * 0.42 * vel;
    const s = Math.tanh((body * 1.15 + click) * (0.7 + vel * 0.55)) * 0.95;
    addAt(L, start + i, s);
    addAt(R, start + i, s * 0.97);
  }
}

function synthSnare(L: Float32Array, R: Float32Array, sr: number, t: number, vel: number, rng: () => number): void {
  const start = Math.floor(t * sr);
  const n = Math.floor(0.22 * sr);
  for (let i = 0; i < n; i++) {
    const u = i / sr;
    const tone = Math.sin(2 * Math.PI * 190 * u) * Math.exp(-u * 18) * 0.35;
    const noise = (rng() * 2 - 1) * Math.exp(-u * (7 + (1 - vel) * 6));
    const s = Math.tanh((tone + noise * 0.85) * (0.55 + vel * 0.7)) * 0.72;
    const w = 0.15 * vel;
    addAt(L, start + i, s * (1 - w));
    addAt(R, start + i, s * (1 + w));
  }
}

function synthHat(L: Float32Array, R: Float32Array, sr: number, t: number, vel: number, rng: () => number, open: boolean): void {
  const start = Math.floor(t * sr);
  const n = Math.floor((open ? 0.28 : 0.06) * sr);
  const decay = open ? 9 : 38;
  let hp = 0;
  for (let i = 0; i < n; i++) {
    const u = i / sr;
    const noise = rng() * 2 - 1;
    hp += 0.35 * (noise - hp);
    const s = (noise - hp) * Math.exp(-u * decay) * (0.18 + vel * 0.28);
    const pan = open ? 0.35 : 0.22;
    addAt(L, start + i, s * (1 - pan));
    addAt(R, start + i, s * (1 + pan));
  }
}

function synthClap(L: Float32Array, R: Float32Array, sr: number, t: number, vel: number, rng: () => number): void {
  for (const delay of [0, 0.011, 0.023]) {
    const start = Math.floor((t + delay) * sr);
    const n = Math.floor(0.08 * sr);
    for (let i = 0; i < n; i++) {
      const u = i / sr;
      const s = (rng() * 2 - 1) * Math.exp(-u * 28) * (0.28 + vel * 0.35);
      addAt(L, start + i, s * 0.9);
      addAt(R, start + i, s);
    }
  }
}

function synthPerc(L: Float32Array, R: Float32Array, sr: number, t: number, vel: number, rng: () => number, pitch: number): void {
  const start = Math.floor(t * sr);
  const n = Math.floor(0.14 * sr);
  const f = 120 + (pitch % 24) * 18;
  for (let i = 0; i < n; i++) {
    const u = i / sr;
    const s = Math.sin(2 * Math.PI * f * u) * Math.exp(-u * 14) * (0.2 + vel * 0.25);
    const noise = (rng() * 2 - 1) * Math.exp(-u * 22) * 0.12 * vel;
    addAt(L, start + i, s + noise);
    addAt(R, start + i, (s + noise) * 0.85);
  }
}

function vinylBed(L: Float32Array, R: Float32Array, rng: () => number, amount: number): void {
  let lp = 0;
  for (let i = 0; i < L.length; i++) {
    const crackle = rng() > 0.9992 ? (rng() * 2 - 1) * 0.08 : 0;
    const hiss = (rng() * 2 - 1) * 0.006;
    lp += 0.02 * (hiss - lp);
    const s = (lp + crackle) * amount;
    addAt(L, i, s);
    addAt(R, i, s * 0.92);
  }
}

function saturate(L: Float32Array, R: Float32Array): void {
  for (let i = 0; i < L.length; i++) {
    L[i] = Math.tanh((L[i] ?? 0) * 1.35) * 0.92;
    R[i] = Math.tanh((R[i] ?? 0) * 1.35) * 0.92;
  }
}

export interface DrumStemPcm {
  left: Float32Array;
  right: Float32Array;
  sampleRate: number;
}

/** Deterministic MIDI-conditioned drum stem. Same notes + bpm + seed → same audio. */
export function renderDrumStemPcm(project: MusicProject, track: Track, sampleRate = 44100): DrumStemPcm {
  const seconds = Math.max(1, barsToSeconds(getProjectLength(project), project.bpm) + 1.2);
  const length = Math.max(256, Math.ceil(seconds * sampleRate));
  const left = new Float32Array(length);
  const right = new Float32Array(length);
  const rng = mulberry32(hashString(`${project.id}:${track.id}:${NEURAL_MODEL_VERSION}`));
  const genre = String(project.metadata?.style ?? 'lofi').toLowerCase();
  const vinyl = genre.includes('lofi') || genre.includes('chill') ? 1 : genre.includes('hip') ? 0.45 : 0.12;
  const beatsPerBar = beatsPerBarFromProject(project);

  for (const clip of getTrackClips(track)) {
    if (clip.kind === 'audio' || clip.muted) continue;
    for (const note of resolveClipNotes(clip, project)) {
      const windowed = attackReleaseBarsInClipWindow(clip, note, beatsPerBar);
      if (!windowed) continue;
      const t = barsToSeconds(windowed.attackBars, project.bpm);
      const vel = Math.max(0.15, Math.min(1, (note.velocity ?? 100) / 127));
      const kind = classifyHit(note.pitch ?? 36);
      if (kind === 'kick') synthKick(left, right, sampleRate, t, vel, rng);
      else if (kind === 'snare') synthSnare(left, right, sampleRate, t, vel, rng);
      else if (kind === 'hat') synthHat(left, right, sampleRate, t, vel, rng, false);
      else if (kind === 'openhat') synthHat(left, right, sampleRate, t, vel, rng, true);
      else if (kind === 'clap') synthClap(left, right, sampleRate, t, vel, rng);
      else synthPerc(left, right, sampleRate, t, vel, rng, note.pitch ?? 60);
    }
  }

  vinylBed(left, right, rng, vinyl);
  saturate(left, right);
  return { left, right, sampleRate };
}

export function pcmToAudioBuffer(context: BaseAudioContext, pcm: DrumStemPcm): AudioBuffer {
  const buffer = context.createBuffer(2, pcm.left.length, pcm.sampleRate);
  buffer.getChannelData(0).set(pcm.left);
  buffer.getChannelData(1).set(pcm.right);
  return buffer;
}

export function renderDrumStemBuffer(
  context: BaseAudioContext,
  project: MusicProject,
  track: Track
): AudioBuffer {
  return pcmToAudioBuffer(context, renderDrumStemPcm(project, track, context.sampleRate));
}

function startBufferSourceSafe(
  src: AudioBufferSourceNode,
  context: BaseAudioContext,
  when: number,
  offsetSec: number
): void {
  const buffer = src.buffer;
  if (!buffer) return;
  const now = context.currentTime;
  let startAt = Number.isFinite(when) ? when : now;
  let offset = Math.max(0, offsetSec);
  if (startAt < now) {
    offset += now - startAt;
    startAt = now;
  }
  const remaining = buffer.duration - offset;
  if (remaining <= 0.001) return;
  src.start(startAt, offset, remaining);
}

/** Play a MIDI-conditioned drum stem into an existing mixer node (insert FX / master). */
export function startDrumStemSource(
  context: BaseAudioContext,
  project: MusicProject,
  track: Track,
  destination: AudioNode,
  when: number,
  offsetSec = 0,
  preRendered?: AudioBuffer
): AudioBufferSourceNode {
  const buffer = preRendered ?? renderDrumStemBuffer(context, project, track);
  const src = context.createBufferSource();
  src.buffer = buffer;
  src.connect(destination);
  startBufferSourceSafe(src, context, when, offsetSec);
  return src;
}

export function applyNeuralDrumRenderer(project: MusicProject): MusicProject {
  return {
    ...project,
    tracks: project.tracks.map((track) => {
      if (!isDrumFamilyTrack(track)) return track;
      if ((track.rendererId ?? '').startsWith('sampled:')) return track;
      return { ...track, rendererId: NEURAL_DRUMS_RENDERER };
    }),
    metadata: {
      ...project.metadata,
      neuralDrums: true,
      neuralModel: NEURAL_MODEL_VERSION
    },
    updatedAt: new Date().toISOString()
  };
}

function hashString(s: string): number {
  let h = 2166136261;
  for (let i = 0; i < s.length; i++) {
    h ^= s.charCodeAt(i);
    h = Math.imul(h, 16777619);
  }
  return h >>> 0;
}
