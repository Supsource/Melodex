/** Onsets in beats inside a 2-bar (8-beat) window. Silence is implied by missing beats. */
export const SITAR_RHYTHM_CELLS: number[][] = [
  [0, 4],
  [0, 3, 6],
  [1.5, 4],
  [0, 2.5, 6],
  [2, 6.5],
  [0.5, 4, 5.5],
  [0, 6],
  [1.5, 3, 6.5],
  [0, 1.5, 4],
  [3, 6],
  [0.75, 4],
  [2, 3.5, 7],
];

export const SITAR_SYNC_CELLS: number[][] = [
  [0.5, 2, 5.5],
  [1.5, 3.5, 6],
  [0.75, 2.5, 6.5],
  [1, 4.5],
];

export const SITAR_PICKUP_CELLS: number[][] = [
  [3.75, 4, 6],
  [1.75, 4],
  [7.5],
];

/** Melodic interval shapes in semitones from the previous note. */
export const SITAR_INTERVAL_SHAPES: number[][] = [
  [0, -2, -3],
  [-2, -1, 0],
  [0, 2, -1],
  [-3, -2],
  [0, -5, -2],
  [2, 0, -2],
  [-1, 0, -3],
  [0, 3, -1],
  [-2, 0],
  [5, -2, -3],
];

export const SITAR_ENDING_INTERVALS = [0, -2, -5, -7, 3] as const;
