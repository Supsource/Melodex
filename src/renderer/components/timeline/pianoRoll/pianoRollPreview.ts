import { peekNativeAudioContext, resumeNativeAudioContext } from '../../../../audio/engine/audioContext';
import { audioEngine } from '@/services/audioEngine';

let lastPreview: { trackId: string; pitch: number } | null = null;
let offTimer: ReturnType<typeof setTimeout> | null = null;

function firePreview(trackId: string, midi: number, vel: number, durationSec: number): void {
  if (lastPreview) {
    audioEngine.liveNoteOff(lastPreview.trackId, lastPreview.pitch);
    lastPreview = null;
  }
  if (offTimer !== null) {
    clearTimeout(offTimer);
    offTimer = null;
  }
  audioEngine.previewTrackNote(trackId, midi, vel);
  lastPreview = { trackId, pitch: midi };
  offTimer = setTimeout(() => {
    audioEngine.liveNoteOff(trackId, midi);
    if (lastPreview?.trackId === trackId && lastPreview.pitch === midi) {
      lastPreview = null;
    }
    offTimer = null;
  }, Math.max(60, durationSec * 1000));
}

/**
 * Preview a MIDI pitch on the loaded track voice (SoundFont / same AudioContext as playback).
 * Does not create an AudioContext or a Tone oscillator.
 */
export function previewTrackPitch(
  trackId: string | undefined,
  pitch: number,
  velocity: number = 92,
  durationSec: number = 0.28
): void {
  if (!trackId || !Number.isFinite(pitch)) {
    return;
  }
  const midi = Math.max(0, Math.min(127, Math.round(pitch)));
  const vel = Math.max(1, Math.min(127, Math.round(velocity)));
  const ctx = peekNativeAudioContext();
  if (ctx?.state === 'running') {
    firePreview(trackId, midi, vel, durationSec);
    return;
  }
  void (async () => {
    try {
      await resumeNativeAudioContext();
    } catch {
      return;
    }
    firePreview(trackId, midi, vel, durationSec);
  })();
}
