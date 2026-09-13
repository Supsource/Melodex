/**
 * Curated Tone.js synth patches (original Melodex presets, MIT).
 * These are not Vital/TAL plugin files — they map 1:1 onto the in-app synth engine.
 */

import * as Tone from 'tone';

export interface PresetSynthInstrument {
  noteOn: (midi: number, velocity: number, time: number) => void;
  noteOff: (midi: number, time: number) => void;
  dispose: () => void;
  connectMixerOutput?(dest: AudioNode): void;
}

export interface SynthPatch {
  id: string;
  name: string;
  voice: 'mono' | 'poly';
  oscillator: string;
  filterType: BiquadFilterType;
  filterFreq: number;
  filterQ: number;
  attack: number;
  decay: number;
  sustain: number;
  release: number;
  gain: number;
}

export const SYNTH_PATCHES: Record<string, SynthPatch> = {
  trap808: {
    id: 'trap808',
    name: 'Trap 808',
    voice: 'mono',
    oscillator: 'sine',
    filterType: 'lowpass',
    filterFreq: 140,
    filterQ: 0.8,
    attack: 0.008,
    decay: 0.35,
    sustain: 0.75,
    release: 0.45,
    gain: 0.9
  },
  trap808slide: {
    id: 'trap808slide',
    name: 'Trap 808 Slide',
    voice: 'mono',
    oscillator: 'sine',
    filterType: 'lowpass',
    filterFreq: 160,
    filterQ: 1.1,
    attack: 0.02,
    decay: 0.4,
    sustain: 0.8,
    release: 0.55,
    gain: 0.88
  },
  distortedSub: {
    id: 'distortedSub',
    name: 'Distorted Sub',
    voice: 'mono',
    oscillator: 'triangle',
    filterType: 'lowpass',
    filterFreq: 220,
    filterQ: 1.4,
    attack: 0.01,
    decay: 0.18,
    sustain: 0.85,
    release: 0.28,
    gain: 0.72
  },
  reeseBass: {
    id: 'reeseBass',
    name: 'Reese Bass',
    voice: 'mono',
    oscillator: 'fatsawtooth',
    filterType: 'lowpass',
    filterFreq: 420,
    filterQ: 1.6,
    attack: 0.03,
    decay: 0.22,
    sustain: 0.7,
    release: 0.32,
    gain: 0.55
  },
  sawBass: {
    id: 'sawBass',
    name: 'Saw Bass',
    voice: 'mono',
    oscillator: 'sawtooth',
    filterType: 'lowpass',
    filterFreq: 380,
    filterQ: 1.2,
    attack: 0.012,
    decay: 0.16,
    sustain: 0.65,
    release: 0.22,
    gain: 0.58
  },
  analogBass: {
    id: 'analogBass',
    name: 'Analog Bass',
    voice: 'mono',
    oscillator: 'square',
    filterType: 'lowpass',
    filterFreq: 280,
    filterQ: 0.9,
    attack: 0.015,
    decay: 0.2,
    sustain: 0.7,
    release: 0.25,
    gain: 0.6
  },
  edmSupersaw: {
    id: 'edmSupersaw',
    name: 'EDM Supersaw',
    voice: 'poly',
    oscillator: 'fatsawtooth',
    filterType: 'lowpass',
    filterFreq: 2800,
    filterQ: 0.7,
    attack: 0.04,
    decay: 0.18,
    sustain: 0.72,
    release: 0.35,
    gain: 0.42
  },
  festivalLead: {
    id: 'festivalLead',
    name: 'Festival Lead',
    voice: 'poly',
    oscillator: 'fatsawtooth',
    filterType: 'lowpass',
    filterFreq: 4200,
    filterQ: 0.55,
    attack: 0.02,
    decay: 0.12,
    sustain: 0.65,
    release: 0.28,
    gain: 0.4
  },
  hooverLead: {
    id: 'hooverLead',
    name: 'Hoover Lead',
    voice: 'poly',
    oscillator: 'fatsawtooth',
    filterType: 'lowpass',
    filterFreq: 1600,
    filterQ: 1.8,
    attack: 0.05,
    decay: 0.25,
    sustain: 0.6,
    release: 0.4,
    gain: 0.38
  },
  pluckyLead: {
    id: 'pluckyLead',
    name: 'Plucky Lead',
    voice: 'poly',
    oscillator: 'triangle',
    filterType: 'lowpass',
    filterFreq: 3200,
    filterQ: 0.8,
    attack: 0.004,
    decay: 0.18,
    sustain: 0.12,
    release: 0.22,
    gain: 0.5
  },
  trapLead: {
    id: 'trapLead',
    name: 'Trap Lead',
    voice: 'mono',
    oscillator: 'square',
    filterType: 'lowpass',
    filterFreq: 1800,
    filterQ: 1.3,
    attack: 0.008,
    decay: 0.14,
    sustain: 0.45,
    release: 0.18,
    gain: 0.48
  },
  squareLead: {
    id: 'squareLead',
    name: 'Square Lead',
    voice: 'mono',
    oscillator: 'square',
    filterType: 'lowpass',
    filterFreq: 2400,
    filterQ: 0.9,
    attack: 0.01,
    decay: 0.12,
    sustain: 0.5,
    release: 0.2,
    gain: 0.46
  },
  bellLead: {
    id: 'bellLead',
    name: 'Bell Lead',
    voice: 'poly',
    oscillator: 'sine8',
    filterType: 'highpass',
    filterFreq: 220,
    filterQ: 0.6,
    attack: 0.002,
    decay: 0.35,
    sustain: 0.15,
    release: 0.6,
    gain: 0.52
  },
  futureBass: {
    id: 'futureBass',
    name: 'Future Bass',
    voice: 'poly',
    oscillator: 'fatsawtooth',
    filterType: 'lowpass',
    filterFreq: 900,
    filterQ: 1.4,
    attack: 0.08,
    decay: 0.28,
    sustain: 0.55,
    release: 0.45,
    gain: 0.4
  },
  sidechainPad: {
    id: 'sidechainPad',
    name: 'Sidechain Pad',
    voice: 'poly',
    oscillator: 'fatsawtooth',
    filterType: 'lowpass',
    filterFreq: 1400,
    filterQ: 0.6,
    attack: 0.25,
    decay: 0.3,
    sustain: 0.85,
    release: 1.1,
    gain: 0.32
  },
  airyPad: {
    id: 'airyPad',
    name: 'Airy Pad',
    voice: 'poly',
    oscillator: 'sine4',
    filterType: 'highpass',
    filterFreq: 280,
    filterQ: 0.5,
    attack: 0.5,
    decay: 0.4,
    sustain: 0.88,
    release: 1.6,
    gain: 0.34
  },
  darkTrapPad: {
    id: 'darkTrapPad',
    name: 'Dark Trap Pad',
    voice: 'poly',
    oscillator: 'sawtooth',
    filterType: 'lowpass',
    filterFreq: 700,
    filterQ: 0.9,
    attack: 0.35,
    decay: 0.4,
    sustain: 0.8,
    release: 1.2,
    gain: 0.3
  },
  lofiRhodes: {
    id: 'lofiRhodes',
    name: 'Lo-fi Rhodes',
    voice: 'poly',
    oscillator: 'sine8',
    filterType: 'lowpass',
    filterFreq: 1400,
    filterQ: 0.55,
    attack: 0.018,
    decay: 0.42,
    sustain: 0.28,
    release: 0.45,
    gain: 0.32
  },
  warmTapePad: {
    id: 'warmTapePad',
    name: 'Warm Tape Pad',
    voice: 'poly',
    oscillator: 'triangle',
    filterType: 'lowpass',
    filterFreq: 1100,
    filterQ: 0.55,
    attack: 0.4,
    decay: 0.35,
    sustain: 0.9,
    release: 1.4,
    gain: 0.36
  },
  supersawPad: {
    id: 'supersawPad',
    name: 'Supersaw Pad',
    voice: 'poly',
    oscillator: 'fatsawtooth',
    filterType: 'lowpass',
    filterFreq: 1600,
    filterQ: 0.5,
    attack: 0.3,
    decay: 0.25,
    sustain: 0.82,
    release: 1.0,
    gain: 0.34
  },
  popLead: {
    id: 'popLead',
    name: 'Pop Lead',
    voice: 'poly',
    oscillator: 'triangle',
    filterType: 'lowpass',
    filterFreq: 3600,
    filterQ: 0.65,
    attack: 0.018,
    decay: 0.16,
    sustain: 0.55,
    release: 0.28,
    gain: 0.44
  },
  audialPad: {
    id: 'audialPad',
    name: 'Audial Pad',
    voice: 'poly',
    oscillator: 'fatsawtooth',
    filterType: 'lowpass',
    filterFreq: 1100,
    filterQ: 0.4,
    attack: 0.28,
    decay: 0.32,
    sustain: 0.86,
    release: 1.35,
    gain: 0.36
  },
  audialBass: {
    id: 'audialBass',
    name: 'Audial Bass',
    voice: 'mono',
    oscillator: 'sine',
    filterType: 'lowpass',
    filterFreq: 280,
    filterQ: 0.7,
    attack: 0.01,
    decay: 0.16,
    sustain: 0.88,
    release: 0.24,
    gain: 0.46
  }
};

