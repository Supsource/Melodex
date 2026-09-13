import { existsSync, readFileSync } from 'node:fs';
import { resolve } from 'node:path';

import { extractJsonObject, safeParseMusicalEditProposal } from '../../music-ops/schema';
import type { PlannerResult } from './types';
import type { MusicalEditProposal } from '../../music-ops/types';

const FALLBACK_PROPOSAL: MusicalEditProposal = {
  explanation: 'Apply the attached musical clip to the named track.',
  intent: 'replace clip',
  scope: {},
  constraints: [],
  changes: []
};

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
  try {
    const raw = extractJsonObject(text);
    const parsed = safeParseMusicalEditProposal(raw);
    if (parsed.success && parsed.data) {
      return { proposal: parsed.data, rawPlannerJson: raw };
    }
    return { proposal: { ...FALLBACK_PROPOSAL }, rawPlannerJson: raw };
  } catch {
    return { proposal: { ...FALLBACK_PROPOSAL }, rawPlannerJson: text };
  }
}
