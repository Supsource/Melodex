import type { MusicProject } from '../../common/types';
import { applyMixToProject } from './applier';
import { applyGenreSynthPack } from './genreInstruments';
import { applyNeuralDrumRenderer } from '../neuralRender/drumStem';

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
  if (options.neuralDrums === false) return mixed;
  return applyNeuralDrumRenderer(mixed);
}
