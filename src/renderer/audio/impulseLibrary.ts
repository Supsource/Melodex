/**
 * Reverb impulse library.
 *
 * Prefers CC-licensed WAV IRs from `assets/impulses/` (see scripts/fetch-impulses.ts).
 * Until those files are present, generates character-specific synthetic IRs so
 * room / plate / hall no longer share one filtered-noise tail.
 *
 * Also hosts short (50–200 ms) master-bus "vibe" IRs used as mix glue, not reverb.
 */

export type ImpulseKind = 'room' | 'plate' | 'hall';
export type VibeKind = 'lofi' | 'hiphop' | 'pop' | 'edm' | 'cinematic';

const IR_FILES: Record<ImpulseKind, string> = {
  room: 'impulses/room_small.wav',
  plate: 'impulses/plate_studio.wav',
  hall: 'impulses/hall_large.wav'
};

const VIBE_FILES: Record<VibeKind, string> = {
  lofi: 'impulses/vibe/lofi.wav',
  hiphop: 'impulses/vibe/hiphop.wav',
  pop: 'impulses/vibe/pop.wav',
  edm: 'impulses/vibe/edm.wav',
  cinematic: 'impulses/vibe/cinematic.wav'
};

const loaded = new Map<string, AudioBuffer>();
const inflight = new Map<string, Promise<AudioBuffer | null>>();

/**
 * Early-reflection taps as short raised-cosine grains, not held square steps
 * or one-sample spikes. Either of those in a convolver IR reprints a crack
 * on every transient (kicks every bar at typical lofi tempos).
 */
function decayingEarlyTap(
  sampleIndex: number,
  sampleRate: number,
  channel: number,
  windowSec: number,
  spacingSec: number,
  amplitude: number,
  opposite: number
): number {
  const window = windowSec * sampleRate;
  if (sampleIndex < 0 || sampleIndex >= window) return 0;
  const spacing = Math.max(1, Math.round(spacingSec * sampleRate));
  const tap = Math.floor(sampleIndex / spacing);
  const phase = sampleIndex - tap * spacing;
  const grain = Math.max(8, Math.round(sampleRate * 0.0025));
  if (phase >= grain) return 0;
  const sign = tap % 2 === (channel & 1) ? 1 : opposite;
  const tapAmp = amplitude * (1 - (tap * spacing) / window);
  const hann = 0.5 - 0.5 * Math.cos((2 * Math.PI * phase) / grain);
  return sign * tapAmp * hann;
}

/** DC, fade, and a gentle lowpass so loaded/generated IRs cannot click at tap edges. */
function sanitizeImpulseBuffer(buffer: AudioBuffer): void {
  const sr = buffer.sampleRate;
  const fadeIn = Math.max(1, Math.round(sr * 0.001));
  const fadeOut = Math.max(8, Math.round(sr * 0.006));
  const coeff = 0.28;
  for (let ch = 0; ch < buffer.numberOfChannels; ch++) {
    const data = buffer.getChannelData(ch);
    let dc = 0;
    for (let i = 0; i < data.length; i++) dc += data[i] ?? 0;
    dc /= Math.max(1, data.length);
    let lp = 0;
    const last = data.length - 1;
    for (let i = 0; i < data.length; i++) {
      const x = (data[i] ?? 0) - dc;
      lp += coeff * (x - lp);
      let g = 1;
      if (i < fadeIn) g *= i / fadeIn;
      if (last - i < fadeOut) g *= (last - i) / fadeOut;
      data[i] = lp * g;
    }
  }
  peakNormalizeBuffer(buffer, 0.89);
}

