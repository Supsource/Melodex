import { WorkletSynthesizer } from "spessasynth_lib";

import type { MusicProject } from "../../../src/common/types";
import { getClipStartBar } from "../../../src/common/project";
import { getTrackClips } from "../../../src/common/tracks";

import {
  IDLE_DIAGNOSTICS,
  formatDiagnostics,
  isPlaybackDev,
  type PlaybackDiagnostics,
} from "./diagnostics";
import { barsToSeconds, clipDurationSeconds, collectClipNoteEvents, collectProjectNoteEvents, projectDurationSeconds, type ProjectNoteEvent } from "./schedule";

export type PlayerState = "idle" | "loading" | "ready" | "playing" | "paused" | "error";

export type PlaygroundPlayerStatus = {
  state: PlayerState;
  engine: "soundfont" | null;
  error?: string;
  message?: string;
  positionSeconds: number;
  durationSeconds: number;
  scope: "song" | "clip";
  clipId: string | null;
  bankBytesLoaded?: number;
  bankBytesTotal?: number;
  diagnostics: PlaybackDiagnostics;
};

type SoundfontHandle = {
  noteOn: (channel: number, pitch: number, velocity: number) => void;
  noteOff: (channel: number, pitch: number) => void;
  programChange: (channel: number, program: number) => void;
  setDrums: (channel: number, isDrum: boolean) => void;
  stopAll: () => void;
  dispose: () => void;
};

const DRUM_CHANNEL = 9;
const WORKLET_URL = "/worklets/spessasynth_processor.js";
const SOUNDFONT_TIMEOUT_MS = 60_000;
const WORKLET_TIMEOUT_MS = 12_000;

function soundfontUrl(): string {
  const configured = process.env.NEXT_PUBLIC_SOUNDFONT_URL?.trim();
  return configured && configured.length > 0 ? configured : "/api/soundfont";
}

function createNativeAudioContext(): AudioContext {
  const Ctor =
    window.AudioContext ??
    (window as unknown as { webkitAudioContext?: typeof AudioContext }).webkitAudioContext;
  if (!Ctor) {
    throw new Error("Web Audio API is not available in this browser.");
  }
  return new Ctor();
}

function publicError(diagnostics: PlaybackDiagnostics, fallback: string): string {
  if (isPlaybackDev()) {
    return formatDiagnostics(diagnostics);
  }
  return fallback;
}

function emptyStatus(patch: Partial<PlaygroundPlayerStatus> = {}): PlaygroundPlayerStatus {
  return {
    state: "idle",
    engine: null,
    positionSeconds: 0,
    durationSeconds: 0,
    scope: "song",
    clipId: null,
    bankBytesLoaded: 0,
    bankBytesTotal: 0,
    diagnostics: { ...IDLE_DIAGNOSTICS },
    ...patch,
  };
}

function concatBytes(chunks: Uint8Array[]): ArrayBuffer {
  const total = chunks.reduce((sum, chunk) => sum + chunk.byteLength, 0);
  const out = new Uint8Array(total);
  let offset = 0;
  for (const chunk of chunks) {
    out.set(chunk, offset);
    offset += chunk.byteLength;
  }
  return out.buffer;
}

async function fetchWithTimeout(url: string, timeoutMs: number, signal?: AbortSignal): Promise<Response> {
  const controller = new AbortController();
  const timer = setTimeout(() => controller.abort(), timeoutMs);
  const onAbort = () => controller.abort();
  signal?.addEventListener("abort", onAbort);
  try {
    return await fetch(url, { signal: controller.signal });
  } finally {
    clearTimeout(timer);
    signal?.removeEventListener("abort", onAbort);
  }
}

