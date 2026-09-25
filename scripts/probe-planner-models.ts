import { readFileSync } from 'node:fs';

import { probePlannerModels } from '../src/ai/airouter/plannerProbe';

function loadEnvFile(path: string): void {
  let text = '';
  try {
    text = readFileSync(path, 'utf8');
  } catch {
    return;
  }
  for (const line of text.split('\n')) {
    const trimmed = line.trim();
    if (!trimmed || trimmed.startsWith('#')) {
      continue;
    }
    const eq = trimmed.indexOf('=');
    if (eq <= 0) {
      continue;
    }
    const key = trimmed.slice(0, eq).trim();
    let value = trimmed.slice(eq + 1).trim();
    if ((value.startsWith('"') && value.endsWith('"')) || (value.startsWith("'") && value.endsWith("'"))) {
      value = value.slice(1, -1);
    }
    if (!process.env[key]) {
      process.env[key] = value;
    }
  }
}

loadEnvFile('.env');

if (!process.env.AIROUTER_API_KEY?.trim()) {
  console.error('[AI PLAN] probe skipped: AIROUTER_API_KEY is not set');
  process.exit(1);
}

const results = await probePlannerModels();
for (const row of results) {
  console.log(
    JSON.stringify({
      model: row.model,
      label: row.label,
      httpStatus: row.httpStatus,
      latencyMs: row.latencyMs,
      ok: row.ok,
      code: row.code ?? null,
      error: row.error ?? null
    })
  );
}
