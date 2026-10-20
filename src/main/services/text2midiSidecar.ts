/**
 * Owns the Text2MIDI Python sidecar process. Lazy start on first request, one process, model loaded once.
 * The only stdout contract is a single JSON line ({"ready":true,"device":"mps","port":N}); nothing else is parsed.
 */
import { spawn, type ChildProcess } from 'node:child_process';
import { existsSync } from 'node:fs';
import http from 'node:http';
import { BrowserWindow } from 'electron';
import { IPC_CHANNELS } from '../../common/types';
import { join, resolve } from 'node:path';
import { postGenerate } from '../../services/midiGeneration/httpTransport';
import type { MidiGenProgressEvent, SidecarRequest, SidecarResponse } from '../../services/midiGeneration/types';

const START_TIMEOUT_MS = 10 * 60_000; // first run downloads weights
const GENERATE_TIMEOUT_MS = 15 * 60_000; // CPU generation can be slow

export interface Text2MidiStatus {
  state: 'stopped' | 'starting' | 'ready' | 'failed';
  device?: string;
  error?: string;
}

let child: ChildProcess | null = null;
let starting: Promise<{ port: number; device: string }> | null = null;
let status: Text2MidiStatus = { state: 'stopped' };
let endpoint: { port: number; device: string } | null = null;

function sidecarDir(): string {
  const candidates = [
    process.env.MELODEX_TEXT2MIDI_DIR,
    resolve(process.cwd(), 'python', 'text2midi'),
    process.resourcesPath ? join(process.resourcesPath, 'python', 'text2midi') : undefined
  ].filter((p): p is string => Boolean(p));
  const found = candidates.find((dir) => existsSync(join(dir, 'server.py')));
  if (!found) throw new Error('The python/text2midi sidecar folder was not found.');
  return found;
}

function pythonFor(dir: string): string {
  if (process.env.MELODEX_TEXT2MIDI_PYTHON) return process.env.MELODEX_TEXT2MIDI_PYTHON;
  const venv = process.platform === 'win32' ? join(dir, '.venv', 'Scripts', 'python.exe') : join(dir, '.venv', 'bin', 'python');
  if (!existsSync(venv)) throw new Error('Text2MIDI is not installed. Run python/text2midi/setup.sh.');
  return venv;
}

function start(): Promise<{ port: number; device: string }> {
  if (endpoint && child && !child.killed) return Promise.resolve(endpoint);
  if (starting) return starting;
  starting = new Promise((resolvePromise, reject) => {
    let dir: string;
    let py: string;
    try {
      dir = sidecarDir();
      py = pythonFor(dir);
    } catch (err) {
      status = { state: 'failed', error: (err as Error).message };
      starting = null;
      reject(err);
      return;
    }
    status = { state: 'starting' };
    const proc = spawn(py, ['server.py'], { cwd: dir, stdio: ['ignore', 'pipe', 'pipe'] });
    child = proc;
    let buf = '';
    let settled = false;
    const fail = (msg: string) => {
      if (settled) return;
      settled = true;
      status = { state: 'failed', error: msg };
      starting = null;
      endpoint = null;
      try { proc.kill(); } catch { /* already gone */ }
      reject(new Error(msg));
    };
    const timer = setTimeout(() => fail('Text2MIDI sidecar did not become ready in time.'), START_TIMEOUT_MS);
    proc.stdout!.on('data', (chunk: Buffer) => {
      buf += chunk.toString('utf8');
      let nl: number;
      while ((nl = buf.indexOf('\n')) >= 0) {
        const line = buf.slice(0, nl).trim();
        buf = buf.slice(nl + 1);
        if (!line || settled) continue;
        try {
          const msg = JSON.parse(line) as { ready?: boolean; device?: string; port?: number; error?: string };
          if (msg.ready && msg.port) {
            settled = true;
            clearTimeout(timer);
            endpoint = { port: msg.port, device: msg.device ?? 'cpu' };
            status = { state: 'ready', device: endpoint.device };
            starting = null;
            resolvePromise(endpoint);
          } else if (msg.ready === false) {
            clearTimeout(timer);
            fail(msg.error ?? 'Text2MIDI failed to start.');
          }
        } catch { /* not the protocol line; ignore */ }
      }
    });
    proc.stderr!.on('data', (c: Buffer) => process.stderr.write(`[text2midi] ${c.toString('utf8')}`));
    proc.on('error', (e) => { clearTimeout(timer); fail(`Could not launch Python: ${e.message}`); });
    proc.on('exit', (code) => {
      clearTimeout(timer);
      endpoint = null;
      child = null;
      if (!settled) fail(`Text2MIDI sidecar exited (code ${code}) before it was ready.`);
      else status = { state: 'stopped' };
    });
  });
  return starting;
}

export function getText2MidiStatus(): Text2MidiStatus {
  return status;
}

export async function warmText2Midi(): Promise<Text2MidiStatus> {
  try { await start(); } catch { /* status already records the failure */ }
  return status;
}

function broadcast(event: MidiGenProgressEvent): void {
  for (const win of BrowserWindow.getAllWindows()) {
    if (!win.isDestroyed()) win.webContents.send(IPC_CHANNELS.midiGenProgress, event);
  }
}

/** Reads the sidecar's real token counter. Resolves null if it cannot be read right now. */
function readProgress(port: number): Promise<{ active: boolean; done: number; total: number } | null> {
  return new Promise((resolve) => {
    const req = http.get({ host: '127.0.0.1', port, path: '/progress', timeout: 2000 }, (res) => {
      const chunks: Buffer[] = [];
      res.on('data', (c: Buffer) => chunks.push(c));
      res.on('end', () => {
        try {
          resolve(JSON.parse(Buffer.concat(chunks).toString('utf8')));
        } catch {
          resolve(null);
        }
      });
    });
    req.on('timeout', () => req.destroy());
    req.on('error', () => resolve(null));
  });
}

export async function generateWithSidecar(req: SidecarRequest): Promise<SidecarResponse> {
  let ep: { port: number; device: string };
  if (!endpoint) broadcast({ phase: 'starting' });
  try {
    ep = await start();
  } catch (err) {
    broadcast({ phase: 'failed', error: (err as Error).message });
    return { ok: false, error: (err as Error).message };
  }
  const timer = setInterval(() => {
    void readProgress(ep.port).then((p) => {
      if (p?.active) broadcast({ phase: 'running', done: p.done, total: p.total });
    });
  }, 500);
  try {
    const res = await postGenerate(ep.port, req, GENERATE_TIMEOUT_MS);
    broadcast(res.ok ? { phase: 'done' } : { phase: 'failed', error: res.error });
    return res;
  } finally {
    clearInterval(timer);
  }
}

export function stopText2Midi(): void {
  try { child?.kill(); } catch { /* ignore */ }
  child = null;
  endpoint = null;
  status = { state: 'stopped' };
}
process.on('exit', stopText2Midi);
