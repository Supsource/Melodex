import { SoundBankLoader, SpessaSynthProcessor } from 'spessasynth_core';

const PROCESSOR_NAME = 'melodex-soundfont-processor';
const IMMEDIATE_EVENT_EPSILON_SECONDS = 1 / 1024;

class MelodexSoundfontProcessor extends AudioWorkletProcessor {
  constructor(options) {
    super();

    const processorOptions = options?.processorOptions ?? {};

    this.synth = new SpessaSynthProcessor(sampleRate, {
      enableEffects: true,
      enableEventSystem: false,
      initialTime: currentTime,
      ...processorOptions
    });
    this.splitChannels = Boolean(processorOptions.splitChannels);
    this.eventOrder = 0;
    this.scheduledEvents = [];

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

  renderPendingEvents(blockStartTime, left, right) {
    const blockDuration = left.length / sampleRate;
    const blockEndTime = blockStartTime + blockDuration;
    let renderOffset = 0;

    while (this.scheduledEvents.length > 0 && this.scheduledEvents[0].time <= blockEndTime) {
      const nextEventTime = Math.max(blockStartTime, this.scheduledEvents[0].time);
      const nextOffset = Math.min(
        left.length,
        Math.max(renderOffset, Math.round((nextEventTime - blockStartTime) * sampleRate))
      );
      const renderCount = nextOffset - renderOffset;

      if (renderCount > 0) {
        this.synth.process(left, right, renderOffset, renderCount);
        renderOffset = nextOffset;
      }

      while (
        this.scheduledEvents.length > 0 &&
        this.scheduledEvents[0].time <= blockStartTime + renderOffset / sampleRate + IMMEDIATE_EVENT_EPSILON_SECONDS
      ) {
        this.scheduledEvents.shift().action();
      }
    }

    if (renderOffset < left.length) {
      this.synth.process(left, right, renderOffset, left.length - renderOffset);
    }
  }

  process(_inputs, outputs) {
    const primary = outputs[0];
    const left = primary?.[0];
    const right = primary?.[1];

    if (!left || !right) {
      return true;
    }

    if (!this.splitChannels || outputs.length < 17) {
      left.fill(0);
      right.fill(0);
      this.renderPendingEvents(currentTime, left, right);
      return true;
    }

    const separateChannels = [];
    for (let i = 0; i < 16; i += 1) {
      const out = outputs[i];
      const l = out?.[0];
      const r = out?.[1];
      if (!l || !r) {
        return true;
      }
      l.fill(0);
      r.fill(0);
      separateChannels.push([l, r]);
    }

    const fxOutput = outputs[16];
    const effectsLeft = fxOutput?.[0];
    const effectsRight = fxOutput?.[1];
    if (!effectsLeft || !effectsRight) {
      return true;
    }
    effectsLeft.fill(0);
    effectsRight.fill(0);

    const blockStartTime = currentTime;
    const blockDuration = left.length / sampleRate;
    const blockEndTime = blockStartTime + blockDuration;
    let renderOffset = 0;

    while (this.scheduledEvents.length > 0 && this.scheduledEvents[0].time <= blockEndTime) {
      const nextEventTime = Math.max(blockStartTime, this.scheduledEvents[0].time);
      const nextOffset = Math.min(
        left.length,
        Math.max(renderOffset, Math.round((nextEventTime - blockStartTime) * sampleRate))
      );
      const renderCount = nextOffset - renderOffset;

      if (renderCount > 0) {
        this.synth.processSplit(separateChannels, effectsLeft, effectsRight, renderOffset, renderCount);
        renderOffset = nextOffset;
      }

      while (
        this.scheduledEvents.length > 0 &&
        this.scheduledEvents[0].time <= blockStartTime + renderOffset / sampleRate + IMMEDIATE_EVENT_EPSILON_SECONDS
      ) {
        this.scheduledEvents.shift().action();
      }
    }

    if (renderOffset < left.length) {
      this.synth.processSplit(
        separateChannels,
        effectsLeft,
        effectsRight,
        renderOffset,
        left.length - renderOffset
      );
    }
    return true;
  }
}

registerProcessor(PROCESSOR_NAME, MelodexSoundfontProcessor);
