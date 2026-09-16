import type { AuthHandoffEvent } from '../../common/types';
import {
  claimDesktopSession,
  completeDesktopAuthFromCode,
  completeDesktopAuthFromUrl
} from './authManager';
import { consumePendingAuthUrl } from './authPendingUrl';

export const AUTH_WAITING_MESSAGE =
  'Finish signing in in the browser. When you see Opening Melodex Studio, click the link on that page and allow Electron to open.';

export type { AuthHandoffEvent };

const WAIT_MS = 120_000;
const POLL_MS = 800;

let pollTimer: ReturnType<typeof setInterval> | null = null;
let waitDeadline = 0;
let waitGeneration = 0;

function stopDesktopAuthCallbackWait(): void {
  if (pollTimer) {
    clearInterval(pollTimer);
    pollTimer = null;
  }
  waitDeadline = 0;
  waitGeneration += 1;
}

export function startDesktopAuthCallbackWait(options: {
  userDataDir: string;
  onEvent: (event: AuthHandoffEvent) => void;
}): void {
  stopDesktopAuthCallbackWait();
  const generation = waitGeneration;
  waitDeadline = Date.now() + WAIT_MS;
  options.onEvent({ status: 'waiting', message: AUTH_WAITING_MESSAGE });
  let ticking = false;

  const tick = async (): Promise<void> => {
    if (ticking || generation !== waitGeneration) {
      return;
    }
    ticking = true;
    try {
      if (generation !== waitGeneration) {
        return;
      }
      if (Date.now() > waitDeadline) {
        stopDesktopAuthCallbackWait();
        options.onEvent({
          status: 'error',
          message: 'Timed out waiting for the browser. Click Sign in again.'
        });
        return;
      }

      const pending = consumePendingAuthUrl(options.userDataDir);
      if (pending) {
        try {
          await completeDesktopAuthFromUrl(pending);
          if (generation !== waitGeneration) {
            return;
          }
          stopDesktopAuthCallbackWait();
          options.onEvent({ status: 'idle' });
          return;
        } catch (err) {
          const message = err instanceof Error ? err.message : 'Desktop sign-in failed.';
          console.warn('[auth] pending deep link failed', message);
          if (generation !== waitGeneration) {
            return;
          }
          options.onEvent({ status: 'error', message });
          stopDesktopAuthCallbackWait();
          return;
        }
      }

      const claim = await claimDesktopSession();
      if (generation !== waitGeneration) {
        return;
      }
      if (claim === 'ok') {
        stopDesktopAuthCallbackWait();
        options.onEvent({ status: 'idle' });
        return;
      }
      if (claim === 'failed') {
        stopDesktopAuthCallbackWait();
        options.onEvent({
          status: 'error',
          message: 'Sign-in expired. Click Sign in again and return to the app within a minute.'
        });
      }
    } finally {
      ticking = false;
    }
  };

  void tick();
  pollTimer = setInterval(() => {
    if (ticking) {
      return;
    }
    void tick();
  }, POLL_MS);
}

export function notifyAuthCallbackCode(code: string, onEvent: (event: AuthHandoffEvent) => void): void {
  void completeDesktopAuthFromCode(code)
    .then(() => {
      stopDesktopAuthCallbackWait();
      onEvent({ status: 'idle' });
    })
    .catch((err: unknown) => {
      const message = err instanceof Error ? err.message : 'Desktop sign-in failed.';
      console.warn('[auth] loopback/code handoff failed', message);
      onEvent({ status: 'error', message });
    });
}

export function notifyAuthCallbackUrl(url: string, onEvent: (event: AuthHandoffEvent) => void): void {
  void completeDesktopAuthFromUrl(url)
    .then(() => {
      stopDesktopAuthCallbackWait();
      onEvent({ status: 'idle' });
    })
    .catch((err: unknown) => {
      const message = err instanceof Error ? err.message : 'Desktop sign-in failed.';
      console.warn('[auth] deep link handoff failed', message);
      onEvent({ status: 'error', message });
    });
}
