/**
 * Phase 5 — map corpus volume automation points onto track activation weights.
 * Full visual automation lanes remain deferred; this gives arrangement masks
 * an audible path via Track.activation (section presence).
 */

import type { ArrangementSection, MusicProject, Track } from '../../common/types';

const SECTION_ORDER: ArrangementSection[] = [
  'intro',
  'verse',
  'chorus',
  'bridge',
  'outro',
];

/**
 * Apply corpusAutomation metadata (if present) as coarse per-section activation.
 */
export function applyCorpusAutomationToTracks(project: MusicProject): MusicProject {
  const auto = project.metadata?.corpusAutomation;
  if (!Array.isArray(auto) || auto.length === 0) {
    return project;
  }

  const tracks: Track[] = project.tracks.map((track) => {
    const lane = auto.find(
      (a) =>
        a &&
        typeof a === 'object' &&
        String((a as { trackId?: string }).trackId ?? '').includes(track.id.slice(0, 8)),
    ) as { points?: Array<{ tick?: number; value?: number }> } | undefined;
    if (!lane?.points?.length) return track;

    const avg =
      lane.points.reduce((s, p) => s + Number(p.value ?? 1), 0) / lane.points.length;
    const weight = avg >= 0.5 ? 1 : 0.2;
    const activation: NonNullable<Track['activation']> = {};
    for (const sec of SECTION_ORDER) {
      activation[sec] = weight;
    }

    return {
      ...track,
      activation,
      activationProfile: { ...activation },
    };
  });

  return { ...project, tracks, updatedAt: new Date().toISOString() };
}
