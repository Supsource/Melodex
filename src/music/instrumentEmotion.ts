import type { Mood } from './moodEngine'

export type InstrumentType =
  | 'piano'
  | 'strings'
  | 'pads'
  | 'guitar'
  | 'bass'
  | 'lead'
  | 'drums'
  | 'percussion'
  | 'brass'
  | 'choir'
  | 'rhodes'
  | 'flute'
  | 'synth'

export type Articulation = 'legato' | 'staccato' | 'normal'

export interface InstrumentEmotionProfile {
  velocityMultiplier: number
  noteLengthMultiplier: number
  articulation: Articulation
  octaveShift: number
}

interface InstrumentEmotionEntry {
  velocityMultiplier: number
  noteLengthMultiplier: number
  articulation: Articulation
  octaveShift: number
}

type MoodEmotionMap = Partial<Record<Mood, InstrumentEmotionEntry>>

const INSTRUMENT_EMOTION_LIBRARY: Record<InstrumentType, MoodEmotionMap> = {
  piano: {
    happy: { velocityMultiplier: 1.1, noteLengthMultiplier: 1.0, articulation: 'normal', octaveShift: 0 },
    sad: { velocityMultiplier: 0.7, noteLengthMultiplier: 1.3, articulation: 'legato', octaveShift: 0 },
    dark: { velocityMultiplier: 0.8, noteLengthMultiplier: 0.9, articulation: 'staccato', octaveShift: -1 },
    epic: { velocityMultiplier: 1.0, noteLengthMultiplier: 1.1, articulation: 'normal', octaveShift: 1 },
    chill: { velocityMultiplier: 0.85, noteLengthMultiplier: 1.2, articulation: 'legato', octaveShift: 0 },
    cinematic: { velocityMultiplier: 0.9, noteLengthMultiplier: 1.15, articulation: 'legato', octaveShift: 0 },
    romantic: { velocityMultiplier: 0.95, noteLengthMultiplier: 1.25, articulation: 'legato', octaveShift: 0 },
    tense: { velocityMultiplier: 1.05, noteLengthMultiplier: 0.85, articulation: 'normal', octaveShift: 0 },
  },
  strings: {
    happy: { velocityMultiplier: 1.0, noteLengthMultiplier: 1.0, articulation: 'normal', octaveShift: 0 },
    sad: { velocityMultiplier: 0.75, noteLengthMultiplier: 1.4, articulation: 'legato', octaveShift: 0 },
    dark: { velocityMultiplier: 0.85, noteLengthMultiplier: 1.1, articulation: 'legato', octaveShift: -1 },
    epic: { velocityMultiplier: 1.15, noteLengthMultiplier: 0.8, articulation: 'staccato', octaveShift: 1 },
    chill: { velocityMultiplier: 0.8, noteLengthMultiplier: 1.3, articulation: 'legato', octaveShift: 0 },
    cinematic: { velocityMultiplier: 1.0, noteLengthMultiplier: 1.2, articulation: 'legato', octaveShift: 0 },
    romantic: { velocityMultiplier: 0.9, noteLengthMultiplier: 1.35, articulation: 'legato', octaveShift: 0 },
    tense: { velocityMultiplier: 1.05, noteLengthMultiplier: 0.9, articulation: 'normal', octaveShift: 0 },
  },
  pads: {
    happy: { velocityMultiplier: 1.0, noteLengthMultiplier: 1.0, articulation: 'normal', octaveShift: 0 },
    sad: { velocityMultiplier: 0.65, noteLengthMultiplier: 1.5, articulation: 'legato', octaveShift: 0 },
    dark: { velocityMultiplier: 0.7, noteLengthMultiplier: 1.4, articulation: 'legato', octaveShift: -1 },
    epic: { velocityMultiplier: 1.1, noteLengthMultiplier: 1.0, articulation: 'normal', octaveShift: 1 },
    chill: { velocityMultiplier: 0.75, noteLengthMultiplier: 1.4, articulation: 'legato', octaveShift: 0 },
    cinematic: { velocityMultiplier: 0.95, noteLengthMultiplier: 1.25, articulation: 'legato', octaveShift: 0 },
    romantic: { velocityMultiplier: 0.85, noteLengthMultiplier: 1.35, articulation: 'legato', octaveShift: 0 },
    tense: { velocityMultiplier: 1.0, noteLengthMultiplier: 1.0, articulation: 'normal', octaveShift: 0 },
  },
  guitar: {
    happy: { velocityMultiplier: 1.1, noteLengthMultiplier: 0.95, articulation: 'normal', octaveShift: 0 },
    sad: { velocityMultiplier: 0.7, noteLengthMultiplier: 1.2, articulation: 'legato', octaveShift: 0 },
    dark: { velocityMultiplier: 0.8, noteLengthMultiplier: 1.0, articulation: 'staccato', octaveShift: -1 },
    epic: { velocityMultiplier: 1.05, noteLengthMultiplier: 0.9, articulation: 'normal', octaveShift: 1 },
    chill: { velocityMultiplier: 0.85, noteLengthMultiplier: 1.1, articulation: 'normal', octaveShift: 0 },
    cinematic: { velocityMultiplier: 0.9, noteLengthMultiplier: 1.15, articulation: 'normal', octaveShift: 0 },
    romantic: { velocityMultiplier: 0.95, noteLengthMultiplier: 1.1, articulation: 'legato', octaveShift: 0 },
    tense: { velocityMultiplier: 1.1, noteLengthMultiplier: 0.85, articulation: 'normal', octaveShift: 0 },
  },
  bass: {
    happy: { velocityMultiplier: 1.05, noteLengthMultiplier: 0.9, articulation: 'normal', octaveShift: 0 },
    sad: { velocityMultiplier: 0.65, noteLengthMultiplier: 1.2, articulation: 'legato', octaveShift: 0 },
    dark: { velocityMultiplier: 0.9, noteLengthMultiplier: 1.1, articulation: 'legato', octaveShift: -1 },
    epic: { velocityMultiplier: 1.1, noteLengthMultiplier: 0.85, articulation: 'staccato', octaveShift: 0 },
    chill: { velocityMultiplier: 0.75, noteLengthMultiplier: 1.3, articulation: 'legato', octaveShift: 0 },
    cinematic: { velocityMultiplier: 0.85, noteLengthMultiplier: 1.2, articulation: 'legato', octaveShift: 0 },
    romantic: { velocityMultiplier: 0.8, noteLengthMultiplier: 1.25, articulation: 'legato', octaveShift: 0 },
    tense: { velocityMultiplier: 1.15, noteLengthMultiplier: 0.8, articulation: 'staccato', octaveShift: 0 },
  },
  lead: {
    happy: { velocityMultiplier: 1.1, noteLengthMultiplier: 0.9, articulation: 'normal', octaveShift: 0 },
    sad: { velocityMultiplier: 0.7, noteLengthMultiplier: 1.2, articulation: 'legato', octaveShift: 0 },
    dark: { velocityMultiplier: 0.85, noteLengthMultiplier: 1.0, articulation: 'staccato', octaveShift: -1 },
    epic: { velocityMultiplier: 1.2, noteLengthMultiplier: 0.8, articulation: 'staccato', octaveShift: 1 },
    chill: { velocityMultiplier: 0.8, noteLengthMultiplier: 1.15, articulation: 'normal', octaveShift: 0 },
    cinematic: { velocityMultiplier: 0.95, noteLengthMultiplier: 1.1, articulation: 'normal', octaveShift: 0 },
    romantic: { velocityMultiplier: 0.9, noteLengthMultiplier: 1.2, articulation: 'legato', octaveShift: 0 },
    tense: { velocityMultiplier: 1.15, noteLengthMultiplier: 0.85, articulation: 'normal', octaveShift: 0 },
  },
  drums: {
    happy: { velocityMultiplier: 1.1, noteLengthMultiplier: 1.0, articulation: 'normal', octaveShift: 0 },
    sad: { velocityMultiplier: 0.6, noteLengthMultiplier: 1.0, articulation: 'normal', octaveShift: 0 },
    dark: { velocityMultiplier: 0.9, noteLengthMultiplier: 1.0, articulation: 'staccato', octaveShift: 0 },
    epic: { velocityMultiplier: 1.2, noteLengthMultiplier: 0.95, articulation: 'staccato', octaveShift: 0 },
    chill: { velocityMultiplier: 0.7, noteLengthMultiplier: 1.1, articulation: 'normal', octaveShift: 0 },
    cinematic: { velocityMultiplier: 0.95, noteLengthMultiplier: 1.05, articulation: 'normal', octaveShift: 0 },
    romantic: { velocityMultiplier: 0.8, noteLengthMultiplier: 1.1, articulation: 'normal', octaveShift: 0 },
    tense: { velocityMultiplier: 1.15, noteLengthMultiplier: 0.9, articulation: 'staccato', octaveShift: 0 },
  },
  percussion: {
    happy: { velocityMultiplier: 1.05, noteLengthMultiplier: 1.0, articulation: 'normal', octaveShift: 0 },
    sad: { velocityMultiplier: 0.55, noteLengthMultiplier: 1.0, articulation: 'normal', octaveShift: 0 },
    dark: { velocityMultiplier: 0.85, noteLengthMultiplier: 1.0, articulation: 'staccato', octaveShift: 0 },
    epic: { velocityMultiplier: 1.15, noteLengthMultiplier: 0.95, articulation: 'staccato', octaveShift: 0 },
    chill: { velocityMultiplier: 0.65, noteLengthMultiplier: 1.1, articulation: 'normal', octaveShift: 0 },
    cinematic: { velocityMultiplier: 0.9, noteLengthMultiplier: 1.05, articulation: 'normal', octaveShift: 0 },
    romantic: { velocityMultiplier: 0.75, noteLengthMultiplier: 1.1, articulation: 'normal', octaveShift: 0 },
    tense: { velocityMultiplier: 1.1, noteLengthMultiplier: 0.9, articulation: 'staccato', octaveShift: 0 },
  },
  brass: {
    happy: { velocityMultiplier: 1.05, noteLengthMultiplier: 0.95, articulation: 'normal', octaveShift: 0 },
    sad: { velocityMultiplier: 0.7, noteLengthMultiplier: 1.1, articulation: 'legato', octaveShift: 0 },
    dark: { velocityMultiplier: 0.85, noteLengthMultiplier: 1.0, articulation: 'normal', octaveShift: -1 },
    epic: { velocityMultiplier: 1.25, noteLengthMultiplier: 0.8, articulation: 'staccato', octaveShift: 1 },
    chill: { velocityMultiplier: 0.75, noteLengthMultiplier: 1.15, articulation: 'legato', octaveShift: 0 },
    cinematic: { velocityMultiplier: 1.0, noteLengthMultiplier: 1.0, articulation: 'normal', octaveShift: 0 },
    romantic: { velocityMultiplier: 0.85, noteLengthMultiplier: 1.15, articulation: 'legato', octaveShift: 0 },
    tense: { velocityMultiplier: 1.2, noteLengthMultiplier: 0.85, articulation: 'staccato', octaveShift: 0 },
  },
  choir: {
    happy: { velocityMultiplier: 1.0, noteLengthMultiplier: 1.0, articulation: 'normal', octaveShift: 0 },
    sad: { velocityMultiplier: 0.7, noteLengthMultiplier: 1.3, articulation: 'legato', octaveShift: 0 },
    dark: { velocityMultiplier: 0.75, noteLengthMultiplier: 1.2, articulation: 'legato', octaveShift: 0 },
    epic: { velocityMultiplier: 1.15, noteLengthMultiplier: 0.9, articulation: 'normal', octaveShift: 1 },
    chill: { velocityMultiplier: 0.8, noteLengthMultiplier: 1.25, articulation: 'legato', octaveShift: 0 },
    cinematic: { velocityMultiplier: 1.0, noteLengthMultiplier: 1.1, articulation: 'legato', octaveShift: 0 },
    romantic: { velocityMultiplier: 0.9, noteLengthMultiplier: 1.3, articulation: 'legato', octaveShift: 0 },
    tense: { velocityMultiplier: 1.05, noteLengthMultiplier: 0.9, articulation: 'normal', octaveShift: 0 },
  },
  rhodes: {
    happy: { velocityMultiplier: 1.05, noteLengthMultiplier: 1.0, articulation: 'normal', octaveShift: 0 },
    sad: { velocityMultiplier: 0.7, noteLengthMultiplier: 1.25, articulation: 'legato', octaveShift: 0 },
    dark: { velocityMultiplier: 0.75, noteLengthMultiplier: 1.15, articulation: 'legato', octaveShift: -1 },
    epic: { velocityMultiplier: 1.05, noteLengthMultiplier: 0.95, articulation: 'normal', octaveShift: 0 },
    chill: { velocityMultiplier: 0.8, noteLengthMultiplier: 1.3, articulation: 'legato', octaveShift: 0 },
    cinematic: { velocityMultiplier: 0.9, noteLengthMultiplier: 1.2, articulation: 'legato', octaveShift: 0 },
    romantic: { velocityMultiplier: 0.9, noteLengthMultiplier: 1.25, articulation: 'legato', octaveShift: 0 },
    tense: { velocityMultiplier: 1.0, noteLengthMultiplier: 0.9, articulation: 'normal', octaveShift: 0 },
  },
  flute: {
    happy: { velocityMultiplier: 1.05, noteLengthMultiplier: 0.95, articulation: 'normal', octaveShift: 0 },
    sad: { velocityMultiplier: 0.7, noteLengthMultiplier: 1.3, articulation: 'legato', octaveShift: 0 },
    dark: { velocityMultiplier: 0.75, noteLengthMultiplier: 1.15, articulation: 'legato', octaveShift: 0 },
    epic: { velocityMultiplier: 1.0, noteLengthMultiplier: 1.0, articulation: 'normal', octaveShift: 1 },
    chill: { velocityMultiplier: 0.8, noteLengthMultiplier: 1.25, articulation: 'legato', octaveShift: 0 },
    cinematic: { velocityMultiplier: 0.9, noteLengthMultiplier: 1.15, articulation: 'legato', octaveShift: 0 },
    romantic: { velocityMultiplier: 0.95, noteLengthMultiplier: 1.2, articulation: 'legato', octaveShift: 0 },
    tense: { velocityMultiplier: 1.05, noteLengthMultiplier: 0.9, articulation: 'normal', octaveShift: 0 },
  },
  synth: {
    happy: { velocityMultiplier: 1.1, noteLengthMultiplier: 0.9, articulation: 'normal', octaveShift: 0 },
    sad: { velocityMultiplier: 0.7, noteLengthMultiplier: 1.2, articulation: 'legato', octaveShift: 0 },
    dark: { velocityMultiplier: 0.9, noteLengthMultiplier: 1.0, articulation: 'staccato', octaveShift: -1 },
    epic: { velocityMultiplier: 1.2, noteLengthMultiplier: 0.8, articulation: 'staccato', octaveShift: 1 },
    chill: { velocityMultiplier: 0.8, noteLengthMultiplier: 1.2, articulation: 'normal', octaveShift: 0 },
    cinematic: { velocityMultiplier: 0.95, noteLengthMultiplier: 1.1, articulation: 'normal', octaveShift: 0 },
    romantic: { velocityMultiplier: 0.85, noteLengthMultiplier: 1.2, articulation: 'legato', octaveShift: 0 },
    tense: { velocityMultiplier: 1.15, noteLengthMultiplier: 0.85, articulation: 'staccato', octaveShift: 0 },
  },
}

