export interface PaletteSampleRequest {
  sfzId: string;
  sample: string;
  midi: number;
  velocity: number;
  sampleRate: number;
}

function midiToFreq(midi: number): number {
  return 440 * 2 ** ((midi - 69) / 12);
}

function clamp01(value: number): number {
  return Math.max(0, Math.min(1, value));
}

function hash(seed: string): number {
  let h = 2166136261;
  for (let i = 0; i < seed.length; i++) {
    h ^= seed.charCodeAt(i);
    h = Math.imul(h, 16777619);
  }
  return h >>> 0;
}

function noise(seed: string, i: number): number {
  const x = Math.sin(hash(`${seed}:${i}`) + i * 12.9898) * 43758.5453;
  return (x - Math.floor(x)) * 2 - 1;
}

function envelope(t: number, attack: number, decay: number, sustain: number, release: number, duration: number): number {
  if (t < attack) {
    return t / Math.max(0.0001, attack);
  }
  if (t < attack + decay) {
    const u = (t - attack) / Math.max(0.0001, decay);
    return 1 - u * (1 - sustain);
  }
  if (t > duration - release) {
    return sustain * Math.max(0, (duration - t) / Math.max(0.0001, release));
  }
  return sustain;
}

function writeTone(
  out: Float32Array,
  sampleRate: number,
  midi: number,
  velocity: number,
  duration: number,
  kind: 'sine' | 'triangle' | 'saw' | 'square' | 'noise',
  opts?: { attack?: number; decay?: number; sustain?: number; release?: number; pitchDrop?: number; filter?: number }
): void {
  const freq0 = midiToFreq(midi);
  const attack = opts?.attack ?? 0.004;
  const decay = opts?.decay ?? 0.18;
  const sustain = opts?.sustain ?? 0.35;
  const release = opts?.release ?? 0.12;
  const pitchDrop = opts?.pitchDrop ?? 0;
  const v = 0.2 + velocity * 0.7;
  let phase = 0;
  let lp = 0;
  for (let i = 0; i < out.length; i++) {
    const t = i / sampleRate;
    if (t > duration) {
      break;
    }
    const freq = freq0 * (1 - pitchDrop * Math.min(1, t / 0.12));
    phase += (2 * Math.PI * freq) / sampleRate;
    let s = 0;
    if (kind === 'sine') {
      s = Math.sin(phase);
    } else if (kind === 'triangle') {
      s = 2 * Math.abs(2 * ((phase / (2 * Math.PI)) % 1) - 1) - 1;
    } else if (kind === 'saw') {
      s = 2 * ((phase / (2 * Math.PI)) % 1) - 1;
    } else if (kind === 'square') {
      s = Math.sin(phase) > 0 ? 1 : -1;
    } else {
      s = noise('n', i);
    }
    const cutoff = opts?.filter ?? 1;
    lp += cutoff * (s - lp);
    out[i] = lp * envelope(t, attack, decay, sustain, release, duration) * v;
  }
}

function mix(target: Float32Array, source: Float32Array, gain: number): void {
  const n = Math.min(target.length, source.length);
  for (let i = 0; i < n; i++) {
    target[i] = (target[i] ?? 0) + (source[i] ?? 0) * gain;
  }
}

function kitKindFromSample(sample: string): 'kick' | 'snare' | 'hat' | 'openhat' | 'clap' | 'tom' | 'rim' | 'crash' {
  const s = sample.toLowerCase();
  if (s.includes('kick')) return 'kick';
  if (s.includes('snare')) return 'snare';
  if (s.includes('open')) return 'openhat';
  if (s.includes('hat') || s.includes('hh')) return 'hat';
  if (s.includes('clap')) return 'clap';
  if (s.includes('tom')) return 'tom';
  if (s.includes('rim')) return 'rim';
  return 'crash';
}

function generateKitHit(req: PaletteSampleRequest): Float32Array {
  const duration = kitKindFromSample(req.sample) === 'openhat' || kitKindFromSample(req.sample) === 'crash' ? 1.2 : 0.55;
  const n = Math.ceil(duration * req.sampleRate);
  const out = new Float32Array(n);
  const kind = kitKindFromSample(req.sample);
  const vel = clamp01(req.velocity / 127);
  const tmp = new Float32Array(n);
  if (kind === 'kick') {
    writeTone(out, req.sampleRate, req.sfzId.includes('trap') ? 32 : 36, vel, duration, 'sine', {
      attack: 0.001,
      decay: 0.22,
      sustain: 0.08,
      release: 0.18,
      pitchDrop: 0.55,
      filter: 0.35
    });
    writeTone(tmp, req.sampleRate, 90, vel * 0.4, 0.04, 'noise', { attack: 0.0005, decay: 0.03, sustain: 0.0, release: 0.01, filter: 0.6 });
    mix(out, tmp, 0.35);
  } else if (kind === 'snare') {
    writeTone(out, req.sampleRate, 50, vel, 0.22, 'triangle', { attack: 0.001, decay: 0.08, sustain: 0.05, release: 0.12, filter: 0.45 });
    writeTone(tmp, req.sampleRate, 80, vel, 0.28, 'noise', { attack: 0.001, decay: 0.12, sustain: 0.04, release: 0.1, filter: req.sfzId.includes('lofi') ? 0.2 : 0.55 });
    mix(out, tmp, 0.7);
  } else if (kind === 'hat' || kind === 'openhat') {
    writeTone(out, req.sampleRate, 100, vel, kind === 'openhat' ? 0.35 : 0.07, 'noise', {
      attack: 0.0004,
      decay: kind === 'openhat' ? 0.18 : 0.04,
      sustain: 0.02,
      release: kind === 'openhat' ? 0.2 : 0.03,
      filter: 0.7
    });
  } else if (kind === 'clap') {
    writeTone(out, req.sampleRate, 70, vel, 0.22, 'noise', { attack: 0.001, decay: 0.08, sustain: 0.03, release: 0.1, filter: 0.5 });
  } else if (kind === 'tom') {
    writeTone(out, req.sampleRate, req.midi || 50, vel, 0.4, 'sine', { attack: 0.002, decay: 0.18, sustain: 0.1, release: 0.16, pitchDrop: 0.2, filter: 0.3 });
  } else if (kind === 'rim') {
    writeTone(out, req.sampleRate, 72, vel, 0.08, 'square', { attack: 0.0005, decay: 0.04, sustain: 0.0, release: 0.03, filter: 0.5 });
  } else {
    writeTone(out, req.sampleRate, 90, vel, 1.1, 'noise', { attack: 0.002, decay: 0.4, sustain: 0.08, release: 0.4, filter: 0.35 });
  }
  return out;
}

