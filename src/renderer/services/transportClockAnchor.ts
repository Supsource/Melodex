export type TransportClockAnchor = {
  transportSeconds: number;
  audioTime: number;
};

export function captureTransportClockAnchor(
  transportSeconds: number,
  audioTime: number,
): TransportClockAnchor {
  return { transportSeconds, audioTime };
}

export function transportSecondsFromAnchor(
  anchor: TransportClockAnchor,
  currentAudioTime: number,
): number {
  return anchor.transportSeconds + (currentAudioTime - anchor.audioTime);
}

export function barsFromTransportSeconds(
  seconds: number,
  bpm: number,
  beatsPerBar: number,
): number {
  const bpb = Math.max(1, beatsPerBar);
  return Math.max(0, seconds * Math.max(bpm, 1) / (bpb * 60));
}