const ALIASES: Record<string, string> = {
  '808': 'trap808',
  '808bass': 'trap808',
  subbass: 'trap808',
  slidebass: 'trap808slide',
  distortedsub: 'distortedSub',
  reesebass: 'reeseBass',
  sawbass: 'sawBass',
  analogbass: 'analogBass',
  supersaw: 'edmSupersaw',
  supersawlead: 'edmSupersaw',
  festivallead: 'festivalLead',
  hooverlead: 'hooverLead',
  pluckylead: 'pluckyLead',
  pluck: 'pluckyLead',
  plucky: 'pluckyLead',
  traplead: 'trapLead',
  squarelead: 'squareLead',
  belllead: 'bellLead',
  bell: 'bellLead',
  futurebass: 'futureBass',
  sidechainpad: 'sidechainPad',
  airypad: 'airyPad',
  darktrappad: 'darkTrapPad',
  lofirhodes: 'lofiRhodes',
  warmtapepad: 'warmTapePad',
  supersawpad: 'supersawPad',
  poplead: 'popLead',
  synthlead: 'popLead',
  hoover: 'hooverLead',
  audialpad: 'audialPad',
  audialbass: 'audialBass',
  warmpad: 'audialPad',
  tapepad: 'audialPad',
  analogpad: 'audialPad',
  padwarm: 'audialPad',
  pad_warm: 'audialPad',
  lofisubbass: 'audialBass',
  warmtapebass: 'analogBass',
  atmospad: 'audialPad',
  vintagepad: 'audialPad',
  lofibell: 'bellLead',
  softlead: 'popLead'
};