function generateMelodic(req: PaletteSampleRequest): Float32Array {
  const id = req.sfzId;
  const vel = clamp01(req.velocity / 127);
  const midi = req.midi || 60;
  let duration = 1.4;
  let kind: 'sine' | 'triangle' | 'saw' | 'square' | 'noise' = 'sine';
  const opts: { attack?: number; decay?: number; sustain?: number; release?: number; filter?: number } = {};

  if (id.includes('808')) {
    duration = 1.6;
    kind = 'sine';
    opts.attack = 0.004;
    opts.decay = 0.35;
    opts.sustain = 0.45;
    opts.release = 0.4;
    opts.filter = 0.25;
    if (id.includes('distorted')) {
      kind = 'saw';
      opts.filter = 0.18;
    }
  } else if (id.includes('bass_pick')) {
    duration = 1.0;
    kind = 'triangle';
    opts.attack = 0.006;
    opts.decay = 0.22;
    opts.sustain = 0.35;
    opts.release = 0.16;
    opts.filter = 0.28;
  } else if (id.includes('bass_synth') || id.includes('moog')) {
    duration = 1.2;
    kind = 'saw';
    opts.attack = 0.01;
    opts.decay = 0.2;
    opts.sustain = 0.5;
    opts.release = 0.18;
    opts.filter = 0.22;
  } else if (id.includes('piano')) {
    duration = 1.8;
    kind = 'triangle';
    opts.attack = 0.003;
    opts.decay = 0.45;
    opts.sustain = 0.22;
    opts.release = 0.35;
    opts.filter = id.includes('upright') ? 0.28 : 0.4;
  } else if (id.includes('synth_pluck')) {
    duration = 0.7;
    kind = 'saw';
    opts.attack = 0.003;
    opts.decay = 0.16;
    opts.sustain = 0.08;
    opts.release = 0.12;
    opts.filter = 0.45;
  } else if (id.includes('synth')) {
    duration = 1.3;
    kind = 'saw';
    opts.attack = 0.02;
    opts.decay = 0.2;
    opts.sustain = 0.55;
    opts.release = 0.2;
    opts.filter = 0.32;
  } else if (id.includes('pad')) {
    duration = 2.4;
    kind = 'sine';
    opts.attack = 0.18;
    opts.decay = 0.4;
    opts.sustain = 0.7;
    opts.release = 0.5;
    opts.filter = 0.18;
  } else if (id.includes('nylon')) {
    duration = 1.4;
    kind = 'triangle';
    opts.attack = 0.005;
    opts.decay = 0.35;
    opts.sustain = 0.2;
    opts.release = 0.28;
    opts.filter = 0.3;
  } else if (id.includes('guitar')) {
    duration = 1.2;
    kind = 'saw';
    opts.attack = 0.004;
    opts.decay = 0.28;
    opts.sustain = 0.18;
    opts.release = 0.22;
    opts.filter = 0.34;
  }

  const n = Math.ceil(duration * req.sampleRate);
  const out = new Float32Array(n);
  writeTone(out, req.sampleRate, midi, vel, duration, kind, opts);
  if (id.includes('pad') || id.includes('piano') || id.includes('guitar')) {
    const harm = new Float32Array(n);
    writeTone(harm, req.sampleRate, midi + 12, vel * 0.35, duration, 'sine', { ...opts, filter: 0.15 });
    mix(out, harm, 0.22);
  }
  return out;
}

export function generatePaletteSample(req: PaletteSampleRequest): Float32Array {
  if (req.sfzId.startsWith('kit_')) {
    return generateKitHit(req);
  }
  return generateMelodic(req);
}

export function encodeWavPcm16(samples: Float32Array, sampleRate: number): Uint8Array {
  const buffer = new ArrayBuffer(44 + samples.length * 2);
  const view = new DataView(buffer);
  const writeString = (offset: number, str: string) => {
    for (let i = 0; i < str.length; i++) {
      view.setUint8(offset + i, str.charCodeAt(i));
    }
  };
  writeString(0, 'RIFF');
  view.setUint32(4, 36 + samples.length * 2, true);
  writeString(8, 'WAVE');
  writeString(12, 'fmt ');
  view.setUint32(16, 16, true);
  view.setUint16(20, 1, true);
  view.setUint16(22, 1, true);
  view.setUint32(24, sampleRate, true);
  view.setUint32(28, sampleRate * 2, true);
  view.setUint16(32, 2, true);
  view.setUint16(34, 16, true);
  writeString(36, 'data');
  view.setUint32(40, samples.length * 2, true);
  let offset = 44;
  for (let i = 0; i < samples.length; i++) {
    const s = Math.max(-1, Math.min(1, samples[i] ?? 0));
    view.setInt16(offset, s < 0 ? s * 0x8000 : s * 0x7fff, true);
    offset += 2;
  }
  return new Uint8Array(buffer);
}
