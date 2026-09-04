import { describe, expect, it } from 'vitest';

import {
  parseEntitlementSnapshot,
  userFacingControlMessage
} from '../src/main/services/controlPlaneMessages';
import { melodexControlApiUrl, melodexWebBaseUrl } from '../src/main/services/melodexUrls';
import { isBillableAiRoute } from '../src/common/billableRoutes';

describe('control-plane URLs', () => {
  it('defaults Go API to local :18080 and website to melodexstudio.com', () => {
    expect(melodexControlApiUrl({})).toBe('http://127.0.0.1:18080');
    expect(melodexWebBaseUrl({})).toBe('https://melodexstudio.com');
  });

  it('splits website and control API', () => {
    expect(
      melodexWebBaseUrl({
        MELODEX_WEB_URL: 'http://localhost:3000',
        MELODEX_API_URL: 'http://127.0.0.1:18080'
      })
    ).toBe('http://localhost:3000');
    expect(
      melodexControlApiUrl({
        MELODEX_WEB_URL: 'http://localhost:3000',
        MELODEX_API_URL: 'http://127.0.0.1:18080/'
      })
    ).toBe('http://127.0.0.1:18080');
  });

  it('derives website origin from the login page', () => {
    expect(melodexWebBaseUrl({ MELODEX_LOGIN_PAGE_URL: 'https://example.test/login' })).toBe(
      'https://example.test'
    );
  });
});

describe('entitlement parse', () => {
  it('accepts Go entitlement JSON and ignores unknown fields', () => {
    const snapshot = parseEntitlementSnapshot({
      planId: 'hobby',
      entitled: true,
      status: 'active',
      currentPeriodEnd: '2026-10-01T00:00:00Z',
      cancelAtPeriodEnd: false,
      monthlyCredits: 50,
      creditsAvailable: 49,
      creditsReserved: 1
    });
    expect(snapshot?.entitled).toBe(true);
    expect(snapshot?.creditsAvailable).toBe(49);
    expect(snapshot?.planId).toBe('hobby');
  });

  it('rejects invalid plan ids', () => {
    expect(parseEntitlementSnapshot({ planId: 'gold', entitled: true })).toBeNull();
  });
});

describe('control-plane errors', () => {
  it('maps status codes without leaking internals', () => {
    expect(userFacingControlMessage(401)).toMatch(/Sign in/i);
    expect(userFacingControlMessage(403)).toMatch(/plan/i);
    expect(userFacingControlMessage(402)).toMatch(/credits/i);
    expect(userFacingControlMessage(500)).toMatch(/unavailable/i);
  });
});

describe('billable routes', () => {
  it('charges AI generation, not local mix edits', () => {
    expect(isBillableAiRoute('delegate_llm')).toBe(true);
    expect(isBillableAiRoute('regenerate_bass')).toBe(true);
    expect(isBillableAiRoute('set_bpm')).toBe(false);
    expect(isBillableAiRoute('mute_track')).toBe(false);
  });
});
