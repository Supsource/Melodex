export interface BrassPhrase {
  name: string;
  intervals: number[];
  rhythm: number[];
}

export const brassPhrases: BrassPhrase[] = [
  { name: 'fanfare-rise', intervals: [0, 4, 7, 12], rhythm: [0, 0.5, 1, 1.5] },
  { name: 'hero-stab', intervals: [0, 7, 12], rhythm: [0, 0.25, 1.5] },
  { name: 'march-hook', intervals: [0, 2, 4, 7], rhythm: [0, 0.5, 1, 2] },
  { name: 'stab-up', intervals: [0, 3, 7], rhythm: [0, 1.5] },
  { name: 'power-fifth', intervals: [0, 7], rhythm: [0, 2] },
  { name: 'triplet-blast', intervals: [0, 4, 7, 4], rhythm: [0, 0.33, 0.66, 1] },
  { name: 'swell-line', intervals: [0, 2, 4, 5, 7], rhythm: [0, 0.75, 1.5, 2.25, 3] },
  { name: 'call-fanfare', intervals: [7, 5, 4, 0], rhythm: [0, 0.5, 1, 2] },
  { name: 'sync-stab', intervals: [0, 7, 10], rhythm: [0.5, 1.5, 2.5] },
  { name: 'low-brass', intervals: [-12, -8, -5, 0], rhythm: [0, 1, 2, 3] },
  { name: 'horn-quartet', intervals: [0, 3, 7, 10], rhythm: [0, 0, 0, 0] },
  { name: 'trumpet-leap', intervals: [0, 7, 12, 7], rhythm: [0, 0.5, 1, 2] },
  { name: 'trombone-slide', intervals: [0, -2, -3, 0], rhythm: [0, 0.75, 1.5, 2.5] },
  { name: 'brass-octave', intervals: [0, 0, 12, 12], rhythm: [0, 1, 2, 3] },
  { name: 'staccato-stack', intervals: [0, 4, 7, 11], rhythm: [0, 0.5, 1, 1.5] },
  { name: 'anthem-peak', intervals: [4, 7, 11, 14], rhythm: [0, 0.5, 1, 1.75] },
  { name: 'brass-fall', intervals: [12, 7, 4, 0], rhythm: [0, 0.5, 1, 1.5] },
  { name: 'double-hit', intervals: [0, 7, 0, 7], rhythm: [0, 0.25, 2, 2.25] },
  { name: 'minor-stab', intervals: [0, 3, 7], rhythm: [0, 2] },
  { name: 'brass-swell', intervals: [0, 2, 4, 7, 9], rhythm: [0, 1, 2, 3, 3.5] },
  { name: 'fanfare-tail', intervals: [7, 9, 12], rhythm: [0, 0.5, 1.25] },
  { name: 'brass-punch', intervals: [0, 5, 7], rhythm: [0, 0.5] },
  { name: 'section-hit', intervals: [0, 7, 12, 19], rhythm: [0, 0, 0, 0] },
  { name: 'brass-motif', intervals: [0, 2, 3, 5, 7], rhythm: [0, 0.5, 1, 1.5, 2.5] },
  { name: 'brass-answer', intervals: [7, 5, 3, 2, 0], rhythm: [0, 0.5, 1, 1.5, 2] }
];