function normalizeId(id: string): string {
  return id.toLowerCase().replace(/[-_]/g, '');
}

export function resolveSynthPatch(instrumentId: string): SynthPatch | null {
  const key = normalizeId(instrumentId);
  const aliased = ALIASES[key];
  if (aliased && SYNTH_PATCHES[aliased]) return SYNTH_PATCHES[aliased] ?? null;
  if (SYNTH_PATCHES[instrumentId]) return SYNTH_PATCHES[instrumentId] ?? null;
  for (const patch of Object.values(SYNTH_PATCHES)) {
    if (normalizeId(patch.id) === key) return patch;
  }
  return null;
}

function bridgeSynthOutput(tail: Tone.ToneAudioNode, dest: AudioNode): void {
  tail.disconnect();
  tail.connect(dest);
}

export class PresetSynth implements PresetSynthInstrument {
  private voices = new Map<number, { synth: Tone.PolySynth | Tone.MonoSynth; gain: Tone.Gain; activeNotes: Set<number> }>();
  private masterGain: Tone.Gain;
  private filter: Tone.Filter;
  private chorus: Tone.Chorus | undefined;
  private patch: SynthPatch;

  constructor(patch: SynthPatch) {
    this.patch = patch;
    this.filter = new Tone.Filter({
      frequency: patch.filterFreq,
      type: patch.filterType,
      Q: patch.filterQ
    });
    this.masterGain = new Tone.Gain(patch.gain).connect(this.filter);
    const lushPad = patch.voice === 'poly' && patch.attack >= 0.2 && patch.filterFreq <= 1600;
    if (lushPad) {
      this.chorus = new Tone.Chorus({
        frequency: 0.22,
        delayTime: 3.2,
        depth: 0.35,
        wet: 0.3
      }).start();
      this.filter.connect(this.chorus);
    }
  }

