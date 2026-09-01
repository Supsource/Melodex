import type { ProducerBrainReport } from '../../../melodex-ai/producer-brain-report';
import type { MusicProject } from '@common/types';
import { computeArrangementMetricsFromMusicProject } from '../../../melodex-ai/arrangement-metrics';
import { reportFromProject } from '../../../melodex-ai/producer-brain-report';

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

function formatSource(source: ProducerBrainReport['source'], report: ProducerBrainReport): string {
  if (source === 'tansen') {
    const remoteHint =
      (typeof report.device === 'string' && /remote/i.test(report.device)) ||
      (typeof report.checkpoint === 'string' && /remote/i.test(report.checkpoint));
    return remoteHint ? 'Tansen remote' : 'Tansen';
  }
  if (source === 'hybrid') return 'Hybrid (Tansen + recipe)';
  if (source === 'pfm') return 'PFM';
  if (source === 'fallback') return 'fallback';
  return source;
}

function formatLayerSource(value: string | boolean | undefined, recipeDefault?: string): string {
  if (value === true || value === 'model_generated') return 'model_generated';
  if (value === false) return 'recipe';
  if (typeof value === 'string' && value.length > 0) return value;
  return recipeDefault ?? '—';
}

function roleLabel(role: string): string {
  if (role === 'lead') return 'Melody (lead)';
  if (role === 'harmony') return 'Chords (harmony)';
  if (role === 'texture') return 'Pads (texture)';
  return role;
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

  const padFxSource =
    report.tracks?.find((t) => t.role === 'texture' || t.role === 'fx')?.source ?? 'recipe';

  return (
    <div className="space-y-2 px-3 py-2">
      <div className="text-[11px] font-semibold uppercase tracking-[0.14em] text-white/75">
        Producer Brain Report
      </div>
      <p className="text-[10px] leading-4 text-white/35">
        Internal model-quality diagnostics — not shown to end users. Instrument names come from
        ProductionPlan / instrumentSelector, not Tansen.
      </p>

      <Row label="Source" value={formatSource(report.source, report)} />
      <Row label="Generation source" value={report.generationSource ?? report.source} />
      {report.tansenVersion ? <Row label="Tansen version" value={report.tansenVersion} /> : null}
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
        label="Melody"
        value={formatLayerSource(report.melodySource)}
      />
      <Row label="Bass" value={formatLayerSource(report.bassFromModel)} />
      <Row label="Chords" value={formatLayerSource(report.chordsFromModel)} />
      <Row label="Drums" value={formatLayerSource(report.drumsSource, 'recipe')} />
      <Row label="Pads / FX" value={formatLayerSource(padFxSource, 'recipe')} />
      <Row
        label="Ownership %"
        value={
          report.ownershipPct !== undefined
            ? `${report.ownershipPct}% (lead ${report.leadOwnershipPct ?? '—'}%)`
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
        Tracks (role / instrument / notes)
      </div>
      {(report.tracks ?? []).map((t) => (
        <div key={`${t.name}-${t.role}`} className="text-[10px] text-white/65">
          <span className="text-white/85">{t.name}</span>
          <span className="text-white/35"> · {roleLabel(t.role)}</span>
          {t.instrumentId ? (
            <span className="text-white/35"> · {t.instrumentId}</span>
          ) : null}
          <span className="text-white/50"> · {t.source ?? '—'}</span>
        </div>
      ))}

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
