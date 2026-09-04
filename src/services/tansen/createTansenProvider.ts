/**
 * Desktop Tansen provider factory.
 * Remote credentials stay in the Electron main process only — never renderer.
 * Server-side Tansen (Go → Tansen) is the long-term path; this local/remote
 * desktop provider is preserved so existing generation keeps working.
 */
import { LocalTansenProvider } from './LocalTansenProvider';
import { RemoteTansenProvider } from './RemoteTansenProvider';
import type { TansenProvider } from './TansenProvider';

export function tansenProviderMode(): 'local' | 'remote' {
  const raw = (process.env.MELODEX_TANSEN_PROVIDER || 'local').trim().toLowerCase();
  return raw === 'remote' ? 'remote' : 'local';
}

export function createTansenProvider(): TansenProvider {
  if (tansenProviderMode() === 'remote') {
    return new RemoteTansenProvider();
  }
  return new LocalTansenProvider();
}
