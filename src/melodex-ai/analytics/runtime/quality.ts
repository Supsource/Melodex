import type { CorpusDocument } from '../../corpus/document/types';
import type { AnalyticsOptions } from '../context/types';
import type {
  QualityFinding,
  QualityReport,
  QualityReportSummary,
} from '../findings/types';
import { collectNotes, clipCoverageRatio, estimateDurationTicks } from './collect';

const DEFAULT_USUAL_PITCH_MIN = 21;
const DEFAULT_USUAL_PITCH_MAX = 108;
const DEFAULT_SPARSE_THRESHOLD = 0.75;

function pushFinding(findings: QualityFinding[], finding: QualityFinding): void {
  findings.push(finding);
}

function countByCode(findings: readonly QualityFinding[]): QualityReportSummary {
  let missingMetadataCount = 0;
  let duplicateIdCount = 0;
  let sparseTimelineCount = 0;
  let emptyClipCount = 0;
  let invalidDistributionCount = 0;
  let unusualNoteRangeCount = 0;
  let customCount = 0;

  for (const f of findings) {
    switch (f.code) {
      case 'MISSING_METADATA':
        missingMetadataCount += 1;
        break;
      case 'DUPLICATE_ID':
        duplicateIdCount += 1;
        break;
      case 'SPARSE_TIMELINE':
        sparseTimelineCount += 1;
        break;
      case 'EMPTY_CLIP':
        emptyClipCount += 1;
        break;
      case 'INVALID_DISTRIBUTION':
        invalidDistributionCount += 1;
        break;
      case 'UNUSUAL_NOTE_RANGE':
        unusualNoteRangeCount += 1;
        break;
      default:
        customCount += 1;
        break;
    }
  }

  return {
    missingMetadataCount,
    duplicateIdCount,
    sparseTimelineCount,
    emptyClipCount,
    invalidDistributionCount,
    unusualNoteRangeCount,
    customCount,
    total: findings.length,
  };
}

function trackDuplicateIds(document: CorpusDocument, findings: QualityFinding[]): void {
  const seen = new Map<string, string>();

  const check = (id: string, path: string): void => {
    const prev = seen.get(id);
    if (prev !== undefined) {
      pushFinding(findings, {
        code: 'DUPLICATE_ID',
        severity: 'error',
        path,
        message: `Duplicate id "${id}" (also at ${prev})`,
        details: { id, previousPath: prev },
      });
    } else {
      seen.set(id, path);
    }
  };

  check(String(document.id), '/id');
  document.tracks.forEach((t, i) => check(String(t.id), `/tracks/${i}/id`));
  document.clips.forEach((c, i) => {
    check(String(c.id), `/clips/${i}/id`);
    if (c.content.kind === 'midi' || c.content.kind === 'hybrid') {
      c.content.notes.forEach((n, ni) =>
        check(String(n.id), `/clips/${i}/content/notes/${ni}/id`)
      );
      c.content.controls?.forEach((ev, ei) =>
        check(String(ev.id), `/clips/${i}/content/controls/${ei}/id`)
      );
    }
  });
  document.timeline.regions.forEach((r, i) =>
    check(String(r.id), `/timeline/regions/${i}/id`)
  );
  document.harmony.spans.forEach((s, i) =>
    check(String(s.id), `/harmony/spans/${i}/id`)
  );
  document.automation.forEach((lane, i) =>
    check(String(lane.id), `/automation/${i}/id`)
  );
}

/**
 * Produce quality metrics for a corpus document.
 * Observational only—does not mutate or validate schema correctness.
 */
