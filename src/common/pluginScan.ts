import { extname, join } from 'node:path';
import { homedir } from 'node:os';
import { existsSync, readdirSync, statSync } from 'node:fs';

import type { PluginHostPlugin } from './pluginProtocol';

const INSTRUMENT_HINTS = /synth|piano|organ|drum|kit|sampler|bass|lead|keys|instrument|kontakt|dexed|surge/i;

export function defaultPluginScanRoots(platform = process.platform, home = homedir()): string[] {
  if (platform === 'darwin') {
    return [
      '/Library/Audio/Plug-Ins/VST3',
      join(home, 'Library/Audio/Plug-Ins/VST3'),
      '/Library/Audio/Plug-Ins/Components',
      join(home, 'Library/Audio/Plug-Ins/Components')
    ];
  }
  if (platform === 'win32') {
    return ['C:\\Program Files\\Common Files\\VST3', join(home, 'AppData\\Local\\Programs\\Common\\VST3')];
  }
  return [join(home, '.vst3'), '/usr/lib/vst3'];
}

function walkBundleNames(root: string, ext: string, acc: string[]): void {
  if (!existsSync(root)) {
    return;
  }
  let entries: string[] = [];
  try {
    entries = readdirSync(root);
  } catch {
    return;
  }
  for (const name of entries) {
    const full = join(root, name);
    let st;
    try {
      st = statSync(full);
    } catch {
      continue;
    }
    if (name.endsWith(ext)) {
      acc.push(full);
      continue;
    }
    if (st.isDirectory() && !name.startsWith('.')) {
      walkBundleNames(full, ext, acc);
    }
  }
}

export function classifyPlugin(fileName: string): { isInstrument: boolean; category: string } {
  const isInstrument = INSTRUMENT_HINTS.test(fileName);
  return { isInstrument, category: isInstrument ? 'Instrument' : 'Effect' };
}

export function scanPluginFilesystem(roots = defaultPluginScanRoots()): PluginHostPlugin[] {
  const files: string[] = [];
  for (const root of roots) {
    walkBundleNames(root, '.vst3', files);
    walkBundleNames(root, '.component', files);
  }
  const seen = new Set<string>();
  const plugins: PluginHostPlugin[] = [];
  for (const path of files) {
    if (seen.has(path)) {
      continue;
    }
    seen.add(path);
    const base = path.split(/[/\\]/).pop() ?? path;
    const format = extname(path).toLowerCase() === '.component' ? 'au' : 'vst3';
    const name = base.replace(/\.(vst3|component)$/i, '');
    const { isInstrument, category } = classifyPlugin(name);
    plugins.push({
      id: `${format}:${path}`,
      name,
      vendor: 'Unknown',
      category,
      format,
      path,
      isInstrument
    });
  }
  plugins.sort((a, b) => a.name.localeCompare(b.name));
  return plugins;
}
