import * as Tone from 'tone';
import { createPresetInstrument, isSynthPresetInstrument } from './synthPresetPack';

function bridgeSynthOutput(tail: Tone.ToneAudioNode, dest: AudioNode): void {
  tail.disconnect();
  tail.connect(dest);
}

export interface SynthesizedInstrument {
  noteOn: (midi: number, velocity: number, time: number) => void;
  noteOff: (midi: number, time: number) => void;
  dispose: () => void;
  stopAll?: () => void;
  connectMixerOutput?(dest: AudioNode): void;
}

interface SynthVoice {
  synth: Tone.PolySynth | Tone.MonoSynth | Tone.Synth;
  filter?: Tone.Filter;
  gain: Tone.Gain;
  activeNotes: Set<number>;
}

export class SubBass808Synthesizer implements SynthesizedInstrument {
  private voices = new Map<number, SynthVoice>();
  private masterGain: Tone.Gain;
  private compressor: Tone.Compressor;

  constructor() {
    this.compressor = new Tone.Compressor({
      threshold: -24,
      ratio: 12,
      attack: 0.003,
      release: 0.25
    });
    
    this.masterGain = new Tone.Gain(0.85).connect(this.compressor);
  }

  private createVoice(midi: number): SynthVoice {
    const gain = new Tone.Gain(0.9).connect(this.masterGain);
    
    const filter = new Tone.Filter({
      frequency: 150,
      type: 'lowpass',
      Q: 1
    }).connect(gain);

    const synth = new Tone.MonoSynth({
      oscillator: { type: 'sine' },
      envelope: {
        attack: 0.01,
        decay: 0.2,
        sustain: 0.9,
        release: 0.3
      },
      filterEnvelope: {
        attack: 0.01,
        decay: 0.2,
        sustain: 0.5,
        release: 0.3,
        baseFrequency: 150,
        octaves: 1
      }
    }).connect(filter);

    return { synth, filter, gain, activeNotes: new Set() };
  }

  private getVoice(midi: number): SynthVoice {
    let voice = this.voices.get(midi);
    if (!voice) {
      voice = this.createVoice(midi);
      this.voices.set(midi, voice);
    }
    return voice;
  }

  noteOn(midi: number, velocity: number, time: number): void {
    const voice = this.getVoice(midi);
    const freq = Tone.Frequency(midi, 'midi').toFrequency();
    voice.synth.triggerAttack(freq, time, velocity * 0.9);
    voice.activeNotes.add(midi);
  }

  noteOff(midi: number, time: number): void {
    const voice = this.voices.get(midi);
    if (voice && voice.activeNotes.has(midi)) {
      voice.activeNotes.delete(midi);
      voice.synth.triggerRelease(time);
    }
  }

  connectMixerOutput(dest: AudioNode): void {
    bridgeSynthOutput(this.compressor, dest);
  }

  dispose(): void {
    for (const voice of this.voices.values()) {
      voice.synth.dispose();
      voice.filter?.dispose();
      voice.gain.dispose();
    }
    this.voices.clear();
    this.masterGain.dispose();
    this.compressor.dispose();
  }
}

export class SynthLeadSynthesizer implements SynthesizedInstrument {
  private voices = new Map<number, SynthVoice>();
  private masterGain: Tone.Gain;

  constructor() {
    this.masterGain = new Tone.Gain(0.5);
  }

  private createVoice(midi: number): SynthVoice {
    const gain = new Tone.Gain(0.7).connect(this.masterGain);
    
    const filter = new Tone.Filter({
      frequency: 3000,
      type: 'lowpass',
      Q: 2
    }).connect(gain);

    const synth = new Tone.PolySynth(Tone.Synth, {
      oscillator: { type: 'sawtooth' },
      envelope: {
        attack: 0.02,
        decay: 0.1,
        sustain: 0.6,
        release: 0.2
      }
    }).connect(filter);

    return { synth, filter, gain, activeNotes: new Set() };
  }

  private getVoice(midi: number): SynthVoice {
    let voice = this.voices.get(midi);
    if (!voice) {
      voice = this.createVoice(midi);
      this.voices.set(midi, voice);
    }
    return voice;
  }

