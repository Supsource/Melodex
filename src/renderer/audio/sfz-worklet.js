const PROCESSOR_NAME = 'melodex-sfz-processor';

class Voice {
  constructor() {
    this.active = false;
    this.releasing = false;
    this.channel = 0;
    this.midi = 0;
    this.sample = null;
    this.sampleRate = 44100;
    this.pos = 0;
    this.step = 1;
    this.gain = 0;
    this.env = 0;
    this.envStage = 'idle';
    this.attack = 0.001;
    this.decay = 0;
    this.sustain = 1;
    this.release = 0.08;
    this.loopMode = 'no_loop';
    this.loopStart = 0;
    this.loopEnd = 0;
    this.group = 0;
    this.offBy = 0;
  }
}

class MelodexSfzProcessor extends AudioWorkletProcessor {
  constructor(options) {
    super();
    this.sampleRate = sampleRate;
    this.instruments = new Map();
    this.rrCounters = new Map();
    this.voices = Array.from({ length: 96 }, () => new Voice());
    this.port.onmessage = (event) => this.handleMessage(event.data);
    this.port.postMessage({ type: 'ready' });
    void options;
  }

  handleMessage(data) {
    if (!data || typeof data !== 'object') {
      return;
    }
    const { type } = data;
    if (type === 'loadInstrument') {
      const samples = (data.samples ?? []).map((buffer) => new Float32Array(buffer));
      this.instruments.set(data.channel, {
        regions: data.regions ?? [],
        samples,
        sampleRate: data.sampleRate ?? this.sampleRate
      });
      if (data.requestId) {
        this.port.postMessage({ type: 'loaded', requestId: data.requestId });
      }
      return;
    }
    if (type === 'noteOn') {
      this.noteOn(data.channel ?? 0, data.midiNote ?? 60, data.velocity ?? 100, data.time ?? currentTime);
      return;
    }
    if (type === 'noteOff') {
      this.noteOff(data.channel ?? 0, data.midiNote ?? 60);
      return;
    }
    if (type === 'stopAll') {
      for (const voice of this.voices) {
        voice.active = false;
        voice.releasing = false;
        voice.envStage = 'idle';
      }
    }
  }

  findRegion(instrument, midi, velocity) {
    const matches = instrument.regions.filter(
      (region) =>
        midi >= region.lokey &&
        midi <= region.hikey &&
        velocity >= region.lovel &&
        velocity <= region.hivel
    );
    if (matches.length === 0) {
      return null;
    }
    const seqLength = matches[0].seqLength ?? 1;
    if (seqLength <= 1) {
      return matches[0];
    }
    const key = `${midi}`;
    const next = (this.rrCounters.get(key) ?? 0) % seqLength;
    this.rrCounters.set(key, next + 1);
    return matches.find((region) => (region.seqPosition ?? 1) === next + 1) ?? matches[0];
  }

  allocVoice() {
    for (const voice of this.voices) {
      if (!voice.active) {
        return voice;
      }
    }
    let quietest = this.voices[0];
    for (const voice of this.voices) {
      if (voice.env < quietest.env) {
        quietest = voice;
      }
    }
    return quietest;
  }

  choke(channel, offBy) {
    if (!offBy) {
      return;
    }
    for (const voice of this.voices) {
      if (voice.active && voice.channel === channel && voice.group === offBy) {
        voice.envStage = 'release';
        voice.releasing = true;
      }
    }
  }

