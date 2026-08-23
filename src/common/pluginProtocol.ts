export const PLUGIN_HOST_PROTOCOL = 1;

export type PluginHostCommand =
  | 'hello'
  | 'scan'
  | 'load'
  | 'unload'
  | 'setParam'
  | 'getParams'
  | 'getState'
  | 'setState'
  | 'openEditor'
  | 'closeEditor'
  | 'heartbeat'
  | 'shutdown';

export interface PluginHostRequest {
  v: typeof PLUGIN_HOST_PROTOCOL;
  id: string;
  cmd: PluginHostCommand;
  pluginId?: string;
  instanceId?: string;
  format?: 'vst3' | 'au';
  path?: string;
  paramId?: string;
  value?: number;
  stateB64?: string;
}

export interface PluginHostParam {
  id: string;
  name: string;
  value: number;
  min: number;
  max: number;
}

export interface PluginHostPlugin {
  id: string;
  name: string;
  vendor: string;
  category: string;
  format: 'vst3' | 'au';
  path: string;
  isInstrument: boolean;
}

export interface PluginHostResponse {
  v: number;
  id: string;
  ok: boolean;
  error?: string;
  plugins?: PluginHostPlugin[];
  instanceId?: string;
  params?: PluginHostParam[];
  stateB64?: string;
  heartbeatMs?: number;
  nativeAudio?: boolean;
  hostKind?: 'juce' | 'node';
}

export function encodePluginHostRequest(request: PluginHostRequest): string {
  return `${JSON.stringify(request)}\n`;
}

export function parsePluginHostLine(line: string): PluginHostResponse | null {
  const trimmed = line.trim();
  if (!trimmed) {
    return null;
  }
  try {
    const parsed = JSON.parse(trimmed) as PluginHostResponse;
    if (typeof parsed !== 'object' || parsed === null || typeof parsed.id !== 'string') {
      return null;
    }
    return parsed;
  } catch {
    return null;
  }
}

export function createPluginHostRequest(
  cmd: PluginHostCommand,
  extra: Partial<PluginHostRequest> = {}
): PluginHostRequest {
  const id =
    typeof crypto !== 'undefined' && typeof crypto.randomUUID === 'function'
      ? crypto.randomUUID()
      : `req-${Date.now()}-${Math.random().toString(16).slice(2)}`;
  return { v: PLUGIN_HOST_PROTOCOL, id, cmd, ...extra };
}
