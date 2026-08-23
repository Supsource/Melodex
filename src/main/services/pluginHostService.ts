/**
 * Plugin host service — JSON-lines sidecar (JUCE binary if present, Node fallback).
 * Each loaded plugin is tracked as an isolated instance id. A worker crash only
 * drops loaded slots; the scanner can be restarted.
 */

import { spawn, type ChildProcessWithoutNullStreams } from 'node:child_process';
import { existsSync } from 'node:fs';
import { dirname, join, resolve } from 'node:path';
import { fileURLToPath } from 'node:url';
import { app } from 'electron';

import {
  createPluginHostRequest,
  parsePluginHostLine,
  type PluginHostPlugin,
  type PluginHostRequest,
  type PluginHostResponse
} from '../../common/pluginProtocol';
import { scanPluginFilesystem } from '../../common/pluginScan';
import type { PluginHostStatus, PluginLoadResult, PluginSlot, ScannedPlugin } from '../../common/types';

interface LoadedPluginInfo {
  slotId: string;
  pluginId: string;
  trackId: string;
  instanceId: string;
  nativeAudio: boolean;
}

interface Pending {
  resolve: (value: PluginHostResponse) => void;
  reject: (error: Error) => void;
  timer: ReturnType<typeof setTimeout>;
}

const loadedSlots = new Map<string, LoadedPluginInfo>();
let cachedPlugins: ScannedPlugin[] = [];
let scanning = false;
let worker: ChildProcessWithoutNullStreams | null = null;
let hostKind: PluginHostStatus['hostKind'] = 'none';
let nativeAudio = false;
const pending = new Map<string, Pending>();
let starting: Promise<void> | null = null;

function sidecarDir(): string {
  try {
    if (app.isPackaged) {
      return join(process.resourcesPath, 'sidecars', 'pluginHost');
    }
  } catch {
    /* tests */
  }
  const here = dirname(fileURLToPath(import.meta.url));
  return resolve(here, '../../../src/sidecars/pluginHost');
}

function juceBinaryPath(): string | null {
  const names =
    process.platform === 'darwin'
      ? ['MelodexPluginHost', 'MelodexPluginHost.app/Contents/MacOS/MelodexPluginHost']
      : ['MelodexPluginHost.exe', 'MelodexPluginHost'];
  const roots: string[] = [];
  try {
    if (app.isPackaged) roots.push(join(process.resourcesPath, 'plugin-host'));
  } catch {
    /* ignore */
  }
  roots.push(resolve(process.cwd(), 'native/plugin-host/build'));
  for (const root of roots) {
    for (const name of names) {
      const candidate = join(root, name);
      if (existsSync(candidate)) return candidate;
    }
  }
  return null;
}

function nodeSidecarPath(): string {
  return join(sidecarDir(), 'host.mjs');
}

function rejectAll(error: Error): void {
  for (const [id, wait] of pending) {
    clearTimeout(wait.timer);
    wait.reject(error);
    pending.delete(id);
  }
}

function attachWorker(child: ChildProcessWithoutNullStreams, kind: 'juce' | 'node'): void {
  worker = child;
  hostKind = kind;
  nativeAudio = kind === 'juce';
  let buffer = '';
  child.stdout.on('data', (chunk: Buffer) => {
    buffer += chunk.toString('utf8');
    const lines = buffer.split('\n');
    buffer = lines.pop() ?? '';
    for (const line of lines) {
      const parsed = parsePluginHostLine(line);
      if (!parsed) continue;
      const wait = pending.get(parsed.id);
      if (!wait) continue;
      clearTimeout(wait.timer);
      pending.delete(parsed.id);
      wait.resolve(parsed);
    }
  });
  child.stderr.on('data', (chunk: Buffer) => {
    console.warn('[PluginHost]', chunk.toString('utf8').slice(0, 400));
  });
  child.on('exit', (code) => {
    if (worker === child) {
      worker = null;
      loadedSlots.clear();
      rejectAll(new Error(`Plugin host exited (${code ?? 'unknown'})`));
    }
  });
}

async function ensureWorker(): Promise<void> {
  if (worker && !worker.killed) return;
  if (starting) {
    await starting;
    return;
  }
  starting = (async () => {
    const juce = juceBinaryPath();
    if (juce) {
      attachWorker(spawn(juce, ['--json'], { stdio: ['pipe', 'pipe', 'pipe'] }), 'juce');
      return;
    }
    const script = nodeSidecarPath();
    if (!existsSync(script)) {
      hostKind = 'none';
      throw new Error(`Plugin host sidecar missing at ${script}`);
    }
    attachWorker(
      spawn(process.execPath, [script], {
        stdio: ['pipe', 'pipe', 'pipe'],
        env: { ...process.env, ELECTRON_RUN_AS_NODE: '1' }
      }),
      'node'
    );
  })();
  try {
    await starting;
  } finally {
    starting = null;
  }
}

