export type AcousticGuitarVoice = 0 | 1 | 2;

export type AcousticGuitarCellEvent =
  | { beat: number; kind: 'rest' }
  | { beat: number; kind: 'finger'; voice: AcousticGuitarVoice }
  | { beat: number; kind: 'strum'; direction: 'down' | 'up' | 'mute' };

export type AcousticGuitarPhraseCell = AcousticGuitarCellEvent[];

/** Travis-style alternating bass + inner/high voices. Beats inside one bar. */
export const ACOUSTIC_GUITAR_FINGERPICK_CELLS: AcousticGuitarPhraseCell[] = [
  [
    { beat: 0, kind: 'finger', voice: 0 },
    { beat: 0.5, kind: 'finger', voice: 2 },
    { beat: 1, kind: 'finger', voice: 1 },
    { beat: 1.5, kind: 'finger', voice: 2 },
    { beat: 2, kind: 'finger', voice: 0 },
    { beat: 2.5, kind: 'finger', voice: 2 },
    { beat: 3, kind: 'finger', voice: 1 },
    { beat: 3.5, kind: 'finger', voice: 2 },
  ],
  [
    { beat: 0, kind: 'finger', voice: 0 },
    { beat: 1, kind: 'finger', voice: 2 },
    { beat: 2, kind: 'finger', voice: 1 },
    { beat: 3, kind: 'finger', voice: 2 },
  ],
  [
    { beat: 0, kind: 'finger', voice: 0 },
    { beat: 0.5, kind: 'finger', voice: 1 },
    { beat: 1.5, kind: 'finger', voice: 2 },
    { beat: 2, kind: 'finger', voice: 0 },
    { beat: 2.5, kind: 'finger', voice: 1 },
    { beat: 3.5, kind: 'finger', voice: 2 },
  ],
  [
    { beat: 0, kind: 'finger', voice: 0 },
    { beat: 0.75, kind: 'finger', voice: 2 },
    { beat: 1.5, kind: 'finger', voice: 1 },
    { beat: 2.25, kind: 'finger', voice: 2 },
    { beat: 3, kind: 'finger', voice: 0 },
  ],
];

export const ACOUSTIC_GUITAR_BROKEN_CELLS: AcousticGuitarPhraseCell[] = [
  [
    { beat: 0, kind: 'finger', voice: 0 },
    { beat: 1, kind: 'finger', voice: 1 },
    { beat: 2, kind: 'finger', voice: 2 },
    { beat: 3, kind: 'finger', voice: 1 },
  ],
  [
    { beat: 0, kind: 'finger', voice: 0 },
    { beat: 0.75, kind: 'finger', voice: 1 },
    { beat: 1.5, kind: 'finger', voice: 2 },
    { beat: 2.25, kind: 'finger', voice: 1 },
    { beat: 3, kind: 'finger', voice: 2 },
  ],
  [
    { beat: 0, kind: 'finger', voice: 0 },
    { beat: 1, kind: 'finger', voice: 2 },
    { beat: 2, kind: 'finger', voice: 1 },
    { beat: 3.5, kind: 'finger', voice: 2 },
  ],
];

export const ACOUSTIC_GUITAR_STRUM_CELLS: AcousticGuitarPhraseCell[] = [
  [
    { beat: 0, kind: 'strum', direction: 'down' },
    { beat: 2, kind: 'strum', direction: 'down' },
  ],
  [
    { beat: 0, kind: 'strum', direction: 'down' },
    { beat: 1.5, kind: 'strum', direction: 'up' },
    { beat: 2, kind: 'strum', direction: 'down' },
    { beat: 3.5, kind: 'strum', direction: 'up' },
  ],
  [
    { beat: 0, kind: 'strum', direction: 'down' },
    { beat: 1, kind: 'strum', direction: 'mute' },
    { beat: 2, kind: 'strum', direction: 'down' },
    { beat: 3, kind: 'strum', direction: 'mute' },
  ],
  [
    { beat: 0, kind: 'strum', direction: 'down' },
    { beat: 1, kind: 'strum', direction: 'down' },
    { beat: 2, kind: 'strum', direction: 'down' },
    { beat: 3, kind: 'strum', direction: 'up' },
  ],
];

export const ACOUSTIC_GUITAR_SYNC_CELLS: AcousticGuitarPhraseCell[] = [
  [
    { beat: 0, kind: 'strum', direction: 'down' },
    { beat: 0.75, kind: 'strum', direction: 'up' },
    { beat: 1.5, kind: 'strum', direction: 'down' },
    { beat: 2.75, kind: 'strum', direction: 'up' },
  ],
  [
    { beat: 0, kind: 'strum', direction: 'down' },
    { beat: 1.25, kind: 'strum', direction: 'down' },
    { beat: 2.5, kind: 'strum', direction: 'up' },
    { beat: 3.25, kind: 'strum', direction: 'mute' },
  ],
  [
    { beat: 0.5, kind: 'strum', direction: 'down' },
    { beat: 1.5, kind: 'strum', direction: 'up' },
    { beat: 2.25, kind: 'strum', direction: 'down' },
    { beat: 3.5, kind: 'strum', direction: 'up' },
  ],
];

export const ACOUSTIC_GUITAR_SPARSE_CELLS: AcousticGuitarPhraseCell[] = [
  [{ beat: 0, kind: 'strum', direction: 'down' }],
  [
    { beat: 0, kind: 'strum', direction: 'down' },
    { beat: 2.5, kind: 'strum', direction: 'up' },
  ],
  [
    { beat: 0, kind: 'finger', voice: 0 },
    { beat: 2, kind: 'finger', voice: 2 },
  ],
  [
    { beat: 1, kind: 'finger', voice: 2 },
    { beat: 3, kind: 'finger', voice: 1 },
  ],
  [
    { beat: 0, kind: 'rest' },
    { beat: 2, kind: 'strum', direction: 'down' },
  ],
];