export class PlaygroundPlayer {
  private events: ProjectNoteEvent[] = [];
  private songEvents: ProjectNoteEvent[] = [];
  private songDuration = 0;
  private playScope: "song" | "clip" = "song";
  private activeClipId: string | null = null;
  private clipStartSeconds = 0;
  private timers: number[] = [];
  private soundfont: SoundfontHandle | null = null;
  private bankLoaded = false;
  private bankBuffer: ArrayBuffer | null = null;
  private prefetchPromise: Promise<ArrayBuffer> | null = null;
  private prefetchAbort: AbortController | null = null;
  private previewOsc: OscillatorNode | null = null;
  private previewGain: GainNode | null = null;
  private previewMidi: { pitch: number; channel: number } | null = null;
  private context: AudioContext | null = null;
  private output: GainNode | null = null;
  private workletLoaded = false;
  private startedAt = 0;
  private offsetSeconds = 0;
  private durationSeconds = 0;
  private playGeneration = 0;
  private loadAbort: AbortController | null = null;
  private status: PlaygroundPlayerStatus = emptyStatus();
  private listeners = new Set<(status: PlaygroundPlayerStatus) => void>();
  private positionListeners = new Set<(seconds: number) => void>();
  private raf = 0;

  onStatus(listener: (status: PlaygroundPlayerStatus) => void): () => void {
    this.listeners.add(listener);
    listener(this.status);
    return () => this.listeners.delete(listener);
  }

  onPosition(listener: (seconds: number) => void): () => void {
    this.positionListeners.add(listener);
    listener(this.getPosition());
    return () => this.positionListeners.delete(listener);
  }

  getSnapshot(): PlaygroundPlayerStatus {
    return { ...this.status, positionSeconds: this.getPosition() };
  }

  getPosition(): number {
    if (this.status.state === "playing" && this.context) {
      const elapsed = this.context.currentTime - this.startedAt;
      if (!Number.isFinite(elapsed) || elapsed < 0) {
        return Math.min(this.durationSeconds, this.offsetSeconds);
      }
      return Math.min(this.durationSeconds, this.offsetSeconds + elapsed);
    }
    return this.offsetSeconds;
  }

  getDuration(): number {
    return this.durationSeconds;
  }

  getArrangementPosition(): number {
    if (this.playScope === "clip") {
      return this.clipStartSeconds + this.getPosition();
    }
    return this.getPosition();
  }

  getEventCount(): number {
    return this.events.length;
  }

  hasPrefetchedBank(): boolean {
    return Boolean(this.bankBuffer) || this.bankLoaded;
  }

  async prefetchBank(): Promise<void> {
    if (this.bankBuffer || this.bankLoaded) {
      return;
    }
    try {
      const bank = await this.ensureBank();
      if (this.status.state !== "playing" && this.status.state !== "loading") {
        this.setStatus({
          message: undefined,
          bankBytesLoaded: bank.byteLength,
          bankBytesTotal: bank.byteLength,
          diagnostics: { ...this.status.diagnostics, soundfont: "loaded" },
        });
      }
    } catch {
      if (this.status.state !== "playing" && this.status.state !== "loading") {
        this.setStatus({
          message: undefined,
          diagnostics: { ...this.status.diagnostics, soundfont: "idle" },
        });
      }
    }
  }

  loadProject(project: MusicProject): void {
    this.haltPlayback({ keepOffset: false });
    this.songEvents = collectProjectNoteEvents(project);
    this.songDuration = projectDurationSeconds(project);
    this.events = this.songEvents;
    this.durationSeconds = this.songDuration;
    this.playScope = "song";
    this.activeClipId = null;
    this.clipStartSeconds = 0;
    this.offsetSeconds = 0;
    if (this.events.length === 0) {
      this.setStatus({
        state: "error",
        engine: null,
        error: "This project has no playable notes.",
        message: undefined,
        durationSeconds: this.durationSeconds,
        diagnostics: {
          ...IDLE_DIAGNOSTICS,
          midiEvents: 0,
          playback: "error",
          detail: "No MIDI events after scheduling.",
        },
      });
      return;
    }
    this.setStatus({
      state: "ready",
      engine: this.soundfont ? "soundfont" : null,
      error: undefined,
      message: undefined,
      durationSeconds: this.durationSeconds,
      diagnostics: {
        ...this.status.diagnostics,
        midiEvents: this.events.length,
        playback: "stopped",
        detail: undefined,
      },
    });
  }

