import * as Tone from 'tone';

function bridgeIndianOutput(tail: Tone.ToneAudioNode, dest: AudioNode): void {
  tail.disconnect();
  tail.connect(dest);
}

export interface SynthesizedInstrument {
  noteOn: (midi: number, velocity: number, time: number) => void;
  noteOff: (midi: number, time: number) => void;
  dispose: () => void;
  connectMixerOutput?(dest: AudioNode): void;
}

interface TablaVoice {
  synth: Tone.MembraneSynth | Tone.NoiseSynth;
  filter: Tone.Filter;
  gain: Tone.Gain;
  activeNotes: Set<number>;
}

export class TablaSynthesizer implements SynthesizedInstrument {
  private voices = new Map<number, TablaVoice>();
  private channel: number;
  private masterOut: Tone.Gain;

  constructor(channel: number = 9) {
    this.channel = channel;
    // Phase 3: shared output tail so the mixer can reroute this instrument
    // through per-track FX + master. Initial `.toDestination()` keeps sound
    // audible if `connectMixerOutput` is never called; bridging overrides it.
    this.masterOut = new Tone.Gain(1).toDestination();
  }

  private createVoice(midi: number): TablaVoice {
    const gain = new Tone.Gain(0.8).connect(this.masterOut);
    const filter = new Tone.Filter({
      frequency: 800 + (midi % 12) * 50,
      type: 'lowpass',
      Q: 2
    }).connect(gain);
    
    const isHigh = midi >= 60;
    const isMid = midi >= 45 && midi < 60;
    
    let synth: Tone.MembraneSynth | Tone.NoiseSynth;
    
    if (isHigh) {
      synth = new Tone.MembraneSynth({
        pitchDecay: 0.05,
        octaves: 2,
        oscillator: { type: 'sine' },
        envelope: {
          attack: 0.001,
          decay: isHigh ? 0.15 : 0.3,
          sustain: 0.1,
          release: isHigh ? 0.2 : 0.4
        }
      }).connect(filter);
    } else if (isMid) {
      synth = new Tone.NoiseSynth({
        noise: { type: 'white' },
        envelope: {
          attack: 0.001,
          decay: 0.1,
          sustain: 0,
          release: 0.15
        }
      }).connect(filter);
      (synth as Tone.NoiseSynth).volume.value = -6;
    } else {
      synth = new Tone.MembraneSynth({
        pitchDecay: 0.08,
        octaves: 4,
        oscillator: { type: 'sine5' },
        envelope: {
          attack: 0.001,
          decay: 0.4,
          sustain: 0.15,
          release: 0.5
        }
      }).connect(filter);
    }
    
    return {
      synth,
      filter,
      gain,
      activeNotes: new Set()
    };
  }
  
  private getVoice(midi: number): TablaVoice {
    let voice = this.voices.get(midi);
    if (!voice) {
      voice = this.createVoice(midi);
      this.voices.set(midi, voice);
    }
    return voice;
  }
  
  noteOn(midi: number, velocity: number, time: number): void {
    const voice = this.getVoice(midi);
    
    if (voice.synth instanceof Tone.MembraneSynth) {
      const freq = Tone.Frequency(midi, 'midi').toFrequency();
      voice.synth.triggerAttackRelease(freq, '8n', time, velocity);
    } else if (voice.synth instanceof Tone.NoiseSynth) {
      voice.synth.triggerAttackRelease('8n', time, velocity * 0.7);
    }
    
    voice.activeNotes.add(midi);
  }
  
  noteOff(midi: number, time: number): void {
    const voice = this.voices.get(midi);
    if (voice && voice.activeNotes.has(midi)) {
      voice.activeNotes.delete(midi);
      if (voice.synth instanceof Tone.MembraneSynth) {
        voice.synth.triggerRelease(time);
      }
    }
  }
  
  connectMixerOutput(dest: AudioNode): void {
    bridgeIndianOutput(this.masterOut, dest);
  }

  dispose(): void {
    for (const voice of this.voices.values()) {
      voice.synth.dispose();
      voice.filter.dispose();
      voice.gain.dispose();
    }
    this.voices.clear();
    this.masterOut.dispose();
  }
}

export class DholakSynthesizer implements SynthesizedInstrument {
  private voices = new Map<number, TablaVoice>();
  private masterOut: Tone.Gain;

  constructor() {
    this.masterOut = new Tone.Gain(1).toDestination();
  }

  private createVoice(midi: number): TablaVoice {
    const gain = new Tone.Gain(0.7).connect(this.masterOut);
    const filter = new Tone.Filter({
      frequency: 1200 + (midi % 12) * 80,
      type: 'bandpass',
      Q: 1.5
    }).connect(gain);
    
    const synth = new Tone.MembraneSynth({
      pitchDecay: 0.03,
      octaves: 3,
      oscillator: { type: 'triangle' },
      envelope: {
        attack: 0.002,
        decay: 0.15,
        sustain: 0.05,
        release: 0.2
      }
    }).connect(filter);
    
    return {
      synth,
      filter,
      gain,
      activeNotes: new Set()
    };
  }
  
  private getVoice(midi: number): TablaVoice {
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
    voice.synth.triggerAttackRelease(freq, '16n', time, velocity);
    voice.activeNotes.add(midi);
  }
  
  noteOff(midi: number, time: number): void {
    const voice = this.voices.get(midi);
    if (voice) {
      voice.activeNotes.delete(midi);
    }
  }
  
