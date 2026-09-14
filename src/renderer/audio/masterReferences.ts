/**
 * Per-genre mastering targets: LUFS, 6-band spectral balance, and vibe IR wet.
 * Mix Brain and the master bus read this; the vibe IR is a short glue convolution,
 * not a reverb.
 */

export type MasterGenre = 'lofi' | 'hiphop' | 'pop' | 'edm' | 'cinematic' | 'ambient' | 'jazz' | 'rock';

export type VibeIrId = 'lofi' | 'hiphop' | 'pop' | 'edm' | 'cinematic' | 'none';

export interface MasterReference {
  id: MasterGenre;
  label: string;
  targetLufs: number;
  vibeIr: VibeIrId;
  vibeWet: number;
  /** Target energy fractions: sub, low, lowMid, mid, highMid, air. */
  bands: [number, number, number, number, number, number];
}

export const MASTER_REFERENCES: Record<MasterGenre, MasterReference> = {
  lofi: {
    id: 'lofi',
    label: 'Lo-fi / chill',
    targetLufs: -14,
    vibeIr: 'lofi',
    vibeWet: 0.16,
    bands: [0.18, 0.22, 0.2, 0.18, 0.14, 0.08]
  },
  hiphop: {
    id: 'hiphop',
    label: 'Hip-hop / boom-bap',
    targetLufs: -12,
    vibeIr: 'hiphop',
    vibeWet: 0.12,
    bands: [0.22, 0.24, 0.16, 0.16, 0.14, 0.08]
  },
  pop: {
    id: 'pop',
    label: 'Pop instrumental',
    targetLufs: -12,
    vibeIr: 'pop',
    vibeWet: 0.1,
    bands: [0.14, 0.18, 0.2, 0.2, 0.18, 0.1]
  },
  edm: {
    id: 'edm',
    label: 'EDM / electronic',
    targetLufs: -9,
    vibeIr: 'edm',
    vibeWet: 0.08,
    bands: [0.24, 0.18, 0.14, 0.16, 0.16, 0.12]
  },
  cinematic: {
    id: 'cinematic',
    label: 'Cinematic / score',
    targetLufs: -16,
    vibeIr: 'cinematic',
    vibeWet: 0.18,
    bands: [0.16, 0.2, 0.22, 0.2, 0.14, 0.08]
  },
  ambient: {
    id: 'ambient',
    label: 'Ambient',
    targetLufs: -18,
    vibeIr: 'lofi',
    vibeWet: 0.22,
    bands: [0.12, 0.16, 0.22, 0.22, 0.16, 0.12]
  },
  jazz: {
    id: 'jazz',
    label: 'Jazz',
    targetLufs: -16,
    vibeIr: 'pop',
    vibeWet: 0.08,
    bands: [0.12, 0.2, 0.22, 0.22, 0.16, 0.08]
  },
  rock: {
    id: 'rock',
    label: 'Rock',
    targetLufs: -11,
    vibeIr: 'edm',
    vibeWet: 0.06,
    bands: [0.16, 0.2, 0.18, 0.2, 0.16, 0.1]
  }
};

export function masterGenreFromLabel(genre?: string): MasterGenre {
  const g = (genre ?? '').toLowerCase();
  if (g.includes('lofi') || g.includes('chill')) return 'lofi';
  if (g.includes('hip') || g.includes('trap') || g.includes('boom')) return 'hiphop';
  if (g.includes('edm') || g.includes('house') || g.includes('techno') || g.includes('dance')) return 'edm';
  if (g.includes('cinema') || g.includes('orchestr') || g.includes('score') || g.includes('epic')) return 'cinematic';
  if (g.includes('ambient') || g.includes('drone')) return 'ambient';
  if (g.includes('jazz')) return 'jazz';
  if (g.includes('rock')) return 'rock';
  if (g.includes('pop')) return 'pop';
  return 'lofi';
}

export function getMasterReference(genre?: string): MasterReference {
  return MASTER_REFERENCES[masterGenreFromLabel(genre)];
}
