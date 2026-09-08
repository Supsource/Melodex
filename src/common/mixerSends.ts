export const DEFAULT_AUX_REVERB_ID = 'aux-reverb';
export const DEFAULT_AUX_DELAY_ID = 'aux-delay';

export interface AuxBus {
  id: string;
  name: string;
  kind: 'reverb' | 'delay';
  returnLevel: number;
}

export interface TrackSend {
  busId: string;
  level: number;
  preFader?: boolean;
}

export function defaultAuxBuses(): AuxBus[] {
  return [
    { id: DEFAULT_AUX_REVERB_ID, name: 'Reverb', kind: 'reverb', returnLevel: 0.42 },
    { id: DEFAULT_AUX_DELAY_ID, name: 'Delay', kind: 'delay', returnLevel: 0.35 }
  ];
}

export function clampSendLevel(level: number): number {
  if (!Number.isFinite(level)) {
    return 0;
  }
  return Math.max(0, Math.min(1, level));
}

export function normalizeTrackSends(sends: TrackSend[] | undefined, buses: AuxBus[]): TrackSend[] {
  const byId = new Map((sends ?? []).map((s) => [s.busId, s]));
  return buses.map((bus) => {
    const existing = byId.get(bus.id);
    return {
      busId: bus.id,
      level: clampSendLevel(existing?.level ?? 0),
      preFader: existing?.preFader ?? false
    };
  });
}

export function wetDryFromSend(level: number): { wet: number; dry: number } {
  const wet = clampSendLevel(level);
  return { wet, dry: 1 };
}
