import { spawnSync } from 'node:child_process';
import path from 'node:path';

import { describe, expect, it } from 'vitest';

const script = path.resolve(__dirname, '../src/sidecars/midiCopilot/predict.py');

describe('midiCopilot predict.py', () => {
  it('returns scale-aware suggestion list', () => {
    const proc = spawnSync(process.platform === 'win32' ? 'python' : 'python3', [script], {
      input: JSON.stringify({
        notes: [{ pitch: 60, startTick: 0, durationTicks: 480, velocity: 100 }],
        key: 'C',
        scale: 'major',
        bpm: 120,
        ppq: 480,
        noteCount: 4
      }),
      encoding: 'utf-8'
    });

    expect(proc.status, proc.stderr?.slice?.(0, 500)).toBe(0);
    const body = proc.stdout.trim();
    const parsed = JSON.parse(body) as { suggestions: unknown[] };
    expect(Array.isArray(parsed.suggestions)).toBe(true);
    expect(parsed.suggestions?.length ?? 0).toBeGreaterThanOrEqual(1);
    const first = parsed.suggestions![0] as Record<string, number>;
    expect(typeof first.pitch).toBe('number');
    expect(typeof first.startTick).toBe('number');
    expect(typeof first.durationTicks).toBe('number');
  });
});
