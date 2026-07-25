import type { SlakhStemMeta, SlakhTrackMetadata } from './types';

/**
 * Minimal YAML subset parser for Slakh `metadata.yaml`.
 * Handles flat scalars and the nested `stems: / SXX: / field:` structure.
 * Not a general-purpose YAML engine.
 */
export function parseSlakhMetadataYaml(text: string): SlakhTrackMetadata {
  const lines = text.replace(/^\uFEFF/, '').split(/\r?\n/);
  const top: Record<string, string> = {};
  const stems = new Map<string, Record<string, string>>();
  let mode: 'top' | 'stems' = 'top';
  let currentStem: string | null = null;

  for (const raw of lines) {
    if (!raw.trim() || raw.trim().startsWith('#')) continue;
    const indent = raw.match(/^ */)?.[0].length ?? 0;
    const line = raw.trimEnd();

    if (indent === 0 && /^stems\s*:/.test(line)) {
      mode = 'stems';
      currentStem = null;
      continue;
    }

    if (mode === 'stems') {
      // Stem header: "  S00:"
      const stemHeader = /^([A-Za-z]\d+)\s*:\s*$/.exec(line.trim());
      if (indent <= 2 && stemHeader) {
        currentStem = stemHeader[1]!;
        if (!stems.has(currentStem)) stems.set(currentStem, {});
        continue;
      }
      if (currentStem && indent >= 4) {
        const kv = parseKv(line.trim());
        if (kv) stems.get(currentStem)![kv.key] = kv.value;
      }
      continue;
    }

    const kv = parseKv(line);
    if (kv) top[kv.key] = kv.value;
  }

  const uuid = top.UUID ?? top.uuid ?? '';
  if (!uuid) {
    throw new Error('Slakh metadata.yaml missing UUID');
  }

  const stemList: SlakhStemMeta[] = [...stems.entries()]
    .sort(([a], [b]) => a.localeCompare(b))
    .map(([stemId, fields]) => ({
      stemId,
      audioRendered: parseBool(fields.audio_rendered, true),
      instClass: fields.inst_class ?? 'Other',
      ...(fields.integrated_loudness !== undefined &&
      Number.isFinite(Number(fields.integrated_loudness))
        ? { integratedLoudness: Number(fields.integrated_loudness) }
        : {}),
      isDrum: parseBool(fields.is_drum, false),
      midiProgramName: fields.midi_program_name ?? 'Unknown',
      midiSaved: parseBool(fields.midi_saved, false),
      ...(fields.plugin_name ? { pluginName: fields.plugin_name } : {}),
      programNum: Number(fields.program_num ?? 0) || 0,
    }));

  const known = new Set([
    'UUID',
    'uuid',
    'audio_dir',
    'midi_dir',
    'lmd_midi_dir',
    'normalization_factor',
    'normalized',
    'overall_gain',
    'target_peak',
  ]);
  const extra: Record<string, unknown> = {};
  for (const [k, v] of Object.entries(top)) {
    if (!known.has(k)) extra[k] = coerceScalar(v);
  }

  return {
    uuid,
    audioDir: top.audio_dir ?? 'stems',
    midiDir: top.midi_dir ?? 'MIDI',
    ...(top.lmd_midi_dir ? { lmdMidiDir: top.lmd_midi_dir } : {}),
    ...(top.normalization_factor !== undefined
      ? { normalizationFactor: Number(top.normalization_factor) }
      : {}),
    ...(top.normalized !== undefined
      ? { normalized: parseBool(top.normalized, true) }
      : {}),
    ...(top.overall_gain !== undefined
      ? { overallGain: Number(top.overall_gain) }
      : {}),
    ...(top.target_peak !== undefined ? { targetPeak: Number(top.target_peak) } : {}),
    stems: stemList,
    ...(Object.keys(extra).length > 0 ? { extra } : {}),
  };
}

function parseKv(line: string): { key: string; value: string } | null {
  const m = /^([^:#]+):\s*(.*)$/.exec(line);
  if (!m) return null;
  return { key: m[1]!.trim(), value: stripQuotes(m[2]!.trim()) };
}

function stripQuotes(v: string): string {
  if (
    (v.startsWith('"') && v.endsWith('"')) ||
    (v.startsWith("'") && v.endsWith("'"))
  ) {
    return v.slice(1, -1);
  }
  return v;
}

function parseBool(v: string | undefined, fallback: boolean): boolean {
  if (v === undefined || v === '') return fallback;
  const t = v.toLowerCase();
  if (t === 'true' || t === 'yes' || t === '1') return true;
  if (t === 'false' || t === 'no' || t === '0') return false;
  return fallback;
}

function coerceScalar(v: string): string | number | boolean {
  if (/^(true|false)$/i.test(v)) return parseBool(v, false);
  if (/^-?\d+(\.\d+)?$/.test(v)) return Number(v);
  return v;
}
