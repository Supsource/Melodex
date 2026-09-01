import type { ProducerBrainReport } from '../../../melodex-ai/producer-brain-report';
import type { MusicProject } from '@common/types';
import { computeArrangementMetricsFromMusicProject } from '../../../melodex-ai/arrangement-metrics';
import {
  buildProducerBrainReport,
  resolveProducerBrainSource,
} from '../../../melodex-ai/producer-brain-report';

function asReport(raw: unknown): ProducerBrainReport | null {
  if (!raw || typeof raw !== 'object') return null;
  const o = raw as Record<string, unknown>;
  const source = resolveProducerBrainSource(o.source);
  if (o.version !== 1 && o.version !== '1' && source === 'unknown') {
    return null;
  }
  return raw as ProducerBrainReport;
}

function reportFromProject(project: MusicProject): ProducerBrainReport {
  const stored = asReport(project.metadata?.producerBrainReport);
  if (stored) {
    return stored;
  }
  const md = project.metadata ?? {};
  const source = resolveProducerBrainSource(md.generationSource);
  return buildProducerBrainReport({
    source,
    project,
    extraWarnings:
      source === 'unknown'
        ? ['Report synthesized from project (no live PFM metadata)']
        : ['Report reconstructed from project provenance metadata'],
    ...(typeof md.melodySource === 'string' ? { melodySource: md.melodySource } : {}),
    ...(typeof md.device === 'string' ? { device: md.device } : {}),
    ...(typeof md.checkpoint === 'string' ? { checkpoint: md.checkpoint } : {}),
    ...(typeof md.bassFromModel === 'boolean' ? { bassFromModel: md.bassFromModel } : {}),
  });
}

function Row({ label, value }: { label: string; value: string | number }) {
  return (
    <div className="flex items-start justify-between gap-2 border-b border-white/[0.04] py-1">
      <span className="text-[10px] uppercase tracking-wide text-white/40">{label}</span>
      <span className="max-w-[58%] text-right font-mono text-[10px] text-white/80 break-all">
        {value}
      </span>
    </div>
  );
}

/**
 * Internal Producer Brain debugging inspector — not an end-user surface.
 */
