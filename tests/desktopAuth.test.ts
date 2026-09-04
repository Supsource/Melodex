import { describe, expect, it } from 'vitest';

import { IPC_CHANNELS } from '../src/common/types';
import {
  deepLinkContainsJwtParam,
  parseMelodexAuthCode
} from '../src/main/services/authDeepLink';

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
