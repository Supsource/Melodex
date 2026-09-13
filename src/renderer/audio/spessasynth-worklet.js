import { SoundBankLoader, SpessaSynthProcessor } from 'spessasynth_core';
import {
  MIDI_CHANNEL_PAIRS,
  soundfontMixerParameterDescriptors
} from './workletOutputFill.js';
import { armMidiTimeline, sortMidiTimeline } from './soundfontMidiTimeline.js';

const PROCESSOR_NAME = 'melodex-soundfont-processor';
const IMMEDIATE_EVENT_EPSILON_SECONDS = 1 / 1024;

class MelodexSoundfontProcessor extends AudioWorkletProcessor {
  static get parameterDescriptors() {
    return soundfontMixerParameterDescriptors();
  }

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
    this.activeMidiKeys = new Set();
    /** @type {import('./soundfontMidiTimeline.js').SoundfontMidiTimelineEvent[]} */
    this.midiTimeline = [];

    /** @type {Float32Array[][]} */
    this.splitPairs = [];
    /** @type {Float32Array[][]} */
    this.splitOutPairs = [];
    this.mixGains = new Float32Array(MIDI_CHANNEL_PAIRS);
    this.mixPans = new Float32Array(MIDI_CHANNEL_PAIRS);
    this.mixDucks = new Float32Array(MIDI_CHANNEL_PAIRS);
    this.mixGains.fill(1);
    this.mixDucks.fill(1);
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
    while (this.splitOutPairs.length < MIDI_CHANNEL_PAIRS) {
      const index = this.splitOutPairs.length;
      this.splitOutPairs.push([this.splitPairs[index][0], this.splitPairs[index][1]]);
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

  dropPendingNoteEvents() {
    this.scheduledEvents = this.scheduledEvents.filter(
      (event) => event.kind !== 'noteOn' && event.kind !== 'noteOff'
    );
  }

  midiKey(channel, midi) {
    return `${channel}:${midi}`;
  }

  noteOn(channel, midi, velocity) {
    const key = this.midiKey(channel, midi);
    if (this.activeMidiKeys.has(key)) {
      this.synth.noteOff(channel, midi);
    }
    this.synth.noteOn(channel, midi, velocity);
    this.activeMidiKeys.add(key);
  }

  noteOff(channel, midi) {
    this.synth.noteOff(channel, midi);
    this.activeMidiKeys.delete(this.midiKey(channel, midi));
  }

  stopAll(force) {
    this.synth.stopAllChannels(Boolean(force));
    this.activeMidiKeys.clear();
  }

  scheduleEvent(time, action, kind = 'other') {
    const scheduledTime = typeof time === 'number' && Number.isFinite(time) ? time : currentTime;

    if (scheduledTime <= currentTime + IMMEDIATE_EVENT_EPSILON_SECONDS) {
      action();
      return;
    }

    const event = {
      action,
      order: this.eventOrder++,
      time: scheduledTime,
      kind
    };
    const events = this.scheduledEvents;
    let lo = 0;
    let hi = events.length;
    while (lo < hi) {
      const mid = (lo + hi) >> 1;
      const other = events[mid];
      if (other.time < event.time || (other.time === event.time && other.order < event.order)) {
        lo = mid + 1;
      } else {
        hi = mid;
      }
    }
    events.splice(lo, 0, event);
  }

  armLoadedTimeline(transportSeconds, audioTime) {
    this.dropPendingNoteEvents();
    this.stopAll(true);
    const { immediate, delayed } = armMidiTimeline(this.midiTimeline, transportSeconds, audioTime);
    for (let i = 0; i < immediate.length; i++) {
      const event = immediate[i];
      this.noteOn(event.ch, event.midi, event.vel ?? 100);
    }
    for (let i = 0; i < delayed.length; i++) {
      const event = delayed[i];
      if (event.on) {
        const velocity = event.vel ?? 100;
        const channel = event.ch;
        const midi = event.midi;
        this.scheduleEvent(
          event.time,
            () => {
              this.noteOn(channel, midi, velocity);
            },
          'noteOn'
        );
      } else {
        const channel = event.ch;
        const midi = event.midi;
        this.scheduleEvent(
          event.time,
            () => {
              this.noteOff(channel, midi);
            },
          'noteOff'
        );
      }
    }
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
            this.noteOn(message.channel, message.midiNote, message.velocity);
          }, 'noteOn');
          break;
        }
        case 'noteOff': {
          this.scheduleEvent(message.time, () => {
            this.noteOff(message.channel, message.midiNote);
          }, 'noteOff');
          break;
        }
        case 'loadSchedule': {
          const events = Array.isArray(message.events) ? message.events : [];
          this.midiTimeline = sortMidiTimeline(events);
          this.dropPendingNoteEvents();
          break;
        }
        case 'transportStart': {
          const transportSeconds = Number(message.transportSeconds);
          const audioTime = Number(message.audioTime);
          this.armLoadedTimeline(
            Number.isFinite(transportSeconds) ? transportSeconds : 0,
            Number.isFinite(audioTime) ? audioTime : currentTime
          );
          break;
        }
        case 'stopAll': {
          this.dropPendingNoteEvents();
          this.stopAll(message.force);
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
    const left = first?.[0];
    if (!left && !outputs.some((output) => output?.[0] || output?.[1])) {
      return true;
    }

    const frameLength = left?.length ?? outputs.find((output) => output?.[0] || output?.[1])?.[0]?.length ?? 0;
    if (frameLength <= 0) {
      return true;
    }
    this.ensureBuffers(frameLength);

    const splitOutPairs = [];
    for (let i = 0; i < MIDI_CHANNEL_PAIRS; i++) {
      const pair = this.splitPairs[i];
      const out = outputs[i];
      const subL = pair[0].subarray(0, frameLength);
      const subR = pair[1].subarray(0, frameLength);
      subL.fill(0);
      subR.fill(0);
      splitOutPairs.push([subL, subR]);
    }

    const fxL = this.fxScratchL.subarray(0, frameLength);
    const fxR = this.fxScratchR.subarray(0, frameLength);
    fxL.fill(0);
    fxR.fill(0);

    this.renderPendingEvents(currentTime, splitOutPairs, fxL, fxR);

    for (let i = 0; i < MIDI_CHANNEL_PAIRS; i++) {
      const out = outputs[i];
      const src = splitOutPairs[i];
      if (out?.[0]) {
        out[0].set(src[0].subarray(0, Math.min(frameLength, out[0].length)));
      }
      if (out?.[1]) {
        out[1].set(src[1].subarray(0, Math.min(frameLength, out[1].length)));
      }
    }

    return true;
  }
}

registerProcessor(PROCESSOR_NAME, MelodexSoundfontProcessor);
