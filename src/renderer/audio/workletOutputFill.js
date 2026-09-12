/** Stereo MIDI channel outputs from the SpessaSynth worklet. */
export const MIDI_CHANNEL_PAIRS = 16;

/**
 * Frame length from available worklet outputs. Does not write buffers.
 *
 * @param {Float32Array[][] | undefined} outputs
 * @returns {number}
 */
export function measureOutputFrameLength(outputs) {
  let frameLength = 0;
  if (!outputs) {
    return 0;
  }
  for (let i = 0; i < outputs.length; i++) {
    const out = outputs[i];
    if (!out) {
      continue;
    }
    for (let c = 0; c < out.length; c++) {
      const channel = out[c];
      if (channel && channel.length > frameLength) {
        frameLength = channel.length;
      }
    }
  }
  return frameLength;
}

/**
 * Zero every available worklet output channel. Never abort when a pair is missing.
 * Unwritten AudioWorklet buffers are heard as continuous crackle.
 *
 * @param {Float32Array[][] | undefined} outputs
 * @returns {number} frame length from the longest available channel, or 0
 */
export function zeroAvailableOutputChannels(outputs) {
  let frameLength = 0;
  if (!outputs) {
    return 0;
  }
  for (let i = 0; i < outputs.length; i++) {
    const out = outputs[i];
    if (!out) {
      continue;
    }
    for (let c = 0; c < out.length; c++) {
      const channel = out[c];
      if (!channel) {
        continue;
      }
      channel.fill(0);
      if (channel.length > frameLength) {
        frameLength = channel.length;
      }
    }
  }
  return frameLength;
}

/**
 * Build 16 stereo scratch pairs for processSplit. Always uses internal buffers;
 * missing AudioWorklet outputs are skipped later at copy time.
 *
 * @param {Float32Array[][]} splitPairs
 * @param {number} frameLength
 * @param {number} [channelCount]
 * @returns {Float32Array[][]}
 */
export function collectSplitOutPairs(splitPairs, frameLength, channelCount = MIDI_CHANNEL_PAIRS) {
  const splitOutPairs = [];
  for (let i = 0; i < channelCount; i++) {
    const pair = splitPairs[i];
    const subL = pair[0].subarray(0, frameLength);
    const subR = pair[1].subarray(0, frameLength);
    subL.fill(0);
    subR.fill(0);
    splitOutPairs.push([subL, subR]);
  }
  return splitOutPairs;
}

/**
 * Bind processSplit targets without allocating. Prefer live stereo output
 * buffers (in-place). Fall back to scratch and mark copyMask[i] = 1.
 *
 * @param {Float32Array[][]} outputs
 * @param {Float32Array[][]} splitPairs
 * @param {Float32Array[][]} splitOutPairs preallocated 16 x [L,R]
 * @param {Uint8Array} copyMask
 * @param {number} frameLength
 * @param {number} [channelCount]
 */
export function bindSplitTargets(
  outputs,
  splitPairs,
  splitOutPairs,
  copyMask,
  frameLength,
  channelCount = MIDI_CHANNEL_PAIRS
) {
  for (let i = 0; i < channelCount; i++) {
    const out = outputs[i];
    const scratch = splitPairs[i];
    const hasL = Boolean(out?.[0] && out[0].length >= frameLength);
    const hasR = Boolean(out?.[1] && out[1].length >= frameLength);
    if (hasL && hasR) {
      const left = out[0].length === frameLength ? out[0] : out[0].subarray(0, frameLength);
      const right = out[1].length === frameLength ? out[1] : out[1].subarray(0, frameLength);
      left.fill(0);
      right.fill(0);
      splitOutPairs[i][0] = left;
      splitOutPairs[i][1] = right;
      copyMask[i] = 0;
    } else {
      const left = scratch[0].subarray(0, frameLength);
      const right = scratch[1].subarray(0, frameLength);
      left.fill(0);
      right.fill(0);
      splitOutPairs[i][0] = left;
      splitOutPairs[i][1] = right;
      copyMask[i] = 1;
      if (hasL) {
        out[0].fill(0);
      }
      if (hasR) {
        out[1].fill(0);
      }
    }
  }
}

/**
 * Copy rendered pairs only for channels that could not render in-place.
 *
 * @param {Float32Array[][]} outputs
 * @param {Float32Array[][]} splitOutPairs
 * @param {Uint8Array} copyMask
 * @param {number} frameLength
 * @param {number} [channelCount]
 */
export function copyMaskedSplitPairs(
  outputs,
  splitOutPairs,
  copyMask,
  frameLength,
  channelCount = MIDI_CHANNEL_PAIRS
) {
  for (let i = 0; i < channelCount; i++) {
    if (!copyMask[i]) {
      continue;
    }
    const out = outputs[i];
    const src = splitOutPairs[i];
    if (!out || !src) {
      continue;
    }
    if (out[0] && src[0]) {
      const count = Math.min(frameLength, out[0].length, src[0].length);
      out[0].set(src[0].subarray(0, count));
    }
    if (out[1] && src[1]) {
      const count = Math.min(frameLength, out[1].length, src[1].length);
      out[1].set(src[1].subarray(0, count));
    }
  }
}

