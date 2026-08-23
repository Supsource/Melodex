const DEFAULT_PPQ = 480;

export type StudioAutomationTarget = 'volume' | 'filterCutoff' | 'sendLevel';

export interface AutomationPoint {
  tick: number;
  value: number;
}

export interface AutomationLane {
  id: string;
  trackId: string;
  target: StudioAutomationTarget;
  /** Required when target is sendLevel. */
  sendBusId?: string;
  interpolation: 'linear' | 'step';
  points: AutomationPoint[];
}

export function sortAutomationPoints(points: AutomationPoint[]): AutomationPoint[] {
  return [...points].sort((a, b) => a.tick - b.tick || a.value - b.value);
}

export function clampUnit(value: number): number {
  if (!Number.isFinite(value)) {
    return 0;
  }
  return Math.max(0, Math.min(1, value));
}

export function interpolateAutomation(points: AutomationPoint[], tick: number, mode: 'linear' | 'step' = 'linear'): number {
  const sorted = sortAutomationPoints(points);
  if (sorted.length === 0) {
    return 1;
  }
  if (tick <= sorted[0]!.tick) {
    return clampUnit(sorted[0]!.value);
  }
  const last = sorted[sorted.length - 1]!;
  if (tick >= last.tick) {
    return clampUnit(last.value);
  }
  for (let i = 0; i < sorted.length - 1; i++) {
    const a = sorted[i]!;
    const b = sorted[i + 1]!;
    if (tick >= a.tick && tick <= b.tick) {
      if (mode === 'step' || b.tick === a.tick) {
        return clampUnit(a.value);
      }
      const t = (tick - a.tick) / (b.tick - a.tick);
      return clampUnit(a.value + (b.value - a.value) * t);
    }
  }
  return clampUnit(last.value);
}

export function sampleAutomationLane(
  lane: Pick<AutomationLane, 'points' | 'interpolation'>,
  startTick: number,
  endTick: number,
  stepTicks = DEFAULT_PPQ / 4
): AutomationPoint[] {
  const step = Math.max(1, Math.round(stepTicks));
  const out: AutomationPoint[] = [];
  for (let tick = startTick; tick <= endTick; tick += step) {
    out.push({ tick, value: interpolateAutomation(lane.points, tick, lane.interpolation) });
  }
  if (out.length === 0 || out[out.length - 1]!.tick !== endTick) {
    out.push({ tick: endTick, value: interpolateAutomation(lane.points, endTick, lane.interpolation) });
  }
  return out;
}

export function ticksToSeconds(tick: number, bpm: number, ppq = DEFAULT_PPQ): number {
  const beats = tick / ppq;
  return (beats * 60) / Math.max(1, bpm);
}

export function barsToTicks(bars: number, ppq = DEFAULT_PPQ, beatsPerBar = 4): number {
  return Math.round(bars * beatsPerBar * ppq);
}

export function volumeUnitToGain(unit: number): number {
  const u = clampUnit(unit);
  if (u <= 0) {
    return 0;
  }
  const db = -48 + u * 54;
  return Math.pow(10, db / 20);
}

export function filterUnitToHz(unit: number): number {
  const u = clampUnit(unit);
  const min = Math.log(80);
  const max = Math.log(12000);
  return Math.exp(min + u * (max - min));
}

export function upsertAutomationPoint(lane: AutomationLane, point: AutomationPoint, tickTolerance = 8): AutomationLane {
  const points = sortAutomationPoints(lane.points);
  const existing = points.findIndex((p) => Math.abs(p.tick - point.tick) <= tickTolerance);
  if (existing >= 0) {
    points[existing] = { tick: point.tick, value: clampUnit(point.value) };
  } else {
    points.push({ tick: point.tick, value: clampUnit(point.value) });
  }
  return { ...lane, points: sortAutomationPoints(points) };
}

export function removeAutomationPoint(lane: AutomationLane, tick: number, tickTolerance = 24): AutomationLane {
  return {
    ...lane,
    points: lane.points.filter((p) => Math.abs(p.tick - tick) > tickTolerance)
  };
}

export function defaultLane(
  trackId: string,
  target: StudioAutomationTarget,
  sendBusId?: string
): AutomationLane {
  return {
    id: `auto-${trackId}-${target}${sendBusId ? `-${sendBusId}` : ''}`,
    trackId,
    target,
    interpolation: 'linear',
    points: [
      { tick: 0, value: target === 'filterCutoff' ? 1 : 0.75 }
    ],
    ...(sendBusId ? { sendBusId } : {})
  };
}
