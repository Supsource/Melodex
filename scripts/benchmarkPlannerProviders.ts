/**
 * Diagnostic only. Does not change the planner the app uses.
 * Sends the same body as createAirouterPlanner → completeChat.
 */
import { readFileSync } from 'node:fs';
import { resolve } from 'node:path';

import { AIROUTER_DEFAULT_MODELS, PLANNER_MAX_TOKENS } from '../src/ai/airouter/config';
import { PLANNER_SYSTEM_PROMPT } from '../src/ai/planner/types';
import { formatPlannerUserMessage } from '../src/ai/planner/userPayload';
import { PROJECT_VERSION, type MusicProject, type Track } from '../src/common/types';
import { buildEditContext, formatEditContextForPlanner } from '../src/music-ops/context';
import { extractJsonObject, safeParseMusicalEditProposal } from '../src/music-ops/schema';

const PROMPTS = ['add a track of sitar', 'add a piano track'] as const;
const REQUEST_TIMEOUT_MS = 150_000;

function readEnv(key: string): string {
  const fromProcess = process.env[key]?.trim();
  if (fromProcess) {
    return fromProcess;
  }
  const text = readFileSync(resolve(process.cwd(), '.env'), 'utf8');
  const match = text.match(new RegExp(`^${key}=(.*)$`, 'm'));
  return match?.[1]?.trim().replace(/^['"]|['"]$/g, '') ?? '';
}

function audioTrack(id: string, name: string, type: Track['type'], volume: number): Track {
  return {
    id,
    name,
    type,
    color: '#888888',
    volume,
    pan: 0,
    muted: false,
    solo: false,
    clips: [
      {
        id: `${id}-clip`,
        trackId: id,
        section: 'intro',
        sectionId: 'section-intro',
        startBar: 1,
        length: 64,
        lengthBars: 64,
        pattern: 'lyria-stem',
        name,
        notes: [],
        kind: 'audio',
        audioSource: `/tmp/${id}.wav`,
        audioOffsetSec: 0,
        audioDurationSec: 178,
        muted: false,
        generationRole: 'lyria_stem',
        updatedAt: '2026-09-25T16:00:00.000Z'
      }
    ]
  };
}

function stemsProject(): MusicProject {
  return {
    version: PROJECT_VERSION,
    id: 'benchmark-stems',
    name: 'VVASAA',
    createdAt: '2026-09-25T16:00:00.000Z',
    updatedAt: '2026-09-25T16:00:00.000Z',
    bpm: 85,
    key: 'Amin',
    timeSignature: '4/4',
    durationBars: 64,
    arrangement: [{ id: 'section-intro', type: 'intro', startBar: 1, length: 64 }],
    metadata: {},
    tracks: [
      audioTrack('track-drums', 'Drums', 'drums', -6),
      audioTrack('track-bass', 'Bass', 'bass', -4),
      audioTrack('track-guitar', 'Guitar', 'guitar', -6),
      audioTrack('track-piano', 'Piano', 'piano', -6),
      audioTrack('track-vocals', 'Vocals', 'vocals', -6),
      audioTrack('track-other', 'Other', 'other', -6)
    ]
  };
}

interface BenchRow {
  provider: string;
  model: string;
  request: string;
  httpStatus: number | null;
  timeToHeadersMs: number | null;
  totalDurationMs: number | null;
  validJson: boolean;
  schemaValid: boolean;
  completionTokens: number | null;
  promptTokens: number | null;
  changeKinds: string[];
  error: string;
}

async function benchOne(provider: string, model: string, prompt: string, userText: string, apiKey: string): Promise<BenchRow> {
  const body = {
    model,
    messages: [
      { role: 'system', content: PLANNER_SYSTEM_PROMPT },
      { role: 'user', content: userText }
    ],
    max_tokens: PLANNER_MAX_TOKENS,
    temperature: 0.2,
    response_format: { type: 'json_object' },
    stream: false
  };
  const started = performance.now();
  const controller = new AbortController();
  const timer = setTimeout(() => controller.abort(), REQUEST_TIMEOUT_MS);
  try {
    const response = await fetch('https://api.airouter.in/v1/chat/completions', {
      method: 'POST',
      headers: {
        'Content-Type': 'application/json',
        Accept: 'application/json',
        // Electron's Chromium fetch is allowed through Cloudflare. Node's default agent is not.
        'User-Agent': 'Mozilla/5.0 MelodexStudio/1.0.4 Electron',
        Authorization: `Bearer ${apiKey}`
      },
      body: JSON.stringify(body),
      signal: controller.signal
    });
    const timeToHeadersMs = Math.round(performance.now() - started);
    const raw = await response.text();
    const totalDurationMs = Math.round(performance.now() - started);
    let completionTokens: number | null = null;
    let promptTokens: number | null = null;
    let content = '';
    let error = '';
    try {
      const payload = JSON.parse(raw) as {
        choices?: Array<{ message?: { content?: string } }>;
        usage?: { prompt_tokens?: number; completion_tokens?: number };
        error?: { message?: string };
      };
      content = payload.choices?.[0]?.message?.content ?? '';
      promptTokens = payload.usage?.prompt_tokens ?? null;
      completionTokens = payload.usage?.completion_tokens ?? null;
      error = payload.error?.message ?? '';
    } catch {
      error = raw.replace(/\s+/g, ' ').slice(0, 240);
    }
    if (!response.ok && !error) {
      error = raw.replace(/\s+/g, ' ').slice(0, 240);
    }
    let validJson = false;
    let schemaValid = false;
    let changeKinds: string[] = [];
    if (content.trim()) {
      try {
        const extracted = extractJsonObject(content);
        validJson = true;
        const parsed = safeParseMusicalEditProposal(extracted);
        schemaValid = parsed.success;
        if (!parsed.success) {
          error = error || (parsed.error ?? 'schema invalid').slice(0, 400);
        } else {
          changeKinds = parsed.data?.changes.map((change) => change.kind) ?? [];
        }
      } catch (parseError) {
        error = error || (parseError instanceof Error ? parseError.message : 'invalid json');
      }
    }
    return {
      provider,
      model,
      request: prompt,
      httpStatus: response.status,
      timeToHeadersMs,
      totalDurationMs,
      validJson,
      schemaValid,
      completionTokens,
      promptTokens,
      changeKinds,
      error
    };
  } catch (caught) {
    return {
      provider,
      model,
      request: prompt,
      httpStatus: null,
      timeToHeadersMs: null,
      totalDurationMs: Math.round(performance.now() - started),
      validJson: false,
      schemaValid: false,
      completionTokens: null,
      promptTokens: null,
      changeKinds: [],
      error: caught instanceof Error ? caught.name + ': ' + caught.message : 'request failed'
    };
  } finally {
    clearTimeout(timer);
  }
}

const apiKey = readEnv('AIROUTER_API_KEY');
if (!apiKey) {
  throw new Error('AIROUTER_API_KEY is missing');
}

const context = buildEditContext(stemsProject(), { playheadBar: 1 });
const contextText = formatEditContextForPlanner(context);
const providers = [
  ['anthropic', AIROUTER_DEFAULT_MODELS.anthropic],
  ['openai', AIROUTER_DEFAULT_MODELS.openai],
  ['gemini', AIROUTER_DEFAULT_MODELS.gemini]
] as const;

const sampleUser = `${contextText}\n\n${formatPlannerUserMessage(PROMPTS[0])}`;
console.log(JSON.stringify({
  systemPromptChars: PLANNER_SYSTEM_PROMPT.length,
  projectContextChars: contextText.length,
  userInstructionChars: formatPlannerUserMessage(PROMPTS[0]).length,
  combinedUserChars: sampleUser.length,
  maxOutputTokens: PLANNER_MAX_TOKENS,
  models: providers
}, null, 2));

const rows: BenchRow[] = [];
for (const [provider, model] of providers) {
  for (const prompt of PROMPTS) {
    const userText = `${contextText}\n\n${formatPlannerUserMessage(prompt)}`;
    process.stderr.write(`running ${provider} ${model} :: ${prompt}\n`);
    const row = await benchOne(provider, model, prompt, userText, apiKey);
    rows.push(row);
    console.log(JSON.stringify(row));
  }
}
