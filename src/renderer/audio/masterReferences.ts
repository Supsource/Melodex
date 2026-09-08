/**
 * "Sounds like X" master chain presets applied on top of the multiband
 * mastering built in `masterBus.ts`. Each preset tweaks band gains, tilt
 * EQ, tape drive, and the final soft-clipper makeup so users can A/B
 * against a target sound identity without re-authoring their song.
 *
 * The default reference is derived from the project genre; users can
 * override from the mixer panel.
 */
import type { MasterBus } from './masterBus';
import { setTapeDrive } from './masterBus';

export type MasterReferenceId =
  | 'reference_flat'
  | 'reference_modern_pop'
  | 'reference_lofi_tape'
  | 'reference_cinematic_wide';

export interface MasterReferencePreset {
  id: MasterReferenceId;
  label: string;
  description: string;
  bandLowDb: number;
  bandMidDb: number;
  bandHighDb: number;
  tiltLowDb: number;
  tiltHighDb: number;
  tapeDrive: number; // 0..1
  makeupDb: number;
  finalCeilingDb: number;
}

const dbToGain = (db: number) => 10 ** (db / 20);

export const MASTER_REFERENCE_PRESETS: Record<MasterReferenceId, MasterReferencePreset> = {
  reference_flat: {
    id: 'reference_flat',
    label: 'Flat',
    description: 'Baseline master chain — no color pass.',
    bandLowDb: 0,
    bandMidDb: 0,
    bandHighDb: 0,
    tiltLowDb: 0,
    tiltHighDb: 0,
    tapeDrive: 0.12,
    makeupDb: -1.5,
    finalCeilingDb: -3
  },
  reference_modern_pop: {
    id: 'reference_modern_pop',
    label: 'Modern Pop',
    description: 'Tight low end, +2 dB presence ~3 kHz, aggressive limiter.',
    bandLowDb: 0.5,
    bandMidDb: -0.4,
    bandHighDb: 1.2,
    tiltLowDb: 0.4,
    tiltHighDb: 0.8,
    tapeDrive: 0.14,
    makeupDb: -0.5,
    finalCeilingDb: -2
  },
  reference_lofi_tape: {
    id: 'reference_lofi_tape',
    label: 'Lofi Tape',
    description: 'Heavy tape saturation, high-shelf −3 dB above 10 kHz.',
    bandLowDb: 0.3,
    bandMidDb: 0,
    bandHighDb: -2,
    tiltLowDb: 0.2,
    tiltHighDb: -2.5,
    tapeDrive: 0.22,
    makeupDb: -2,
    finalCeilingDb: -4
  },
  reference_cinematic_wide: {
    id: 'reference_cinematic_wide',
    label: 'Cinematic Wide',
    description: 'Slight sub cut, gentle limiter, long release for dynamics.',
    bandLowDb: -0.5,
    bandMidDb: 0.4,
    bandHighDb: 0.6,
    tiltLowDb: -0.4,
    tiltHighDb: 0.3,
    tapeDrive: 0.12,
    makeupDb: -1,
    finalCeilingDb: -3
  }
};

/**
 * Default reference to select for a given genre. Users can always override.
 */
export function defaultReferenceForStyle(style?: string | null): MasterReferenceId {
  if (!style) return 'reference_flat';
  if (style === 'lofi') return 'reference_lofi_tape';
  if (style === 'cinematic' || style === 'ambient') return 'reference_cinematic_wide';
  if (style === 'pop' || style === 'edm' || style === 'trap' || style === 'hiphop') {
    return 'reference_modern_pop';
  }
  return 'reference_flat';
}

interface Baseline {
  __refBaseline?: {
    lowGain: number;
    midGain: number;
    highGain: number;
    tiltLowGain: number;
    tiltHighGain: number;
    makeupGain: number;
    finalGain: number;
  };
}

export function applyMasterReference(bus: MasterBus, id: MasterReferenceId): void {
  const preset = MASTER_REFERENCE_PRESETS[id];
  if (!preset || !bus._bands || !bus._tilt || !bus._tape) return;
  const bag = bus as unknown as MasterBus & Baseline;
  if (!bag.__refBaseline) {
    bag.__refBaseline = {
      lowGain: bus._bands.low.gain.value,
      midGain: bus._bands.mid.gain.value,
      highGain: bus._bands.high.gain.value,
      tiltLowGain: bus._tilt.low.gain.value,
      tiltHighGain: bus._tilt.high.gain.value,
      makeupGain: bus.makeupGain.gain.value,
      finalGain: bus.finalGain.gain.value
    };
  }
  const base = bag.__refBaseline;
  bus._bands.low.gain.value = base.lowGain * dbToGain(preset.bandLowDb);
  bus._bands.mid.gain.value = base.midGain * dbToGain(preset.bandMidDb);
  bus._bands.high.gain.value = base.highGain * dbToGain(preset.bandHighDb);
  bus._tilt.low.gain.value = base.tiltLowGain + preset.tiltLowDb;
  bus._tilt.high.gain.value = base.tiltHighGain + preset.tiltHighDb;
  bus.makeupGain.gain.value = Math.max(0.25, base.makeupGain * dbToGain(preset.makeupDb));
  bus.finalGain.gain.value = Math.max(0.25, base.finalGain * dbToGain(preset.finalCeilingDb));
  setTapeDrive(bus, preset.tapeDrive);
}

export const MASTER_REFERENCE_LIST: MasterReferencePreset[] = Object.values(MASTER_REFERENCE_PRESETS);
