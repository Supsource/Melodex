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