  noteOn(midi: number, velocity: number, time: number): void {
    const voice = this.getVoice(midi);
    const freq = Tone.Frequency(midi, 'midi').toFrequency();
    voice.synth.triggerAttack(freq, time, velocity * 0.7);
    voice.activeNotes.add(midi);
  }

  noteOff(midi: number, time: number): void {
    const voice = this.voices.get(midi);
    if (voice && voice.activeNotes.has(midi)) {
      voice.activeNotes.delete(midi);
      voice.synth.triggerRelease(time);
    }
  }

  connectMixerOutput(dest: AudioNode): void {
    bridgeSynthOutput(this.masterGain, dest);
  }

  dispose(): void {
    for (const voice of this.voices.values()) {
      voice.synth.dispose();
      voice.filter?.dispose();
      voice.gain.dispose();
    }
    this.voices.clear();
    this.masterGain.dispose();
  }
}

export class SupersawLeadSynthesizer implements SynthesizedInstrument {
  private voices = new Map<number, SynthVoice>();
  private masterGain: Tone.Gain;
  private reverb: Tone.Reverb;

  constructor() {
    this.reverb = new Tone.Reverb({ decay: 2, wet: 0.3 });
    this.masterGain = new Tone.Gain(0.45).connect(this.reverb);
  }

  private createVoice(midi: number): SynthVoice {
    const gain = new Tone.Gain(0.6).connect(this.masterGain);
    
    const synth = new Tone.PolySynth(Tone.Synth, {
      oscillator: { type: 'sawtooth8' },
      envelope: {
        attack: 0.03,
        decay: 0.15,
        sustain: 0.7,
        release: 0.3
      }
    }).connect(gain);

    return { synth, gain, activeNotes: new Set() };
  }

  private getVoice(midi: number): SynthVoice {
    let voice = this.voices.get(midi);
    if (!voice) {
      voice = this.createVoice(midi);
      this.voices.set(midi, voice);
    }
    return voice;
  }

  noteOn(midi: number, velocity: number, time: number): void {
    const voice = this.getVoice(midi);
    const freq = Tone.Frequency(midi, 'midi').toFrequency();
    voice.synth.triggerAttack(freq, time, velocity * 0.65);
    voice.activeNotes.add(midi);
  }

  noteOff(midi: number, time: number): void {
    const voice = this.voices.get(midi);
    if (voice && voice.activeNotes.has(midi)) {
      voice.activeNotes.delete(midi);
      voice.synth.triggerRelease(time);
    }
  }

  connectMixerOutput(dest: AudioNode): void {
    bridgeSynthOutput(this.reverb, dest);
  }

  dispose(): void {
    for (const voice of this.voices.values()) {
      voice.synth.dispose();
      voice.gain.dispose();
    }
    this.voices.clear();
    this.masterGain.dispose();
    this.reverb.dispose();
  }
}

export class SynthPadSynthesizer implements SynthesizedInstrument {
  private voices = new Map<number, SynthVoice>();
  private masterGain: Tone.Gain;
  private reverb: Tone.Reverb;
  private chorus: Tone.Chorus;

  constructor() {
    this.chorus = new Tone.Chorus(4, 2.5, 0.5).start();
    this.reverb = new Tone.Reverb({ decay: 4, wet: 0.4 });
    this.masterGain = new Tone.Gain(0.4).connect(this.chorus).connect(this.reverb);
  }

  private createVoice(midi: number): SynthVoice {
    const gain = new Tone.Gain(0.5).connect(this.masterGain);
    
    const synth = new Tone.PolySynth(Tone.Synth, {
      oscillator: { type: 'sine' },
      envelope: {
        attack: 0.5,
        decay: 0.3,
        sustain: 0.8,
        release: 2
      }
    }).connect(gain);

    return { synth, gain, activeNotes: new Set() };
  }

  private getVoice(midi: number): SynthVoice {
    let voice = this.voices.get(midi);
    if (!voice) {
      voice = this.createVoice(midi);
      this.voices.set(midi, voice);
    }
    return voice;
  }

