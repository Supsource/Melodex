import type { AiPlannerProvider, AiProviderStatus } from '../../common/types';

export const AIROUTER_DEFAULT_BASE_URL = 'https://api.airouter.in/v1';
export const PLANNER_MAX_TOKENS = 2048;
export const INTERPRETER_MAX_TOKENS = 4096;
export const COMPOSER_MAX_TOKENS = 4096;
export const COPILOT_MAX_TOKENS = 4096;
export const AIROUTER_MAX_ATTEMPTS = 3;
export const AIROUTER_BACKOFF_MS = [400, 800] as const;

export type AirouterRuntimeFetch = (input: string, init?: RequestInit) => Promise<Response>;

export interface AirouterRuntimeTransport {
  getKey: () => string | undefined;
  getBaseUrl: () => string;
  isConfigured?: () => boolean;
  fetchImpl?: AirouterRuntimeFetch;
}

let runtimeTransport: AirouterRuntimeTransport | null = null;

export function configureAirouterRuntime(transport: AirouterRuntimeTransport | null): void {
  runtimeTransport = transport;
}

export function isAirouterRuntimeActive(): boolean {
  return runtimeTransport !== null;
}

export function getAirouterFetch(): AirouterRuntimeFetch | undefined {
  return runtimeTransport?.fetchImpl;
}

export const AIROUTER_DEFAULT_MODELS: Record<AiPlannerProvider, string> = {
  gemini: 'google/gemini-2.5-flash',
  openai: 'openai/gpt-5.2',
  anthropic: 'anthropic/claude-sonnet-4'
};

/** Musical planner only. Ids from GET /v1/models, one network call each. */
export const PLANNER_MODEL_CHAIN: ReadonlyArray<{ provider: AiPlannerProvider; model: string; label: string }> = [
  { provider: 'anthropic', model: 'anthropic/claude-sonnet-4.5', label: 'Sonnet' },
  { provider: 'gemini', model: 'google/gemini-3.6-flash', label: 'Gemini' },
  { provider: 'anthropic', model: 'anthropic/claude-haiku-4.5', label: 'Haiku' }
];

/** Always these three models. A preference model must not drop Haiku from the chain. */
export function plannerModelAttempts(): Array<{ provider: AiPlannerProvider; model: string; label: string }> {
  return PLANNER_MODEL_CHAIN.map((item) => ({ ...item }));
}

const MODEL_ENV: Record<AiPlannerProvider, string> = {
  gemini: 'AIROUTER_GEMINI_MODEL',
  openai: 'AIROUTER_OPENAI_MODEL',
  anthropic: 'AIROUTER_ANTHROPIC_MODEL'
};

export function readAirouterEnv(key: string): string | undefined {
  const value = process.env[key]?.trim();
  return value || undefined;
}

export function getAirouterApiKey(): string | undefined {
  if (runtimeTransport) {
    return runtimeTransport.getKey();
  }
  return readAirouterEnv('AIROUTER_API_KEY') || readAirouterEnv('OPENAI_API_KEY');
}

export function getAirouterBaseUrl(): string {
  if (runtimeTransport) {
    return runtimeTransport.getBaseUrl().replace(/\/$/, '');
  }
  const configured = readAirouterEnv('AIROUTER_BASE_URL') || readAirouterEnv('OPENAI_BASE_URL');
  if (configured) {
    return configured.replace(/\/$/, '');
  }
  return AIROUTER_DEFAULT_BASE_URL;
}

export function isAirouterConfigured(): boolean {
  if (runtimeTransport?.isConfigured) {
    return runtimeTransport.isConfigured();
  }
  return Boolean(getAirouterApiKey());
}

export function airouterNotConfiguredMessage(): string {
  if (runtimeTransport) {
    return 'Sign in to use Cloud AI.';
  }
  return 'AIRouter is not configured. Set AIROUTER_API_KEY in .env.';
}

export function modelForProvider(provider: AiPlannerProvider, override?: string | null): string {
  const explicit = override?.trim();
  if (explicit) {
    return explicit;
  }
  const fromEnv = readAirouterEnv(MODEL_ENV[provider]);
  if (fromEnv) {
    return fromEnv;
  }
  return AIROUTER_DEFAULT_MODELS[provider];
}

export function airouterProviderStatus(): AiProviderStatus {
  const configured = isAirouterConfigured();
  return {
    gemini: configured,
    openai: configured,
    anthropic: configured
  };
}
