/**
 * Phase 3: addressable SoundFont banks.
 *
 * `melodex-general-midi` (MuseScore_General.sf3) always loads at MIDI bank 0.
 * Extra SF2/SF3 files listed here load at a non-zero bankOffset when present
 * on disk — missing files are skipped so the default bank still works offline.
 *
 * Track.rendererId uses `sf3:<bankId>` or `sf3:<bankId>:<program>`.
 */

export interface SoundBankSpec {
  id: string;
  label: string;
  /** Path relative to the assets/ public dir. */
  relativePath: string;
  /** MIDI bank MSB / SpessaSynth bankOffset. */
  bankOffset: number;
  families: Array<'general' | 'orchestra' | 'drums' | 'keys'>;
}

export const DEFAULT_SOUNDBANK_ID = 'melodex-general-midi';

export const SOUND_BANKS: SoundBankSpec[] = [
  {
    id: DEFAULT_SOUNDBANK_ID,
    label: 'MuseScore General MIDI',
    relativePath: 'soundfonts/MuseScore_General.sf3',
    bankOffset: 0,
    families: ['general']
  },
  {
    id: 'melodex-orchestra',
    label: 'Orchestra / cinematic (optional HQ bank)',
    relativePath: 'soundfonts/FluidR3_GM.sf2',
    bankOffset: 1,
    families: ['orchestra', 'keys']
  },
  {
    id: 'melodex-general-user',
    label: 'GeneralUser GS (optional HQ bank)',
    relativePath: 'soundfonts/GeneralUserGS.sf2',
    bankOffset: 2,
    families: ['general', 'drums']
  }
];

export function soundBankById(id: string): SoundBankSpec | undefined {
  return SOUND_BANKS.find((bank) => bank.id === id);
}

export function parseRendererId(rendererId?: string): {
  kind: 'sf3' | 'sampled' | 'synth' | 'neural';
  bankId?: string;
  program?: number;
  paletteId?: string;
} | null {
  if (!rendererId) return null;
  const parts = rendererId.split(':').filter(Boolean);
  if (parts[0] === 'neural') {
    return { kind: 'neural', paletteId: parts.slice(1).join(':') || 'drums' };
  }
  if (parts[0] === 'sf3' && parts[1]) {
    const program = parts[2] !== undefined ? Number.parseInt(parts[2], 10) : Number.NaN;
    return {
      kind: 'sf3',
      bankId: parts[1],
      ...(Number.isFinite(program) ? { program } : {})
    };
  }
  if (parts[0] === 'sampled' && parts[1]) {
    return { kind: 'sampled', paletteId: parts[1] };
  }
  if (parts[0] === 'synth' && parts[1]) {
    return { kind: 'synth', paletteId: parts[1] };
  }
  return null;
}

/**
 * Live playback is MIDI/SoundFont for neural stems. Sampled/synth palettes cannot
 * drive a native OfflineAudioContext mix. Keep only explicit SF3 bank selectors.
 */
export function soundfontExportRendererId(rendererId?: string): string | undefined {
  const kind = parseRendererId(rendererId)?.kind;
  if (!kind || kind === 'neural' || kind === 'sampled' || kind === 'synth') {
    return undefined;
  }
  return rendererId;
}

const ORCHESTRA_TRACK_TYPES = new Set([
  'strings',
  'violin',
  'cello',
  'brass'
]);

export function inferSoundBankId(options: {
  rendererId?: string;
  trackType?: string;
  availableBankIds?: Set<string>;
}): string {
  const parsed = parseRendererId(options.rendererId);
  if (parsed?.kind === 'sf3' && parsed.bankId) {
    if (!options.availableBankIds || options.availableBankIds.has(parsed.bankId)) {
      return parsed.bankId;
    }
  }
  const available = options.availableBankIds;
  if (options.trackType && ORCHESTRA_TRACK_TYPES.has(options.trackType) && available?.has('melodex-orchestra')) {
    return 'melodex-orchestra';
  }
  return DEFAULT_SOUNDBANK_ID;
}