  noteOn(midi: number, velocity: number, time: number): void {
    const voice = this.getVoice(midi);
    const freq = Tone.Frequency(midi, 'midi').toFrequency();
    voice.synth.triggerAttack(freq, time, velocity * 0.5);
    voice.activeNotes.add(midi);
  }

  noteOff(midi: number, time: number): void {
    const voice = this.voices.get(midi);
    if (voice && voice.activeNotes.has(midi)) {
      voice.activeNotes.delete(midi);
      voice.synth.triggerRelease(time);
    }
  }

  connectMixerOutput(dest: AudioNode): void {
    bridgeSynthOutput(this.reverb, dest);
  }

  dispose(): void {
    for (const voice of this.voices.values()) {
      voice.synth.dispose();
      voice.gain.dispose();
    }
    this.voices.clear();
    this.masterGain.dispose();
    this.reverb.dispose();
    this.chorus.dispose();
  }
}

export class PluckySynthesizer implements SynthesizedInstrument {
  private voices = new Map<number, SynthVoice>();
  private masterGain: Tone.Gain;

  constructor() {
    this.masterGain = new Tone.Gain(0.55);
  }

  private createVoice(midi: number): SynthVoice {
    const gain = new Tone.Gain(0.8).connect(this.masterGain);
    
    const synth = new Tone.Synth({
      oscillator: { type: 'triangle' },
      envelope: {
        attack: 0.005,
        decay: 0.1,
        sustain: 0.1,
        release: 0.2
      }
    }).connect(gain);

    return { synth, gain, activeNotes: new Set() };
  }

  private getVoice(midi: number): SynthVoice {
    let voice = this.voices.get(midi);
    if (!voice) {
      voice = this.createVoice(midi);
      this.voices.set(midi, voice);
    }
    return voice;
  }

  noteOn(midi: number, velocity: number, time: number): void {
    const voice = this.getVoice(midi);
    const freq = Tone.Frequency(midi, 'midi').toFrequency();
    voice.synth.triggerAttack(freq, time, velocity * 0.8);
    voice.activeNotes.add(midi);
  }

  noteOff(midi: number, time: number): void {
    const voice = this.voices.get(midi);
    if (voice && voice.activeNotes.has(midi)) {
      voice.activeNotes.delete(midi);
    }
  }

  connectMixerOutput(dest: AudioNode): void {
    bridgeSynthOutput(this.masterGain, dest);
  }

  dispose(): void {
    for (const voice of this.voices.values()) {
      voice.synth.dispose();
      voice.gain.dispose();
    }
    this.voices.clear();
    this.masterGain.dispose();
  }
}

export class WarmPadSynthesizer implements SynthesizedInstrument {
  private voices = new Map<number, SynthVoice>();
  private masterGain: Tone.Gain;
  private reverb: Tone.Reverb;

  constructor() {
    this.reverb = new Tone.Reverb({ decay: 3, wet: 0.35 });
    this.masterGain = new Tone.Gain(0.45).connect(this.reverb);
  }

  private createVoice(midi: number): SynthVoice {
    const gain = new Tone.Gain(0.55).connect(this.masterGain);
    
    const synth = new Tone.PolySynth(Tone.Synth, {
      oscillator: { type: 'sine4' },
      envelope: {
        attack: 0.4,
        decay: 0.2,
        sustain: 0.9,
        release: 1.5
      }
    }).connect(gain);

    return { synth, gain, activeNotes: new Set() };
  }

  private getVoice(midi: number): SynthVoice {
    let voice = this.voices.get(midi);
    if (!voice) {
      voice = this.createVoice(midi);
      this.voices.set(midi, voice);
    }
    return voice;
  }

  noteOn(midi: number, velocity: number, time: number): void {
    const voice = this.getVoice(midi);
    const freq = Tone.Frequency(midi, 'midi').toFrequency();
    voice.synth.triggerAttack(freq, time, velocity * 0.45);
    voice.activeNotes.add(midi);
  }