  loadClip(project: MusicProject, trackId: string, clipId: string): void {
    const track = project.tracks.find((item) => item.id === trackId);
    const clip = track ? getTrackClips(track).find((item) => item.id === clipId) : undefined;
    const events = collectClipNoteEvents(project, trackId, clipId);
    const samePaused =
      this.playScope === "clip" && this.activeClipId === clipId && this.status.state === "paused";
    if (!samePaused) {
      this.haltPlayback({ keepOffset: false });
      this.offsetSeconds = 0;
    }
    this.events = events;
    this.durationSeconds = clip ? clipDurationSeconds(clip, project.bpm) : 0;
    this.playScope = "clip";
    this.activeClipId = clipId;
    this.clipStartSeconds = clip ? barsToSeconds(Math.max(0, getClipStartBar(clip) - 1), project.bpm) : 0;
    if (this.events.length === 0) {
      this.setStatus({
        state: "error",
        engine: null,
        error: "This clip has no playable notes.",
        message: undefined,
        durationSeconds: this.durationSeconds,
        diagnostics: {
          ...IDLE_DIAGNOSTICS,
          midiEvents: 0,
          playback: "error",
          detail: "No MIDI events in the selected clip.",
        },
      });
      return;
    }
    this.setStatus({
      state: samePaused ? "paused" : "ready",
      engine: this.soundfont ? "soundfont" : null,
      error: undefined,
      message: undefined,
      durationSeconds: this.durationSeconds,
      diagnostics: {
        ...this.status.diagnostics,
        midiEvents: this.events.length,
        playback: samePaused ? "paused" : "stopped",
        detail: undefined,
      },
    });
  }

  async play(): Promise<void> {
    if (this.playScope === "clip") {
      this.restoreSong();
    }
    if (this.events.length === 0) {
      this.setStatus({
        state: "error",
        error: "Nothing to play yet.",
        diagnostics: { ...IDLE_DIAGNOSTICS, playback: "error", detail: "Play called with 0 MIDI events." },
      });
      return;
    }

    const resumeFrom = this.status.state === "paused" ? this.offsetSeconds : 0;
    if (this.status.state !== "paused") {
      this.offsetSeconds = 0;
    }
    await this.startEngine(resumeFrom);
  }

  async playClip(project: MusicProject, trackId: string, clipId: string): Promise<void> {
    const resume =
      this.playScope === "clip" && this.activeClipId === clipId && this.status.state === "paused";
    if (!resume) {
      this.loadClip(project, trackId, clipId);
    }
    if (this.events.length === 0 || this.playScope !== "clip") {
      return;
    }
    await this.startEngine(resume ? this.offsetSeconds : 0);
  }

  private restoreSong(): void {
    this.haltPlayback({ keepOffset: false });
    this.events = this.songEvents;
    this.durationSeconds = this.songDuration;
    this.playScope = "song";
    this.activeClipId = null;
    this.clipStartSeconds = 0;
    this.offsetSeconds = 0;
  }

