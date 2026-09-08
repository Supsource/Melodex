import { existsSync, readFileSync } from 'node:fs';
import { resolve } from 'node:path';

import { extractJsonObject, parseMusicalEditProposal } from '../../music-ops/schema';
import type { PlannerResult } from './types';

export function readEnvValue(key: string): string | undefined {
  const fromProcess = process.env[key];
  if (fromProcess?.trim()) {
    return fromProcess.trim();
  }
  try {
    const envPath = resolve(process.cwd(), '.env');
    if (!existsSync(envPath)) {
      return undefined;
    }
    const text = readFileSync(envPath, 'utf8');
    const match = text.match(new RegExp(`^${key}=(.*)$`, 'm'));
    const value = match?.[1]?.trim().replace(/^['"]|['"]$/g, '');
    return value || undefined;
  } catch {
    return undefined;
  }
}

export function proposalFromPlannerText(text: string): PlannerResult {
  const raw = extractJsonObject(text);
  return { proposal: parseMusicalEditProposal(raw), rawPlannerJson: raw };
}
