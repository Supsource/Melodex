export interface GuitarFigure {
  name: string;
  beats: number[];
  fingerpick: boolean;
}

export const guitarFigures: GuitarFigure[] = [
  { name: 'down-down-up', beats: [0, 1, 2.5], fingerpick: false },
  { name: 'folk-strum', beats: [0, 0.5, 1.5, 2, 3], fingerpick: false },
  { name: 'ballad-eighths', beats: [0, 0.5, 1, 1.5, 2, 2.5, 3, 3.5], fingerpick: true },
  { name: 'rock-power', beats: [0, 2], fingerpick: false },
  { name: 'syncopated-skip', beats: [0, 1.5, 2.75, 3.25], fingerpick: false },
  { name: 'finger-arpeggio', beats: [0, 0.25, 0.5, 0.75], fingerpick: true },
  { name: 'country-bounce', beats: [0, 1.25, 2, 3.5], fingerpick: false },
  { name: 'latin-fan', beats: [0, 0.66, 1.33, 2, 2.66, 3.33], fingerpick: true },
  { name: 'half-time-strum', beats: [0, 2.5], fingerpick: false },
  { name: 'triplet-rake', beats: [0, 0.33, 0.66, 2], fingerpick: true },
  { name: 'offbeat-chop', beats: [0.5, 1.5, 2.5, 3.5], fingerpick: false },
  { name: 'classical-roll', beats: [0, 0.2, 0.4, 0.6, 1.5, 2.5], fingerpick: true },
  { name: 'shuffle-strum', beats: [0, 0.66, 1.33, 2.66], fingerpick: false },
  { name: 'palm-muted', beats: [0, 0.5, 1, 1.5, 2, 2.5, 3, 3.5], fingerpick: false },
  { name: 'sparse-fingerpick', beats: [0, 1.5, 3], fingerpick: true },
  { name: 'driving-eighths', beats: [0, 0.5, 1, 1.5, 2, 2.5, 3, 3.5], fingerpick: false },
  { name: 'waltz-pattern', beats: [0, 1.33, 2.66], fingerpick: true },
  { name: 'reggae-skip', beats: [0.5, 1.5, 2.5], fingerpick: false },
  { name: 'bossa-comp', beats: [0, 1.5, 2, 3.5], fingerpick: true },
  { name: 'acoustic-gallop', beats: [0, 0.75, 1.5, 2.25, 3], fingerpick: false }
];
