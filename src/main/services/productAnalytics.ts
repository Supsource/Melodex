import { randomUUID } from 'node:crypto';

import { app } from 'electron';

import { getPublicSession, onAuthSessionChanged } from './authManager';
import { recordProductEvent, touchPresence } from './controlPlaneClient';

const HEARTBEAT_MS = 60_000;

let sessionId = randomUUID();
let sessionOpen = false;
let started = false;

function authed(): boolean {
  return getPublicSession().isAuthenticated;
}

async function openSession(): Promise<void> {
  if (sessionOpen || !authed()) {
    return;
  }
  sessionOpen = true;
  await recordProductEvent({ eventName: 'session_started', sessionId });
  await recordProductEvent({ eventName: 'app_opened', sessionId });
  await touchPresence({ sessionId, activity: 'idle' });
}

async function closeSession(): Promise<void> {
  if (!sessionOpen) {
    return;
  }
  sessionOpen = false;
  const ending = sessionId;
  sessionId = randomUUID();
  await recordProductEvent({ eventName: 'session_ended', sessionId: ending });
}

export function startProductAnalytics(): void {
  if (started) {
    return;
  }
  started = true;

  onAuthSessionChanged(() => {
    if (authed()) {
      void openSession();
      return;
    }
    void closeSession();
  });

  if (authed()) {
    void openSession();
  }

  setInterval(() => {
    if (!authed() || !sessionOpen) {
      return;
    }
    void touchPresence({ sessionId, activity: 'idle' });
  }, HEARTBEAT_MS);

  app.on('before-quit', () => {
    void closeSession();
  });

  app.on('browser-window-created', (_event, window) => {
    window.webContents.on('render-process-gone', (_gone, details) => {
      recordClientError('renderer', details.reason || 'render process gone');
    });
  });

  process.on('uncaughtException', (error) => {
    recordClientError('main', error instanceof Error ? error.message : 'uncaught exception');
  });
}

export function recordExport(format: 'wav' | 'midi' | 'stems', stems = false): void {
  void recordProductEvent({
    eventName: 'project_exported',
    sessionId,
    metadata: { format, stems }
  });
}

export function recordClientError(source: string, message: string): void {
  void recordProductEvent({
    eventName: 'error_occurred',
    sessionId,
    metadata: { source, message: message.slice(0, 500) }
  });
}