  private async startEngine(resumeFrom: number): Promise<void> {
    this.clearTimers();
    this.stopPlayhead();
    this.soundfont?.stopAll();
    const generation = ++this.playGeneration;
    this.loadAbort?.abort();
    this.loadAbort = new AbortController();

    const diagnostics: PlaybackDiagnostics = {
      audioContext: this.context?.state ?? "missing",
      soundfont: this.bankLoaded ? "loaded" : "idle",
      worklet: this.workletLoaded ? "loaded" : "idle",
      synth: this.soundfont ? "started" : "idle",
      midiEvents: this.events.length,
      playback: "idle",
    };

    try {
      // Must run in the Play click turn: construct + silent start + resume, then await.
      this.primeAudioFromUserGesture();
      if (!this.context) {
        throw new Error("AudioContext was not created.");
      }
      diagnostics.audioContext = this.context.state;
      if (this.context.state === "suspended") {
        await this.context.resume();
      }
      diagnostics.audioContext = this.context.state;
      if (this.context.state !== "running") {
        diagnostics.playback = "error";
        diagnostics.detail = `AudioContext stayed ${this.context.state} after resume(). Browser autoplay blocked the Play gesture.`;
        this.setStatus({
          state: "error",
          error: publicError(diagnostics, "Click Play again to start audio."),
          diagnostics,
        });
        return;
      }

      if (!this.bankLoaded) {
        this.setStatus({
          state: "loading",
          message: this.bankBuffer ? "Preparing instruments…" : "Loading instruments…",
          error: undefined,
          diagnostics: { ...diagnostics, soundfont: this.bankBuffer ? "loaded" : "loading" },
        });
        diagnostics.soundfont = this.bankBuffer ? "loaded" : "loading";
        let bank: ArrayBuffer;
        try {
          bank = await this.ensureBank();
        } catch (error) {
          diagnostics.soundfont = "error";
          diagnostics.detail = error instanceof Error ? error.message : `SoundFont failed from ${soundfontUrl()}`;
          this.fail(diagnostics, "Couldn't load the SoundFont.");
          return;
        }
        if (generation !== this.playGeneration) return;
        if (!(await this.ensureRunning(diagnostics, "after SoundFont fetch"))) return;

        diagnostics.soundfont = "loaded";
        this.setStatus({
          state: "loading",
          message: "Loading AudioWorklet…",
          diagnostics: { ...diagnostics, soundfont: "loaded" },
        });

        await this.ensureWorklet(diagnostics);
        if (generation !== this.playGeneration) return;
        if (!(await this.ensureRunning(diagnostics, "after AudioWorklet addModule"))) return;

        this.setStatus({
          state: "loading",
          message: "Preparing instruments…",
          diagnostics: { ...diagnostics, worklet: "loaded", synth: "loading" },
        });

        this.soundfont = await this.createSynth(this.context, bank);
        this.bankLoaded = true;
        diagnostics.synth = "started";
      } else if (!this.soundfont) {
        diagnostics.detail = "SoundFont was marked loaded but the synth was missing; reload required.";
        this.bankLoaded = false;
        this.fail(diagnostics, "Couldn't initialize the instrument engine.");
        return;
      }

      if (generation !== this.playGeneration) return;
      if (!this.context || !this.soundfont) {
        throw new Error("Synth was not initialized before scheduling MIDI.");
      }

      this.applyPrograms();
      this.scheduleFrom(resumeFrom, generation);
      if (!this.context) {
        throw new Error("AudioContext disappeared during scheduling.");
      }
      this.startedAt = this.context.currentTime;
      this.offsetSeconds = resumeFrom;
      diagnostics.playback = "started";
      diagnostics.audioContext = this.context.state;
      diagnostics.soundfont = "loaded";
      diagnostics.worklet = "loaded";
      diagnostics.synth = "started";
      diagnostics.midiEvents = this.events.length;
      diagnostics.detail = undefined;
      this.setStatus({
        state: "playing",
        engine: "soundfont",
        error: undefined,
        message: undefined,
        diagnostics,
      });
      this.startPlayhead();
    } catch (error) {
      if (generation !== this.playGeneration) return;
      if (error instanceof DOMException && error.name === "AbortError") return;
      diagnostics.playback = "error";
      diagnostics.audioContext = this.context?.state ?? diagnostics.audioContext;
      diagnostics.detail = error instanceof Error ? error.message : "Unknown playback error";
      if (isPlaybackDev()) {
        console.error("[playground-playback]", diagnostics, error);
      }
      this.fail(diagnostics, "Playback failed. Click Play to try again.");
    }
  }

  pause(): void {
    if (this.status.state !== "playing") {
      return;
    }
    this.offsetSeconds = this.getPosition();
    this.haltPlayback({ keepOffset: true });
    this.setStatus({
      state: "paused",
      diagnostics: {
        ...this.status.diagnostics,
        playback: "paused",
        audioContext: this.context?.state ?? "missing",
        detail: undefined,
      },
    });
  }

