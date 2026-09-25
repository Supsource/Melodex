export type PlaybackStage = "idle" | "loading" | "loaded" | "started" | "paused" | "stopped" | "error";

export type PlaybackDiagnostics = {
  audioContext: AudioContextState | "missing";
  soundfont: PlaybackStage;
  worklet: PlaybackStage;
  synth: PlaybackStage;
  midiEvents: number;
  playback: PlaybackStage;
  detail?: string;
};

export const IDLE_DIAGNOSTICS: PlaybackDiagnostics = {
  audioContext: "missing",
  soundfont: "idle",
  worklet: "idle",
  synth: "idle",
  midiEvents: 0,
  playback: "idle",
};

export function formatDiagnostics(diagnostics: PlaybackDiagnostics): string {
  const parts = [
    `AudioContext: ${diagnostics.audioContext}`,
    `SoundFont: ${diagnostics.soundfont}`,
    `AudioWorklet: ${diagnostics.worklet}`,
    `Synth: ${diagnostics.synth}`,
    `MIDI events: ${diagnostics.midiEvents}`,
    `Playback: ${diagnostics.playback}`,
  ];
  if (diagnostics.detail) {
    parts.push(diagnostics.detail);
  }
  return parts.join(" · ");
}

export function isPlaybackDev(): boolean {
  return process.env.NODE_ENV !== "production";
}
