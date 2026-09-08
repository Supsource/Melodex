export const PALETTE_INSTRUMENT_IDS = [
  'kit_acoustic_dry',
  'kit_lofi',
  'kit_trap',
  '808_clean_sub',
  '808_distorted',
  'bass_pick_electric',
  'bass_synth_moog',
  'piano_upright_close',
  'piano_grand_studio',
  'synth_analog_lead',
  'synth_pluck',
  'pad_warm_analog',
  'pad_evolving_cinematic',
  'guitar_clean_strat',
  'guitar_nylon_intimate'
] as const;

export type PaletteInstrumentId = (typeof PALETTE_INSTRUMENT_IDS)[number];

export interface PaletteInstrumentDefinition {
  id: PaletteInstrumentId;
  name: string;
  type: 'sfz';
  category:
    | 'piano'
    | 'bass'
    | 'guitar'
    | 'synth'
    | 'pads'
    | 'strings'
    | 'brass'
    | 'leads'
    | 'plucks'
    | 'ambient'
    | 'fx'
    | 'drums'
    | 'percussion';
  programNumber: number;
  isPercussion?: boolean;
  renderPreferred: 'sfz';
  sfzId: PaletteInstrumentId;
}

const PALETTE_META: Array<{
  id: PaletteInstrumentId;
  name: string;
  category: PaletteInstrumentDefinition['category'];
  programNumber: number;
  isPercussion?: boolean;
}> = [
  { id: 'kit_acoustic_dry', name: 'Acoustic Dry Kit', category: 'drums', programNumber: 0, isPercussion: true },
  { id: 'kit_lofi', name: 'Lo-Fi Kit', category: 'drums', programNumber: 0, isPercussion: true },
  { id: 'kit_trap', name: 'Trap Kit', category: 'drums', programNumber: 0, isPercussion: true },
  { id: '808_clean_sub', name: '808 Clean Sub', category: 'bass', programNumber: 38 },
  { id: '808_distorted', name: '808 Distorted', category: 'bass', programNumber: 39 },
  { id: 'bass_pick_electric', name: 'Picked Electric Bass', category: 'bass', programNumber: 34 },
  { id: 'bass_synth_moog', name: 'Moog Synth Bass', category: 'bass', programNumber: 38 },
  { id: 'piano_upright_close', name: 'Close Upright Piano', category: 'piano', programNumber: 0 },
  { id: 'piano_grand_studio', name: 'Studio Grand Piano', category: 'piano', programNumber: 0 },
  { id: 'synth_analog_lead', name: 'Analog Synth Lead', category: 'leads', programNumber: 80 },
  { id: 'synth_pluck', name: 'Synth Pluck', category: 'plucks', programNumber: 11 },
  { id: 'pad_warm_analog', name: 'Warm Analog Pad', category: 'pads', programNumber: 89 },
  { id: 'pad_evolving_cinematic', name: 'Evolving Cinematic Pad', category: 'pads', programNumber: 95 },
  { id: 'guitar_clean_strat', name: 'Clean Strat Guitar', category: 'guitar', programNumber: 27 },
  { id: 'guitar_nylon_intimate', name: 'Intimate Nylon Guitar', category: 'guitar', programNumber: 24 }
];

export const PALETTE_INSTRUMENT_DEFINITIONS: Record<PaletteInstrumentId, PaletteInstrumentDefinition> = Object.fromEntries(
  PALETTE_META.map((entry) => [
    entry.id,
    {
      id: entry.id,
      name: entry.name,
      type: 'sfz',
      category: entry.category,
      programNumber: entry.programNumber,
      ...(entry.isPercussion ? { isPercussion: true } : {}),
      renderPreferred: 'sfz',
      sfzId: entry.id
    } satisfies PaletteInstrumentDefinition
  ])
) as Record<PaletteInstrumentId, PaletteInstrumentDefinition>;

export function isPaletteInstrumentId(value: string): value is PaletteInstrumentId {
  return (PALETTE_INSTRUMENT_IDS as readonly string[]).includes(value);
}

