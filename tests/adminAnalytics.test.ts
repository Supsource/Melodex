import { readdirSync, readFileSync, statSync } from 'node:fs';
import { join } from 'node:path';

import { describe, expect, it } from 'vitest';

import { credentialsMatch, createSessionValue, verifySessionValue } from '../webapps/melodex-admin/lib/auth/session';
import {
  buildReport,
  extractChargeCents,
  timelineFor,
  type Facts
} from '../webapps/melodex-admin/lib/admin/metrics';

const NOW = new Date('2026-09-26T12:00:00.000Z');

function facts(partial: Partial<Facts> = {}): Facts {
  return {
    now: NOW,
    users: [],
    projects: [],
    jobs: [],
    events: [],
    presence: [],
    entitlements: [],
    subscriptions: [],
    billingEvents: [],
    customers: [],
    ...partial
  };
}

describe('admin session', () => {
  it('accepts env credentials and rejects a bad cookie', async () => {
    process.env.ADMIN_EMAIL = 'admin@melodex.test';
    process.env.ADMIN_PASSWORD = 'secret-pass';
    process.env.ADMIN_SESSION_SECRET = 'session-secret';
    expect(await credentialsMatch('Admin@Melodex.test', 'secret-pass')).toBe(true);
    expect(await credentialsMatch('admin@melodex.test', 'wrong-pass')).toBe(false);
    const token = await createSessionValue();
    expect(token).toBeTruthy();
    expect(await verifySessionValue(token)).toBe(true);
    expect(await verifySessionValue('v1.1.deadbeef')).toBe(false);
  });

  it('does not import the service role into client components', () => {
    const root = join(process.cwd(), 'webapps/melodex-admin');
    const files = walk(root).filter((file) => file.endsWith('.ts') || file.endsWith('.tsx'));
    for (const file of files) {
      const text = readFileSync(file, 'utf8');
      const client = text.includes('"use client"') || text.includes("'use client'");
      if (!client) continue;
      expect(text, file).not.toContain('SUPABASE_SERVICE_ROLE');
      expect(text, file).not.toContain('createAdminClient');
      expect(text, file).not.toContain('ADMIN_PASSWORD');
    }
  });
});

function walk(dir: string): string[] {
  const out: string[] = [];
  for (const entry of readdirSync(dir)) {
    if (entry === 'node_modules' || entry === '.next') continue;
    const path = join(dir, entry);
    if (statSync(path).isDirectory()) out.push(...walk(path));
    else out.push(path);
  }
  return out;
}

