import { SoundBankLoader, SpessaSynthProcessor } from 'spessasynth_core';

const PROCESSOR_NAME = 'melodex-soundfont-processor';
const IMMEDIATE_EVENT_EPSILON_SECONDS = 1 / 1024;
const MIDI_CHANNEL_PAIRS = 16;

class MelodexSoundfontProcessor extends AudioWorkletProcessor {
  constructor(options) {
    super();

    const processorOptions = options?.processorOptions ?? {};

    this.synth = new SpessaSynthProcessor(sampleRate, {
      enableEffects: false,
      enableEventSystem: false,
      initialTime: currentTime,
      ...processorOptions
    });
    this.eventOrder = 0;
    this.scheduledEvents = [];

    /** @type {Float32Array[][]} */
    this.splitPairs = [];
    /** @type {Float32Array | null} */
    this.fxScratchL = null;
    /** @type {Float32Array | null} */
    this.fxScratchR = null;

    this.port.onmessage = (event) => {
      this.handleMessage(event.data);
    };

    this.synth.processorInitialized
      .then(() => {
        this.port.postMessage({ type: 'ready' });
      })
      .catch((error) => {
        this.postError('ready', error);
      });
  }

  ensureBuffers(frameLength) {
    while (this.splitPairs.length < MIDI_CHANNEL_PAIRS) {
      this.splitPairs.push([new Float32Array(frameLength), new Float32Array(frameLength)]);
    }
    for (let i = 0; i < MIDI_CHANNEL_PAIRS; i++) {
      const pair = this.splitPairs[i];
      if (pair[0].length < frameLength) {
        pair[0] = new Float32Array(frameLength);
        pair[1] = new Float32Array(frameLength);
      }
    }
    if (!this.fxScratchL || this.fxScratchL.length < frameLength) {
      this.fxScratchL = new Float32Array(frameLength);
      this.fxScratchR = new Float32Array(frameLength);
    }
  }

  postError(phase, error, requestId) {
    const message = error instanceof Error ? error.message : String(error);
    const stack = error instanceof Error ? error.stack : undefined;

    this.port.postMessage({
      type: 'error',
      phase,
      requestId,
      message,
      ...(stack ? { stack } : {})
    });
  }

  postSuccess(type, requestId, data) {
    this.port.postMessage({
      type,
      requestId,
      ...(data ? { data } : {})
    });
  }

  scheduleEvent(time, action) {
    const scheduledTime = typeof time === 'number' && Number.isFinite(time) ? time : currentTime;

    if (scheduledTime <= currentTime + IMMEDIATE_EVENT_EPSILON_SECONDS) {
      action();
      return;
    }

    this.scheduledEvents.push({
      action,
      order: this.eventOrder++,
      time: scheduledTime
    });
    this.scheduledEvents.sort((left, right) => {
      if (left.time === right.time) {
        return left.order - right.order;
      }

      return left.time - right.time;
    });
  }

  handleMessage(message) {
    try {
      switch (message?.type) {
        case 'loadSoundBank': {
          const soundBank = SoundBankLoader.fromArrayBuffer(message.soundBankBuffer);
          this.synth.soundBankManager.addSoundBank(
            soundBank,
            message.soundBankId,
            message.bankOffset ?? 0
          );
          this.postSuccess('loadSoundBank:success', message.requestId);
          break;
        }
        case 'setDrums': {
          this.scheduleEvent(message.time, () => {
            const channel = this.synth.midiChannels[message.channel];

            if (!channel) {
              throw new Error(`Missing MIDI channel ${message.channel}.`);
            }

            channel.setDrums(Boolean(message.isPercussion));
          });
          break;
        }
        case 'programChange': {
          this.scheduleEvent(message.time, () => {
            this.synth.programChange(message.channel, message.programNumber);
          });
          break;
        }
        case 'controllerChange': {
          this.scheduleEvent(message.time, () => {
            this.synth.controllerChange(message.channel, message.controller, message.value);
          });
          break;
        }
        case 'noteOn': {
          this.scheduleEvent(message.time, () => {
            this.synth.noteOn(message.channel, message.midiNote, message.velocity);
          });
          break;
        }
        case 'noteOff': {
          this.scheduleEvent(message.time, () => {
            this.synth.noteOff(message.channel, message.midiNote);
          });
          break;
        }
        case 'stopAll': {
          this.synth.stopAllChannels(Boolean(message.force));
          break;
        }
        default:
          break;
      }
    } catch (error) {
      this.postError(message?.type ?? 'unknown', error, message?.requestId);
    }
  }

  /**
   * @param {number} blockStartTime
   * @param {Float32Array[][]} splitOutPairs 16 x [L,R] views into splitPairs
   * @param {Float32Array} fxL
   * @param {Float32Array} fxR
   */
  renderPendingEvents(blockStartTime, splitOutPairs, fxL, fxR) {
    const leftRef = splitOutPairs[0][0];
    const blockDuration = leftRef.length / sampleRate;
    const blockEndTime = blockStartTime + blockDuration;
    let renderOffset = 0;

    while (this.scheduledEvents.length > 0 && this.scheduledEvents[0].time <= blockEndTime) {
      const nextEventTime = Math.max(blockStartTime, this.scheduledEvents[0].time);
      const nextOffset = Math.min(
        leftRef.length,
        Math.max(renderOffset, Math.round((nextEventTime - blockStartTime) * sampleRate))
      );
      const renderCount = nextOffset - renderOffset;

      if (renderCount > 0) {
        this.synth.processSplit(splitOutPairs, fxL, fxR, renderOffset, renderCount);
        renderOffset = nextOffset;
      }

      while (
        this.scheduledEvents.length > 0 &&
        this.scheduledEvents[0].time <= blockStartTime + renderOffset / sampleRate + IMMEDIATE_EVENT_EPSILON_SECONDS
      ) {
        this.scheduledEvents.shift().action();
      }
    }

    if (renderOffset < leftRef.length) {
      this.synth.processSplit(splitOutPairs, fxL, fxR, renderOffset, leftRef.length - renderOffset);
    }
  }

  process(_inputs, outputs) {
    const first = outputs[0];
    const l0 = first?.[0];

    if (!l0) {
      return true;
    }

    const frameLength = l0.length;
    this.ensureBuffers(frameLength);

    const splitOutPairs = [];
    for (let i = 0; i < MIDI_CHANNEL_PAIRS; i++) {
      const pair = this.splitPairs[i];
      const out = outputs[i];
      if (!out?.[0] || !out?.[1]) {
        return true;
      }
      const subL = pair[0].subarray(0, frameLength);
      const subR = pair[1].subarray(0, frameLength);
      subL.fill(0);
      subR.fill(0);
      splitOutPairs.push([subL, subR]);
    }

    if (splitOutPairs.length !== MIDI_CHANNEL_PAIRS) {
      return true;
    }

    const fxL = this.fxScratchL.subarray(0, frameLength);
    const fxR = this.fxScratchR.subarray(0, frameLength);
    fxL.fill(0);
    fxR.fill(0);

    this.renderPendingEvents(currentTime, splitOutPairs, fxL, fxR);

    for (let i = 0; i < MIDI_CHANNEL_PAIRS; i++) {
      const out = outputs[i];
      const src = this.splitPairs[i];
      if (out?.[0] && out?.[1]) {
        out[0].set(src[0].subarray(0, frameLength));
        out[1].set(src[1].subarray(0, frameLength));
      }
    }

    return true;
  }
}

registerProcessor(PROCESSOR_NAME, MelodexSoundfontProcessor);
