import { app } from 'electron';

import type { CreditBalance } from '../../common/types';
import {
  authorizationHeaderRecord,
  clearToken,
  ensureFreshSession,
  refreshDesktopSessionResult
} from './authManager';
import { userFacingControlMessage } from './controlPlaneMessages';
import { melodexControlApiUrl } from './melodexUrls';

/** Single runtime URL used by fetches and the main-process diagnostic. */
export function runtimeControlApiUrl(): string {
  return melodexControlApiUrl(process.env, { packaged: app.isPackaged });
}

export type ControlRequestResult<T> =
  | { ok: true; status: number; data: T }
  | { ok: false; status: number; message: string };

export { parseEntitlementSnapshot, userFacingControlMessage } from './controlPlaneMessages';

function controlFailure(response: Response, body: unknown): { ok: false; status: number; message: string } {
  if (response.status === 401 && authorizationHeaderRecord().Authorization) {
    return { ok: false, status: 503, message: userFacingControlMessage(503) };
  }
  const serverMessage =
    body && typeof body === 'object' && 'error' in body && typeof (body as { error: unknown }).error === 'string'
      ? (body as { error: string }).error
      : undefined;
  return { ok: false, status: response.status, message: userFacingControlMessage(response.status, serverMessage) };
}

async function authorizedFetch(path: string, init: RequestInit = {}): Promise<Response> {
  await ensureFreshSession();
  const buildHeaders = (): Record<string, string> => ({
    Accept: 'application/json',
    ...authorizationHeaderRecord(),
    ...(init.headers as Record<string, string> | undefined)
  });
  const request = (headers: Record<string, string>) =>
    fetch(`${runtimeControlApiUrl()}${path}`, {
      ...init,
      headers
    });

  let response = await request(buildHeaders());
  if (response.status === 401) {
    const refreshed = await refreshDesktopSessionResult();
    if (refreshed === 'ok') {
      response = await request(buildHeaders());
    } else if (refreshed === 'invalid') {
      await clearToken();
    }
  }
  return response;
}

async function readJson(response: Response): Promise<unknown> {
  try {
    return await response.json();
  } catch {
    return null;
  }
}

export async function controlGet<T>(path: string): Promise<ControlRequestResult<T>> {
  try {
    const response = await authorizedFetch(path, { method: 'GET' });
    const body = await readJson(response);
    if (!response.ok) {
      return controlFailure(response, body);
    }
    return { ok: true, status: response.status, data: body as T };
  } catch {
    return { ok: false, status: 503, message: userFacingControlMessage(503) };
  }
}

export async function controlSend<T>(
  method: string,
  path: string,
  body?: unknown,
  extraHeaders?: Record<string, string>
): Promise<ControlRequestResult<T>> {
  try {
    const headers: Record<string, string> = { ...(extraHeaders ?? {}) };
    let payload: string | undefined;
    if (body !== undefined) {
      headers['Content-Type'] = 'application/json';
      payload = JSON.stringify(body);
    }
    const response = await authorizedFetch(path, {
      method,
      headers,
      ...(payload ? { body: payload } : {})
    });
    const parsed = await readJson(response);
    if (!response.ok) {
      const failure = controlFailure(response, parsed);
      console.error('[control] request failed', {
        path,
        status: response.status,
        body: parsed,
        message: failure.message
      });
      return failure;
    }
    return { ok: true, status: response.status, data: parsed as T };
  } catch {
    return { ok: false, status: 503, message: userFacingControlMessage(503) };
  }
}

const ANALYTICS_QUEUE_LIMIT = 20;
const analyticsQueue: Array<{ path: '/v1/events' | '/v1/presence'; body: unknown }> = [];
let analyticsFlushing = false;

/** Best-effort analytics. Never refreshes or clears the desktop session. */
async function postAnalytics(path: string, body: unknown): Promise<boolean> {
  const headers = authorizationHeaderRecord();
  if (!headers.Authorization) {
    return false;
  }
  try {
    const response = await fetch(`${runtimeControlApiUrl()}${path}`, {
      method: 'POST',
      headers: {
        Accept: 'application/json',
        'Content-Type': 'application/json',
        ...headers
      },
      body: JSON.stringify(body),
      signal: AbortSignal.timeout(4000)
    });
    return response.ok;
  } catch {
    return false;
  }
}

function enqueueAnalytics(path: '/v1/events' | '/v1/presence', body: unknown): void {
  if (!authorizationHeaderRecord().Authorization) {
    return;
  }
  analyticsQueue.push({ path, body });
  if (analyticsQueue.length > ANALYTICS_QUEUE_LIMIT) {
    analyticsQueue.splice(0, analyticsQueue.length - ANALYTICS_QUEUE_LIMIT);
  }
}

async function flushAnalytics(): Promise<void> {
  if (analyticsFlushing) {
    return;
  }
  analyticsFlushing = true;
  try {
    while (analyticsQueue.length > 0) {
      const next = analyticsQueue[0];
      if (!next) {
        return;
      }
      const sent = await postAnalytics(next.path, next.body);
      if (!sent) {
        return;
      }
      analyticsQueue.shift();
    }
  } finally {
    analyticsFlushing = false;
  }
}

