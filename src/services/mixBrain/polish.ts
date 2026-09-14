import type { MusicProject } from '../../common/types';
import { applyMixToProject } from './applier';
import { applyGenreSynthPack } from './genreInstruments';
import { applyNeuralDrumRenderer } from '../neuralRender/drumStem';
import { applyGenerationQualityGate } from './qualityGate';

export function polishGeneratedProject(
  project: MusicProject,
  genre?: string,
  options: { neuralDrums?: boolean } = {}
): MusicProject {
  const g =
    genre ??
    (typeof project.metadata?.style === 'string' ? project.metadata.style : 'lofi');
  const packed = applyGenreSynthPack(project, g);
  const mixed = applyMixToProject(packed, { genre: g });
  const gated = applyGenerationQualityGate(mixed);
  const result = options.neuralDrums === false ? gated : applyNeuralDrumRenderer(gated);
  return {
    ...result,
    metadata: {
      ...result.metadata,
      polishApplied: true,
    },
  };
}
