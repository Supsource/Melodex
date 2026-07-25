/**
 * Producer Brain path resolution (Python venv + PFM checkpoints).
 * Shared by Electron main and unit tests — no Gemini / planner coupling.
 */

import { existsSync, readdirSync, statSync } from 'node:fs';
import { basename, dirname, join } from 'node:path';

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

export function looksLikePfmCheckpointPath(path: string): boolean {
  const lower = path.replace(/\\/g, '/').toLowerCase();
  if (isHarmonyCheckpointPath(path)) return false;
  return PFM_PATH_MARKERS.some((m) => lower.includes(m));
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

export interface ResolvePfmCheckpointResult {
  path: string | null;
  error?: string;
  rejected?: string[];
}

/**
 * Resolve a Project Foundation Model checkpoint only.
 * Never returns Harmony Transformer checkpoints.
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
    join(cwd, 'training', 'outputs'),
    join(cwd, 'training', 'fixtures', 'project_foundation_smoke'),
    join(cwd, 'training', 'fixtures'),
  ];

  // Prefer directories whose path looks like PFM
  const preferred: string[] = [];
  const secondary: string[] = [];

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
      if (looksLikePfmCheckpointPath(picked) || looksLikePfmCheckpointPath(dir)) {
        preferred.push(picked);
      } else if (
        dir.includes(`${join('fixtures', 'project_foundation')}`) ||
        dir.includes('project_foundation_smoke')
      ) {
        preferred.push(picked);
      } else {
        // Skip ambiguous outputs/* that aren't marked PFM (avoids harmony_smoke)
        rejected.push(picked);
      }
    }
  }

  if (preferred.length > 0) {
    return { path: preferred[0]!, rejected };
  }

  return {
    path: null,
    error:
      'No valid Project Foundation Model checkpoint found. ' +
      'Train with model=project_foundation or set MELODEX_PFM_CHECKPOINT to a PFM .pt file. ' +
      'Harmony checkpoints are rejected.',
    rejected,
  };
}
