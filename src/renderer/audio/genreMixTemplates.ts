/**
 * Per-genre mixing overlays applied on top of the per-instrument production
 * presets. A trap track and a jazz track using the same palette instruments
 * should still land in distinct sonic worlds because of send levels, EQ
 * shading on roles, and master bus band balance.
 *
 * Application points:
 *  - `audioGraph.createTrackVoice` mixes `trackAdjustments[role]` into the
 *    voice's send levels and pan.
 *  - `audioEngine` init applies `masterAdjustments` to `MasterBus` band gains
 *    and tilt EQ via `applyGenreProfile`.
 */
import type { MusicStyle, TrackType } from '../../common/types';
import type { MasterBus } from './masterBus';

export interface GenreTrackAdjustment {
  /** Add to reverb send (positive/negative delta). */
  reverbSendDelta?: number;
  /** Add to delay send. */
  delaySendDelta?: number;
  /** Absolute pan override, -1..1. */
  pan?: number;
  /** Additional high-shelf tilt (dB) for this role. Applied via track EQ. */
  highShelfDb?: number;
  /** Additional low-shelf tilt (dB) for this role. */
  lowShelfDb?: number;
  /** Presence boost (dB) around 3 kHz. */
  presenceDb?: number;
}

export interface GenreMasterAdjustment {
  /** dB delta for the low-band (below ~180 Hz) gain. */
  lowGainDb?: number;
  /** dB delta for the mid-band gain. */
  midGainDb?: number;
  /** dB delta for the high-band gain. */
  highGainDb?: number;
  /** Delta on the master tilt low shelf. */
  tiltLowDb?: number;
  /** Delta on the master tilt high shelf. */
  tiltHighDb?: number;
  /** Multiplier on the aux reverb bus (implemented on send-level side). */
  reverbBusScale?: number;
  /** Multiplier on the aux delay bus. */
  delayBusScale?: number;
}

export interface GenreMixTemplate {
  style: string;
  master: GenreMasterAdjustment;
  trackAdjustments: Partial<Record<TrackType | string, GenreTrackAdjustment>>;
}

const TEMPLATES: Record<string, GenreMixTemplate> = {
  trap: {
    style: 'trap',
    master: { lowGainDb: 1.5, midGainDb: -1, highGainDb: 0.4, tiltLowDb: 0.6, reverbBusScale: 0.6, delayBusScale: 0.9 },
    trackAdjustments: {
      drums: { reverbSendDelta: -0.05, presenceDb: 1 },
      bass: { lowShelfDb: 1.2, reverbSendDelta: -0.05 },
      sub_bass: { lowShelfDb: 2 },
      lead: { delaySendDelta: 0.05, presenceDb: 1.5 },
      pads: { reverbSendDelta: 0.05 }
    }
  },
  hiphop: {
    style: 'hiphop',
    master: { lowGainDb: 1.2, midGainDb: -0.6, tiltLowDb: 0.4, reverbBusScale: 0.75 },
    trackAdjustments: {
      drums: { presenceDb: 0.8 },
      bass: { lowShelfDb: 1 },
      piano: { highShelfDb: -1 }
    }
  },
  edm: {
    style: 'edm',
    master: { lowGainDb: 1, highGainDb: 1.2, tiltHighDb: 0.8, reverbBusScale: 0.9, delayBusScale: 1.1 },
    trackAdjustments: {
      lead: { presenceDb: 2, delaySendDelta: 0.08 },
      pads: { reverbSendDelta: 0.1, highShelfDb: 1 },
      drums: { presenceDb: 1.5 }
    }
  },
  lofi: {
    style: 'lofi',
    master: { highGainDb: -2, tiltHighDb: -2, reverbBusScale: 1.15, delayBusScale: 1.05 },
    trackAdjustments: {
      piano: { highShelfDb: -3, reverbSendDelta: 0.08 },
      drums: { highShelfDb: -2 },
      bass: { lowShelfDb: 0.6 }
    }
  },
  jazz: {
    style: 'jazz',
    master: { midGainDb: 0.6, tiltHighDb: 0.4, reverbBusScale: 1.05 },
    trackAdjustments: {
      piano: { reverbSendDelta: 0.08, presenceDb: 0.8 },
      bass: { pan: -0.05 },
      drums: { reverbSendDelta: 0.05 }
    }
  },
  rock: {
    style: 'rock',
    master: { midGainDb: 0.6, highGainDb: 0.8, tiltHighDb: 0.5 },
    trackAdjustments: {
      guitar: { presenceDb: 1.8, pan: 0.25 },
      drums: { presenceDb: 1 },
      bass: { lowShelfDb: 0.8 }
    }
  },
  cinematic: {
    style: 'cinematic',
    master: { lowGainDb: 0.8, highGainDb: 0.6, tiltLowDb: 0.5, reverbBusScale: 1.4, delayBusScale: 1.1 },
    trackAdjustments: {
      pads: { reverbSendDelta: 0.18, highShelfDb: 0.8 },
      strings: { reverbSendDelta: 0.2, presenceDb: 1.5 },
      drums: { reverbSendDelta: 0.08 }
    }
  },
  ambient: {
    style: 'ambient',
    master: { midGainDb: -0.4, tiltHighDb: -0.5, reverbBusScale: 1.6, delayBusScale: 1.2 },
    trackAdjustments: {
      pads: { reverbSendDelta: 0.25 },
      lead: { reverbSendDelta: 0.15, delaySendDelta: 0.1 }
    }
  }
};

