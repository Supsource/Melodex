import { app } from 'electron';

import { configureAirouterRuntime } from '../../ai/airouter/config';
import {
  clearToken,
  ensureFreshSession,
  getToken,
  refreshDesktopSessionResult
} from './authManager';
import { runtimeControlApiUrl } from './controlPlaneClient';

function packagedAirouterBaseUrl(): string {
  return `${runtimeControlApiUrl().replace(/\/$/, '')}/v1/ai`;
}

async function packagedAirouterFetch(input: string, init?: RequestInit): Promise<Response> {
  await ensureFreshSession();
  const headers = new Headers(init?.headers);
  const token = getToken();
  if (token) {
    headers.set('Authorization', `Bearer ${token}`);
  } else {
    headers.delete('Authorization');
  }

  const send = (nextHeaders: Headers) => globalThis.fetch(input, { ...init, headers: nextHeaders });
  let response = await send(headers);
  if (response.status === 401) {
    const refreshed = await refreshDesktopSessionResult();
    if (refreshed === 'ok') {
      const retryHeaders = new Headers(init?.headers);
      const next = getToken();
      if (next) {
        retryHeaders.set('Authorization', `Bearer ${next}`);
      }
      response = await send(retryHeaders);
    } else if (refreshed === 'invalid') {
      await clearToken();
    }
  }
  return response;
}

/** Packaged desktop talks to the Go AI proxy with the Melodex session. Unpackaged keeps .env AIRouter. */
export function installPackagedAirouterTransport(): void {
  if (!app.isPackaged) {
    configureAirouterRuntime(null);
    return;
  }
  configureAirouterRuntime({
    getBaseUrl: packagedAirouterBaseUrl,
    getKey: () => getToken() ?? undefined,
    isConfigured: () => Boolean(getToken()),
    fetchImpl: packagedAirouterFetch
  });
}
