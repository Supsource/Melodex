import type { MusicProject } from '../../common/types';
import { audioEngine } from './audioEngine';

export async function playProposalPreview(
  proposed: MusicProject,
  loop?: { startBar: number; endBar: number } | null
): Promise<void> {
  await audioEngine.playProposalPreview(proposed, loop);
}

export function haltProposalPlayback(): void {
  audioEngine.haltProposalPlayback();
}

export async function stopProposalPreview(): Promise<void> {
  await audioEngine.stopProposalPreview();
}