/**
 * Copy rendered split pairs into whatever output channels exist.
 *
 * @param {Float32Array[][]} outputs
 * @param {Float32Array[][]} splitPairs
 * @param {number} frameLength
 */
export function copySplitPairsToOutputs(outputs, splitPairs, frameLength) {
  const n = Math.min(outputs.length, splitPairs.length);
  for (let i = 0; i < n; i++) {
    const out = outputs[i];
    const src = splitPairs[i];
    if (!out || !src) {
      continue;
    }
    if (out[0] && src[0]) {
      const count = Math.min(frameLength, out[0].length, src[0].length);
      out[0].set(src[0].subarray(0, count));
    }
    if (out[1] && src[1]) {
      const count = Math.min(frameLength, out[1].length, src[1].length);
      out[1].set(src[1].subarray(0, count));
    }
  }
}

/**
 * Always bind processSplit to internal scratch. Live playback has one stereo
 * output, so in-place 16-bus rendering is never used.
 *
 * @param {Float32Array[][]} splitPairs
 * @param {Float32Array[][]} splitOutPairs
 * @param {number} frameLength
 * @param {number} [channelCount]
 */
export function bindScratchSplitTargets(
  splitPairs,
  splitOutPairs,
  frameLength,
  channelCount = MIDI_CHANNEL_PAIRS
) {
  for (let i = 0; i < channelCount; i++) {
    const scratch = splitPairs[i];
    const left = scratch[0].subarray(0, frameLength);
    const right = scratch[1].subarray(0, frameLength);
    left.fill(0);
    right.fill(0);
    splitOutPairs[i][0] = left;
    splitOutPairs[i][1] = right;
  }
}

export function soundfontMixerParameterDescriptors(channelCount = MIDI_CHANNEL_PAIRS) {
  const descriptors = [];
  for (let i = 0; i < channelCount; i++) {
    descriptors.push(
      { name: `g${i}`, defaultValue: 1, minValue: 0, maxValue: 4, automationRate: 'k-rate' },
      { name: `d${i}`, defaultValue: 1, minValue: 0, maxValue: 1, automationRate: 'k-rate' },
      { name: `p${i}`, defaultValue: 0, minValue: -1, maxValue: 1, automationRate: 'k-rate' }
    );
  }
  return descriptors;
}

/**
 * @param {Record<string, Float32Array>} parameters
 * @param {Float32Array} gains
 * @param {Float32Array} pans
 * @param {Float32Array} ducks
 * @param {number} [channelCount]
 */
export function readSoundfontMixerParams(
  parameters,
  gains,
  pans,
  ducks,
  channelCount = MIDI_CHANNEL_PAIRS
) {
  for (let i = 0; i < channelCount; i++) {
    const g = parameters[`g${i}`];
    const p = parameters[`p${i}`];
    const d = parameters[`d${i}`];
    gains[i] = g && g.length ? g[0] : 1;
    pans[i] = p && p.length ? p[0] : 0;
    ducks[i] = d && d.length ? d[0] : 1;
  }
}

/**
 * Sum used MIDI channel pairs into one stereo output. Center pan is unity so
 * already-stereo SoundFont buses are not attenuated. Channels with ~0 gain are skipped.
 *
 * @param {Float32Array[] | undefined} stereoOut
 * @param {Float32Array[][]} splitPairs
 * @param {Float32Array | number[]} gains
 * @param {Float32Array | number[]} pans
 * @param {Float32Array | number[]} ducks
 * @param {number} frameLength
 * @param {number} [channelCount]
 */
export function mixSplitPairsToStereo(
  stereoOut,
  splitPairs,
  gains,
  pans,
  ducks,
  frameLength,
  channelCount = MIDI_CHANNEL_PAIRS
) {
  const outL = stereoOut?.[0];
  const outR = stereoOut?.[1];
  if (outL) {
    outL.fill(0);
  }
  if (outR) {
    outR.fill(0);
  }
  if (!outL && !outR) {
    return;
  }

  for (let i = 0; i < channelCount; i++) {
    const gain = (gains[i] ?? 1) * (ducks[i] ?? 1);
    if (!(gain > 1e-5)) {
      continue;
    }
    const src = splitPairs[i];
    if (!src) {
      continue;
    }
    const pan = Math.max(-1, Math.min(1, pans[i] ?? 0));
    const gainL = gain * Math.min(1, 1 - pan);
    const gainR = gain * Math.min(1, 1 + pan);
    const srcL = src[0];
    const srcR = src[1];
    if (outL && srcL) {
      const count = Math.min(frameLength, outL.length, srcL.length);
      for (let s = 0; s < count; s++) {
        outL[s] += srcL[s] * gainL;
      }
    }
    if (outR) {
      const srcRight = srcR ?? srcL;
      if (srcRight) {
        const count = Math.min(frameLength, outR.length, srcRight.length);
        for (let s = 0; s < count; s++) {
          outR[s] += srcRight[s] * gainR;
        }
      }
    }
  }
}
