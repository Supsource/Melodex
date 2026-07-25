import type { CorpusDocument } from '../../corpus/document/types';
import type { CorpusMetrics } from '../reports/types';
import type { TempoSummary } from '../metrics/types';
import { collectNotes, estimateDurationTicks } from './collect';
import {
  buildCountDistribution,
  emptyDistribution,
  incrementCount,
  summarizeNumbers,
} from './helpers';

function tempoSummary(document: CorpusDocument): TempoSummary {
  const bpms: number[] = [];
  for (const span of document.timeline.tempoSpans) {
    bpms.push(span.bpm);
  }
  const defaultBpm = document.timeline.defaultBpm;
  if (defaultBpm !== undefined && document.timeline.tempoSpans.length === 0) {
    bpms.push(defaultBpm);
  }

  const bpm = summarizeNumbers(bpms);
  if (defaultBpm !== undefined) {
    return {
      spanCount: document.timeline.tempoSpans.length,
      defaultBpm,
      bpm,
    };
  }
  return {
    spanCount: document.timeline.tempoSpans.length,
    bpm,
  };
}

/** Pure corpus metric extraction (no quality / custom). */
export function computeCorpusMetrics(document: CorpusDocument): CorpusMetrics {
  const notes = collectNotes(document);
  const pitchMap = new Map<string, number>();
  const velocityMap = new Map<string, number>();
  for (const { note } of notes) {
    incrementCount(pitchMap, String(note.pitch));
    incrementCount(velocityMap, String(note.velocity));
  }

  const instrumentMap = new Map<string, number>();
  const roleMap = new Map<string, number>();
  for (const track of document.tracks) {
    incrementCount(roleMap, String(track.role));
    const inst =
      track.instrumentId === null ? 'null' : String(track.instrumentId);
    incrementCount(instrumentMap, inst);
  }

  const sectionMap = new Map<string, number>();
  for (const region of document.timeline.regions) {
    incrementCount(sectionMap, region.kind);
  }

  return {
    noteCount: notes.length,
    trackCount: document.tracks.length,
    clipCount: document.clips.length,
    durationTicks: estimateDurationTicks(document),
    tempo: tempoSummary(document),
    pitchDistribution:
      pitchMap.size === 0 ? emptyDistribution() : buildCountDistribution(pitchMap),
    velocityDistribution:
      velocityMap.size === 0
        ? emptyDistribution()
        : buildCountDistribution(velocityMap),
    instrumentUsage:
      instrumentMap.size === 0
        ? emptyDistribution()
        : buildCountDistribution(instrumentMap),
    roleUsage:
      roleMap.size === 0 ? emptyDistribution() : buildCountDistribution(roleMap),
    sectionUsage:
      sectionMap.size === 0
        ? emptyDistribution()
        : buildCountDistribution(sectionMap),
  };
}
