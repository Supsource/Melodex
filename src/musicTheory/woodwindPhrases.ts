export interface WoodwindPhrase {
  name: string;
  intervals: number[];
  rhythm: number[];
}

export const woodwindPhrases: WoodwindPhrase[] = [
  { name: 'lyric-ascent', intervals: [0, 2, 4, 5, 7], rhythm: [0, 0.75, 1.5, 2.25, 3] },
  { name: 'flute-float', intervals: [0, 2, 4, 2], rhythm: [0, 1, 2, 3] },
  { name: 'clarinet-curve', intervals: [0, 1, 3, 5, 3], rhythm: [0, 0.5, 1.25, 2, 3] },
  { name: 'oboe-sigh', intervals: [5, 4, 2, 0], rhythm: [0, 0.75, 1.5, 2.5] },
  { name: 'legato-step', intervals: [0, 1, 2, 3], rhythm: [0, 1, 2, 3] },
  { name: 'call-line', intervals: [0, 4, 7], rhythm: [0, 1, 2.5] },
  { name: 'response-line', intervals: [7, 5, 3, 2], rhythm: [0, 0.75, 1.5, 2.5] },
  { name: 'breeze-motif', intervals: [0, 2, 0, 3, 5], rhythm: [0, 0.5, 1, 1.75, 2.5] },
  { name: 'woodwind-turn', intervals: [0, 2, 1, 3], rhythm: [0, 0.5, 1, 1.75] },
  { name: 'gentle-arch', intervals: [0, 3, 5, 7, 5], rhythm: [0, 1, 2, 3, 3.75] },
  { name: 'syncopated-breath', intervals: [0, 2, 4], rhythm: [0.5, 1.5, 2.75] },
  { name: 'folk-tail', intervals: [7, 5, 4, 2, 0], rhythm: [0, 0.75, 1.5, 2.25, 3] },
  { name: 'high-whisper', intervals: [12, 14, 16, 14], rhythm: [0, 0.75, 1.5, 2.5] },
  { name: 'low-reed', intervals: [-5, -3, 0, 2], rhythm: [0, 1, 2, 3] },
  { name: 'woodwind-ornament', intervals: [0, 1, 0, 2, 4], rhythm: [0, 0.25, 0.5, 1, 2] },
  { name: 'melodic-question', intervals: [0, 2, 4, 7], rhythm: [0, 0.75, 1.5, 2.5] },
  { name: 'melodic-answer', intervals: [7, 5, 4, 2, 0], rhythm: [0, 0.75, 1.5, 2.25, 3] },
  { name: 'floating-fifth', intervals: [0, 7, 9, 7], rhythm: [0, 1.25, 2.5, 3.5] },
  { name: 'woodwind-skip', intervals: [0, 4, 2, 5, 7], rhythm: [0, 0.5, 1.25, 2, 3] },
  { name: 'pentatonic-line', intervals: [0, 2, 4, 7, 9], rhythm: [0, 0.75, 1.5, 2.25, 3] },
  { name: 'soft-pickup', intervals: [2, 0, 3, 5], rhythm: [0, 0.5, 1.25, 2] },
  { name: 'woodwind-loop', intervals: [0, 3, 5, 3], rhythm: [0, 1, 2, 3] },
  { name: 'airy-descent', intervals: [7, 5, 4, 2, 0], rhythm: [0, 0.5, 1, 1.75, 2.75] },
  { name: 'woodwind-swell', intervals: [0, 2, 4, 7], rhythm: [0, 1.5, 2.5, 3.5] },
  { name: 'phrase-ending', intervals: [4, 2, 0], rhythm: [0, 0.75, 1.75] }
];