const FLAT: GenreMixTemplate = { style: 'flat', master: {}, trackAdjustments: {} };

export function getGenreMixTemplate(style?: MusicStyle | string | null): GenreMixTemplate {
  if (!style) return FLAT;
  return TEMPLATES[style] ?? FLAT;
}

export function getGenreTrackAdjustment(
  style: MusicStyle | string | null | undefined,
  trackType: TrackType | string | undefined
): GenreTrackAdjustment {
  if (!trackType) return {};
  return getGenreMixTemplate(style).trackAdjustments[trackType] ?? {};
}

function dbToGain(db: number): number {
  return 10 ** (db / 20);
}

/**
 * Apply a genre template to a live master bus. Idempotent: pass `'flat'`
 * (or `null`) to reset any previously applied adjustments — this is why the
 * master keeps original baseline values on internal props.
 *
 * Because Web Audio nodes don't easily expose their baseline, this function
 * writes absolute values derived from a reference baseline captured on the
 * MasterBus instance the first time `applyGenreProfile` is called.
 */
interface MasterBusBaseline {
  __genreBaseline?: {
    lowGain: number;
    midGain: number;
    highGain: number;
    tiltLowGain: number;
    tiltHighGain: number;
  };
}

export function applyGenreProfile(bus: MasterBus, style?: MusicStyle | string | null): void {
  // Locate the internal band/tilt nodes. We stash them once for later reuse.
  // For safety, this reads from any diagnostic hooks the bus exposes; if not
  // present (older builds), the call is a no-op.
  const internal = bus as unknown as MasterBus & MasterBusBaseline & {
    _bands?: { low: GainNode; mid: GainNode; high: GainNode };
    _tilt?: { low: BiquadFilterNode; high: BiquadFilterNode };
  };
  const bands = internal._bands;
  const tilt = internal._tilt;
  if (!bands || !tilt) {
    return; // MasterBus doesn't yet expose the required hooks.
  }
  if (!internal.__genreBaseline) {
    internal.__genreBaseline = {
      lowGain: bands.low.gain.value,
      midGain: bands.mid.gain.value,
      highGain: bands.high.gain.value,
      tiltLowGain: tilt.low.gain.value,
      tiltHighGain: tilt.high.gain.value
    };
  }
  const base = internal.__genreBaseline;
  const template = getGenreMixTemplate(style);
  const m = template.master;
  bands.low.gain.value = base.lowGain * dbToGain(m.lowGainDb ?? 0);
  bands.mid.gain.value = base.midGain * dbToGain(m.midGainDb ?? 0);
  bands.high.gain.value = base.highGain * dbToGain(m.highGainDb ?? 0);
  tilt.low.gain.value = base.tiltLowGain + (m.tiltLowDb ?? 0);
  tilt.high.gain.value = base.tiltHighGain + (m.tiltHighDb ?? 0);
}
