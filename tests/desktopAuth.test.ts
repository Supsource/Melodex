import { describe, expect, it } from 'vitest';

import { IPC_CHANNELS } from '../src/common/types';
import {
  deepLinkContainsJwtParam,
  parseMelodexAuthCode
} from '../src/main/services/authDeepLink';
import { isAccessTokenStale, storedExpiresAtMs } from '../src/main/services/authManager';

describe('desktop deep link', () => {
  it('accepts opaque codes only', () => {
    expect(parseMelodexAuthCode('melodex://auth?code=opaque-desktop-code')).toBe('opaque-desktop-code');
  });

  it('rejects jwt token query params', () => {
    const jwt = 'aaa.bbb.ccc';
    expect(deepLinkContainsJwtParam(`melodex://auth?token=${jwt}`)).toBe(true);
    expect(parseMelodexAuthCode(`melodex://auth?token=${jwt}`)).toBeNull();
    expect(parseMelodexAuthCode(`melodex://auth?code=${jwt}`)).toBeNull();
  });
});

describe('ipc surface', () => {
  it('does not expose entitlements:set', () => {
    expect('entitlementsSet' in IPC_CHANNELS).toBe(false);
    expect(Object.values(IPC_CHANNELS).includes('entitlements:set')).toBe(false);
  });

  it('exposes generation control-plane channels', () => {
    expect(IPC_CHANNELS.generationBegin).toBe('generation:begin');
    expect(IPC_CHANNELS.generationComplete).toBe('generation:complete');
    expect(IPC_CHANNELS.generationFail).toBe('generation:fail');
  });
});

describe('access token freshness', () => {
  it('treats unix-second expires_at as milliseconds', () => {
    expect(storedExpiresAtMs(1_700_000_000)).toBe(1_700_000_000_000);
    expect(storedExpiresAtMs(1_700_000_000_000)).toBe(1_700_000_000_000);
  });

  it('refreshes tokens before they expire', () => {
    const now = 1_700_000_000_000;
    expect(
      isAccessTokenStale({ access_token: 'a.b.c', expires_at: (now + 30_000) / 1000 }, now)
    ).toBe(true);
    expect(
      isAccessTokenStale({ access_token: 'a.b.c', expires_at: (now + 10 * 60_000) / 1000 }, now)
    ).toBe(false);
  });
});
