import type {
  CorpusAnalyticsReport,
  DatasetAnalyticsReport,
  AnalyticsReport,
} from '../reports/types';
import type { QualityReport } from '../findings/types';
import type { CountDistribution, NumericSummary, TempoSummary } from '../metrics/types';

function formatDistribution(label: string, dist: CountDistribution, maxEntries = 12): string {
  const entries = Object.entries(dist.counts);
  if (entries.length === 0) {
    return `${label}: (none)`;
  }
  const shown = entries.slice(0, maxEntries).map(([k, v]) => `${k}=${v}`);
  const more =
    entries.length > maxEntries ? ` … +${entries.length - maxEntries} more` : '';
  return `${label}: ${shown.join(', ')}${more} (unique=${dist.unique}, total=${dist.total})`;
}

function formatNumeric(label: string, n: NumericSummary): string {
  if (n.count === 0) return `${label}: (empty)`;
  const parts = [`n=${n.count}`];
  if (n.min !== undefined) parts.push(`min=${n.min}`);
  if (n.max !== undefined) parts.push(`max=${n.max}`);
  if (n.mean !== undefined) parts.push(`mean=${round(n.mean)}`);
  return `${label}: ${parts.join(', ')}`;
}

function formatTempo(tempo: TempoSummary): string {
  const def =
    tempo.defaultBpm !== undefined ? `, defaultBpm=${tempo.defaultBpm}` : '';
  return `tempo: spans=${tempo.spanCount}${def}; ${formatNumeric('bpm', tempo.bpm)}`;
}

function round(n: number): string {
  return (Math.round(n * 1000) / 1000).toString();
}

function formatQuality(quality: QualityReport): string {
  const s = quality.summary;
  const lines = [
    `quality findings: ${s.total}`,
    `  missingMetadata=${s.missingMetadataCount}, duplicates=${s.duplicateIdCount}, sparse=${s.sparseTimelineCount}`,
    `  emptyClips=${s.emptyClipCount}, invalidDist=${s.invalidDistributionCount}, unusualRange=${s.unusualNoteRangeCount}, custom=${s.customCount}`,
  ];
  for (const f of quality.findings.slice(0, 8)) {
    lines.push(`  - [${f.severity}/${f.code}] ${f.path}: ${f.message}`);
  }
  if (quality.findings.length > 8) {
    lines.push(`  … +${quality.findings.length - 8} more findings`);
  }
  return lines.join('\n');
}

/** Human-readable summary of a corpus analytics report. */
export function formatCorpusReport(report: CorpusAnalyticsReport): string {
  const m = report.metrics;
  const lines = [
    `Corpus analytics: ${String(report.documentId)} (schema ${report.schemaVersion})`,
    `counts: tracks=${m.trackCount}, clips=${m.clipCount}, notes=${m.noteCount}, durationTicks=${m.durationTicks}`,
    formatTempo(m.tempo),
    formatDistribution('pitch', m.pitchDistribution),
    formatDistribution('velocity', m.velocityDistribution),
    formatDistribution('instruments', m.instrumentUsage),
    formatDistribution('roles', m.roleUsage),
    formatDistribution('sections', m.sectionUsage),
    formatQuality(report.quality),
  ];
  if (report.custom.length > 0) {
    lines.push(`custom modules: ${report.custom.map((c) => c.moduleId).join(', ')}`);
  }
  return lines.join('\n');
}

/** Human-readable summary of a dataset analytics report. */
export function formatDatasetReport(report: DatasetAnalyticsReport): string {
  const m = report.metrics;
  const lines = [
    `Dataset analytics: ${m.documentCount} documents (schema ${report.schemaVersion})`,
    `averages: tracks=${round(m.averages.tracks)}, clips=${round(m.averages.clips)}, notes=${round(m.averages.notes)}, durationTicks=${round(m.averages.durationTicks)}`,
    `totals: tracks=${m.totals.tracks}, clips=${m.totals.clips}, notes=${m.totals.notes}, durationTicks=${m.totals.durationTicks}`,
    formatDistribution('genres', m.genreDistribution),
    formatDistribution('moods', m.moodDistribution),
    formatDistribution('instrument coverage', m.instrumentCoverage),
    formatDistribution('chord coverage', m.chordCoverage),
    formatDistribution('section coverage', m.sectionCoverage),
    formatQuality(report.quality),
  ];
  if (report.custom.length > 0) {
    lines.push(`custom modules: ${report.custom.map((c) => c.moduleId).join(', ')}`);
  }
  return lines.join('\n');
}

/** Dispatch human summary by report kind. */
export function formatAnalyticsReport(report: AnalyticsReport): string {
  return report.kind === 'corpus'
    ? formatCorpusReport(report)
    : formatDatasetReport(report);
}