export async function recordProductEvent(input: {
  eventName: 'app_opened' | 'session_started' | 'session_ended' | 'project_exported' | 'error_occurred';
  sessionId?: string;
  projectId?: string;
  metadata?: Record<string, unknown>;
}): Promise<void> {
  enqueueAnalytics('/v1/events', input);
  await flushAnalytics();
}

export async function touchPresence(input: {
  sessionId?: string;
  activity: 'idle' | 'generating' | 'exporting';
}): Promise<void> {
  enqueueAnalytics('/v1/presence', input);
  await flushAnalytics();
}

export async function fetchCreditBalance(): Promise<CreditBalance | null> {
  const result = await controlGet<CreditBalance>('/v1/me/credits');
  if (!result.ok) {
    return null;
  }
  const generationAvailable = result.data?.generationAvailable;
  const generationReserved = result.data?.generationReserved;
  const editAvailable = result.data?.editAvailable;
  const editReserved = result.data?.editReserved;
  if (
    typeof generationAvailable === 'number'
    && typeof generationReserved === 'number'
    && typeof editAvailable === 'number'
    && typeof editReserved === 'number'
  ) {
    return {
      available: generationAvailable + editAvailable,
      reserved: generationReserved + editReserved,
      generationAvailable,
      generationReserved,
      editAvailable,
      editReserved
    };
  }
  const available = result.data?.available;
  const reserved = result.data?.reserved;
  if (typeof available !== 'number' || typeof reserved !== 'number') {
    return null;
  }
  return { available, reserved };
}

export async function beginGenerationJob(input: {
  prompt: string;
  provider?: string;
  generationMode?: string;
  operation?: string;
  idempotencyKey: string;
}): Promise<ControlRequestResult<{ id: string; status: string; meter?: string }>> {
  return controlSend(
    'POST',
    '/v1/generations',
    {
      prompt: input.prompt,
      provider: input.provider ?? 'local',
      ...(input.generationMode ? { generationMode: input.generationMode } : {}),
      ...(input.operation ? { operation: input.operation } : {})
    },
    { 'Idempotency-Key': input.idempotencyKey }
  );
}

export async function completeGenerationJob(
  id: string
): Promise<ControlRequestResult<{ id: string; status: string }>> {
  return controlSend('POST', `/v1/generations/${encodeURIComponent(id)}/complete`);
}

export async function failGenerationJob(
  id: string,
  error = 'failed'
): Promise<ControlRequestResult<{ id: string; status: string }>> {
  return controlSend('POST', `/v1/generations/${encodeURIComponent(id)}/fail`, { error });
}

export async function generateLyriaInstrumentAudio(input: {
  prompt: string;
  generationMode?: string;
}): Promise<ControlRequestResult<{ mimeType: string; audioBase64: string; taskId?: string }>> {
  return controlSend('POST', '/v1/ai/instruments/generate', {
    prompt: input.prompt,
    ...(input.generationMode ? { generationMode: input.generationMode } : {})
  });
}

export async function transcribeInstrumentAudio(input: {
  audioBase64: string;
  mimeType: string;
  durationMs: number;
  expectedDurationMs: number;
  bars: number;
  bpm: number;
  beatsPerBar?: number;
  instrumentHint: string;
  allParts?: boolean;
  performanceTiming?: boolean;
}): Promise<ControlRequestResult<{
  notes: Array<{ pitch: number; start: number; end: number; velocity: number }>;
  parts?: Array<{
    instrument: string;
    notes: Array<{ pitch: number; start: number; end: number; velocity: number }>;
  }>;
  midiFailed: boolean;
  skipReason?: string;
  transcriptionJobId?: string;
  timingApplied?: string;
  tempoBpm?: number;
}>> {
  return controlSend('POST', '/v1/ai/instruments/transcribe', {
    audioBase64: input.audioBase64,
    mimeType: input.mimeType,
    durationMs: input.durationMs,
    expectedDurationMs: input.expectedDurationMs,
    bars: input.bars,
    bpm: input.bpm,
    instrumentHint: input.instrumentHint,
    ...(input.allParts ? { allParts: true } : {}),
    ...(input.performanceTiming ? { performanceTiming: true } : {}),
    ...(typeof input.beatsPerBar === 'number' ? { beatsPerBar: input.beatsPerBar } : {})
  });
}

export async function upsertLocalProjectMetadata(input: {
  localProjectId: string;
  name: string;
  bpm: number;
  key: string;
}): Promise<void> {
  if (!authorizationHeaderRecord().Authorization) {
    return;
  }
  const result = await controlSend('PUT', `/v1/projects/local/${encodeURIComponent(input.localProjectId)}`, {
    name: input.name,
    bpm: input.bpm,
    key: input.key
  });
  if (!result.ok && result.status !== 401) {
    console.warn('[control-plane] project metadata sync skipped', result.status);
  }
}