  noteOff(midi: number, time: number): void {
    const voice = this.voices.get(midi);
    if (voice && voice.activeNotes.has(midi)) {
      voice.activeNotes.delete(midi);
      voice.synth.triggerRelease(time);
    }
  }

  connectMixerOutput(dest: AudioNode): void {
    bridgeSynthOutput(this.reverb, dest);
  }

  dispose(): void {
    for (const voice of this.voices.values()) {
      voice.synth.dispose();
      voice.gain.dispose();
    }
    this.voices.clear();
    this.masterGain.dispose();
    this.reverb.dispose();
  }
}

export class FutureBassSynthesizer implements SynthesizedInstrument {
  private voices = new Map<number, SynthVoice>();
  private masterGain: Tone.Gain;
  private compressor: Tone.Compressor;

  constructor() {
    this.compressor = new Tone.Compressor({
      threshold: -18,
      ratio: 4,
      attack: 0.005,
      release: 0.1
    });
    
    this.masterGain = new Tone.Gain(0.7).connect(this.compressor);
  }

  private createVoice(midi: number): SynthVoice {
    const gain = new Tone.Gain(0.8).connect(this.masterGain);
    
    const filter = new Tone.Filter({
      frequency: 800,
      type: 'lowpass',
      Q: 3
    }).connect(gain);

    const synth = new Tone.MonoSynth({
      oscillator: { type: 'square' },
      envelope: {
        attack: 0.01,
        decay: 0.15,
        sustain: 0.6,
        release: 0.25
      },
      filterEnvelope: {
        attack: 0.01,
        decay: 0.1,
        sustain: 0.3,
        release: 0.2,
        baseFrequency: 400,
        octaves: 2
      }
    }).connect(filter);

    return { synth, filter, gain, activeNotes: new Set() };
  }

  private getVoice(midi: number): SynthVoice {
    let voice = this.voices.get(midi);
    if (!voice) {
      voice = this.createVoice(midi);
      this.voices.set(midi, voice);
    }
    return voice;
  }

  noteOn(midi: number, velocity: number, time: number): void {
    const voice = this.getVoice(midi);
    const freq = Tone.Frequency(midi, 'midi').toFrequency();
    voice.synth.triggerAttack(freq, time, velocity * 0.75);
    voice.activeNotes.add(midi);
  }

  noteOff(midi: number, time: number): void {
    const voice = this.voices.get(midi);
    if (voice && voice.activeNotes.has(midi)) {
      voice.activeNotes.delete(midi);
      voice.synth.triggerRelease(time);
    }
  }

  connectMixerOutput(dest: AudioNode): void {
    bridgeSynthOutput(this.compressor, dest);
  }

  dispose(): void {
    for (const voice of this.voices.values()) {
      voice.synth.dispose();
      voice.filter?.dispose();
      voice.gain.dispose();
    }
    this.voices.clear();
    this.masterGain.dispose();
    this.compressor.dispose();
  }
}

export class ElectricPianoSynthesizer implements SynthesizedInstrument {
  private voices = new Map<number, SynthVoice>();
  private masterGain: Tone.Gain;
  private reverb: Tone.Reverb;
  private chorus: Tone.Chorus;

  constructor() {
    this.chorus = new Tone.Chorus({
      frequency: 1.5,
      delayTime: 3.5,
      depth: 0.35,
      feedback: 0,
      wet: 0.22
    }).start();
    this.reverb = new Tone.Reverb({ decay: 1.4, wet: 0.12 });
    this.masterGain = new Tone.Gain(0.5);
    this.masterGain.connect(this.chorus);
    this.chorus.connect(this.reverb);
  }

  private createVoice(midi: number): SynthVoice {
    const gain = new Tone.Gain(0.7).connect(this.masterGain);
    
    const synth = new Tone.Synth({
      oscillator: { type: 'triangle' },
      envelope: {
        attack: 0.012,
        decay: 0.3,
        sustain: 0.4,
        release: 0.45
      }
    }).connect(gain);

    return { synth, gain, activeNotes: new Set() };
  }

  private getVoice(midi: number): SynthVoice {
    let voice = this.voices.get(midi);
    if (!voice) {
      voice = this.createVoice(midi);
      this.voices.set(midi, voice);
    }
    return voice;
  }

