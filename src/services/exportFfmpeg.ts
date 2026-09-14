import { spawn } from 'node:child_process';
import { existsSync } from 'node:fs';
import { createRequire } from 'node:module';
import path from 'node:path';

const requireFfmpegStatic = createRequire(import.meta.url);

/** Collect path-like tokens from an FFmpeg argv (skip flags and their values). */
export function collectPathLikeArgs(argv: string[]): string[] {
  const out: string[] = [];
  for (let i = 0; i < argv.length; i += 1) {
    const a = argv[i]!;
    if (a === '-i') {
      const next = argv[i + 1];
      if (next && !next.startsWith('-')) {
        out.push(next);
        i += 1;
      }
      continue;
    }
    if (a.startsWith('-')) {
      const next = argv[i + 1];
      if (
        next &&
        !next.startsWith('-') &&
        !/^\d+(\.\d+)?$/.test(next) &&
        !/^-?\d+w$/.test(next) &&
        !next.includes('=')
      ) {
        i += 1;
      }
      continue;
    }
    if (a.includes(path.sep) && !a.includes('=')) {
      out.push(a);
    }
  }
  return out;
}

export function assertPathUnderJobDirectory(filePath: string, jobDirectory: string): void {
  const base = path.resolve(jobDirectory);
  const resolved = path.resolve(filePath);
  if (resolved !== base && !resolved.startsWith(base + path.sep)) {
    throw new Error('Export path escapes the output directory.');
  }
}

export function assertExportPathsUnderJobDirectory(argv: string[], jobDirectory: string): void {
  const base = path.resolve(jobDirectory);
  const paths = collectPathLikeArgs(argv);
  for (const p of paths) {
    const resolved = path.resolve(p);
    if (resolved !== base && !resolved.startsWith(base + path.sep)) {
      throw new Error('Export FFmpeg path escapes the output directory.');
    }
  }
}

export function resolveUnpackagedFfmpegBinary(): string | null {
  let bin: string | null = null;
  try {
    const loaded: unknown = requireFfmpegStatic('ffmpeg-static');
    bin = typeof loaded === 'string' ? loaded : null;
  } catch {
    return null;
  }
  if (!bin) {
    return null;
  }
  const normalized = bin.replace(/\\/g, '/');
  if (normalized.includes('/app.asar/') || normalized.includes('.asar/')) {
    return null;
  }
  if (!existsSync(bin)) {
    return null;
  }
  return bin;
}

export async function runFfmpegArgv(argv: string[]): Promise<{ stderr: string; exitCode: number }> {
  const bin = resolveUnpackagedFfmpegBinary();
  if (!bin) {
    throw new Error('FFmpeg binary is not available in this build.');
  }

  return await new Promise((resolve, reject) => {
    const child = spawn(bin, argv, { windowsHide: true });
    let stderr = '';
    child.stderr?.on('data', (chunk: Buffer | string) => {
      stderr += String(chunk);
    });
    child.on('error', reject);
    child.on('close', (code) => {
      resolve({ stderr, exitCode: code ?? 1 });
    });
  });
}
