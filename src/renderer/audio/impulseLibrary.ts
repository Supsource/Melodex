/**
 * Reverb impulse library.
 *
 * Prefers CC-licensed WAV IRs from `assets/impulses/` (see scripts/fetch-impulses.ts).
 * Until those files are present, generates character-specific synthetic IRs so
 * room / plate / hall no longer share one filtered-noise tail.
 */

export type ImpulseKind = 'room' | 'plate' | 'hall';

const IR_FILES: Record<ImpulseKind, string> = {
  room: 'impulses/room_small.wav',
  plate: 'impulses/plate_studio.wav',
  hall: 'impulses/hall_large.wav'
};

const loaded = new Map<string, AudioBuffer>();
const inflight = new Map<string, Promise<AudioBuffer | null>>();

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
      // Early reflections: a few delayed taps in the first 40 ms.
      let early = 0;
      if (i < sampleRate * 0.04) {
        const tap = Math.floor(i / (sampleRate * 0.007));
        early = ((tap % 2 === ch % 2 ? 1 : -0.7) * (1 - i / (sampleRate * 0.04))) * 0.35;
      }
      const air = kind === 'plate' ? 1.15 : kind === 'hall' ? 0.85 : 1;
      data[i] = (hp * 0.85 + noise * 0.08 + early) * env * air * 2.4;
    }
  }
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
    return await (context as AudioContext).decodeAudioData(bytes.slice(0));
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
}