  stop(): void {
    const hadClip = this.playScope === "clip";
    this.haltPlayback({ keepOffset: false });
    this.offsetSeconds = 0;
    if (hadClip) {
      this.events = this.songEvents;
      this.durationSeconds = this.songDuration;
      this.playScope = "song";
      this.activeClipId = null;
      this.clipStartSeconds = 0;
    }
    this.emitPosition();
    if (this.status.state === "error" && this.events.length === 0) {
      return;
    }
    this.setStatus({
      state: this.events.length > 0 ? "ready" : "idle",
      engine: this.soundfont ? "soundfont" : null,
      error: this.events.length > 0 ? undefined : this.status.error,
      diagnostics: {
        ...this.status.diagnostics,
        playback: "stopped",
        midiEvents: this.events.length,
        audioContext: this.context?.state ?? "missing",
        detail: undefined,
      },
    });
  }

  seek(position: number): void {
    const next = Math.max(0, Math.min(this.durationSeconds, position));
    const wasPlaying = this.status.state === "playing";
    this.haltPlayback({ keepOffset: true });
    this.offsetSeconds = next;
    this.emitPosition();
    if (wasPlaying) {
      void this.play();
    }
  }

  previewPitch(pitch: number, channel = 0): void {
    this.stopPreview();
    const midi = Math.max(0, Math.min(127, Math.round(pitch)));
    if (this.soundfont) {
      this.soundfont.noteOn(channel, midi, 96);
      this.previewMidi = { pitch: midi, channel };
      return;
    }
    try {
      this.primeAudioFromUserGesture();
    } catch {
      return;
    }
    const ctx = this.context;
    if (!ctx) return;
    void ctx.resume();
    const osc = ctx.createOscillator();
    const gain = ctx.createGain();
    osc.frequency.value = 440 * 2 ** ((midi - 69) / 12);
    gain.gain.value = 0.07;
    osc.connect(gain);
    gain.connect(this.output ?? ctx.destination);
    osc.start();
    this.previewOsc = osc;
    this.previewGain = gain;
  }

  stopPreview(): void {
    if (this.previewMidi && this.soundfont) {
      this.soundfont.noteOff(this.previewMidi.channel, this.previewMidi.pitch);
    }
    this.previewMidi = null;
    try {
      this.previewOsc?.stop();
    } catch {
      // already stopped
    }
    this.previewOsc?.disconnect();
    this.previewGain?.disconnect();
    this.previewOsc = null;
    this.previewGain = null;
  }

  dispose(): void {
    this.stop();
    this.stopPreview();
    this.prefetchAbort?.abort();
    this.prefetchPromise = null;
    this.bankBuffer = null;
    this.soundfont?.dispose();
    this.soundfont = null;
    this.bankLoaded = false;
    this.output?.disconnect();
    this.output = null;
    void this.context?.close();
    this.context = null;
    this.workletLoaded = false;
    this.events = [];
    this.setStatus(emptyStatus());
  }

  private async ensureBank(): Promise<ArrayBuffer> {
    if (this.bankBuffer) {
      return this.bankBuffer;
    }
    if (!this.prefetchPromise) {
      this.prefetchAbort ??= new AbortController();
      this.prefetchPromise = this.downloadBank(this.prefetchAbort.signal)
        .then((bank) => {
          this.bankBuffer = bank;
          return bank;
        })
        .finally(() => {
          this.prefetchPromise = null;
        });
    }
    return this.prefetchPromise;
  }

  private async downloadBank(signal?: AbortSignal): Promise<ArrayBuffer> {
    const url = soundfontUrl();
    const response = await fetchWithTimeout(url, SOUNDFONT_TIMEOUT_MS, signal);
    if (!response.ok) {
      throw new Error(`SoundFont HTTP ${response.status} from ${url}`);
    }
    const total = Number(response.headers.get("content-length")) || 0;
    this.reportBankProgress(0, total);
    if (!response.body) {
      const bank = await response.arrayBuffer();
      this.reportBankProgress(bank.byteLength, bank.byteLength);
      return bank;
    }
    const reader = response.body.getReader();
    const chunks: Uint8Array[] = [];
    let loaded = 0;
    for (;;) {
      const { done, value } = await reader.read();
      if (done) break;
      if (value) {
        chunks.push(value);
        loaded += value.byteLength;
        this.reportBankProgress(loaded, total || loaded);
      }
    }
    const bank = concatBytes(chunks);
    this.reportBankProgress(bank.byteLength, bank.byteLength);
    return bank;
  }

