export type AutosaveDelayMs = 15_000 | 60_000 | 300_000;

export type ExportCodecPref = 'wav24' | 'mp3' | 'flac';
export type ExportModePref = 'stems' | 'stereo_mix' | 'both' | 'midi';
export type LoudnessTargetPref = 'streaming' | 'club' | 'off';

export interface NewProjectPreferences {
  bpm: number;
  key: string;
  timeSignature: string;
}

export interface ExportDefaultsPreferences {
  codec: ExportCodecPref;
  mode: ExportModePref;
  loudnessTarget: LoudnessTargetPref;
}

/** Renderer-facing preferences. Does not include filesystem paths or secrets. */
export interface UserPreferences {
  autosaveDelayMs: AutosaveDelayMs | null;
  confirmAutosaveRestore: boolean;
  midiInputDeviceId: string | null;
  exportDefaults: ExportDefaultsPreferences;
  rememberLastExportLocation: boolean;
  newProject: NewProjectPreferences;
  plannerProvider: 'anthropic' | 'gemini' | 'openai';
  plannerModel: string | null;
  /** Dev opt-in. Off by default. When true, create_song calls the LLM composer after interpretPrompt. */
  llmComposerEnabled: boolean;
}

export const DEFAULT_USER_PREFERENCES: UserPreferences = {
  autosaveDelayMs: 60_000,
  confirmAutosaveRestore: true,
  midiInputDeviceId: null,
  exportDefaults: {
    codec: 'wav24',
    mode: 'both',
    loudnessTarget: 'streaming'
  },
  rememberLastExportLocation: false,
  newProject: {
    bpm: 85,
    key: 'A Minor',
    timeSignature: '4/4'
  },
  plannerProvider: 'anthropic',
  plannerModel: null,
  llmComposerEnabled: false
};

const AUTOSAVE_ALLOWED: ReadonlySet<number> = new Set([15_000, 60_000, 300_000]);
const CODEC_ALLOWED: ReadonlySet<string> = new Set(['wav24', 'mp3', 'flac']);
const MODE_ALLOWED: ReadonlySet<string> = new Set(['stems', 'stereo_mix', 'both', 'midi']);
const LOUDNESS_ALLOWED: ReadonlySet<string> = new Set(['streaming', 'club', 'off']);
const TIME_SIGNATURE_ALLOWED: ReadonlySet<string> = new Set(['4/4', '3/4', '6/8', '2/4', '5/4', '7/8']);
const KEY_ALLOWED: ReadonlySet<string> = new Set([
  'C Major',
  'G Major',
  'D Major',
  'A Major',
  'E Major',
  'F Major',
  'Bb Major',
  'A Minor',
  'E Minor',
  'D Minor',
  'B Minor',
  'C Minor',
  'F# Minor'
]);

export const NEW_PROJECT_KEY_OPTIONS = [...KEY_ALLOWED];
export const NEW_PROJECT_TIME_SIGNATURE_OPTIONS = [...TIME_SIGNATURE_ALLOWED];

function asRecord(value: unknown): Record<string, unknown> | null {
  if (!value || typeof value !== 'object' || Array.isArray(value)) {
    return null;
  }
  return value as Record<string, unknown>;
}

function clampBpm(value: unknown): number {
  const n = typeof value === 'number' ? value : Number(value);
  if (!Number.isFinite(n)) {
    return DEFAULT_USER_PREFERENCES.newProject.bpm;
  }
  return Math.max(20, Math.min(300, Math.round(n)));
}

function parseAutosaveDelay(value: unknown): AutosaveDelayMs | null {
  if (value === null) {
    return null;
  }
  const n = typeof value === 'number' ? value : Number(value);
  if (AUTOSAVE_ALLOWED.has(n)) {
    return n as AutosaveDelayMs;
  }
  return DEFAULT_USER_PREFERENCES.autosaveDelayMs;
}

function parseMidiInputId(value: unknown): string | null {
  if (value === null) {
    return null;
  }
  if (typeof value === 'string' && value.trim().length > 0) {
    return value.trim();
  }
  return DEFAULT_USER_PREFERENCES.midiInputDeviceId;
}

function parseNewProject(value: unknown): NewProjectPreferences {
  const row = asRecord(value);
  const key =
    typeof row?.key === 'string' && KEY_ALLOWED.has(row.key)
      ? row.key
      : DEFAULT_USER_PREFERENCES.newProject.key;
  const timeSignature =
    typeof row?.timeSignature === 'string' && TIME_SIGNATURE_ALLOWED.has(row.timeSignature)
      ? row.timeSignature
      : DEFAULT_USER_PREFERENCES.newProject.timeSignature;
  return {
    bpm: clampBpm(row?.bpm),
    key,
    timeSignature
  };
}

function parseExportDefaults(value: unknown): ExportDefaultsPreferences {
  const row = asRecord(value);
  const codec =
    typeof row?.codec === 'string' && CODEC_ALLOWED.has(row.codec)
      ? (row.codec as ExportCodecPref)
      : DEFAULT_USER_PREFERENCES.exportDefaults.codec;
  const mode =
    typeof row?.mode === 'string' && MODE_ALLOWED.has(row.mode)
      ? (row.mode as ExportModePref)
      : DEFAULT_USER_PREFERENCES.exportDefaults.mode;
  const loudnessTarget =
    typeof row?.loudnessTarget === 'string' && LOUDNESS_ALLOWED.has(row.loudnessTarget)
      ? (row.loudnessTarget as LoudnessTargetPref)
      : DEFAULT_USER_PREFERENCES.exportDefaults.loudnessTarget;
  return { codec, mode, loudnessTarget };
}

