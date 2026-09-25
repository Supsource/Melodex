import { describe, expect, it } from 'vitest';

import {
  parseEntitlementSnapshot,
  userFacingControlMessage
} from '../src/main/services/controlPlaneMessages';
import { melodexControlApiUrl, melodexWebBaseUrl } from '../src/main/services/melodexUrls';
import { isBillableAiRoute } from '../src/common/billableRoutes';

describe('control-plane URLs', () => {
  it('unpackaged + no env → local :18080; website defaults to www.melodexstudio.com', () => {
    expect(melodexControlApiUrl({}, { packaged: false })).toBe('http://127.0.0.1:18080');
    expect(melodexWebBaseUrl({})).toBe('https://www.melodexstudio.com');
  });

  it('unpackaged + non-loopback env → supplied URL', () => {
    expect(
      melodexControlApiUrl(
        { MELODEX_API_URL: 'https://api.example.test/' },
        { packaged: false }
      )
    ).toBe('https://api.example.test');
  });

  it('packaged + no env → production API', () => {
    expect(melodexControlApiUrl({}, { packaged: true })).toBe('https://api.melodexstudio.com');
  });

  it('packaged + localhost → production API', () => {
    expect(
      melodexControlApiUrl({ MELODEX_API_URL: 'http://localhost:18080' }, { packaged: true })
    ).toBe('https://api.melodexstudio.com');
  });

  it('packaged + 127.0.0.1 → production API', () => {
    expect(
      melodexControlApiUrl({ MELODEX_API_URL: 'http://127.0.0.1:18080/' }, { packaged: true })
    ).toBe('https://api.melodexstudio.com');
  });

  it('packaged + non-loopback env → supplied URL', () => {
    expect(
      melodexControlApiUrl(
        { MELODEX_API_URL: 'https://staging-api.example.test' },
        { packaged: true }
      )
    ).toBe('https://staging-api.example.test');
  });

  it('packaged + localhost website → production website', () => {
    expect(
      melodexWebBaseUrl({ MELODEX_WEB_URL: 'http://localhost:3000' }, { packaged: true })
    ).toBe('https://www.melodexstudio.com');
    expect(
      melodexWebBaseUrl(
        { MELODEX_LOGIN_PAGE_URL: 'http://127.0.0.1:3000/login' },
        { packaged: true }
      )
    ).toBe('https://www.melodexstudio.com');
  });

  it('splits website and control API', () => {
    expect(
      melodexWebBaseUrl({
        MELODEX_WEB_URL: 'http://localhost:3000',
        MELODEX_API_URL: 'http://127.0.0.1:18080'
      })
    ).toBe('http://localhost:3000');
    expect(
      melodexControlApiUrl(
        {
          MELODEX_WEB_URL: 'http://localhost:3000',
          MELODEX_API_URL: 'http://127.0.0.1:18080/'
        },
        { packaged: false }
      )
    ).toBe('http://127.0.0.1:18080');
  });

  it('derives website origin from the login page', () => {
    expect(melodexWebBaseUrl({ MELODEX_LOGIN_PAGE_URL: 'https://example.test/login' })).toBe(
      'https://example.test'
    );
  });

  it('canonicalizes apex melodexstudio.com to www for token refresh', () => {
    expect(melodexWebBaseUrl({ MELODEX_WEB_URL: 'https://melodexstudio.com' })).toBe(
      'https://www.melodexstudio.com'
    );
    expect(melodexWebBaseUrl({ MELODEX_LOGIN_PAGE_URL: 'https://melodexstudio.com/login' })).toBe(
      'https://www.melodexstudio.com'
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
      generationLimit: 50,
      editLimit: 100,
      maxTracks: 15,
      generationsUsed: 1,
      generationsRemaining: 49,
      editsRemaining: 100
    });
    expect(snapshot?.entitled).toBe(true);
    expect(snapshot?.generationLimit).toBe(50);
    expect(snapshot?.generationsRemaining).toBe(49);
    expect(snapshot?.editLimit).toBe(100);
    expect(snapshot?.maxTracks).toBe(15);
    expect(snapshot?.planId).toBe('hobby');
  });

  it('rejects invalid plan ids', () => {
    expect(parseEntitlementSnapshot({ planId: 'gold', entitled: true })).toBeNull();
  });

  it('maps a legacy label subscription to producer', () => {
    expect(parseEntitlementSnapshot({ planId: 'label', entitled: true, status: 'active', currentPeriodEnd: null, cancelAtPeriodEnd: false })?.planId).toBe('producer');
  });
});

describe('control-plane errors', () => {
  it('maps status codes without leaking internals', () => {
    expect(userFacingControlMessage(401)).toMatch(/Sign in/i);
    expect(userFacingControlMessage(403)).toMatch(/Upgrade|usable/i);
    expect(userFacingControlMessage(402)).toMatch(/AI/i);
    expect(userFacingControlMessage(402, "You've used this month's AI generations. The studio stays fully usable — upgrade for more AI.")).toMatch(/generations/i);
    expect(userFacingControlMessage(500)).toMatch(/unavailable/i);
    expect(userFacingControlMessage(502, 'upstream unavailable')).toMatch(/temporarily unavailable/i);
    expect(userFacingControlMessage(502, "The music model didn't return audio. Try again.")).toMatch(/didn't return audio/i);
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