  noteOn(channel, midi, velocity, _time) {
    const instrument = this.instruments.get(channel);
    if (!instrument) {
      return;
    }
    const region = this.findRegion(instrument, midi, velocity);
    if (!region) {
      return;
    }
    const sample = instrument.samples[region.sampleIndex];
    if (!sample || sample.length === 0) {
      return;
    }
    this.choke(channel, region.offBy);
    const voice = this.allocVoice();
    const velNorm = Math.max(1, Math.min(127, velocity)) / 127;
    const velTrack = Math.max(0, Math.min(100, region.ampVeltrack ?? 100)) / 100;
    const velGain = 1 - velTrack + velTrack * velNorm;
    const pitchRatio = Math.pow(2, (midi - (region.pitchKeycenter ?? midi)) / 12);
    const srcRate = instrument.sampleRate || this.sampleRate;
    voice.active = true;
    voice.releasing = false;
    voice.channel = channel;
    voice.midi = midi;
    voice.sample = sample;
    voice.sampleRate = srcRate;
    voice.pos = 0;
    voice.step = pitchRatio * (srcRate / this.sampleRate);
    voice.gain = velGain * Math.pow(10, (region.volumeDb ?? 0) / 20);
    voice.env = 0;
    voice.envStage = 'attack';
    voice.attack = Math.max(0.0005, region.ampegAttack ?? 0.001);
    voice.decay = Math.max(0, region.ampegDecay ?? 0);
    voice.sustain = Math.max(0, Math.min(1, (region.ampegSustain ?? 100) / 100));
    voice.release = Math.max(0.01, region.ampegRelease ?? 0.08);
    voice.loopMode = region.loopMode ?? 'no_loop';
    voice.loopStart = region.loopStart ?? 0;
    voice.loopEnd = region.loopEnd > 0 ? region.loopEnd : sample.length - 1;
    voice.group = region.group ?? 0;
    voice.offBy = region.offBy ?? 0;
  }

  noteOff(channel, midi) {
    for (const voice of this.voices) {
      if (voice.active && voice.channel === channel && voice.midi === midi && !voice.releasing) {
        if (voice.loopMode === 'one_shot') {
          continue;
        }
        voice.envStage = 'release';
        voice.releasing = true;
      }
    }
  }

  process(_inputs, outputs) {
    const channelCount = outputs.length;
    for (let c = 0; c < channelCount; c++) {
      const left = outputs[c]?.[0];
      const right = outputs[c]?.[1] ?? left;
      if (left) {
        left.fill(0);
      }
      if (right && right !== left) {
        right.fill(0);
      }
    }

    const invSr = 1 / this.sampleRate;
    for (const voice of this.voices) {
      if (!voice.active || !voice.sample) {
        continue;
      }
      const out = outputs[voice.channel];
      if (!out || !out[0]) {
        continue;
      }
      const left = out[0];
      const right = out[1] ?? left;
      const sample = voice.sample;
      for (let i = 0; i < left.length; i++) {
        if (voice.envStage === 'attack') {
          voice.env += invSr / voice.attack;
          if (voice.env >= 1) {
            voice.env = 1;
            voice.envStage = voice.decay > 0 ? 'decay' : 'sustain';
          }
        } else if (voice.envStage === 'decay') {
          voice.env -= invSr / Math.max(0.001, voice.decay) * (1 - voice.sustain);
          if (voice.env <= voice.sustain) {
            voice.env = voice.sustain;
            voice.envStage = 'sustain';
          }
        } else if (voice.envStage === 'release') {
          voice.env -= invSr / voice.release;
          if (voice.env <= 0.0001) {
            voice.active = false;
            voice.env = 0;
            break;
          }
        }

        const idx = voice.pos | 0;
        if (idx >= sample.length - 1) {
          if (voice.loopMode === 'loop_continuous' && voice.loopEnd > voice.loopStart) {
            voice.pos = voice.loopStart;
          } else {
            voice.active = false;
            break;
          }
        }
        const frac = voice.pos - idx;
        const a = sample[idx] ?? 0;
        const b = sample[idx + 1] ?? a;
        const value = (a + (b - a) * frac) * voice.env * voice.gain * 0.85;
        left[i] += value;
        if (right !== left) {
          right[i] += value;
        }
        voice.pos += voice.step;
        if (voice.loopMode === 'loop_continuous' && voice.pos >= voice.loopEnd) {
          voice.pos = voice.loopStart + (voice.pos - voice.loopEnd);
        }
      }
    }
    return true;
  }
}

registerProcessor(PROCESSOR_NAME, MelodexSfzProcessor);
