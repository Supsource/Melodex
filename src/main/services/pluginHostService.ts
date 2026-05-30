/**
 * Plugin host service — manages the lifecycle of a native plugin host sidecar.
 *
 * Architecture follows the existing sidecar pattern (see stemSeparationService.ts):
 * main process → IPC → native host child process → VST3/AU binaries.
 *
 * This is a Phase-2 spike: the sidecar binary doesn't exist yet.
 * The service exposes the IPC contract so the renderer can build UI against it,
 * while the actual host (Carla or JUCE-based) is evaluated separately.
 */

import type { ScannedPlugin, PluginSlot, PluginFormat } from '../../common/types';

export interface PluginHostState {
  scanning: boolean;
  plugins: ScannedPlugin[];
  loadedSlots: Map<string, LoadedPluginInfo>;
}

interface LoadedPluginInfo {
  slotId: string;
  pluginId: string;
  trackId: string;
  pid?: number;
}

const state: PluginHostState = {
  scanning: false,
  plugins: [],
  loadedSlots: new Map(),
};

const MACOS_VST3_PATHS = [
  '/Library/Audio/Plug-Ins/VST3',
  `${process.env.HOME}/Library/Audio/Plug-Ins/VST3`,
];
const MACOS_AU_PATHS = [
  '/Library/Audio/Plug-Ins/Components',
  `${process.env.HOME}/Library/Audio/Plug-Ins/Components`,
];

export async function scanPlugins(): Promise<ScannedPlugin[]> {
  state.scanning = true;
  try {
    // Stub: real implementation will spawn the sidecar with a --scan flag
    // and parse its JSON output listing discovered plugins.
    console.log('[PluginHost] Scan requested. Sidecar not yet built — returning empty list.');
    console.log('[PluginHost] Will scan:', [...MACOS_VST3_PATHS, ...MACOS_AU_PATHS]);
    state.plugins = [];
    return [];
  } finally {
    state.scanning = false;
  }
}

export async function loadPlugin(
  trackId: string,
  slot: PluginSlot
): Promise<{ success: boolean; error?: string }> {
  console.log(`[PluginHost] Load requested: plugin=${slot.pluginId} track=${trackId}`);
  // Stub: will spawn/connect to sidecar, send load command, wait for ack
  return { success: false, error: 'Plugin host sidecar not yet available.' };
}

export async function unloadPlugin(slotId: string): Promise<void> {
  console.log(`[PluginHost] Unload requested: slot=${slotId}`);
  state.loadedSlots.delete(slotId);
}

export async function setPluginParam(
  slotId: string,
  paramId: string,
  value: number
): Promise<void> {
  console.log(`[PluginHost] Set param: slot=${slotId} param=${paramId} value=${value}`);
  // Stub: will send param change to sidecar via IPC
}

export function getPluginState(): {
  scanning: boolean;
  plugins: ScannedPlugin[];
  loadedCount: number;
} {
  return {
    scanning: state.scanning,
    plugins: state.plugins,
    loadedCount: state.loadedSlots.size,
  };
}