  connectMixerOutput(dest: AudioNode): void {
    bridgeIndianOutput(this.masterOut, dest);
  }

  dispose(): void {
    for (const voice of this.voices.values()) {
      voice.synth.dispose();
      voice.filter.dispose();
      voice.gain.dispose();
    }
    this.voices.clear();
    this.masterOut.dispose();
  }
}

export class TanpuraSynthesizer implements SynthesizedInstrument {
  private oscillators: Tone.Oscillator[] = [];
  private gains: Tone.Gain[] = [];
  private reverb: Tone.Reverb | null = null;
  
  constructor() {
    this.reverb = new Tone.Reverb({ decay: 4, wet: 0.3 }).toDestination();
    
    const baseFreqs = [110, 165, 220, 330];
    
    for (let i = 0; i < 4; i++) {
      const gain = new Tone.Gain(0.15 / (i + 1)).connect(this.reverb);
      const osc = new Tone.Oscillator(baseFreqs[i], 'sawtooth')
        .connect(gain)
        .start();
      
      this.oscillators.push(osc);
      this.gains.push(gain);
    }
  }
  
  noteOn(_midi: number, _velocity: number, _time: number): void {
    // Tanpura is always playing - no note-specific trigger
  }
  
  noteOff(_midi: number, _time: number): void {
    // Tanpura is always playing
  }

  connectMixerOutput(dest: AudioNode): void {
    if (this.reverb) {
      bridgeIndianOutput(this.reverb, dest);
    }
  }

  dispose(): void {
    for (const osc of this.oscillators) {
      osc.dispose();
    }
    for (const gain of this.gains) {
      gain.dispose();
    }
    this.reverb?.dispose();
  }
}

export class SitarSynthesizer implements SynthesizedInstrument {
  private voices = new Map<number, Tone.Synth>();
  private masterOut: Tone.Gain;

  constructor() {
    this.masterOut = new Tone.Gain(1).toDestination();
  }

  private createVoice(midi: number): Tone.Synth {
    const gain = new Tone.Gain(0.5).connect(this.masterOut);
    const filter = new Tone.Filter({
      frequency: 2000 + (midi % 12) * 100,
      type: 'lowpass',
      Q: 3
    }).connect(gain);
    
    const synth = new Tone.Synth({
      oscillator: { type: 'sawtooth' },
      envelope: {
        attack: 0.01,
        decay: 0.3,
        sustain: 0.4,
        release: 0.8
      }
    }).connect(filter);
    
    return synth;
  }
  
  private getVoice(midi: number): Tone.Synth {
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
    voice.triggerAttackRelease(freq, '4n', time, velocity);
  }
  
  noteOff(midi: number, time: number): void {
    const voice = this.voices.get(midi);
    if (voice) {
      voice.triggerRelease(time);
    }
  }

  connectMixerOutput(dest: AudioNode): void {
    bridgeIndianOutput(this.masterOut, dest);
  }

  dispose(): void {
    for (const voice of this.voices.values()) {
      voice.dispose();
    }
    this.voices.clear();
    this.masterOut.dispose();
  }
}

export class HarmoniumSynthesizer implements SynthesizedInstrument {
  private voices = new Map<number, Tone.Synth>();
  private masterOut: Tone.Gain;

  constructor() {
    this.masterOut = new Tone.Gain(1).toDestination();
  }

  private createVoice(midi: number): Tone.Synth {
    const gain = new Tone.Gain(0.6).connect(this.masterOut);
    const vibrato = new Tone.Vibrato({
      frequency: 5,
      depth: 0.02
    }).connect(gain);
    
    const synth = new Tone.Synth({
      oscillator: { type: 'square' },
      envelope: {
        attack: 0.02,
        decay: 0.1,
        sustain: 0.7,
        release: 0.3
      }
    }).connect(vibrato);
    
    return synth;
  }
  
  private getVoice(midi: number): Tone.Synth {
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
    voice.triggerAttackRelease(freq, '4n', time, velocity);
  }
  
  noteOff(midi: number, time: number): void {
    const voice = this.voices.get(midi);
    if (voice) {
      voice.triggerRelease(time);
    }
  }

  connectMixerOutput(dest: AudioNode): void {
    bridgeIndianOutput(this.masterOut, dest);
  }

  dispose(): void {
    for (const voice of this.voices.values()) {
      voice.dispose();
    }
    this.voices.clear();
    this.masterOut.dispose();
  }
}

export function createIndianInstrument(instrumentId: string): SynthesizedInstrument | null {
  const normalized = instrumentId.toLowerCase();
  
  if (normalized === 'tabla') {
    return new TablaSynthesizer(9);
  }
  
  if (normalized === 'dholak') {
    return new DholakSynthesizer();
  }
  
  if (normalized === 'tanpura') {
    return new TanpuraSynthesizer();
  }
  
  if (normalized === 'sitar') {
    return new SitarSynthesizer();
  }
  
  if (normalized === 'harmonium') {
    return new HarmoniumSynthesizer();
  }
  
  return null;
}

export function isIndianInstrument(instrumentId: string): boolean {
  const indianInstruments = [
    'tabla', 'dholak', 'tanpura', 'sitar', 'harmonium',
    'bansuri', 'shehnai', 'santoor', 'sarangi', 'mridangam', 'ghatam', 'kanjira'
  ];
  return indianInstruments.includes(instrumentId.toLowerCase());
}
