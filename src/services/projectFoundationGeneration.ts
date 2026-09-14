/**
 * Project Foundation Model orchestration for live Melodex generation.
 *
 * Prompt → Planner → ProductionPlan → Tansen/PFM sidecar → Generation Validation → open / fallback.
 * The model never sees Gemini types — only ProductionPlan.
 * create_song stays fail-closed on core-music until legal hold + quality gates lift
 * (`training/tansen_gates.py` `default_create_song_uses_tansen()`).
 */

import type {
  IpcResult,
  JsonValue,
  MusicAction,
  MusicProject,
  ProjectFoundationGenerateRequest,
  ProjectFoundationGenerateResult,
} from '../common/types';
import { corpusDocumentToMusicProject } from '../melodex-ai/studio-bridge';
import { polishGeneratedProject } from './mixBrain/polish';
import { applyCorpusAutomationToTracks } from '../melodex-ai/studio-bridge/applyCorpusAutomation';
import type { CorpusDocument } from '../melodex-ai/corpus';
import {
  buildProductionPlanFromCreateSong,
  ideaBarsFromStructure,
  PRODUCTION_PLAN_MAX_BARS,
  type ProductionPlan,
  type ProductionPlanPlannerMeta,
} from '../melodex-ai/production-plan';
import {
  validateGeneratedProject,
  type GenerationValidationReport,
} from '../melodex-ai/generation-validation';
import { buildProducerBrainReport, resolveProducerBrainSource } from '../melodex-ai/producer-brain-report';
import type {
  BuildProducerBrainReportInput,
  ProducerBrainReport,
} from '../melodex-ai/producer-brain-report';
import {
  LAUNCH_BASELINE_SKIP_TANSEN,
  LAUNCH_GENERATION_BASELINE,
} from './launchGenerationBaseline';

export type ProjectFoundationIpcFn = (
  request: ProjectFoundationGenerateRequest,
) => Promise<IpcResult<ProjectFoundationGenerateResult | null>>;

export interface GenerateFromProductionPlanResult {
  source: 'pfm' | 'fallback';
  project: MusicProject | null;
  corpusDocument?: CorpusDocument;
  validation?: GenerationValidationReport;
  inferenceMs?: number;
  fallbackReason?: string;
  productionPlan: ProductionPlan;
  producerBrainReport?: ProducerBrainReport;
}

function isCorpusDocument(raw: unknown): raw is CorpusDocument {
  if (!raw || typeof raw !== 'object') return false;
  const o = raw as Record<string, unknown>;
  return (
    typeof o.id === 'string' &&
    Array.isArray(o.tracks) &&
    Array.isArray(o.clips) &&
    o.timeline !== undefined
  );
}

function logProducerBrain(lines: string[]): void {
  for (const line of lines) {
    console.log(`[ProducerBrain] ${line}`);
  }
}

/**
 * Run PFM from a ProductionPlan. Returns source='fallback' when checkpoint/sidecar/
 * validation fails — caller must run the rule composer.
 */