  noteOn(midi: number, velocity: number, time: number): void {
    const voice = this.getVoice(midi);
    const freq = Tone.Frequency(midi, 'midi').toFrequency();
    voice.synth.triggerAttack(freq, time, velocity * 0.7);
    voice.activeNotes.add(midi);
  }

  noteOff(midi: number, time: number): void {
    const voice = this.voices.get(midi);
    if (voice && voice.activeNotes.has(midi)) {
      voice.activeNotes.delete(midi);
      voice.synth.triggerRelease(time);
    }
  }

  stopAll(): void {
    const now = Tone.now();
    for (const voice of this.voices.values()) {
      try {
        voice.synth.triggerRelease(now);
      } catch {
        /* already released */
      }
      voice.activeNotes.clear();
    }
  }

  connectMixerOutput(dest: AudioNode): void {
    bridgeSynthOutput(this.reverb, dest);
  }

  dispose(): void {
    for (const voice of this.voices.values()) {
      voice.synth.dispose();
      voice.gain.dispose();
    }
    this.voices.clear();
    this.masterGain.dispose();
    this.reverb.dispose();
    this.chorus.dispose();
  }
}

export function createElectronicInstrument(instrumentId: string): SynthesizedInstrument | null {
  const fromPack = createPresetInstrument(instrumentId);
  if (fromPack) {
    return fromPack;
  }

  const normalized = instrumentId.toLowerCase().replace(/[-_]/g, '');
  
  if (normalized.includes('808') || normalized.includes('subbass') || normalized.includes('sub_bass')) {
    return new SubBass808Synthesizer();
  }
  
  if (normalized.includes('synthlead') || normalized.includes('synth_lead') || normalized === 'lead' || normalized.includes('traplead') || normalized.includes('trap_lead')) {
    return new SynthLeadSynthesizer();
  }
  
  if (normalized.includes('supersaw') || normalized.includes('super_saw')) {
    return new SupersawLeadSynthesizer();
  }
  
  if (normalized.includes('synthpad') || normalized.includes('synth_pad') || normalized.includes('sidechain') || normalized === 'pads') {
    return new SynthPadSynthesizer();
  }
  
  if (normalized.includes('warmpad') || normalized.includes('warm_pad')) {
    return new WarmPadSynthesizer();
  }
  
  if (normalized.includes('pluck') || normalized.includes('plucky') || normalized.includes('bell')) {
    return new PluckySynthesizer();
  }
  
  if (normalized.includes('futurebass') || normalized.includes('future_bass') || normalized.includes('sawbass') || normalized.includes('saw_bass')) {
    return new FutureBassSynthesizer();
  }
  
  if (normalized.includes('rhodes') || normalized.includes('electricpiano') || normalized.includes('electric_piano') || normalized === 'piano') {
    return new ElectricPianoSynthesizer();
  }
  
  if (normalized.includes('ambientpad') || normalized.includes('ambient_pad') || normalized.includes('atmos') || normalized.includes('darkpad') || normalized.includes('dark_pad')) {
    return new WarmPadSynthesizer();
  }

  return null;
}

export function isElectronicInstrument(instrumentId: string): boolean {
  if (isSynthPresetInstrument(instrumentId)) {
    return true;
  }
  const electronicInstruments = new Set([
    '808', '808bass', 'subbass', 'synthlead', 'supersaw', 'supersawlead',
    'synthpad', 'sidechainpad', 'warmpad', 'pluck', 'plucky', 'bell',
    'futurebass', 'sawbass', 'rhodes', 'electricpiano', 'ambientpad',
    'atmosPad', 'atmospad', 'darkpad', 'traplead', 'lead', 'pads'
  ]);
  const normalized = instrumentId.toLowerCase().replace(/[-_]/g, '');
  return electronicInstruments.has(normalized) ||
    normalized.includes('808') ||
    normalized.includes('supersaw') ||
    normalized.includes('synthlead') ||
    normalized.includes('reese') ||
    normalized.includes('festivallead');
}