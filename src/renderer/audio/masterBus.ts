import { getNativeAudioContext } from '../../audio/engine/audioContext';

export interface MasterBus {
  input: GainNode;
  compressor: DynamicsCompressorNode;
  makeupGain: GainNode;
  softClipper: WaveShaperNode;
  finalGain: GainNode;
  /** Parallel tap off the limiter/clipper for metering (not in series with final gain makeup). */
  meterTap: GainNode;
  _bands: { low: GainNode; mid: GainNode; high: GainNode };
  _tilt: { low: BiquadFilterNode; high: BiquadFilterNode };
  _tape: WaveShaperNode;
  readLufs(): number;
  connectFrom(node: AudioNode): AudioNode;
  dispose(): void;
}

function createTapeCurve(drive = 0.12, samples = 512): Float32Array {
  const curve = new Float32Array(samples);
  const k = 0.85 + Math.max(0, Math.min(1, drive)) * 2.4;
  for (let i = 0; i < samples; i++) {
    const x = (i * 2) / samples - 1;
    curve[i] = Math.tanh(x * k) / Math.tanh(k);
  }
  return curve;
}

export function setTapeDrive(bus: MasterBus, drive: number): void {
  bus._tape.curve = createTapeCurve(drive) as unknown as Float32Array<ArrayBuffer>;
}

function createSoftClipCurve(samples: number = 256): Float32Array {
  const curve = new Float32Array(samples);
  for (let i = 0; i < samples; i++) {
    const x = (i * 2) / samples - 1;
    if (Math.abs(x) < 0.82) {
      curve[i] = x;
    } else {
      const sign = x > 0 ? 1 : -1;
      curve[i] = sign * (0.82 + 0.18 * Math.tanh((Math.abs(x) - 0.82) * 6));
    }
  }
  return curve as unknown as Float32Array;
}

function createCrossover(context: AudioContext, frequency: number): {
  low: BiquadFilterNode;
  high: BiquadFilterNode;
} {
  const low = context.createBiquadFilter();
  low.type = 'lowpass';
  low.frequency.value = frequency;
  low.Q.value = 0.707;
  const high = context.createBiquadFilter();
  high.type = 'highpass';
  high.frequency.value = frequency;
  high.Q.value = 0.707;
  return { low, high };
}