export function analyzeQuality(
  document: CorpusDocument,
  options: AnalyticsOptions = {}
): QualityReport {
  const findings: QualityFinding[] = [];
  const usualMin = options.usualPitchMin ?? DEFAULT_USUAL_PITCH_MIN;
  const usualMax = options.usualPitchMax ?? DEFAULT_USUAL_PITCH_MAX;
  const reportEmpty = options.reportEmptyClips !== false;
  const sparseThreshold = options.sparseCoverageThreshold ?? DEFAULT_SPARSE_THRESHOLD;

  // Missing metadata
  const title = document.metadata.title?.trim() ?? '';
  if (title.length === 0) {
    pushFinding(findings, {
      code: 'MISSING_METADATA',
      severity: 'warning',
      path: '/metadata/title',
      message: 'Title is empty',
    });
  }
  if (!document.metadata.genreIds || document.metadata.genreIds.length === 0) {
    pushFinding(findings, {
      code: 'MISSING_METADATA',
      severity: 'info',
      path: '/metadata/genreIds',
      message: 'No genreIds on metadata',
    });
  }
  if (!document.metadata.moodIds || document.metadata.moodIds.length === 0) {
    pushFinding(findings, {
      code: 'MISSING_METADATA',
      severity: 'info',
      path: '/metadata/moodIds',
      message: 'No moodIds on metadata',
    });
  }

  trackDuplicateIds(document, findings);

  // Sparse timeline
  const durationTicks = estimateDurationTicks(document);
  const coverage = clipCoverageRatio(document, durationTicks);
  if (
    durationTicks > 0 &&
    document.clips.length > 0 &&
    coverage < 1 - sparseThreshold
  ) {
    pushFinding(findings, {
      code: 'SPARSE_TIMELINE',
      severity: 'warning',
      path: '/timeline',
      message: `Clip coverage ${coverage.toFixed(3)} is below threshold (sparse)`,
      details: { coverage, durationTicks, sparseThreshold },
    });
  }
  if (
    durationTicks > 0 &&
    document.timeline.tempoSpans.length === 0 &&
    document.timeline.defaultBpm === undefined
  ) {
    pushFinding(findings, {
      code: 'SPARSE_TIMELINE',
      severity: 'warning',
      path: '/timeline/tempoSpans',
      message: 'No tempo spans and no defaultBpm',
    });
  }

  // Empty clips
  if (reportEmpty) {
    document.clips.forEach((clip, i) => {
      const path = `/clips/${i}`;
      if (clip.content.kind === 'empty') {
        pushFinding(findings, {
          code: 'EMPTY_CLIP',
          severity: 'info',
          path,
          message: `Empty clip ${String(clip.id)}`,
        });
      } else if (
        (clip.content.kind === 'midi' || clip.content.kind === 'hybrid') &&
        clip.content.notes.length === 0
      ) {
        pushFinding(findings, {
          code: 'EMPTY_CLIP',
          severity: 'warning',
          path: `${path}/content/notes`,
          message: `${clip.content.kind} clip has zero notes`,
        });
      }
    });
  }

  // Pitch / velocity distributions + unusual ranges
  const notes = collectNotes(document);
  let pitchSum = 0;
  let velocitySum = 0;
  for (const { note, path } of notes) {
    pitchSum += 1;
    velocitySum += 1;

    if (note.pitch < 0 || note.pitch > 127) {
      pushFinding(findings, {
        code: 'INVALID_DISTRIBUTION',
        severity: 'error',
        path: `${path}/pitch`,
        message: `Pitch ${note.pitch} outside MIDI [0, 127]`,
        details: { pitch: note.pitch },
      });
    } else if (note.pitch < usualMin || note.pitch > usualMax) {
      pushFinding(findings, {
        code: 'UNUSUAL_NOTE_RANGE',
        severity: 'info',
        path: `${path}/pitch`,
        message: `Pitch ${note.pitch} outside usual range [${usualMin}, ${usualMax}]`,
        details: { pitch: note.pitch, usualMin, usualMax },
      });
    }

    if (note.velocity < 0 || note.velocity > 127) {
      pushFinding(findings, {
        code: 'INVALID_DISTRIBUTION',
        severity: 'error',
        path: `${path}/velocity`,
        message: `Velocity ${note.velocity} outside [0, 127]`,
        details: { velocity: note.velocity },
      });
    }
  }

  // Sanity: counts should match note list length (always true here; kept for extension hooks)
  if (pitchSum !== notes.length || velocitySum !== notes.length) {
    pushFinding(findings, {
      code: 'INVALID_DISTRIBUTION',
      severity: 'error',
      path: '/clips',
      message: 'Internal pitch/velocity sample count mismatch',
    });
  }

  // Stable order: by path then code
  findings.sort((a, b) => {
    const p = a.path.localeCompare(b.path);
    if (p !== 0) return p;
    return a.code.localeCompare(b.code);
  });

  return {
    findings,
    summary: countByCode(findings),
  };
}

/** Build a QualityReport from an arbitrary findings list (sorted + summarized). */
export function qualityReportFromFindings(
  findingsInput: readonly QualityFinding[]
): QualityReport {
  const findings = [...findingsInput].sort((a, b) => {
    const p = a.path.localeCompare(b.path);
    if (p !== 0) return p;
    return a.code.localeCompare(b.code);
  });
  return {
    findings,
    summary: countByCode(findings),
  };
}

/** Merge many quality reports into one aggregated report (findings concatenated, sorted). */
export function aggregateQualityReports(
  reports: readonly QualityReport[]
): QualityReport {
  const findings: QualityFinding[] = [];
  for (const r of reports) {
    findings.push(...r.findings);
  }
  return qualityReportFromFindings(findings);
}