function send(request: PluginHostRequest, timeoutMs = 15000): Promise<PluginHostResponse> {
  return new Promise((resolve, reject) => {
    if (!worker?.stdin) {
      reject(new Error('Plugin host is not running.'));
      return;
    }
    const timer = setTimeout(() => {
      pending.delete(request.id);
      reject(new Error(`Plugin host timed out on ${request.cmd}`));
    }, timeoutMs);
    pending.set(request.id, { resolve, reject, timer });
    worker.stdin.write(`${JSON.stringify(request)}\n`);
  });
}

function toScanned(plugin: PluginHostPlugin): ScannedPlugin {
  return {
    id: plugin.id,
    name: plugin.name,
    vendor: plugin.vendor,
    category: plugin.category,
    format: plugin.format,
    path: plugin.path,
    isInstrument: plugin.isInstrument
  };
}

export async function scanPlugins(): Promise<ScannedPlugin[]> {
  scanning = true;
  try {
    await ensureWorker();
    const response = await send(createPluginHostRequest('scan'), 30000);
    if (!response.ok) {
      throw new Error(response.error ?? 'Scan failed');
    }
    cachedPlugins = (response.plugins ?? []).map(toScanned);
    if (cachedPlugins.length === 0) {
      cachedPlugins = scanPluginFilesystem().map(toScanned);
    }
    return cachedPlugins;
  } catch (error) {
    console.warn('[PluginHost] Scan falling back to filesystem:', error);
    cachedPlugins = scanPluginFilesystem().map(toScanned);
    return cachedPlugins;
  } finally {
    scanning = false;
  }
}

export async function loadPlugin(trackId: string, slot: PluginSlot): Promise<PluginLoadResult> {
  try {
    await ensureWorker();
    const response = await send(
      createPluginHostRequest('load', {
        pluginId: slot.pluginId,
        path: slot.path,
        format: slot.format
      })
    );
    if (!response.ok || !response.instanceId) {
      return {
        success: false,
        error: response.error ?? 'Load failed',
        slot: { ...slot, missing: true }
      };
    }
    if (slot.stateBlob) {
      await send(
        createPluginHostRequest('setState', {
          instanceId: response.instanceId,
          stateB64: slot.stateBlob
        })
      ).catch(() => undefined);
    }
    loadedSlots.set(slot.id, {
      slotId: slot.id,
      pluginId: slot.pluginId,
      trackId,
      instanceId: response.instanceId,
      nativeAudio: Boolean(response.nativeAudio ?? nativeAudio)
    });
    return {
      success: true,
      instanceId: response.instanceId,
      nativeAudio: Boolean(response.nativeAudio ?? nativeAudio),
      slot: { ...slot, instanceId: response.instanceId, missing: false }
    };
  } catch (error) {
    return {
      success: false,
      error: error instanceof Error ? error.message : 'Load failed',
      slot: { ...slot, missing: true }
    };
  }
}

export async function unloadPlugin(slotId: string): Promise<void> {
  const info = loadedSlots.get(slotId);
  if (info && worker) {
    await send(createPluginHostRequest('unload', { instanceId: info.instanceId })).catch(() => undefined);
  }
  loadedSlots.delete(slotId);
}

export async function setPluginParam(slotId: string, paramId: string, value: number): Promise<void> {
  const info = loadedSlots.get(slotId);
  if (!info) return;
  await send(
    createPluginHostRequest('setParam', { instanceId: info.instanceId, paramId, value })
  );
}

export async function getPluginChunk(slotId: string): Promise<string | undefined> {
  const info = loadedSlots.get(slotId);
  if (!info) return undefined;
  const response = await send(createPluginHostRequest('getState', { instanceId: info.instanceId }));
  return response.stateB64;
}

export async function openPluginEditor(slotId: string): Promise<{ success: boolean; error?: string }> {
  const info = loadedSlots.get(slotId);
  if (!info) return { success: false, error: 'Plugin is not loaded.' };
  const response = await send(createPluginHostRequest('openEditor', { instanceId: info.instanceId }));
  return response.ok ? { success: true } : { success: false, ...(response.error ? { error: response.error } : {}) };
}

export function getPluginState(): PluginHostStatus {
  return {
    available: hostKind !== 'none',
    hostKind,
    nativeAudio,
    scanning,
    loadedCount: loadedSlots.size,
    message:
      hostKind === 'juce'
        ? 'JUCE plugin host is running.'
        : hostKind === 'node'
          ? 'Node scan host is running. Compile native/plugin-host for live VST/AU audio.'
          : 'Plugin host is not running.'
  };
}

export async function disposePluginHost(): Promise<void> {
  if (worker) {
    await send(createPluginHostRequest('shutdown'), 2000).catch(() => undefined);
    worker.kill();
    worker = null;
  }
  loadedSlots.clear();
  hostKind = 'none';
  nativeAudio = false;
}

/** Test helper: inject a fake request/response without spawning. */
export function _resetPluginHostForTests(): void {
  loadedSlots.clear();
  cachedPlugins = [];
  scanning = false;
  worker = null;
  hostKind = 'none';
  nativeAudio = false;
  pending.clear();
}