const DEFAULT_PROFILE: InstrumentEmotionProfile = {
  velocityMultiplier: 1.0,
  noteLengthMultiplier: 1.0,
  articulation: 'normal',
  octaveShift: 0,
}

export function getInstrumentEmotion(instrument: InstrumentType, mood: Mood): InstrumentEmotionProfile {
  const instrumentMap = INSTRUMENT_EMOTION_LIBRARY[instrument]
  if (!instrumentMap) {
    return DEFAULT_PROFILE
  }

  const moodProfile = instrumentMap[mood]
  if (!moodProfile) {
    return DEFAULT_PROFILE
  }

  return {
    velocityMultiplier: moodProfile.velocityMultiplier,
    noteLengthMultiplier: moodProfile.noteLengthMultiplier,
    articulation: moodProfile.articulation,
    octaveShift: moodProfile.octaveShift,
  }
}

export function mapTrackTypeToInstrumentType(trackType: string): InstrumentType {
  const trackTypeMap: Record<string, InstrumentType> = {
    piano: 'piano',
    electric_piano: 'piano',
    organ: 'piano',
    strings: 'strings',
    violin: 'strings',
    cello: 'strings',
    pads: 'pads',
    ambient_pad: 'pads',
    choir_pad: 'pads',
    guitar: 'guitar',
    acoustic_guitar: 'guitar',
    electric_guitar: 'guitar',
    bass: 'bass',
    sub_bass: 'bass',
    synth_bass: 'bass',
    lead: 'lead',
    synth_lead: 'lead',
    pluck: 'lead',
    drums: 'drums',
    kick: 'drums',
    snare: 'drums',
    hihat: 'drums',
    clap: 'drums',
    percussion: 'percussion',
    brass: 'brass',
    choir: 'choir',
    vocals: 'choir',
    rhodes: 'rhodes',
    flute: 'flute',
    synth: 'synth',
    ambient: 'pads',
    fx: 'synth',
    riser: 'synth',
    impact: 'percussion',
  }

  return trackTypeMap[trackType] ?? 'synth'
}