export function ProducerBrainInspector({ project }: { project: MusicProject | null }) {
  if (!project) {
    return (
      <div className="px-3 py-4 text-[11px] text-muted-foreground">
        No project loaded.
      </div>
    );
  }

  const report = reportFromProject(project);

  const metrics =
    report.arrangement ?? computeArrangementMetricsFromMusicProject(project);

  return (
    <div className="space-y-2 px-3 py-2">
      <div className="text-[11px] font-semibold uppercase tracking-[0.14em] text-white/75">
        Producer Brain Report
      </div>
      <p className="text-[10px] leading-4 text-white/35">
        Internal model-quality diagnostics — not shown to end users.
      </p>

      <Row label="Source" value={report.source} />
      {report.source === 'fallback' ? (
        <div className="rounded border border-amber-500/40 bg-amber-500/10 px-2 py-1 text-[10px] text-amber-100/90">
          Rule-composer fallback — not Producer Brain PFM. Do not treat as model
          authorship.
        </div>
      ) : null}
      {report.melodySource === 'fallback_template' ? (
        <div className="rounded border border-amber-500/40 bg-amber-500/10 px-2 py-1 text-[10px] text-amber-100/90">
          Melody is degraded (template fallback)
          {report.melodyFallbackReason ? `: ${report.melodyFallbackReason}` : ''}.
        </div>
      ) : null}
      <Row
        label="Ownership %"
        value={
          report.ownershipPct !== undefined
            ? `${report.ownershipPct}% (lead ${report.leadOwnershipPct ?? '—'}%)`
            : '—'
        }
      />
      <Row
        label="Bass from model"
        value={
          report.bassFromModel === true
            ? 'Yes'
            : report.bassFromModel === false
              ? 'No'
              : '—'
        }
      />
      <Row
        label="Checkpoint"
        value={report.checkpoint ? report.checkpoint.split('/').slice(-3).join('/') : '—'}
      />
      <Row label="Device" value={report.device ?? '—'} />
      <Row
        label="Inference"
        value={
          report.inferenceMs !== undefined
            ? `${(report.inferenceMs / 1000).toFixed(2)} s`
            : '—'
        }
      />
      <Row label="Tracks" value={report.trackCount} />
      <Row label="Clips" value={report.clipCount} />
      <Row label="Notes" value={report.noteCount} />
      <Row label="Bars" value={report.bars} />
      <Row label="Validation" value={report.validationScore ?? '—'} />
      <Row
        label="Melody Source"
        value={
          report.melodySource === 'model_generated'
            ? 'Model Generated'
            : report.melodySource === 'fallback_template'
              ? 'Fallback Template'
              : report.melodySource === 'absent'
                ? 'Absent'
                : report.melodySource ?? '—'
        }
      />
      <Row label="Phrase count" value={report.phraseMetrics?.phraseCount ?? '—'} />
      <Row label="Motifs" value={report.phraseMetrics?.motifCount ?? report.motifCount} />
      <Row
        label="Repeated motifs"
        value={report.phraseMetrics?.repeatedMotifs ?? report.motifReuse}
      />
      <Row
        label="Phrase lengths"
        value={
          report.phraseMetrics?.phraseLengthsBeats?.length
            ? report.phraseMetrics.phraseLengthsBeats.map((b) => `${b}b`).join(', ')
            : '—'
        }
      />
      <Row
        label="Phrase similarity"
        value={
          report.phraseMetrics
            ? report.phraseMetrics.phraseSimilarity.toFixed(2)
            : '—'
        }
      />
      <Row
        label="Phrase diversity"
        value={
          report.phraseMetrics
            ? report.phraseMetrics.phraseDiversity.toFixed(2)
            : '—'
        }
      />
      <Row
        label="Cadences"
        value={
          report.phraseMetrics?.cadenceLocations?.length
            ? report.phraseMetrics.cadenceLocations.join(', ')
            : '—'
        }
      />
      <Row
        label="Phrase form"
        value={report.phraseForm?.length ? report.phraseForm.join(' → ') : '—'}
      />
      <Row label="Arrangement" value={report.arrangementScore} />
      <Row label="Motif reuse (arr)" value={report.motifReuse} />
      <Row label="Transition" value={report.transitionScore} />
      <Row label="Repetition" value={report.repetitionScore} />
      <Row label="Harmony" value={report.harmonyConsistency} />
      <Row label="Harmony sum" value={report.harmonySummary || '—'} />
      <Row label="Note density" value={report.noteDensity} />
      <Row label="Vel variance" value={report.velocityVariance} />

      <div className="pt-2 text-[10px] font-semibold uppercase tracking-wide text-white/50">
        Active bars / track
      </div>
      {(report.activeSectionsPerTrack.length
        ? report.activeSectionsPerTrack
        : metrics.activeBarsPerTrack
      ).map((t) => (
        <div key={`${t.trackName}-${t.role}`} className="text-[10px] text-white/65">
          <span className="text-white/85">{t.trackName}</span>
          <span className="text-white/35"> · {t.role} · </span>
          {t.activeBarCount} bars
          {t.activeBars.length > 0 ? (
            <span className="text-white/30"> ({t.activeBars.slice(0, 8).join(',')})</span>
          ) : null}
        </div>
      ))}

      {report.generationWarnings.length > 0 ? (
        <div className="pt-2">
          <div className="text-[10px] font-semibold uppercase tracking-wide text-amber-200/70">
            Warnings
          </div>
          <ul className="mt-1 list-disc space-y-0.5 pl-4 text-[10px] text-amber-100/70">
            {report.generationWarnings.map((w) => (
              <li key={w}>{w}</li>
            ))}
          </ul>
        </div>
      ) : null}
    </div>
  );
}