/** Keep generated / loaded IRs from adding post-limiter peaks on the master or aux bus. */
function peakNormalizeBuffer(buffer: AudioBuffer, peak = 0.89): void {
  let max = 0;
  for (let ch = 0; ch < buffer.numberOfChannels; ch++) {
    const data = buffer.getChannelData(ch);
    for (let i = 0; i < data.length; i++) {
      max = Math.max(max, Math.abs(data[i] ?? 0));
    }
  }
  if (max < 1e-6) return;
  const gain = peak / max;
  for (let ch = 0; ch < buffer.numberOfChannels; ch++) {
    const data = buffer.getChannelData(ch);
    for (let i = 0; i < data.length; i++) {
      data[i] = (data[i] ?? 0) * gain;
    }
  }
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

/** Deterministic character IR so playback and export share the same tail. */
export function generateCharacterImpulse(
  context: BaseAudioContext,
  kind: ImpulseKind,
  decaySeconds?: number
): AudioBuffer {
  const sampleRate = context.sampleRate;
  const duration =
    decaySeconds ?? (kind === 'room' ? 0.55 : kind === 'plate' ? 1.4 : 2.4);
  const length = Math.max(256, Math.ceil(duration * sampleRate));
  const buffer = context.createBuffer(2, length, sampleRate);
  const rng = mulberry32(kind === 'room' ? 0x51f00d : kind === 'plate' ? 0x91a7e : 0x11a11);

  for (let ch = 0; ch < 2; ch++) {
    const data = buffer.getChannelData(ch);
    let lp = 0;
    let hp = 0;
    for (let i = 0; i < length; i++) {
      const t = i / length;
      const noise = rng() * 2 - 1;
      // One-pole lowpass (diffusion) + highpass (remove rumble).
      const cutoff = kind === 'plate' ? 0.18 : kind === 'room' ? 0.28 : 0.12;
      lp += cutoff * (noise - lp);
      hp = lp - hp * (kind === 'hall' ? 0.995 : 0.98) + hp * 0.002;
      const env =
        kind === 'room'
          ? Math.pow(1 - t, 3.4)
          : kind === 'plate'
            ? Math.pow(1 - t, 2.1) * (0.55 + 0.45 * Math.exp(-t * 8))
            : Math.pow(1 - t, 1.45);
      const early = decayingEarlyTap(i, sampleRate, ch, 0.04, 0.007, 0.35, -0.7);
      const air = kind === 'plate' ? 1.15 : kind === 'hall' ? 0.85 : 1;
      data[i] = (hp * 0.85 + noise * 0.08 + early) * env * air * 2.4;
    }
  }
  sanitizeImpulseBuffer(buffer);
  return buffer;
}

export function impulseKindFromDecay(decaySeconds: number): ImpulseKind {
  if (decaySeconds < 0.9) return 'room';
  if (decaySeconds < 2.0) return 'plate';
  return 'hall';
}

async function decodeAssetWav(context: BaseAudioContext, relativePath: string): Promise<AudioBuffer | null> {
  try {
    let bytes: ArrayBuffer | null = null;
    if (window.electron?.app.readAssetFile) {
      const file = await window.electron.app.readAssetFile(relativePath);
      bytes = file.slice().buffer;
    } else {
      const res = await fetch(`/${relativePath}`);
      if (!res.ok) return null;
      bytes = await res.arrayBuffer();
    }
    if (!bytes || bytes.byteLength < 64) return null;
    const decoded = await (context as AudioContext).decodeAudioData(bytes.slice(0));
    sanitizeImpulseBuffer(decoded);
    return decoded;
  } catch {
    return null;
  }
}

export function getImpulse(
  context: BaseAudioContext,
  kind: ImpulseKind,
  decaySeconds?: number
): AudioBuffer {
  const cacheKey = `${kind}:${Math.round(context.sampleRate)}`;
  const real = loaded.get(cacheKey);
  if (real) return real;
  const synthKey = `${cacheKey}:synth:${Math.round((decaySeconds ?? 0) * 10)}`;
  const cachedSynth = loaded.get(synthKey);
  if (cachedSynth) return cachedSynth;
  const generated = generateCharacterImpulse(context, kind, decaySeconds);
  loaded.set(synthKey, generated);
  void preloadImpulse(context, kind);
  return generated;
}

async function preloadImpulse(context: BaseAudioContext, kind: ImpulseKind): Promise<void> {
  const cacheKey = `${kind}:${Math.round(context.sampleRate)}`;
  if (loaded.has(cacheKey) || inflight.has(cacheKey)) return;
  const task = decodeAssetWav(context, IR_FILES[kind]).then((buf) => {
    if (buf) loaded.set(cacheKey, buf);
    inflight.delete(cacheKey);
    return buf;
  });
  inflight.set(cacheKey, task);
  await task;
}

/** Kick off IR fetches for the live graph. Safe to call multiple times. */
export function preloadImpulseLibrary(context: BaseAudioContext): void {
  void preloadImpulse(context, 'room');
  void preloadImpulse(context, 'plate');
  void preloadImpulse(context, 'hall');
  void preloadVibeLibrary(context);
}

export function generateVibeImpulse(context: BaseAudioContext, kind: VibeKind): AudioBuffer {
  const sampleRate = context.sampleRate;
  const duration =
    kind === 'edm' ? 0.07 : kind === 'hiphop' ? 0.09 : kind === 'pop' ? 0.12 : kind === 'cinematic' ? 0.2 : 0.16;
  const length = Math.max(64, Math.ceil(duration * sampleRate));
  const buffer = context.createBuffer(2, length, sampleRate);
  const seed =
    kind === 'lofi' ? 0x10f1 : kind === 'hiphop' ? 0x20bb : kind === 'pop' ? 0x30c0 : kind === 'edm' ? 0x40ed : 0x51ce;
  const rng = mulberry32(seed);
  const cutoff = kind === 'lofi' ? 0.12 : kind === 'cinematic' ? 0.1 : kind === 'edm' ? 0.32 : kind === 'hiphop' ? 0.22 : 0.2;
  const hpLeak = kind === 'lofi' ? 0.992 : kind === 'cinematic' ? 0.988 : 0.97;
  for (let ch = 0; ch < 2; ch++) {
    const data = buffer.getChannelData(ch);
    let lp = 0;
    let hp = 0;
    for (let i = 0; i < length; i++) {
      const t = i / length;
      const noise = rng() * 2 - 1;
      lp += cutoff * (noise - lp);
      hp = lp - hp * hpLeak;
      const env = Math.pow(1 - t, kind === 'edm' ? 4.2 : kind === 'hiphop' ? 3.6 : kind === 'cinematic' ? 1.8 : 2.4);
      const early = decayingEarlyTap(i, sampleRate, ch, 0.018, 0.004, 0.45, -0.65);
      const air = kind === 'pop' ? 1.15 : kind === 'lofi' ? 0.75 : 1;
      data[i] = (hp * 0.9 + early) * env * air * 1.8;
    }
  }
  sanitizeImpulseBuffer(buffer);
  return buffer;
}

export function getVibeImpulse(context: BaseAudioContext, kind: VibeKind): AudioBuffer {
  const cacheKey = `vibe:${kind}:${Math.round(context.sampleRate)}`;
  const real = loaded.get(cacheKey);
  if (real) return real;
  const synthKey = `${cacheKey}:synth`;
  const cachedSynth = loaded.get(synthKey);
  if (cachedSynth) return cachedSynth;
  const generated = generateVibeImpulse(context, kind);
  loaded.set(synthKey, generated);
  void preloadVibe(context, kind);
  return generated;
}

async function preloadVibe(context: BaseAudioContext, kind: VibeKind): Promise<void> {
  const cacheKey = `vibe:${kind}:${Math.round(context.sampleRate)}`;
  if (loaded.has(cacheKey) || inflight.has(cacheKey)) return;
  const task = decodeAssetWav(context, VIBE_FILES[kind]).then((buf) => {
    if (buf) loaded.set(cacheKey, buf);
    inflight.delete(cacheKey);
    return buf;
  });
  inflight.set(cacheKey, task);
  await task;
}

export function preloadVibeLibrary(context: BaseAudioContext): void {
  void preloadVibe(context, 'lofi');
  void preloadVibe(context, 'hiphop');
  void preloadVibe(context, 'pop');
  void preloadVibe(context, 'edm');
  void preloadVibe(context, 'cinematic');
}
