import { detectInstrumentFromPrompt } from './instrumentRegistry';

export interface TrackIntent {
  primaryInstrument: string | null;
  mood: 'chill' | 'focused' | 'emotional' | 'energetic';
  intensity: number;
  densityModifier: number;
  isMinimal: boolean;
  isSparse: boolean;
  isSoft: boolean;
  hasChillModifier: boolean;
}

const DENSITY_KEYWORDS: Record<string, number> = {
  chill: 0.45,
  soft: 0.5,
  sparse: 0.3,
  minimal: 0.35,
  ambient: 0.4,
  gentle: 0.45,
  quiet: 0.4,
  light: 0.55,
  simple: 0.5,
  stripped: 0.35,
  bare: 0.3
};

const MOOD_KEYWORDS: Record<string, 'chill' | 'focused' | 'emotional' | 'energetic'> = {
  chill: 'chill',
  relaxed: 'chill',
  calm: 'chill',
  mellow: 'chill',
  laidback: 'chill',
  soft: 'chill',
  gentle: 'chill',
  peaceful: 'chill',
  soothing: 'chill',
  
  focused: 'focused',
  steady: 'focused',
  consistent: 'focused',
  driving: 'focused',
  groove: 'focused',
  
  emotional: 'emotional',
  sad: 'emotional',
  moody: 'emotional',
  introspective: 'emotional',
  touching: 'emotional',
  heartfelt: 'emotional',
  bittersweet: 'emotional',
  
  energetic: 'energetic',
  upbeat: 'energetic',
  hype: 'energetic',
  intense: 'energetic',
  powerful: 'energetic',
  punchy: 'energetic'
};

export function extractIntent(prompt: string): TrackIntent {
  const lowered = prompt.toLowerCase();
  
  const primaryInstrument = extractPrimaryInstrument(prompt);
  const mood = detectMoodFromPrompt(lowered);
  const intensity = calculateIntensity(lowered, mood);
  
  const foundDensityKeyword = Object.keys(DENSITY_KEYWORDS).find(k => lowered.includes(k));
  let densityModifier = 1.0;
  if (foundDensityKeyword !== undefined) {
    const value = DENSITY_KEYWORDS[foundDensityKeyword];
    if (value !== undefined) {
      densityModifier = value;
    }
  }
  
  const isMinimal = lowered.includes('minimal') || lowered.includes('simple') || lowered.includes('stripped') || lowered.includes('bare');
  const isSparse = lowered.includes('sparse') || lowered.includes('empty');
  const isSoft = lowered.includes('soft') || lowered.includes('gentle') || lowered.includes('quiet');
  const hasChillModifier = lowered.includes('chill') || lowered.includes('relaxed') || lowered.includes('calm') || lowered.includes('mellow');
  
  return {
    primaryInstrument,
    mood,
    intensity,
    densityModifier,
    isMinimal,
    isSparse,
    isSoft,
    hasChillModifier
  };
}

function extractPrimaryInstrument(prompt: string): string | null {
  const detected = detectInstrumentFromPrompt(prompt);
  const first = detected[0];
  if (first) {
    return first.trackType;
  }
  
  const instrumentKeywords: Record<string, string> = {
    piano: 'piano',
    pianoforte: 'piano',
    rhodes: 'piano',
    electricpiano: 'piano',
    keyboard: 'piano',
    
    guitar: 'guitar',
    acoustic: 'guitar',
    strum: 'guitar',
    
    violin: 'violin',
    viola: 'violin',
    cello: 'cello',
    strings: 'strings',
    
    flute: 'flute',
    bansuri: 'flute',
    sax: 'saxophone',
    saxophone: 'saxophone',
    
    drums: 'drums',
    drum: 'drums',
    beat: 'drums',
    
    bass: 'bass',
    
    synth: 'synth',
    synthesizer: 'synth',
    lead: 'lead',
    
    pad: 'pads',
    pads: 'pads',
    ambient: 'ambient'
  };
  
  const lowered = prompt.toLowerCase();
  for (const [keyword, trackType] of Object.entries(instrumentKeywords)) {
    if (lowered.includes(keyword)) {
      return trackType;
    }
  }
  
  return null;
}

function detectMoodFromPrompt(lowered: string): 'chill' | 'focused' | 'emotional' | 'energetic' {
  for (const [keyword, mood] of Object.entries(MOOD_KEYWORDS)) {
    if (lowered.includes(keyword)) {
      return mood;
    }
  }
  
  return 'focused';
}

function calculateIntensity(lowered: string, mood: 'chill' | 'focused' | 'emotional' | 'energetic'): number {
  let baseIntensity = 0.6;
  
  switch (mood) {
    case 'chill':
      baseIntensity = 0.35;
      break;
    case 'focused':
      baseIntensity = 0.55;
      break;
    case 'emotional':
      baseIntensity = 0.6;
      break;
    case 'energetic':
      baseIntensity = 0.85;
      break;
  }
  
  if (lowered.includes('very')) {
    baseIntensity = Math.min(1, baseIntensity + 0.15);
  }
  if (lowered.includes('slightly') || lowered.includes('a little')) {
    baseIntensity = Math.max(0.2, baseIntensity - 0.1);
  }
  if (lowered.includes('ultra') || lowered.includes('super')) {
    baseIntensity = Math.min(1, baseIntensity + 0.2);
  }
  
  return baseIntensity;
}

export function applyIntentToDensity(baseDensity: number, intent: TrackIntent): number {
  const effectiveDensity = baseDensity * intent.densityModifier;
  
  if (intent.isMinimal || intent.isSparse) {
    return Math.max(0.15, effectiveDensity * 0.6);
  }
  
  if (intent.hasChillModifier) {
    return Math.max(0.2, effectiveDensity * 0.7);
  }
  
  if (intent.isSoft) {
    return Math.max(0.25, effectiveDensity * 0.8);
  }
  
  return effectiveDensity;
}