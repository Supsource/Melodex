/**
 * Producer Brain path resolution (Python venv + PFM checkpoints).
 * Shared by Electron main and unit tests — no Gemini / planner coupling.
 */

import { existsSync, readdirSync, statSync } from 'node:fs';
import { basename, join } from 'node:path';

const HARMONY_PATH_MARKERS = [
  'harmony',
  'harmony_transformer',
  'harmony_smoke',
  'harmony_v0',
];

const PFM_PATH_MARKERS = [
  'project_foundation',
  'project-foundation',
  'pfm',
  'project_foundation_v0',
];

/** Experiment / corpus markers that indicate a trained PFM run (not harmony). */
const PFM_EXPERIMENT_MARKERS = [
  '/exp00',
  'exp001_',
  'exp002_',
  'exp003_',
  'exp004_',
  'pop909_baseline',
  'melody_events',
  'melody_ownership',
  'relative_onset',
  'longer_context',
  'melody_budget',
];

const TANSEN_PATH_MARKERS = [
  '/tansen/',
  'tansen-1.0',
  'tansen_v1',
];

const CHECKPOINT_NAMES = [
  'best_validation_loss.pt',
  'last.pt',
  'best_top_1_accuracy.pt',
];


export function isHarmonyCheckpointPath(path: string): boolean {
  const lower = path.replace(/\\/g, '/').toLowerCase();
  // Explicit harmony run dirs / filenames
  if (HARMONY_PATH_MARKERS.some((m) => lower.includes(`/${m}/`) || lower.includes(`/${m}_`) || lower.endsWith(`/${m}.pt`))) {
    return true;
  }
  if (lower.includes('/harmony_') || lower.includes('harmony-epoch') || lower.includes('harmony_transformer')) {
    return true;
  }
  // Filename patterns from harmony trainer
  if (/harmony[-_]epoch/i.test(basename(path))) return true;
  return false;
}

export function looksLikeTansenCheckpointPath(path: string): boolean {
  const lower = path.replace(/\\/g, '/').toLowerCase();
  if (isHarmonyCheckpointPath(path)) return false;
  return TANSEN_PATH_MARKERS.some((m) => lower.includes(m)) || basename(path).startsWith('tansen-');
}

export function resolveTansenCheckpointPath(cwd: string = process.cwd()): ResolvePfmCheckpointResult {
  const rejected: string[] = [];
  const envPath =
    process.env.MELODEX_TANSEN_CHECKPOINT?.trim() ||
    (process.env.MELODEX_PFM_V0_ABLATION ? '' : process.env.MELODEX_PFM_CHECKPOINT?.trim()) ||
    '';
  if (envPath && existsSync(envPath) && !isHarmonyCheckpointPath(envPath)) {
    return { path: envPath, rejected };
  }
  const names = ['tansen-1.0.0.safetensors', 'tansen-1.0.0.pt', 'best_validation_loss.pt', 'last.pt'];
  const roots = [
    join(cwd, 'training', 'outputs', 'tansen', 'exp_real_v2_local_pitch'),
    join(cwd, 'training', 'outputs', 'tansen', 'released'),
    join(cwd, 'training', 'outputs', 'tansen'),
  ];
  for (const root of roots) {
    if (!existsSync(root)) continue;
    for (const name of names) {
      const candidate = join(root, name);
      if (existsSync(candidate)) return { path: candidate, rejected };
    }
  }
  return {
    path: null,
    error:
      'No Tansen v2 checkpoint found. Set MELODEX_TANSEN_CHECKPOINT to tansen-1.0.0.safetensors',
    rejected,
  };
}

export function looksLikePfmCheckpointPath(path: string): boolean {
  const lower = path.replace(/\\/g, '/').toLowerCase();
  if (isHarmonyCheckpointPath(path)) return false;
  if (PFM_PATH_MARKERS.some((m) => lower.includes(m))) return true;
  return PFM_EXPERIMENT_MARKERS.some((m) => lower.includes(m));
}

export function isSmokeCheckpointPath(path: string): boolean {
  const lower = path.replace(/\\/g, '/').toLowerCase();
  return lower.includes('project_foundation_smoke') || lower.includes('/fixtures/');
}

export function isReleasedCheckpointPath(path: string): boolean {
  const lower = path.replace(/\\/g, '/').toLowerCase();
  return lower.includes('/project_foundation/released/') || lower.includes('/project_foundation/released\\');
}

/**
 * Resolve Melodex training Python executable.
 * Prefer training/.venv, then MELODEX_PYTHON / MELODEX_TRAINING_PYTHON.
 */
export function resolveProducerBrainPython(cwd: string = process.cwd()): {
  pythonPath: string;
  source: 'venv' | 'env' | 'system';
  trainingRoot: string;
} {
  const trainingRoot = join(cwd, 'training');
  const envPython =
    process.env.MELODEX_PYTHON?.trim() ||
    process.env.MELODEX_TRAINING_PYTHON?.trim() ||
    '';

  if (envPython && existsSync(envPython)) {
    return { pythonPath: envPython, source: 'env', trainingRoot };
  }

  const venvCandidates =
    process.platform === 'win32'
      ? [join(trainingRoot, '.venv', 'Scripts', 'python.exe')]
      : [
          join(trainingRoot, '.venv', 'bin', 'python'),
          join(trainingRoot, '.venv', 'bin', 'python3'),
        ];

  for (const candidate of venvCandidates) {
    if (existsSync(candidate)) {
      return { pythonPath: candidate, source: 'venv', trainingRoot };
    }
  }

  return {
    pythonPath: process.platform === 'win32' ? 'python' : 'python3',
    source: 'system',
    trainingRoot,
  };
}