export function createMasterBus(context?: AudioContext): MasterBus {
  const audioContext = context ?? getNativeAudioContext();

  const input = audioContext.createGain();
  input.gain.value = 1;

  const tiltLow = audioContext.createBiquadFilter();
  tiltLow.type = 'lowshelf';
  tiltLow.frequency.value = 250;
  tiltLow.gain.value = 0.8;
  const tiltHigh = audioContext.createBiquadFilter();
  tiltHigh.type = 'highshelf';
  tiltHigh.frequency.value = 6500;
  tiltHigh.gain.value = 0.6;

  const lowSplit = createCrossover(audioContext, 180);
  const highSplit = createCrossover(audioContext, 2800);

  const lowComp = audioContext.createDynamicsCompressor();
  lowComp.threshold.value = -18;
  lowComp.knee.value = 8;
  lowComp.ratio.value = 2.4;
  lowComp.attack.value = 0.012;
  lowComp.release.value = 0.22;

  const midComp = audioContext.createDynamicsCompressor();
  midComp.threshold.value = -16;
  midComp.knee.value = 10;
  midComp.ratio.value = 2.2;
  midComp.attack.value = 0.008;
  midComp.release.value = 0.16;

  const highComp = audioContext.createDynamicsCompressor();
  highComp.threshold.value = -20;
  highComp.knee.value = 6;
  highComp.ratio.value = 2.0;
  highComp.attack.value = 0.004;
  highComp.release.value = 0.12;

  const lowGain = audioContext.createGain();
  lowGain.gain.value = 1.05;
  const midGain = audioContext.createGain();
  midGain.gain.value = 1.0;
  const highGain = audioContext.createGain();
  highGain.gain.value = 1.02;

  const bandSum = audioContext.createGain();
  bandSum.gain.value = 1;

  const tape = audioContext.createWaveShaper();
  tape.oversample = '4x';
  tape.curve = createTapeCurve() as unknown as Float32Array<ArrayBuffer>;

  const lookahead = audioContext.createDelay(0.01);
  lookahead.delayTime.value = 0.003;

  const compressor = audioContext.createDynamicsCompressor();
  compressor.threshold.value = -10;
  compressor.knee.value = 4;
  compressor.ratio.value = 6;
  compressor.attack.value = 0.001;
  compressor.release.value = 0.08;

  const makeupGain = audioContext.createGain();
  makeupGain.gain.value = 1.35;

  const softClipper = audioContext.createWaveShaper();
  softClipper.oversample = '4x';
  softClipper.curve = createSoftClipCurve(256) as unknown as Float32Array<ArrayBuffer>;

  const finalGain = audioContext.createGain();
  finalGain.gain.value = 1.0;

  const meterTap = audioContext.createGain();
  meterTap.gain.value = 1;

  const kHighpass = audioContext.createBiquadFilter();
  kHighpass.type = 'highpass';
  kHighpass.frequency.value = 38;
  kHighpass.Q.value = 0.5;
  const kShelf = audioContext.createBiquadFilter();
  kShelf.type = 'highshelf';
  kShelf.frequency.value = 1500;
  kShelf.gain.value = 4;
  const lufsAnalyser = audioContext.createAnalyser();
  lufsAnalyser.fftSize = 2048;
  lufsAnalyser.smoothingTimeConstant = 0.4;
  const lufsTime = new Float32Array(lufsAnalyser.fftSize);

  input.connect(tiltLow);
  tiltLow.connect(tiltHigh);

  tiltHigh.connect(lowSplit.low);
  lowSplit.low.connect(lowComp);
  lowComp.connect(lowGain);
  lowGain.connect(bandSum);

  tiltHigh.connect(lowSplit.high);
  lowSplit.high.connect(highSplit.low);
  highSplit.low.connect(midComp);
  midComp.connect(midGain);
  midGain.connect(bandSum);

  tiltHigh.connect(highSplit.high);
  highSplit.high.connect(highComp);
  highComp.connect(highGain);
  highGain.connect(bandSum);

  bandSum.connect(tape);
  tape.connect(lookahead);
  lookahead.connect(compressor);
  compressor.connect(makeupGain);
  makeupGain.connect(softClipper);
  softClipper.connect(finalGain);
  softClipper.connect(meterTap);
  meterTap.connect(kHighpass);
  kHighpass.connect(kShelf);
  kShelf.connect(lufsAnalyser);
  finalGain.connect(audioContext.destination);

  const readLufs = (): number => {
    lufsAnalyser.getFloatTimeDomainData(lufsTime);
    let sum = 0;
    for (let i = 0; i < lufsTime.length; i++) {
      const s = lufsTime[i] ?? 0;
      sum += s * s;
    }
    const meanSquare = sum / Math.max(1, lufsTime.length);
    if (meanSquare < 1e-12) {
      return -70;
    }
    return -0.691 + 10 * Math.log10(meanSquare);
  };

  const connectFrom = (node: AudioNode): AudioNode => {
    node.connect(input);
    return finalGain;
  };

  const dispose = () => {
    input.disconnect();
    tiltLow.disconnect();
    tiltHigh.disconnect();
    lowSplit.low.disconnect();
    lowSplit.high.disconnect();
    highSplit.low.disconnect();
    highSplit.high.disconnect();
    lowComp.disconnect();
    midComp.disconnect();
    highComp.disconnect();
    lowGain.disconnect();
    midGain.disconnect();
    highGain.disconnect();
    bandSum.disconnect();
    tape.disconnect();
    lookahead.disconnect();
    compressor.disconnect();
    makeupGain.disconnect();
    softClipper.disconnect();
    finalGain.disconnect();
    meterTap.disconnect();
    kHighpass.disconnect();
    kShelf.disconnect();
    lufsAnalyser.disconnect();
  };

  return {
    input,
    compressor,
    makeupGain,
    softClipper,
    finalGain,
    meterTap,
    _bands: { low: lowGain, mid: midGain, high: highGain },
    _tilt: { low: tiltLow, high: tiltHigh },
    _tape: tape,
    readLufs,
    connectFrom,
    dispose
  };
}

let masterBusInstance: MasterBus | null = null;

export function getMasterBus(context?: AudioContext): MasterBus {
  if (!masterBusInstance) {
    masterBusInstance = createMasterBus(context);
  }
  return masterBusInstance;
}

export function disposeMasterBus(): void {
  if (masterBusInstance) {
    masterBusInstance.dispose();
    masterBusInstance = null;
  }
}