  private reportBankProgress(loaded: number, total: number) {
    if (this.status.state === "playing" || this.status.state === "paused") {
      return;
    }
    const pct = total > 0 ? Math.round((loaded / total) * 100) : 0;
    this.setStatus({
      message: total > 0 ? `Loading instruments ${pct}%…` : "Loading instruments…",
      bankBytesLoaded: loaded,
      bankBytesTotal: total,
      diagnostics: {
        ...this.status.diagnostics,
        soundfont: total > 0 && loaded >= total ? "loaded" : "loading",
      },
    });
  }

  private fail(diagnostics: PlaybackDiagnostics, fallback: string) {
    this.setStatus({
      state: "error",
      error: publicError(diagnostics, fallback),
      diagnostics,
    });
  }

  private primeAudioFromUserGesture(): void {
    if (!this.context || this.context.state === "closed") {
      this.context = createNativeAudioContext();
      this.workletLoaded = false;
      this.soundfont = null;
      this.bankLoaded = false;
      this.output = null;
    }
    try {
      const buffer = this.context.createBuffer(1, 1, this.context.sampleRate);
      const source = this.context.createBufferSource();
      source.buffer = buffer;
      const gain = this.context.createGain();
      gain.gain.value = 0;
      source.connect(gain);
      gain.connect(this.context.destination);
      source.start(0);
    } catch {
      // resume() below is the real unlock; the silent buffer is a Safari/Chrome assist.
    }
    void this.context.resume();
  }

  private async ensureRunning(diagnostics: PlaybackDiagnostics, phase: string): Promise<boolean> {
    if (!this.context) return false;
    if (this.context.state === "suspended") {
      await this.context.resume();
    }
    diagnostics.audioContext = this.context.state;
    if (this.context.state !== "running") {
      diagnostics.playback = "error";
      diagnostics.detail = `AudioContext ${this.context.state} ${phase}. Browser autoplay restrictions likely blocked resume().`;
      this.fail(diagnostics, "Click Play again to start audio.");
      return false;
    }
    return true;
  }

  private async ensureWorklet(diagnostics: PlaybackDiagnostics): Promise<void> {
    if (this.workletLoaded) {
      diagnostics.worklet = "loaded";
      return;
    }
    if (!this.context?.audioWorklet) {
      diagnostics.worklet = "error";
      throw new Error("AudioWorklet is not supported.");
    }
    diagnostics.worklet = "loading";
    const workletResponse = await fetchWithTimeout(WORKLET_URL, WORKLET_TIMEOUT_MS, this.loadAbort?.signal);
    if (!workletResponse.ok) {
      diagnostics.worklet = "error";
      throw new Error(`Worklet HTTP ${workletResponse.status} from ${WORKLET_URL}`);
    }
    await this.context.audioWorklet.addModule(WORKLET_URL);
    this.workletLoaded = true;
    diagnostics.worklet = "loaded";
  }

  private async createSynth(context: AudioContext, bank: ArrayBuffer): Promise<SoundfontHandle> {
    // Default oneOutput is false: 17 stereo outputs. WorkletSynthesizer.connect()
    // always wires outputs 0–16; oneOutput:true has a single output and connect() throws.
    const synth = new WorkletSynthesizer(context);
    if (!this.output) {
      this.output = context.createGain();
      this.output.gain.value = 0.7;
      this.output.connect(context.destination);
    }
    try {
      synth.connect(this.output);
      await synth.soundBankManager.addSoundBank(bank, "gm");
      await this.withTimeout(Promise.resolve(synth.isReady), 20_000, "Synth isReady");
      synth.midiChannels[DRUM_CHANNEL]?.setDrums(true);
      synth.programChange(DRUM_CHANNEL, 0);
      return {
        noteOn: (channel, pitch, velocity) => synth.noteOn(channel, pitch, velocity),
        noteOff: (channel, pitch) => synth.noteOff(channel, pitch),
        programChange: (channel, program) => synth.programChange(channel, program),
        setDrums: (channel, isDrum) => synth.midiChannels[channel]?.setDrums(isDrum),
        stopAll: () => synth.stopAll(true),
        dispose: () => {
          try {
            synth.disconnect(this.output ?? context.destination);
          } catch {
            // already disconnected
          }
          synth.destroy();
        },
      };
    } catch (error) {
      try {
        synth.destroy();
      } catch {
        // constructor succeeded but init failed
      }
      throw error;
    }
  }

