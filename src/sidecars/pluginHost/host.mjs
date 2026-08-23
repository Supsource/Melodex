#!/usr/bin/env node
/**
 * Node plugin-host sidecar — JSON-lines protocol (v=1).
 * Provides scan/load/state without JUCE. nativeAudio is always false.
 */
import { existsSync, readdirSync, statSync } from 'node:fs';
import { homedir } from 'node:os';
import { extname, join } from 'node:path';
import { createInterface } from 'node:readline';

const instances = new Map();
const INSTRUMENT_HINTS = /synth|piano|organ|drum|kit|sampler|bass|lead|keys|instrument|kontakt|dexed|surge/i;

function scanRoots() {
  const home = homedir();
  if (process.platform === 'darwin') {
    return [
      '/Library/Audio/Plug-Ins/VST3',
      join(home, 'Library/Audio/Plug-Ins/VST3'),
      '/Library/Audio/Plug-Ins/Components',
      join(home, 'Library/Audio/Plug-Ins/Components')
    ];
  }
  return [join(home, '.vst3')];
}

function walk(root, ext, acc) {
  if (!existsSync(root)) return;
  let names = [];
  try {
    names = readdirSync(root);
  } catch {
    return;
  }
  for (const name of names) {
    const full = join(root, name);
    let st;
    try {
      st = statSync(full);
    } catch {
      continue;
    }
    if (name.endsWith(ext)) acc.push(full);
    else if (st.isDirectory() && !name.startsWith('.')) walk(full, ext, acc);
  }
}

function scanPlugins() {
  const files = [];
  for (const root of scanRoots()) {
    walk(root, '.vst3', files);
    walk(root, '.component', files);
  }
  const seen = new Set();
  const plugins = [];
  for (const pluginPath of files) {
    if (seen.has(pluginPath)) continue;
    seen.add(pluginPath);
    const base = pluginPath.split(/[/\\]/).pop() ?? pluginPath;
    const format = extname(pluginPath).toLowerCase() === '.component' ? 'au' : 'vst3';
    const name = base.replace(/\.(vst3|component)$/i, '');
    const isInstrument = INSTRUMENT_HINTS.test(name);
    plugins.push({
      id: `${format}:${pluginPath}`,
      name,
      vendor: 'Unknown',
      category: isInstrument ? 'Instrument' : 'Effect',
      format,
      path: pluginPath,
      isInstrument
    });
  }
  plugins.sort((a, b) => a.name.localeCompare(b.name));
  return plugins;
}

function reply(id, extra) {
  process.stdout.write(
    `${JSON.stringify({ v: 1, id, ok: true, hostKind: 'node', nativeAudio: false, ...extra })}\n`
  );
}

function fail(id, error) {
  process.stdout.write(
    `${JSON.stringify({ v: 1, id, ok: false, hostKind: 'node', nativeAudio: false, error })}\n`
  );
}

function defaultParams() {
  return [
    { id: 'gain', name: 'Gain', value: 0.75, min: 0, max: 1 },
    { id: 'mix', name: 'Mix', value: 1, min: 0, max: 1 }
  ];
}

function handle(msg) {
  const id = typeof msg.id === 'string' ? msg.id : '0';
  switch (msg.cmd) {
    case 'hello':
      reply(id, { heartbeatMs: 500 });
      return;
    case 'scan':
      reply(id, { plugins: scanPlugins() });
      return;
    case 'load': {
      const instanceId = `inst-${Date.now().toString(16)}`;
      instances.set(instanceId, {
        pluginId: msg.pluginId,
        path: msg.path,
        params: defaultParams(),
        stateB64: ''
      });
      reply(id, { instanceId, params: defaultParams() });
      return;
    }
    case 'unload':
      instances.delete(msg.instanceId);
      reply(id, {});
      return;
    case 'getParams': {
      const inst = instances.get(msg.instanceId);
      reply(id, { params: inst?.params ?? defaultParams() });
      return;
    }
    case 'setParam': {
      const inst = instances.get(msg.instanceId);
      if (inst) {
        inst.params = inst.params.map((p) =>
          p.id === msg.paramId ? { ...p, value: Number(msg.value) } : p
        );
      }
      reply(id, {});
      return;
    }
    case 'getState': {
      const inst = instances.get(msg.instanceId);
      reply(id, { stateB64: inst?.stateB64 ?? '' });
      return;
    }
    case 'setState': {
      const inst = instances.get(msg.instanceId);
      if (inst) inst.stateB64 = msg.stateB64 ?? '';
      reply(id, {});
      return;
    }
    case 'openEditor':
      fail(id, 'Native editor requires the compiled JUCE plugin host.');
      return;
    case 'closeEditor':
    case 'heartbeat':
      reply(id, { heartbeatMs: 500 });
      return;
    case 'shutdown':
      reply(id, {});
      process.exit(0);
      return;
    default:
      fail(id, `Unknown command: ${msg.cmd}`);
  }
}

const rl = createInterface({ input: process.stdin });
rl.on('line', (line) => {
  try {
    handle(JSON.parse(line));
  } catch (err) {
    fail('0', err instanceof Error ? err.message : 'Invalid JSON');
  }
});
