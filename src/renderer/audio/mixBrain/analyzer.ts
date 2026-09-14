import { analyzeProjectMix, formatMixAnalysis, type MixAnalysis } from '../../../services/mixBrain/applier';
import { measureBs1770, sixBandEnergy, type Bs1770Measurement } from '../bs1770';
import { getMasterReference, masterGenreFromLabel } from '../masterReferences';
import type { MusicProject } from '../../../common/types';

export interface MixBrainReport extends MixAnalysis {
  summary: string;
  loudness?: Bs1770Measurement;
  spectrum?: number[];
  /** Per-band energy minus the genre target (positive = too much). */
  referenceDelta?: number[];
  targetLufs?: number;
}

export function analyzeMix(project: MusicProject, buffer?: AudioBuffer): MixBrainReport {
  const genre =
    (typeof project.metadata?.style === 'string' ? project.metadata.style : undefined) ??
    (typeof project.metadata?.mixBrainGenre === 'string' ? project.metadata.mixBrainGenre : 'lofi');
  const midi = analyzeProjectMix(project, genre);
  const ref = getMasterReference(genre);
  const report: MixBrainReport = {
    ...midi,
    summary: formatMixAnalysis(midi),
    targetLufs: ref.targetLufs
  };
  if (!buffer || buffer.length < 256) {
    return report;
  }
  const loudness = measureBs1770(buffer);
  const spectrum = sixBandEnergy(buffer);
  report.loudness = loudness;
  report.spectrum = spectrum;
  report.referenceDelta = spectrum.map((v, i) => v - (ref.bands[i] ?? 0));
  const lufsGap = loudness.integratedLufs - ref.targetLufs;
  if (Math.abs(lufsGap) > 1.5) {
    report.findings = [
      ...report.findings,
      {
        code: 'loudness.target',
        message:
          lufsGap > 0
            ? `Integrated ${loudness.integratedLufs.toFixed(1)} LUFS is hotter than the ${masterGenreFromLabel(genre)} target (${ref.targetLufs} LUFS).`
            : `Integrated ${loudness.integratedLufs.toFixed(1)} LUFS is quieter than the ${masterGenreFromLabel(genre)} target (${ref.targetLufs} LUFS).`,
        trackIds: [],
        severity: 'info'
      }
    ];
    report.summary = formatMixAnalysis(report);
  }
  return report;
}