describe('admin analytics', () => {
  it('does not double-count generation jobs as AI events', () => {
    const report = buildReport(
      facts({
        users: [{ id: 'u1', email: 'a@melodex.test', createdAt: '2026-09-01T00:00:00.000Z', lastSignInAt: null }],
        projects: [
          {
            id: 'p1',
            userId: 'u1',
            name: 'Sketch',
            createdAt: '2026-09-02T00:00:00.000Z',
            updatedAt: '2026-09-02T00:00:00.000Z',
            lastOpenedAt: '2026-09-02T00:00:00.000Z'
          }
        ],
        jobs: [
          {
            id: 'j1',
            userId: 'u1',
            projectId: 'p1',
            meter: 'song',
            operationType: 'song_generation',
            status: 'completed',
            provider: 'local',
            errorCode: null,
            promptExcerpt: 'lofi',
            startedAt: '2026-09-20T00:00:00.000Z',
            finishedAt: '2026-09-20T00:00:02.000Z',
            createdAt: '2026-09-20T00:00:00.000Z'
          }
        ],
        events: [
          {
            id: 'e-dup',
            userId: 'u1',
            sessionId: null,
            projectId: 'p1',
            eventName: 'ai_action_completed',
            occurredAt: '2026-09-20T00:00:02.000Z',
            metadata: { source: 'generation_job', action: 'song_generation' }
          },
          {
            id: 'e-lyria',
            userId: 'u1',
            sessionId: null,
            projectId: null,
            eventName: 'ai_action_completed',
            occurredAt: '2026-09-21T00:00:00.000Z',
            metadata: { source: 'lyria', action: 'song_generation', meter: 'song', latencyMs: 1000 }
          },
          {
            id: 'e-chat',
            userId: 'u1',
            sessionId: null,
            projectId: null,
            eventName: 'ai_action_completed',
            occurredAt: '2026-09-22T00:00:00.000Z',
            metadata: { source: 'chat', action: 'chat', latencyMs: 400 }
          }
        ]
      })
    );

    expect(report.totals.songs.allTime).toBe(2);
    expect(report.totals.aiActions.allTime).toBe(3);
    expect(report.ai.successful).toBe(3);
    expect(report.totals.activation).toEqual({ users: 1, rate: 1 });
  });

  it('builds a nested funnel and keeps export from zeroing later steps', () => {
    const user = (id: string, createdAt: string) => ({
      id,
      email: `${id}@melodex.test`,
      createdAt,
      lastSignInAt: null
    });
    const report = buildReport(
      facts({
        users: [user('a', '2026-09-01T00:00:00.000Z'), user('b', '2026-09-01T00:00:00.000Z'), user('c', '2026-09-20T00:00:00.000Z')],
        projects: [
          {
            id: 'pa',
            userId: 'a',
            name: 'A',
            createdAt: '2026-09-02T00:00:00.000Z',
            updatedAt: '2026-09-03T00:00:00.000Z',
            lastOpenedAt: null
          }
        ],
        jobs: [
          {
            id: 'song',
            userId: 'a',
            projectId: 'pa',
            meter: 'song',
            operationType: 'song_generation',
            status: 'completed',
            provider: 'local',
            errorCode: null,
            promptExcerpt: null,
            startedAt: null,
            finishedAt: '2026-09-02T01:00:00.000Z',
            createdAt: '2026-09-02T01:00:00.000Z'
          },
          {
            id: 'song2',
            userId: 'a',
            projectId: 'pa',
            meter: 'song',
            operationType: 'song_generation',
            status: 'completed',
            provider: 'local',
            errorCode: null,
            promptExcerpt: null,
            startedAt: null,
            finishedAt: '2026-09-04T01:00:00.000Z',
            createdAt: '2026-09-04T01:00:00.000Z'
          },
          {
            id: 'edit',
            userId: 'a',
            projectId: 'pa',
            meter: 'edit',
            operationType: 'project_edit',
            status: 'completed',
            provider: 'local',
            errorCode: null,
            promptExcerpt: null,
            startedAt: null,
            finishedAt: '2026-09-03T01:00:00.000Z',
            createdAt: '2026-09-03T01:00:00.000Z'
          }
        ],
        entitlements: [{ userId: 'a', planId: 'hobby', entitled: true, status: 'active', cancelAtPeriodEnd: false, currentPeriodEnd: null }]
      })
    );

    const counts = Object.fromEntries(report.funnel.map((step) => [step.id, step.count]));
    expect(counts).toMatchObject({
      signed_up: 3,
      opened: 1,
      project: 1,
      song: 1,
      edit: 1,
      multiple: 1,
      export: 0,
      returned: 1,
      paid: 1
    });
    expect(report.totals.catalogMrrCents).toBe(2000);
    expect(report.totals.payingUsers).toBe(1);
  });

  it('does not treat catalog price as cash when Dodo omits an amount', () => {
    const report = buildReport(
      facts({
        users: [{ id: 'u1', email: 'pay@melodex.test', createdAt: '2026-09-01T00:00:00.000Z', lastSignInAt: null }],
        entitlements: [{ userId: 'u1', planId: 'creator', entitled: true, status: 'active', cancelAtPeriodEnd: false, currentPeriodEnd: null }],
        billingEvents: [
          {
            id: 'wh_1',
            eventType: 'subscription.active',
            createdAt: '2026-09-10T00:00:00.000Z',
            payload: { data: { metadata: { melodex_user_id: 'u1' }, customer: { customer_id: 'cus_1' } } }
          }
        ],
        customers: [{ userId: 'u1', dodoCustomerId: 'cus_1' }]
      })
    );

    expect(report.totals.catalogMrrCents).toBe(4500);
    expect(report.totals.cashAllTime).toEqual({
      available: false,
      reason: 'Dodo billing events in this period do not include a charge amount.'
    });
    expect(report.users[0]?.amountPaidCents).toBeNull();
  });

  it('sums confirmed USD charges and groups identical errors', () => {
    const report = buildReport(
      facts({
        users: [
          { id: 'u1', email: 'a@melodex.test', createdAt: '2026-09-01T00:00:00.000Z', lastSignInAt: null },
          { id: 'u2', email: 'b@melodex.test', createdAt: '2026-09-01T00:00:00.000Z', lastSignInAt: null }
        ],
        jobs: [
          {
            id: 'f1',
            userId: 'u1',
            projectId: null,
            meter: 'midi',
            operationType: 'midi_generation',
            status: 'failed',
            provider: 'local',
            errorCode: 'timeout',
            promptExcerpt: null,
            startedAt: '2026-09-25T00:00:00.000Z',
            finishedAt: '2026-09-25T00:01:00.000Z',
            createdAt: '2026-09-25T00:00:00.000Z'
          },
          {
            id: 'f2',
            userId: 'u2',
            projectId: null,
            meter: 'midi',
            operationType: 'midi_generation',
            status: 'failed',
            provider: 'local',
            errorCode: 'timeout',
            promptExcerpt: null,
            startedAt: '2026-09-26T00:00:00.000Z',
            finishedAt: '2026-09-26T00:01:00.000Z',
            createdAt: '2026-09-26T00:00:00.000Z'
          }
        ],
        events: [
          {
            id: 'err',
            userId: 'u1',
            sessionId: 'sess-1',
            projectId: null,
            eventName: 'error_occurred',
            occurredAt: '2026-09-26T01:00:00.000Z',
            metadata: { source: 'renderer', message: 'playback failed' }
          }
        ],
        billingEvents: [
          {
            id: 'pay',
            eventType: 'payment.succeeded',
            createdAt: '2026-09-26T02:00:00.000Z',
            payload: { amount: 2000, currency: 'USD', metadata: { melodex_user_id: 'u1' } }
          }
        ]
      })
    );

    expect(report.totals.cashAllTime).toEqual({ available: true, cents: 2000 });
    expect(report.errors[0]).toMatchObject({ title: 'timeout', users: 2, occurrences: 2 });
    expect(report.errors.some((group) => group.title === 'Client error' && group.message === 'playback failed')).toBe(true);
    expect(extractChargeCents({ amount: 20.5, currency: 'USD' })).toBe(2050);
    expect(extractChargeCents({ amount: 2000, currency: 'EUR' })).toBeNull();
    expect(extractChargeCents({ data: { currency: 'USD', recurring_pre_tax_amount: 1500 } })).toBe(1500);
    const priced = buildReport(
      facts({
        billingEvents: [
          {
            id: 'active',
            eventType: 'subscription.active',
            createdAt: '2026-09-10T00:00:00.000Z',
            payload: { data: { currency: 'USD', recurring_pre_tax_amount: 1500 } }
          },
          {
            id: 'updated',
            eventType: 'subscription.updated',
            createdAt: '2026-09-11T00:00:00.000Z',
            payload: { data: { currency: 'USD', recurring_pre_tax_amount: 1500 } }
          }
        ]
      })
    );
    expect(priced.totals.cashAllTime).toEqual({ available: true, cents: 1500 });

    const timeline = timelineFor(
      facts({
        users: [{ id: 'u1', email: 'a@melodex.test', createdAt: '2026-09-01T00:00:00.000Z', lastSignInAt: null }],
        jobs: [
          {
            id: 'j1',
            userId: 'u1',
            projectId: null,
            meter: 'song',
            operationType: 'song_generation',
            status: 'completed',
            provider: 'local',
            errorCode: null,
            promptExcerpt: 'a calm loop',
            startedAt: '2026-09-02T00:00:00.000Z',
            finishedAt: '2026-09-02T00:00:03.000Z',
            createdAt: '2026-09-02T00:00:00.000Z'
          }
        ]
      }),
      'u1'
    );
    expect(timeline.map((entry) => entry.kind)).toEqual(['ai', 'signup']);
    expect(timeline[0]).toMatchObject({ detail: 'a calm loop', latencyMs: 3000, success: true });
  });

  it('labels recent presence instead of treating an empty table as a live user', () => {
    const report = buildReport(
      facts({
        users: [{ id: 'u1', email: 'a@melodex.test', createdAt: '2026-09-01T00:00:00.000Z', lastSignInAt: NOW.toISOString() }],
        presence: [{ userId: 'u1', sessionId: 'sess', lastSeenAt: '2026-09-26T11:59:00.000Z', activity: 'idle' }]
      })
    );
    expect(report.totals.activeNow).toBe(1);
    expect(report.users[0]?.activeNow).toBe(true);

    const stale = buildReport(
      facts({
        users: [{ id: 'u1', email: 'a@melodex.test', createdAt: '2026-09-01T00:00:00.000Z', lastSignInAt: NOW.toISOString() }],
        presence: [{ userId: 'u1', sessionId: 'sess', lastSeenAt: '2026-09-26T11:00:00.000Z', activity: 'idle' }]
      })
    );
    expect(stale.totals.activeNow).toBe(0);
    expect(stale.totals.songs.allTime).toBe(0);
    expect(stale.ai.costAvailable).toBe(false);
  });
});