export async function generateFromProductionPlan(
  plan: ProductionPlan,
  options: {
    checkpoint?: string | null;
    generate?: ProjectFoundationIpcFn;
    /** Test-only: run Tansen/PFM even while the launch baseline skips it. */
    allowTansen?: boolean;
  } = {},
): Promise<GenerateFromProductionPlanResult> {
  logProducerBrain(['Loading Producer Brain...']);

  if (LAUNCH_GENERATION_BASELINE && options.allowTansen !== true) {
    logProducerBrain([
      'Launch baseline: skipping Tansen (16-bar idea cannot satisfy full-song coverage). Using core-music.',
    ]);
    return {
      source: 'fallback',
      project: null,
      productionPlan: plan,
      fallbackReason: LAUNCH_BASELINE_SKIP_TANSEN,
    };
  }

  const generate = options.generate;
  if (!generate) {
    logProducerBrain(['Fallback used: true (reason: no_ipc_generate_fn)']);
    return {
      source: 'fallback',
      project: null,
      productionPlan: plan,
      fallbackReason: 'no_ipc_generate_fn',
    };
  }

  let ipcResult: IpcResult<ProjectFoundationGenerateResult | null>;
  try {
    ipcResult = await generate({
      productionPlan: plan as unknown as Record<string, JsonValue>,
      ...(options.checkpoint !== undefined
        ? { checkpoint: options.checkpoint }
        : {}),
      // Fresh seed each run so arrangement + melody sampling diverge
      tansenVersion: '1.1.0-local-pitch',
      seed: (Date.now() ^ Math.floor(Math.random() * 0x7fffffff)) >>> 0,
      temperature: 1.0,
    });
  } catch (error) {
    const reason = error instanceof Error ? error.message : 'ipc_error';
    logProducerBrain([`Fallback used: true (reason: ${reason})`]);
    return {
      source: 'fallback',
      project: null,
      productionPlan: plan,
      fallbackReason: reason,
    };
  }

  if (!ipcResult.success || !ipcResult.data) {
    const reason = ipcResult.error ?? ipcResult.message ?? 'ipc_failed';
    logProducerBrain([`Fallback used: true (reason: ${reason})`]);
    return {
      source: 'fallback',
      project: null,
      productionPlan: plan,
      fallbackReason: reason,
    };
  }

  const result: ProjectFoundationGenerateResult = ipcResult.data;
  if (!result.ok || !result.document) {
    const reason = result.error ?? 'pfm_ok_false';
    logProducerBrain([
      `Inference time: ${((result.metrics?.inferenceMs ?? 0) / 1000).toFixed(2)} s`,
      `Fallback used: true (reason: ${reason})`,
    ]);
    return {
      source: 'fallback',
      project: null,
      productionPlan: plan,
      inferenceMs: result.metrics?.inferenceMs,
      fallbackReason: reason,
    };
  }

  if (!isCorpusDocument(result.document)) {
    logProducerBrain(['Fallback used: true (reason: invalid_corpus_document)']);
    return {
      source: 'fallback',
      project: null,
      productionPlan: plan,
      inferenceMs: result.metrics?.inferenceMs,
      fallbackReason: 'invalid_corpus_document',
    };
  }

  const corpusDocument = result.document;
  let project = corpusDocumentToMusicProject(corpusDocument, {
    name: plan.prompt?.slice(0, 64) || `${plan.genre} · ${plan.mood}`,
  });
  project = applyCorpusAutomationToTracks(project);
  const pf = (corpusDocument.extensions?.projectFoundation ?? {}) as Record<string, unknown>;
  const authorship = resolveProducerBrainSource(
    (typeof result.metrics.generationSource === 'string' && result.metrics.generationSource) ||
      pf.generationSource,
  );
  const reportSource = authorship === 'unknown' ? 'pfm' : authorship;
  project.metadata = {
    ...project.metadata,
    source: 'melodex-ai.project_foundation_v0',
    generationSource: reportSource,
    productionPlanSchema: plan.schemaVersion,
    style: plan.genre,
    noAudio: true,
    noLyrics: true,
  };
  if (!LAUNCH_GENERATION_BASELINE) {
    project = polishGeneratedProject(project, plan.genre, { neuralDrums: true });
  }

  const validation = validateGeneratedProject(project, {
    expectedBars: ideaBarsFromStructure(
      plan.structure,
      plan.durationMinutes,
      plan.tempoBpm,
    ) || plan.bars || PRODUCTION_PLAN_MAX_BARS,
    minTracks: 3,
  });

  logProducerBrain([
    `Generated ${validation.metrics.trackCount} tracks`,
    `Generated ${validation.metrics.noteCount} notes`,
    `Generated ${validation.metrics.clipCount} clips`,
    `Generation validation score: ${validation.score}/100`,
    `Inference time: ${((result.metrics.inferenceMs ?? 0) / 1000).toFixed(2)} s`,
  ]);

  if (result.metrics.pythonExecutable) {
    logProducerBrain([`Python executable: ${result.metrics.pythonExecutable}`]);
  }
  if (result.metrics.torchVersion) {
    logProducerBrain([`Torch version: ${result.metrics.torchVersion}`]);
  }
  if (result.metrics.checkpointPath) {
    logProducerBrain([
      `Checkpoint type: ${String(result.metrics.checkpointType ?? 'ProjectFoundationModel')}`,
      `Checkpoint path: ${String(result.metrics.checkpointPath)}`,
    ]);
  }
  if (result.metrics.device) {
    logProducerBrain([`Device: ${String(result.metrics.device)}`]);
  }

  if (!validation.healthy) {
    logProducerBrain([
      `Failed checks: ${validation.failedChecks.join(', ') || 'none'}`,
      'Fallback used: true (reason: generation_unhealthy)',
    ]);
    return {
      source: 'fallback',
      project: null,
      corpusDocument,
      validation,
      inferenceMs: result.metrics.inferenceMs,
      productionPlan: plan,
      fallbackReason: `generation_unhealthy:${validation.failedChecks.join(',')}`,
    };
  }

  logProducerBrain(['Fallback used: false']);

  const producerBrainReport = buildProducerBrainReport({
    source: reportSource,
    corpusDocument,
    project,
    checkpointType: String(result.metrics.checkpointType ?? 'ProjectFoundationModel'),
    validationScore: validation.score,
    generationSource: reportSource,
    ...(typeof result.metrics.checkpointPath === 'string'
      ? { checkpoint: result.metrics.checkpointPath }
      : {}),
    ...(typeof result.metrics.device === 'string'
      ? { device: result.metrics.device }
      : {}),
    ...(typeof result.metrics.inferenceMs === 'number'
      ? { inferenceMs: result.metrics.inferenceMs }
      : {}),
    ...(typeof result.metrics.melodySource === 'string'
      ? { melodySource: result.metrics.melodySource }
      : {}),
    ...(typeof result.metrics.melodyFallbackReason === 'string'
      ? { melodyFallbackReason: result.metrics.melodyFallbackReason }
      : {}),
    ...(typeof result.metrics.bassFromModel === 'boolean'
      ? { bassFromModel: result.metrics.bassFromModel }
      : {}),
    ...(typeof result.metrics.chordsFromModel === 'boolean'
      ? { chordsFromModel: result.metrics.chordsFromModel }
      : {}),
    ...(typeof result.metrics.drumsSource === 'string'
      ? { drumsSource: result.metrics.drumsSource }
      : {}),
    ...(typeof result.metrics.tansenVersion === 'string'
      ? { tansenVersion: result.metrics.tansenVersion }
      : typeof pf.tansenVersion === 'string'
        ? { tansenVersion: pf.tansenVersion }
        : {}),
  } satisfies BuildProducerBrainReportInput);

  project.metadata = {
    ...project.metadata,
    producerBrainReport: producerBrainReport as unknown as JsonValue,
    productionPlan: plan as unknown as JsonValue,
    generationSource: reportSource,
    ...(typeof result.metrics.melodySource === 'string'
      ? { melodySource: result.metrics.melodySource }
      : {}),
    ...(typeof result.metrics.bassFromModel === 'boolean'
      ? { bassFromModel: result.metrics.bassFromModel }
      : {}),
    ...(typeof result.metrics.chordsFromModel === 'boolean'
      ? { chordsFromModel: result.metrics.chordsFromModel }
      : {}),
    ...(typeof result.metrics.drumsSource === 'string'
      ? { drumsSource: result.metrics.drumsSource }
      : {}),
    ...(producerBrainReport.tansenVersion
      ? { tansenVersion: producerBrainReport.tansenVersion }
      : {}),
  };

  logProducerBrain([
    `Arrangement score: ${producerBrainReport.arrangementScore}`,
    `Motif count: ${producerBrainReport.motifCount}`,
    `Transition score: ${producerBrainReport.transitionScore}`,
    `Ownership: ${producerBrainReport.ownershipPct ?? '—'}%`,
    `Melody Source: ${
      producerBrainReport.melodySource === 'model_generated'
        ? 'Model Generated'
        : producerBrainReport.melodySource === 'fallback_template'
          ? 'Fallback Template (DEGRADED)'
          : producerBrainReport.melodySource ?? 'Absent'
    }`,
  ]);

  return {
    source: 'pfm',
    project,
    corpusDocument,
    validation,
    inferenceMs: result.metrics.inferenceMs,
    productionPlan: plan,
    producerBrainReport,
  };
}

/**
 * Build ProductionPlan from create_song and attempt PFM generation.
 */
export async function tryGenerateSongViaPfm(
  createSongAction: MusicAction,
  prompt: string,
  options: {
    planner?: ProductionPlanPlannerMeta;
    generate?: ProjectFoundationIpcFn;
    checkpoint?: string | null;
    allowTansen?: boolean;
  } = {},
): Promise<GenerateFromProductionPlanResult> {
  const plan = buildProductionPlanFromCreateSong(
    createSongAction,
    prompt,
    options.planner,
  );
  return generateFromProductionPlan(plan, {
    ...(options.checkpoint !== undefined ? { checkpoint: options.checkpoint } : {}),
    ...(options.generate ? { generate: options.generate } : {}),
    ...(options.allowTansen !== undefined ? { allowTansen: options.allowTansen } : {}),
  });
}