  private createVoice(): { synth: Tone.PolySynth | Tone.MonoSynth; gain: Tone.Gain; activeNotes: Set<number> } {
    const gain = new Tone.Gain(0.9).connect(this.masterGain);
    const envelope = {
      attack: this.patch.attack,
      decay: this.patch.decay,
      sustain: this.patch.sustain,
      release: this.patch.release
    };
    const oscType = this.patch.oscillator as Tone.ToneOscillatorType;
    const synth =
      this.patch.voice === 'mono'
        ? new Tone.MonoSynth({
            oscillator: { type: oscType as 'sine' },
            envelope,
            filterEnvelope: {
              attack: this.patch.attack,
              decay: this.patch.decay,
              sustain: Math.max(0.2, this.patch.sustain * 0.7),
              release: this.patch.release,
              baseFrequency: Math.max(80, this.patch.filterFreq * 0.45),
              octaves: 2.2
            }
          }).connect(gain)
        : new Tone.PolySynth(Tone.Synth, {
            oscillator: { type: oscType as 'triangle' },
            envelope
          }).connect(gain);
    return { synth, gain, activeNotes: new Set() };
  }

  private getVoice(midi: number) {
    const reuse = this.patch.voice === 'poly' ? this.voices.get(0) : this.voices.get(midi);
    if (reuse) return reuse;
    const voice = this.createVoice();
    this.voices.set(this.patch.voice === 'poly' ? 0 : midi, voice);
    return voice;
  }

  noteOn(midi: number, velocity: number, time: number): void {
    const voice = this.getVoice(midi);
    const freq = Tone.Frequency(midi, 'midi').toFrequency();
    const vel = Math.max(0.05, Math.min(1, velocity));
    voice.synth.triggerAttack(freq, time, vel);
    voice.activeNotes.add(midi);
  }

  noteOff(midi: number, time: number): void {
    const voice = this.patch.voice === 'poly' ? this.voices.get(0) : this.voices.get(midi);
    if (!voice || !voice.activeNotes.has(midi)) return;
    voice.activeNotes.delete(midi);
    const freq = Tone.Frequency(midi, 'midi').toFrequency();
    if (this.patch.voice === 'poly') {
      voice.synth.triggerRelease(freq, time);
    } else {
      voice.synth.triggerRelease(time);
    }
  }

  connectMixerOutput(dest: AudioNode): void {
    bridgeSynthOutput(this.chorus ?? this.filter, dest);
  }

  dispose(): void {
    for (const voice of this.voices.values()) {
      voice.synth.dispose();
      voice.gain.dispose();
    }
    this.voices.clear();
    this.masterGain.dispose();
    this.filter.dispose();
    this.chorus?.dispose();
  }
}

export function createPresetInstrument(instrumentId: string): PresetSynthInstrument | null {
  const patch = resolveSynthPatch(instrumentId);
  if (!patch) return null;
  return new PresetSynth(patch);
}

export function isSynthPresetInstrument(instrumentId: string): boolean {
  return resolveSynthPatch(instrumentId) !== null;
}