export function mergeUserPreferences(stored: unknown): UserPreferences {
  const row = asRecord(stored);
  if (!row) {
    return { ...DEFAULT_USER_PREFERENCES, exportDefaults: { ...DEFAULT_USER_PREFERENCES.exportDefaults }, newProject: { ...DEFAULT_USER_PREFERENCES.newProject } };
  }
  return {
    autosaveDelayMs: parseAutosaveDelay(row.autosaveDelayMs),
    confirmAutosaveRestore:
      typeof row.confirmAutosaveRestore === 'boolean'
        ? row.confirmAutosaveRestore
        : DEFAULT_USER_PREFERENCES.confirmAutosaveRestore,
    midiInputDeviceId: parseMidiInputId(row.midiInputDeviceId),
    exportDefaults: parseExportDefaults(row.exportDefaults),
    rememberLastExportLocation:
      typeof row.rememberLastExportLocation === 'boolean'
        ? row.rememberLastExportLocation
        : DEFAULT_USER_PREFERENCES.rememberLastExportLocation,
    newProject: parseNewProject(row.newProject),
    plannerProvider: parsePlannerProvider(row.plannerProvider),
    plannerModel: parsePlannerModel(row.plannerModel),
    llmComposerEnabled: parseLlmComposerEnabled(row.llmComposerEnabled)
  };
}

function parsePlannerProvider(value: unknown): UserPreferences['plannerProvider'] {
  if (value === 'openai' || value === 'anthropic' || value === 'gemini') {
    return value;
  }
  return DEFAULT_USER_PREFERENCES.plannerProvider;
}

function parsePlannerModel(value: unknown): string | null {
  if (value === null) {
    return null;
  }
  if (typeof value === 'string' && value.trim().length > 0) {
    return value.trim();
  }
  return DEFAULT_USER_PREFERENCES.plannerModel;
}

function parseLlmComposerEnabled(value: unknown): boolean {
  if (typeof value === 'boolean') {
    return value;
  }
  return DEFAULT_USER_PREFERENCES.llmComposerEnabled;
}

const PATCH_KEYS = new Set([
  'autosaveDelayMs',
  'confirmAutosaveRestore',
  'midiInputDeviceId',
  'exportDefaults',
  'rememberLastExportLocation',
  'newProject',
  'plannerProvider',
  'plannerModel',
  'llmComposerEnabled'
]);

/** Allowlisted patch only — never lastExportDirectory or apiKeys. */
export function sanitizePreferencesPatch(raw: unknown): Partial<UserPreferences> {
  const row = asRecord(raw);
  if (!row) {
    return {};
  }
  const out: Partial<UserPreferences> = {};
  for (const key of Object.keys(row)) {
    if (!PATCH_KEYS.has(key)) {
      continue;
    }
    if (key === 'autosaveDelayMs') {
      out.autosaveDelayMs = parseAutosaveDelay(row.autosaveDelayMs);
    } else if (key === 'confirmAutosaveRestore' && typeof row.confirmAutosaveRestore === 'boolean') {
      out.confirmAutosaveRestore = row.confirmAutosaveRestore;
    } else if (key === 'midiInputDeviceId') {
      out.midiInputDeviceId = parseMidiInputId(row.midiInputDeviceId);
    } else if (key === 'exportDefaults') {
      out.exportDefaults = parseExportDefaults(row.exportDefaults);
    } else if (key === 'rememberLastExportLocation' && typeof row.rememberLastExportLocation === 'boolean') {
      out.rememberLastExportLocation = row.rememberLastExportLocation;
    } else if (key === 'newProject') {
      out.newProject = parseNewProject(row.newProject);
    } else if (key === 'plannerProvider') {
      out.plannerProvider = parsePlannerProvider(row.plannerProvider);
    } else if (key === 'plannerModel') {
      out.plannerModel = parsePlannerModel(row.plannerModel);
    } else if (key === 'llmComposerEnabled' && typeof row.llmComposerEnabled === 'boolean') {
      out.llmComposerEnabled = row.llmComposerEnabled;
    }
  }
  return out;
}

export function applyPreferencesPatch(
  current: UserPreferences,
  patch: Partial<UserPreferences>
): UserPreferences {
  return mergeUserPreferences({
    ...current,
    ...patch,
    exportDefaults: patch.exportDefaults
      ? { ...current.exportDefaults, ...patch.exportDefaults }
      : current.exportDefaults,
    newProject: patch.newProject ? { ...current.newProject, ...patch.newProject } : current.newProject
  });
}

/** When confirm is disabled, restore without prompting. When enabled, use the ask callback. */
export function decideAutosaveRestore(confirmEnabled: boolean, ask: () => boolean): boolean {
  if (!confirmEnabled) {
    return true;
  }
  return ask();
}