function walkDirs(root: string, maxDepth = 8): string[] {
  const out: string[] = [];
  const stack: Array<{ dir: string; depth: number }> = [{ dir: root, depth: 0 }];
  while (stack.length > 0) {
    const { dir, depth } = stack.pop()!;
    let entries: string[] = [];
    try {
      entries = readdirSync(dir);
    } catch {
      continue;
    }
    for (const name of entries) {
      if (name === 'node_modules' || name === '.venv' || name === '__pycache__') continue;
      const full = join(dir, name);
      let isDir = false;
      try {
        isDir = statSync(full).isDirectory();
      } catch {
        continue;
      }
      if (isDir && depth < maxDepth) {
        out.push(full);
        stack.push({ dir: full, depth: depth + 1 });
      }
    }
  }
  return out;
}

function pickCheckpointInDir(checkpointsDir: string): string | null {
  for (const name of CHECKPOINT_NAMES) {
    const candidate = join(checkpointsDir, name);
    if (existsSync(candidate) && !isHarmonyCheckpointPath(candidate)) {
      return candidate;
    }
  }
  // Any .pt that isn't harmony-named
  try {
    for (const name of readdirSync(checkpointsDir)) {
      if (!name.endsWith('.pt')) continue;
      const full = join(checkpointsDir, name);
      if (!isHarmonyCheckpointPath(full)) return full;
    }
  } catch {
    /* ignore */
  }
  return null;
}

function checkpointMtimeMs(path: string): number {
  try {
    return statSync(path).mtimeMs;
  } catch {
    return 0;
  }
}

function checkpointRankScore(path: string): number {
  // Higher = better. Released wins; then experiments; then other PFM; smoke last.
  let tier = 200;
  if (isReleasedCheckpointPath(path)) tier = 1000;
  else if (isSmokeCheckpointPath(path)) tier = 10;
  else if (/exp00\d_/i.test(path) || path.includes('experiments')) tier = 800;
  else if (looksLikePfmCheckpointPath(path)) tier = 400;

  // Prefer best_validation_loss over last
  const nameBonus = basename(path) === 'best_validation_loss.pt' ? 50 : 0;
  // Newer checkpoints win within a tier
  const mtime = checkpointMtimeMs(path);
  return tier * 1e15 + nameBonus * 1e12 + mtime;
}

export interface ResolvePfmCheckpointResult {
  path: string | null;
  error?: string;
  rejected?: string[];
}

/**
 * Resolve a Project Foundation Model checkpoint only.
 * Never returns Harmony Transformer checkpoints.
 *
 * Preference order (after MELODEX_PFM_CHECKPOINT):
 * released/ → newest experiment PFM → other PFM → smoke fixture last.
 */
export function resolvePfmCheckpointPath(
  cwd: string = process.cwd(),
): ResolvePfmCheckpointResult {
  const rejected: string[] = [];
  const envPath = process.env.MELODEX_PFM_CHECKPOINT?.trim();

  if (envPath) {
    if (!existsSync(envPath)) {
      return {
        path: null,
        error: `MELODEX_PFM_CHECKPOINT set but file missing: ${envPath}`,
        rejected,
      };
    }
    if (isHarmonyCheckpointPath(envPath)) {
      return {
        path: null,
        error: `MELODEX_PFM_CHECKPOINT points to a Harmony checkpoint (rejected): ${envPath}`,
        rejected: [envPath],
      };
    }
    // Allow explicit env override even if path lacks pfm marker — sidecar validates architecture
    return { path: envPath, rejected };
  }

  const searchRoots = [
    join(cwd, 'training', 'outputs', 'project_foundation'),
    join(cwd, 'training', 'outputs', 'experiments'),
    join(cwd, 'training', 'outputs'),
    join(cwd, 'training', 'fixtures', 'project_foundation_smoke'),
    join(cwd, 'training', 'fixtures'),
  ];

  const candidates: string[] = [];
  const seen = new Set<string>();

  for (const root of searchRoots) {
    if (!existsSync(root)) continue;
    const dirs = [root, ...walkDirs(root)];
    for (const dir of dirs) {
      if (basename(dir) !== 'checkpoints') continue;
      if (isHarmonyCheckpointPath(dir)) {
        rejected.push(dir);
        continue;
      }
      const picked = pickCheckpointInDir(dir);
      if (!picked) continue;
      if (isHarmonyCheckpointPath(picked)) {
        rejected.push(picked);
        continue;
      }
      const isPfm =
        looksLikePfmCheckpointPath(picked) ||
        looksLikePfmCheckpointPath(dir) ||
        isSmokeCheckpointPath(picked);
      if (!isPfm) {
        rejected.push(picked);
        continue;
      }
      if (!seen.has(picked)) {
        seen.add(picked);
        candidates.push(picked);
      }
    }
  }

  if (candidates.length === 0) {
    return {
      path: null,
      error:
        'No valid Project Foundation Model checkpoint found. ' +
        'Install one with: python training/tools/install_pfm_checkpoint.py ' +
        'or set MELODEX_PFM_CHECKPOINT to a PFM .pt file. ' +
        'Harmony checkpoints are rejected.',
      rejected,
    };
  }

  candidates.sort((a, b) => checkpointRankScore(b) - checkpointRankScore(a));
  return { path: candidates[0]!, rejected };
}