export function getPaletteDefinition(instrumentId: string): PaletteInstrumentDefinition | undefined {
  if (!isPaletteInstrumentId(instrumentId)) {
    return undefined;
  }
  return PALETTE_INSTRUMENT_DEFINITIONS[instrumentId];
}

const LEGACY_TO_PALETTE: Record<string, PaletteInstrumentId> = {
  drum_acoustic: 'kit_acoustic_dry',
  drum_lofi: 'kit_lofi',
  drum_trap: 'kit_trap',
  trapKit: 'kit_trap',
  vinylKit: 'kit_lofi',
  dustyDrums: 'kit_lofi',
  boomBapKit: 'kit_lofi',
  jazzBrushKit: 'kit_acoustic_dry',
  rockKit: 'kit_acoustic_dry',
  '808Bass': '808_clean_sub',
  distortedSub: '808_distorted',
  lofiSubBass: '808_clean_sub',
  bass_pick: 'bass_pick_electric',
  bass_finger: 'bass_pick_electric',
  bass_analog: 'bass_synth_moog',
  sawBass: 'bass_synth_moog',
  uprightBass: 'bass_pick_electric',
  grandPiano: 'piano_grand_studio',
  piano_grand: 'piano_grand_studio',
  piano_upright: 'piano_upright_close',
  feltPiano: 'piano_upright_close',
  jazzPiano: 'piano_grand_studio',
  synth_analog: 'synth_analog_lead',
  lead_saw: 'synth_analog_lead',
  supersawLead: 'synth_analog_lead',
  trapLead: 'synth_analog_lead',
  pluckyLead: 'synth_pluck',
  pluck_soft: 'synth_pluck',
  pad_warm: 'pad_warm_analog',
  analogPad: 'pad_warm_analog',
  warmPad: 'pad_warm_analog',
  evolvingPad: 'pad_evolving_cinematic',
  atmosPad: 'pad_evolving_cinematic',
  guitar_clean: 'guitar_clean_strat',
  guitar_electric: 'guitar_clean_strat',
  guitar_nylon: 'guitar_nylon_intimate',
  guitar_acoustic: 'guitar_nylon_intimate'
};

export function preferPaletteInstrumentId(instrumentId: string): string {
  if (isPaletteInstrumentId(instrumentId)) {
    return instrumentId;
  }
  return LEGACY_TO_PALETTE[instrumentId] ?? instrumentId;
}

export function paletteIdForRole(
  role: 'drums' | 'bass' | 'chords' | 'lead' | 'fx' | 'guitar' | 'pads' | '808',
  genre = ''
): PaletteInstrumentId {
  const g = genre.toLowerCase();
  if (role === 'drums') {
    if (g.includes('trap') || g.includes('hiphop') || g.includes('edm')) return 'kit_trap';
    if (g.includes('lofi')) return 'kit_lofi';
    return 'kit_acoustic_dry';
  }
  if (role === '808' || (role === 'bass' && (g.includes('trap') || g.includes('hiphop') || g.includes('edm')))) {
    return g.includes('edm') ? '808_distorted' : '808_clean_sub';
  }
  if (role === 'bass') {
    return g.includes('edm') ? 'bass_synth_moog' : 'bass_pick_electric';
  }
  if (role === 'chords') {
    return g.includes('lofi') || g.includes('jazz') ? 'piano_upright_close' : 'piano_grand_studio';
  }
  if (role === 'lead') {
    return g.includes('edm') || g.includes('hiphop') ? 'synth_analog_lead' : 'synth_pluck';
  }
  if (role === 'guitar') {
    return g.includes('rock') || g.includes('edm') ? 'guitar_clean_strat' : 'guitar_nylon_intimate';
  }
  if (role === 'pads' || role === 'fx') {
    return g.includes('cinematic') || g.includes('ambient') ? 'pad_evolving_cinematic' : 'pad_warm_analog';
  }
  return 'piano_grand_studio';
}
