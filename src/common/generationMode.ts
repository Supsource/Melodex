export const GENERATION_MODES = ['midi', 'wav', 'instrument_only', 'instrument_vocals', 'stems'] as const;

export type GenerationMode = (typeof GENERATION_MODES)[number];

export const DEFAULT_GENERATION_MODE: GenerationMode = 'midi';

export const GENERATION_MODE_LABELS: Record<GenerationMode, string> = {
  midi: 'MIDI',
  wav: 'WAV',
  instrument_only: 'Instrument Only',
  instrument_vocals: 'Instrument + Vocals',
  stems: 'Stems'
};

export function isGenerationMode(value: unknown): value is GenerationMode {
  return typeof value === 'string' && (GENERATION_MODES as readonly string[]).includes(value);
}

export function generationOutput(mode: GenerationMode): 'midi' | 'audio' {
  return mode === 'midi' ? 'midi' : 'audio';
}

export function lyriaSuccessMessage(mode: GenerationMode): string {
  switch (mode) {
    case 'midi':
      return 'Generated the arrangement and converted it into editable MIDI.';
    case 'wav':
      return 'Generated the audio and added it to the timeline.';
    case 'instrument_only':
      return 'Generated the instrumental.';
    case 'instrument_vocals':
      return 'Generated the song with vocals and instrumentation.';
    case 'stems':
      return 'Separated the song into Drums, Bass, Piano, Guitar, Other, and Vocals.';
  }
}

export function lyriaAudioTrackName(mode: GenerationMode): string {
  switch (mode) {
    case 'instrument_only':
      return 'Instrumental';
    case 'instrument_vocals':
      return 'Song';
    default:
      return 'Audio';
  }
}