  private async withTimeout<T>(promise: Promise<T>, ms: number, label: string): Promise<T> {
    let timer = 0;
    try {
      return await Promise.race([
        promise,
        new Promise<T>((_, reject) => {
          timer = window.setTimeout(() => reject(new Error(`${label} timed out after ${ms}ms`)), ms);
        }),
      ]);
    } finally {
      window.clearTimeout(timer);
    }
  }

  private applyPrograms() {
    const seen = new Set<number>();
    for (const event of this.events) {
      if (seen.has(event.channel)) continue;
      seen.add(event.channel);
      if (event.isDrum) {
        this.soundfont?.setDrums(event.channel, true);
        this.soundfont?.programChange(event.channel, 0);
      } else {
        this.soundfont?.setDrums(event.channel, false);
        this.soundfont?.programChange(event.channel, event.program);
      }
    }
  }

  private scheduleFrom(offsetSeconds: number, generation: number) {
    this.clearTimers();
    if (!this.context || !this.soundfont) {
      throw new Error("Cannot schedule MIDI without an AudioContext and synth.");
    }
    this.offsetSeconds = offsetSeconds;
    this.startedAt = this.context.currentTime;

    for (const event of this.events) {
      const onDelay = (event.time - offsetSeconds) * 1000;
      const offDelay = (event.time + event.duration - offsetSeconds) * 1000;
      if (offDelay <= 16) continue;
      if (onDelay <= 0) {
        this.soundfont.noteOn(event.channel, event.pitch, event.velocity);
      } else {
        this.timers.push(
          window.setTimeout(() => {
            if (generation !== this.playGeneration) return;
            this.soundfont?.noteOn(event.channel, event.pitch, event.velocity);
          }, onDelay)
        );
      }
      this.timers.push(
        window.setTimeout(() => {
          if (generation !== this.playGeneration) return;
          this.soundfont?.noteOff(event.channel, event.pitch);
        }, offDelay)
      );
    }
  }

  private haltPlayback(options: { keepOffset: boolean }) {
    this.playGeneration += 1;
    this.loadAbort?.abort();
    if (!options.keepOffset) {
      this.offsetSeconds = 0;
    }
    this.clearTimers();
    this.stopPlayhead();
    this.soundfont?.stopAll();
  }

  private clearTimers() {
    if (typeof window !== "undefined") {
      for (const id of this.timers) {
        window.clearTimeout(id);
      }
    }
    this.timers = [];
  }

  private startPlayhead() {
    this.stopPlayhead();
    if (typeof window === "undefined") return;
    const generation = this.playGeneration;
    const tick = () => {
      if (generation !== this.playGeneration) return;
      this.emitPosition();
      if (this.status.state !== "playing") return;
      if (this.getPosition() >= this.durationSeconds) {
        this.stop();
        return;
      }
      this.raf = window.requestAnimationFrame(tick);
    };
    this.raf = window.requestAnimationFrame(tick);
  }

  private stopPlayhead() {
    if (typeof window !== "undefined" && this.raf) {
      window.cancelAnimationFrame(this.raf);
    }
    this.raf = 0;
  }

  private emitPosition() {
    const seconds = this.getPosition();
    for (const listener of this.positionListeners) {
      listener(seconds);
    }
  }

  private setStatus(patch: Partial<PlaygroundPlayerStatus>) {
    this.status = {
      ...this.status,
      ...patch,
      scope: this.playScope,
      clipId: this.activeClipId,
      positionSeconds: this.getPosition(),
      durationSeconds: this.durationSeconds,
      diagnostics: patch.diagnostics ?? this.status.diagnostics,
    };
    for (const listener of this.listeners) {
      listener(this.getSnapshot());
    }
  }
}

export const playgroundPlayer = new PlaygroundPlayer();
