import type { ArrangementSection, MidiNoteEvent, TrackType } from '../common/types';
import { deterministicRange } from '../musicEngine/grooveHumanizer';
import { resolveTrackContinuityTier } from '../musicEngine/trackContinuity';

/** Note-level thinning — disabled for harmonic bed + groove (continuity backbone). */
export function applyDropouts(
  notes: MidiNoteEvent[],
  section: ArrangementSection,
  seed: string,
  trackType?: TrackType
): MidiNoteEvent[] {
  const tier =
    trackType !== undefined ? resolveTrackContinuityTier({ type: trackType }) : null;

  if (tier === 'foundation' || tier === 'rhythm') {
    return notes;
  }

  const density = deterministicRange(`${seed}:${section}:density`, 0, 1);

  return notes.filter((note) => {
    const r = deterministicRange(`${seed}:${note.time.toFixed(4)}:${note.midi}`, 0, 1);

    if (section === 'verse' && density > 0.5) {
      return r > 0.2;
    }

    if (section === 'chorus') {
      return r > 0.1;
    }

    if (section === 'intro') {
      return r > 0.4;
    }

    return true;
  });
}
