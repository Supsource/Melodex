export type MutationKey = 'energy' | 'emotional' | 'ambient' | 'harderDrums' | 'softer' | 'groove';

export const styleMutations: Record<MutationKey, string> = {
    energy:
        'Increase the overall energy of the track while preserving the current structure and harmony.',
    emotional:
        'Make the harmony more emotional using richer chords and softer dynamics.',
    ambient:
        'Reduce percussion density and introduce atmospheric pads to make the track more ambient.',
    harderDrums:
        'Make the drums punchier by increasing kick and snare velocity and adding rhythmic accents.',
    softer:
        'Reduce the intensity and make the track softer by lowering velocities and simplifying patterns.',
    groove:
        'Increase rhythmic groove and swing in the drums and bass while keeping the current arrangement.'
};

export const MUTATION_LABELS: Record<MutationKey, string> = {
    energy: 'More Energy',
    emotional: 'More Emotional',
    ambient: 'More Ambient',
    harderDrums: 'Harder Drums',
    softer: 'Softer',
    groove: 'More Groove'
};

export const MUTATION_KEYS: MutationKey[] = Object.keys(styleMutations) as MutationKey[];
