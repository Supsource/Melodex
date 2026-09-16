import dotenv from "dotenv";
import path, { join, basename, delimiter, dirname, relative, extname, resolve, sep, parse } from "node:path";
import { app, dialog, ipcMain, BrowserWindow, shell, Menu, nativeImage, screen } from "electron";
import { fileURLToPath } from "node:url";
import Store from "electron-store";
import { mkdir, readFile, writeFile, stat, readdir, rm, rename, unlink, mkdtemp, copyFile } from "node:fs/promises";
import { existsSync, readdirSync, statSync, readFileSync, unlinkSync, writeFileSync } from "node:fs";
import { spawn } from "node:child_process";
import keytar from "keytar";
import { createHash, randomUUID } from "node:crypto";
import JSZip from "jszip";
import { homedir, tmpdir } from "node:os";
import * as mm from "music-metadata";
import { z } from "zod";
import { createRequire } from "node:module";
import { createServer } from "node:http";
const APP_VERSION = "1.0.4";
const PROJECT_VERSION = APP_VERSION;
const IPC_CHANNELS = {
  appGetInfo: "app:get-info",
  projectNew: "project:new",
  projectOpen: "project:open",
  projectSave: "project:save",
  projectAutoSave: "project:auto-save",
  projectExport: "project:export",
  projectListRecent: "project:list-recent",
  projectRemoveRecent: "project:remove-recent",
  projectOpenPath: "project:open-path",
  projectOpenById: "project:open-by-id",
  appCloseRequest: "app:close-request",
  appConfirmClose: "app:confirm-close",
  projectAssetsMissing: "project:assets-missing",
  projectRelinkAsset: "project:relink-asset",
  projectListHistory: "project:list-history",
  projectReadHistorySnapshot: "project:read-history-snapshot",
  projectSaveThumbnail: "project:save-thumbnail",
  projectThumbnailDataUrl: "project:thumbnail-data-url",
  projectCheckAutosaveRecovery: "project:check-autosave-recovery",
  projectRestoreAutosave: "project:restore-autosave",
  aiInterpretPrompt: "ai:interpret-prompt",
  aiPlanMusicalEdit: "ai:plan-musical-edit",
  aiCopilotRound: "ai:copilot-round",
  aiCopilotStream: "ai:copilot-stream",
  menuAction: "menu:action",
  exportProgress: "export:progress",
  exportRendererReady: "export-renderer:ready",
  exportRendererStart: "export-renderer:start",
  exportRendererProgress: "export-renderer:progress",
  exportRendererComplete: "export-renderer:complete",
  exportRendererError: "export-renderer:error",
  exportWriteFile: "export:write-file",
  exportRunFffmpeg: "export:run-ffmpeg",
  dialogOpenDirectory: "dialog:open-directory",
  /** Per-stem progress (also forwarded from export renderer via main). */
  exportStemTrackProgress: "export:stem-track-progress",
  audioImportFile: "audio:import-file",
  audioStartRemixAnalysis: "audio:start-remix-analysis",
  audioRemixProgress: "audio:remix-progress",
  audioRemixComplete: "audio:remix-complete",
  audioResolvePath: "audio:resolve-path",
  audioReadFile: "audio:read-file",
  midiCopilotPredict: "midi:copilot-predict",
  projectFoundationGenerate: "ai:project-foundation-generate",
  featuresGetMidiCopilot: "features:get-midi-copilot",
  featuresSetMidiCopilot: "features:set-midi-copilot",
  preferencesGet: "preferences:get",
  preferencesPatch: "preferences:patch",
  aiProviderStatus: "ai:provider-status",
  exportGetRememberedDirectory: "export:get-remembered-directory",
  webSearch: "search:web",
  authLogin: "auth:login",
  authLogout: "auth:logout",
  authGetSession: "auth:get-session",
  authStateChanged: "auth:state-changed",
  authHandoff: "auth:handoff",
  entitlementsGet: "entitlements:get",
  entitlementsChanged: "entitlements:changed",
  billingManage: "billing:manage",
  creditsGet: "credits:get",
  generationBegin: "generation:begin",
  generationComplete: "generation:complete",
  generationFail: "generation:fail",
  pluginScan: "plugin:scan",
  pluginLoad: "plugin:load",
  pluginUnload: "plugin:unload",
  pluginSetParam: "plugin:set-param",
  pluginGetState: "plugin:get-state",
  pluginOpenEditor: "plugin:open-editor",
  pluginHeartbeat: "plugin:heartbeat",
  libraryScanSamples: "library:scan-samples",
  libraryAddSampleFolder: "library:add-sample-folder",
  projectExportMidi: "project:export-midi",
  contentMidiStatus: "content:midi:status",
  contentMidiLatest: "content:midi:latest",
  contentMidiDownload: "content:midi:download",
  contentMidiCancel: "content:midi:cancel",
  contentMidiProgress: "content:midi:progress",
  contentMidiSearch: "content:midi:search",
  contentMidiGetClip: "content:midi:get-clip"
};
const PPQ = 480;
const barsToTicks = (bars, ppq = PPQ, beatsPerBar = 4) => Math.round(bars * Math.max(1, beatsPerBar) * ppq);
const ticksToBars = (ticks, ppq = PPQ, beatsPerBar = 4) => ticks / (Math.max(1, beatsPerBar) * ppq);
function midiChannelForTrackType(type) {
  return ["drums", "kick", "snare", "hihat", "clap", "percussion"].includes(type) ? 9 : 0;
}
function makeUniqueNoteId(note, index, used) {
  const seed = `${note.id ?? ""}:${note.startTick}:${note.pitch ?? note.midi}:${index}`;
  let hash = 2166136261;
  for (let i = 0; i < seed.length; i++) {
    hash ^= seed.charCodeAt(i);
    hash = Math.imul(hash, 16777619);
  }
  let n = 0;
  let id = `n${(hash >>> 0).toString(36)}${index.toString(36)}`.slice(0, 16);
  while (used.has(id)) {
    n += 1;
    id = `n${(hash + n >>> 0).toString(36)}${n.toString(36)}`.slice(0, 16);
  }
  return id;
}
function uniquifyNoteIds(notes) {
  const used = /* @__PURE__ */ new Set();
  let changed = false;
  const out = notes.map((note, index) => {
    if (note.id && !used.has(note.id)) {
      used.add(note.id);
      return note;
    }
    changed = true;
    const id = makeUniqueNoteId(note, index, used);
    used.add(id);
    return { ...note, id };
  });
  return changed ? out : notes;
}
function getPrimaryClipsUnmerged(track) {
  const midiClips = track.midiData?.clips;
  if (Array.isArray(midiClips)) {
    return midiClips;
  }
  return track.clips ?? [];
}
function isRecord(value) {
  return typeof value === "object" && value !== null && !Array.isArray(value);
}
function migrateRawNote(raw, clipStartBar, defaultChannel) {
  if (!isRecord(raw)) {
    return null;
  }
  const idRaw = raw.id;
  const id = typeof idRaw === "string" && idRaw.length > 0 ? idRaw : `nte_${Math.random().toString(36).slice(2, 10)}`;
  const pitch = typeof raw.pitch === "number" && Number.isFinite(raw.pitch) ? Math.round(raw.pitch) : typeof raw.midi === "number" && Number.isFinite(raw.midi) ? Math.round(raw.midi) : null;
  if (pitch === null || pitch < 0 || pitch > 127) {
    return null;
  }
  const t0 = clipStartBar - 1;
  let startTick;
  let durationTicks;
  if (typeof raw.startTick === "number" && typeof raw.durationTicks === "number") {
    startTick = Math.round(raw.startTick);
    durationTicks = Math.max(1, Math.round(raw.durationTicks));
    if (typeof raw.time === "number" && Number.isFinite(raw.time)) {
      const tickBars = ticksToBars(startTick);
      const tickLooksLikeAbsoluteTime = Math.abs(tickBars - raw.time) < 1e-3;
      if (raw.time >= t0 - 1e-3 && tickLooksLikeAbsoluteTime) {
        startTick = Math.max(0, barsToTicks(raw.time - t0));
      }
    }
  } else if (typeof raw.time === "number" && typeof raw.duration === "number") {
    startTick = Math.max(0, barsToTicks(raw.time - t0));
    durationTicks = Math.max(1, barsToTicks(raw.duration));
  } else {
    return null;
  }
  let velocity = 100;
  if (typeof raw.velocity === "number" && Number.isFinite(raw.velocity)) {
    if (raw.velocity <= 1 && raw.velocity > 0) {
      velocity = Math.max(1, Math.min(127, Math.round(raw.velocity * 127)));
    } else {
      velocity = Math.max(1, Math.min(127, Math.round(raw.velocity)));
    }
  }
  const channel = typeof raw.channel === "number" && Number.isFinite(raw.channel) ? Math.round(raw.channel) : defaultChannel;
  const midi = typeof raw.midi === "number" && Number.isFinite(raw.midi) ? Math.round(raw.midi) : pitch;
  const time = t0 + ticksToBars(startTick);
  const duration = ticksToBars(durationTicks);
  return {
    id,
    pitch,
    startTick,
    durationTicks,
    velocity,
    channel,
    time,
    duration,
    ...midi !== void 0 ? { midi } : {}
  };
}
const FALLBACK_SECTION_ORDER = ["intro", "verse", "chorus", "bridge", "outro"];
const MIN_SECTION_LENGTH = 6;
function isArrangementSection(value) {
  return value === "intro" || value === "verse" || value === "chorus" || value === "bridge" || value === "outro" || value === "build" || value === "break";
}
function isLegacyArrangementBlock(value) {
  if (typeof value !== "object" || value === null) {
    return false;
  }
  const candidate = value;
  return isArrangementSection(candidate.section) && typeof candidate.barStart === "number" && typeof candidate.barLength === "number";
}
function coerceSectionLength(section) {
  const rawLength = "barLength" in section ? section.barLength : section.length;
  return Math.max(MIN_SECTION_LENGTH, Math.round(rawLength));
}
function normalizeArrangementSequence(arrangement) {
  let currentBar = 1;
  return arrangement.map((section, index) => {
    const normalizedSection = {
      id: section.id || `section-${index + 1}-${section.type}`,
      type: section.type,
      startBar: currentBar,
      length: Math.max(MIN_SECTION_LENGTH, Math.round(section.length))
    };
    currentBar += normalizedSection.length;
    return normalizedSection;
  });
}
const MIN_CLIP_LENGTH_BARS = 1 / 1920;
function getClipLength(clip) {
  const raw = clip.length ?? clip.lengthBars ?? clip.barLength ?? 1;
  return Number.isFinite(raw) ? Math.max(MIN_CLIP_LENGTH_BARS, raw) : 1;
}
function getClipStartBar(clip) {
  const raw = clip.startBar ?? clip.barStart ?? 1;
  return Number.isFinite(raw) ? Math.max(1, raw) : 1;
}
function getProjectLength(project) {
  const arrangement = normalizeArrangement(project);
  if (arrangement.length === 0) {
    return Math.max(1, Math.round(project.durationBars ?? 1));
  }
  return Math.max(...arrangement.map((section) => section.startBar + section.length));
}
function getProjectContentEndBar0(project) {
  const ends = [];
  if (Array.isArray(project.arrangement) && project.arrangement.length > 0) {
    for (const section of project.arrangement) {
      if (typeof section?.startBar !== "number" || typeof section?.length !== "number") {
        continue;
      }
      if (!Number.isFinite(section.startBar) || !Number.isFinite(section.length)) {
        continue;
      }
      const startBar = Math.max(1, section.startBar);
      const length = Math.max(1, section.length);
      ends.push(startBar + length - 1);
    }
  }
  for (const track of project.tracks ?? []) {
    for (const clip of getPrimaryClipsUnmerged(track)) {
      ends.push(Math.max(0, getClipStartBar(clip) - 1) + getClipLength(clip));
    }
  }
  if (ends.length === 0) {
    return Math.max(1, Math.round(project.durationBars ?? 1));
  }
  return Math.max(0, ...ends);
}
function normalizeArrangement(project) {
  if (Array.isArray(project.arrangement) && project.arrangement.length > 0) {
    return normalizeArrangementSequence(
      project.arrangement.filter((section) => typeof section?.id === "string" && isArrangementSection(section.type) && typeof section.length === "number").map((section) => ({
        ...section,
        length: coerceSectionLength(section)
      }))
    );
  }
  const legacyArrangement = Array.isArray(project.metadata?.arrangement) ? project.metadata.arrangement.reduce((sections, entry) => {
    if (isLegacyArrangementBlock(entry)) {
      sections.push(entry);
    }
    return sections;
  }, []) : [];
  if (legacyArrangement.length > 0) {
    return normalizeArrangementSequence(legacyArrangement.map((section, index) => ({
      id: `section-${index + 1}-${section.section}`,
      type: section.section,
      startBar: 1,
      length: coerceSectionLength(section)
    })));
  }
  const totalBars = Math.max(8, Math.round(project.durationBars ?? 32));
  const lengths = {
    intro: 4,
    verse: Math.max(8, Math.min(12, totalBars - 20)),
    chorus: 8,
    bridge: 4,
    outro: 4,
    build: 4,
    break: 4
  };
  const arrangement = [];
  let startBar = 1;
  for (const [index, type] of FALLBACK_SECTION_ORDER.entries()) {
    const remainingBars = totalBars - startBar + 1;
    if (remainingBars <= 0) {
      break;
    }
    const length = type === "bridge" && totalBars < 24 ? 0 : Math.min(lengths[type], remainingBars);
    if (length <= 0) {
      continue;
    }
    arrangement.push({
      id: `section-${index + 1}-${type}`,
      type,
      startBar,
      length
    });
    startBar += length;
  }
  if (arrangement.length === 0) {
    arrangement.push({
      id: "section-1-verse",
      type: "verse",
      startBar: 1,
      length: totalBars
    });
  }
  return normalizeArrangementSequence(arrangement);
}
function findSectionAtBar(project, bar) {
  return normalizeArrangement(project).find((section) => bar >= section.startBar && bar < section.startBar + section.length);
}
function ensureProjectArrangement(project) {
  const arrangement = normalizeArrangement(project);
  return {
    ...project,
    arrangement
  };
}
function normalizeClip(clip, trackRef, project) {
  const trackId = typeof trackRef === "string" ? trackRef : trackRef?.id;
  const trackType = typeof trackRef === "object" && trackRef ? trackRef.type : void 0;
  const startBar = getClipStartBar(clip);
  const length = getClipLength(clip);
  const section = project ? findSectionAtBar(project, startBar) : void 0;
  const energy = typeof clip.energy === "number" && Number.isFinite(clip.energy) ? Math.min(1, Math.max(0, clip.energy)) : void 0;
  const defaultChannel = trackType ? midiChannelForTrackType(trackType) : 0;
  const notes = uniquifyNoteIds(
    Array.isArray(clip.notes) ? clip.notes.map((n) => migrateRawNote(n, startBar, defaultChannel)).filter((n) => n !== null) : []
  );
  return {
    ...clip,
    trackId: clip.trackId || trackId || "",
    sectionId: clip.sectionId || section?.id || "section-freeform",
    startBar,
    length,
    lengthBars: length,
    barStart: startBar,
    barLength: length,
    section: section?.type ?? clip.section ?? "verse",
    notes,
    ...energy !== void 0 ? { energy } : {}
  };
}
const DEFAULT_MIDI_DATA = {
  template: "lofi",
  noteDensity: 0.58,
  intensity: 0.72,
  registerHint: "mid"
};
function normalizeTrackClips(track, project) {
  const source = getPrimaryClipsUnmerged(track);
  const nextClips = source.map((clip) => normalizeClip(clip, track, project));
  const baseMidi = track.midiData ? { ...track.midiData, clips: nextClips } : { ...DEFAULT_MIDI_DATA, clips: nextClips };
  return {
    ...track,
    clips: nextClips,
    midiData: baseMidi
  };
}
function getTrackClips(track) {
  return getPrimaryClipsUnmerged(track);
}
function setTrackClips(track, clips) {
  return {
    ...track,
    clips,
    midiData: {
      ...track.midiData ?? {},
      clips
    }
  };
}
function syncTrackClips(track) {
  const clips = getPrimaryClipsUnmerged(track);
  const seen = /* @__PURE__ */ new Set();
  const unique = [];
  for (const clip of clips) {
    const baseId = clip.id && clip.id.trim().length > 0 ? clip.id : `clip-${unique.length + 1}`;
    let id = baseId;
    let suffix = 2;
    while (seen.has(id)) {
      id = `${baseId}~${suffix}`;
      suffix += 1;
    }
    seen.add(id);
    unique.push(id === clip.id ? clip : { ...clip, id });
  }
  return normalizeTrackClips(setTrackClips(track, unique));
}
function syncProjectTracks(project) {
  const arrangedProject = ensureProjectArrangement(project);
  return {
    ...arrangedProject,
    tracks: arrangedProject.tracks.map((track) => normalizeTrackClips(syncTrackClips(track), arrangedProject))
  };
}
function shouldDisplayTrack(track) {
  const hasClips = getPrimaryClipsUnmerged(track).length > 0;
  const isUserCreated = Boolean(track.userCreated);
  const hasMidiData = Boolean(track.midiData);
  return isUserCreated || hasClips || hasMidiData;
}
function cleanupProjectTracks(project) {
  const normalized = syncProjectTracks(project);
  return {
    ...normalized,
    tracks: normalized.tracks.filter(shouldDisplayTrack)
  };
}
function resolveClipNotes(clip, project) {
  if (clip.patternRef && project?.patterns?.length) {
    const pattern = project.patterns.find((p) => p.id === clip.patternRef);
    if (pattern) {
      return uniquifyNoteIds(pattern.notes ?? []);
    }
  }
  return uniquifyNoteIds(clip.notes ?? []);
}
const AUDIO_FILE_EXT_RE = /\.(wav|mp3|flac|ogg|aiff?|m4a)$/i;
function isFileAudioSource(source) {
  if (typeof source !== "string") {
    return false;
  }
  const s = source.trim();
  if (!s) {
    return false;
  }
  if (s.startsWith("file:") || s.startsWith("audio/")) {
    return true;
  }
  if (s.includes("/") || s.includes("\\")) {
    return true;
  }
  return AUDIO_FILE_EXT_RE.test(s);
}
function trackHasAudioClips(track) {
  return getTrackClips(track).some((clip) => clip.kind === "audio" && Boolean(clip.audioSource));
}
function trackHasNotes(track, project) {
  return getTrackClips(track).some((clip) => {
    if (clip.kind === "audio") return true;
    return resolveClipNotes(clip, project).length > 0;
  });
}
function trackHasAudio(track) {
  return isFileAudioSource(track.source) || trackHasAudioClips(track);
}
function trackIsPlayable(track, project) {
  return trackHasNotes(track, project) || trackHasAudio(track);
}
function hasPlayableContent(project) {
  if (!project) {
    return false;
  }
  const hasSolo = project.tracks.some((track) => track.solo);
  return project.tracks.some((track) => {
    if (track.muted || hasSolo && !track.solo) {
      return false;
    }
    return trackIsPlayable(track, project);
  });
}
const HARMONY_PATH_MARKERS = [
  "harmony",
  "harmony_transformer",
  "harmony_smoke",
  "harmony_v0"
];
const PFM_PATH_MARKERS = [
  "project_foundation",
  "project-foundation",
  "pfm",
  "project_foundation_v0"
];
const PFM_EXPERIMENT_MARKERS = [
  "/exp00",
  "exp001_",
  "exp002_",
  "exp003_",
  "exp004_",
  "pop909_baseline",
  "melody_events",
  "melody_ownership",
  "relative_onset",
  "longer_context",
  "melody_budget"
];
const CHECKPOINT_NAMES = [
  "best_validation_loss.pt",
  "last.pt",
  "best_top_1_accuracy.pt"
];
function isHarmonyCheckpointPath(path2) {
  const lower = path2.replace(/\\/g, "/").toLowerCase();
  if (HARMONY_PATH_MARKERS.some((m) => lower.includes(`/${m}/`) || lower.includes(`/${m}_`) || lower.endsWith(`/${m}.pt`))) {
    return true;
  }
  if (lower.includes("/harmony_") || lower.includes("harmony-epoch") || lower.includes("harmony_transformer")) {
    return true;
  }
  if (/harmony[-_]epoch/i.test(basename(path2))) return true;
  return false;
}
function resolveTansenCheckpointPath(cwd = process.cwd()) {
  const rejected = [];
  const envPath = process.env.MELODEX_TANSEN_CHECKPOINT?.trim() || (process.env.MELODEX_PFM_V0_ABLATION ? "" : process.env.MELODEX_PFM_CHECKPOINT?.trim()) || "";
  if (envPath && existsSync(envPath) && !isHarmonyCheckpointPath(envPath)) {
    return { path: envPath, rejected };
  }
  const names = ["tansen-1.0.0.safetensors", "tansen-1.0.0.pt", "best_validation_loss.pt", "last.pt"];
  const roots = [
    join(cwd, "training", "outputs", "tansen", "exp_real_v2_local_pitch"),
    join(cwd, "training", "outputs", "tansen", "released"),
    join(cwd, "training", "outputs", "tansen")
  ];
  for (const root of roots) {
    if (!existsSync(root)) continue;
    for (const name of names) {
      const candidate = join(root, name);
      if (existsSync(candidate)) return { path: candidate, rejected };
    }
  }
  return {
    path: null,
    error: "No Tansen v2 checkpoint found. Set MELODEX_TANSEN_CHECKPOINT to tansen-1.0.0.safetensors",
    rejected
  };
}
function looksLikePfmCheckpointPath(path2) {
  const lower = path2.replace(/\\/g, "/").toLowerCase();
  if (isHarmonyCheckpointPath(path2)) return false;
  if (PFM_PATH_MARKERS.some((m) => lower.includes(m))) return true;
  return PFM_EXPERIMENT_MARKERS.some((m) => lower.includes(m));
}
function isSmokeCheckpointPath(path2) {
  const lower = path2.replace(/\\/g, "/").toLowerCase();
  return lower.includes("project_foundation_smoke") || lower.includes("/fixtures/");
}
function isReleasedCheckpointPath(path2) {
  const lower = path2.replace(/\\/g, "/").toLowerCase();
  return lower.includes("/project_foundation/released/") || lower.includes("/project_foundation/released\\");
}
function resolveProducerBrainPython(cwd = process.cwd()) {
  const trainingRoot = join(cwd, "training");
  const envPython = process.env.MELODEX_PYTHON?.trim() || process.env.MELODEX_TRAINING_PYTHON?.trim() || "";
  if (envPython && existsSync(envPython)) {
    return { pythonPath: envPython, source: "env", trainingRoot };
  }
  const venvCandidates = process.platform === "win32" ? [join(trainingRoot, ".venv", "Scripts", "python.exe")] : [
    join(trainingRoot, ".venv", "bin", "python"),
    join(trainingRoot, ".venv", "bin", "python3")
  ];
  for (const candidate of venvCandidates) {
    if (existsSync(candidate)) {
      return { pythonPath: candidate, source: "venv", trainingRoot };
    }
  }
  return {
    pythonPath: process.platform === "win32" ? "python" : "python3",
    source: "system",
    trainingRoot
  };
}
function walkDirs(root, maxDepth = 8) {
  const out = [];
  const stack = [{ dir: root, depth: 0 }];
  while (stack.length > 0) {
    const { dir, depth } = stack.pop();
    let entries = [];
    try {
      entries = readdirSync(dir);
    } catch {
      continue;
    }
    for (const name of entries) {
      if (name === "node_modules" || name === ".venv" || name === "__pycache__") continue;
      const full = join(dir, name);
      let isDir = false;
      try {
        isDir = statSync(full).isDirectory();
      } catch {
        continue;
      }
      if (isDir && depth < maxDepth) {
        out.push(full);
        stack.push({ dir: full, depth: depth + 1 });
      }
    }
  }
  return out;
}
function pickCheckpointInDir(checkpointsDir) {
  for (const name of CHECKPOINT_NAMES) {
    const candidate = join(checkpointsDir, name);
    if (existsSync(candidate) && !isHarmonyCheckpointPath(candidate)) {
      return candidate;
    }
  }
  try {
    for (const name of readdirSync(checkpointsDir)) {
      if (!name.endsWith(".pt")) continue;
      const full = join(checkpointsDir, name);
      if (!isHarmonyCheckpointPath(full)) return full;
    }
  } catch {
  }
  return null;
}
function checkpointMtimeMs(path2) {
  try {
    return statSync(path2).mtimeMs;
  } catch {
    return 0;
  }
}
function checkpointRankScore(path2) {
  let tier = 200;
  if (isReleasedCheckpointPath(path2)) tier = 1e3;
  else if (isSmokeCheckpointPath(path2)) tier = 10;
  else if (/exp00\d_/i.test(path2) || path2.includes("experiments")) tier = 800;
  else if (looksLikePfmCheckpointPath(path2)) tier = 400;
  const nameBonus = basename(path2) === "best_validation_loss.pt" ? 50 : 0;
  const mtime = checkpointMtimeMs(path2);
  return tier * 1e15 + nameBonus * 1e12 + mtime;
}
function resolvePfmCheckpointPath(cwd = process.cwd()) {
  const rejected = [];
  const envPath = process.env.MELODEX_PFM_CHECKPOINT?.trim();
  if (envPath) {
    if (!existsSync(envPath)) {
      return {
        path: null,
        error: `MELODEX_PFM_CHECKPOINT set but file missing: ${envPath}`,
        rejected
      };
    }
    if (isHarmonyCheckpointPath(envPath)) {
      return {
        path: null,
        error: `MELODEX_PFM_CHECKPOINT points to a Harmony checkpoint (rejected): ${envPath}`,
        rejected: [envPath]
      };
    }
    return { path: envPath, rejected };
  }
  const searchRoots = [
    join(cwd, "training", "outputs", "project_foundation"),
    join(cwd, "training", "outputs", "experiments"),
    join(cwd, "training", "outputs"),
    join(cwd, "training", "fixtures", "project_foundation_smoke"),
    join(cwd, "training", "fixtures")
  ];
  const candidates = [];
  const seen = /* @__PURE__ */ new Set();
  for (const root of searchRoots) {
    if (!existsSync(root)) continue;
    const dirs = [root, ...walkDirs(root)];
    for (const dir of dirs) {
      if (basename(dir) !== "checkpoints") continue;
      if (isHarmonyCheckpointPath(dir)) {
        rejected.push(dir);
        continue;
      }
      const picked = pickCheckpointInDir(dir);
      if (!picked) continue;
      if (isHarmonyCheckpointPath(picked)) {
        rejected.push(picked);
        continue;
      }
      const isPfm = looksLikePfmCheckpointPath(picked) || looksLikePfmCheckpointPath(dir) || isSmokeCheckpointPath(picked);
      if (!isPfm) {
        rejected.push(picked);
        continue;
      }
      if (!seen.has(picked)) {
        seen.add(picked);
        candidates.push(picked);
      }
    }
  }
  if (candidates.length === 0) {
    return {
      path: null,
      error: "No valid Project Foundation Model checkpoint found. Install one with: python training/tools/install_pfm_checkpoint.py or set MELODEX_PFM_CHECKPOINT to a PFM .pt file. Harmony checkpoints are rejected.",
      rejected
    };
  }
  candidates.sort((a, b) => checkpointRankScore(b) - checkpointRankScore(a));
  return { path: candidates[0], rejected };
}
const TANSEN_RESEARCH_MODEL_VERSION = "1.1.0-local-pitch";
const TANSEN_TES_VERSION = "1.0.0";
function emptyTansenMetrics(extra = {}) {
  return {
    inferenceMs: 0,
    trackCount: 0,
    noteCount: 0,
    clipCount: 0,
    usedCheckpoint: false,
    ...extra
  };
}
const LOCAL_TIMEOUT_MS = 6e4;
function resolveProjectFoundationScript() {
  const mainDir = dirname(fileURLToPath(import.meta.url));
  const sibling = join(mainDir, "..", "..", "sidecars", "projectFoundation", "generate.py");
  if (existsSync(sibling)) {
    return sibling;
  }
  const fromSrc = join(process.cwd(), "src", "sidecars", "projectFoundation", "generate.py");
  if (existsSync(fromSrc)) {
    return fromSrc;
  }
  if (process.resourcesPath) {
    const packaged = join(process.resourcesPath, "sidecars", "projectFoundation", "generate.py");
    if (existsSync(packaged)) {
      return packaged;
    }
  }
  return fromSrc;
}
class LocalTansenProvider {
  kind = "local";
  generate(request) {
    return new Promise((resolve2) => {
      const scriptPath = resolveProjectFoundationScript();
      if (!existsSync(scriptPath)) {
        console.error("[ProducerBrain] Missing generate script:", scriptPath);
        resolve2({ ok: false, error: "missing_sidecar", metrics: emptyTansenMetrics() });
        return;
      }
      const { pythonPath, source: pythonSource, trainingRoot } = resolveProducerBrainPython(
        process.cwd()
      );
      console.log("[ProducerBrain] === Producer Brain ===");
      console.log("[ProducerBrain] Python executable:", pythonPath, `(${pythonSource})`);
      console.log("[ProducerBrain] Training root:", trainingRoot);
      console.log("[ProducerBrain] Tansen provider: local");
      if (pythonSource === "system") {
        console.warn(
          '[ProducerBrain] WARNING: training/.venv not found — torch import will likely fail. Create it with: cd training && python3.12 -m venv .venv && pip install -e ".[dev]"'
        );
      }
      let checkpoint = request.checkpoint;
      if (checkpoint === void 0) {
        const ablation = process.env.MELODEX_PFM_V0_ABLATION?.trim();
        if (!ablation || ablation === "0" || ablation.toLowerCase() === "false") {
          const tansen = resolveTansenCheckpointPath(process.cwd());
          if (tansen.path) {
            checkpoint = tansen.path;
          }
        }
        if (!checkpoint) {
          const resolved = resolvePfmCheckpointPath(process.cwd());
          if (resolved.error) {
            console.error("[ProducerBrain]", resolved.error);
            if (resolved.rejected && resolved.rejected.length > 0) {
              console.error(
                "[ProducerBrain] Rejected non-PFM paths:",
                resolved.rejected.slice(0, 5).join(", ")
              );
            }
          }
          checkpoint = resolved.path;
        }
      }
      if (!checkpoint) {
        console.error(
          "[ProducerBrain] No valid Project Foundation Model checkpoint. Aborting PFM inference."
        );
        resolve2({
          ok: false,
          error: "no_pfm_checkpoint: Train with model=project_foundation or set MELODEX_PFM_CHECKPOINT. Harmony checkpoints are rejected.",
          metrics: emptyTansenMetrics()
        });
        return;
      }
      console.log("[ProducerBrain] Checkpoint path:", checkpoint);
      const proc = spawn(pythonPath, [scriptPath], {
        env: {
          ...process.env,
          PYTHONUNBUFFERED: "1",
          VIRTUAL_ENV: join(trainingRoot, ".venv"),
          PATH: process.platform === "win32" ? `${join(trainingRoot, ".venv", "Scripts")}${delimiter}${process.env.PATH ?? ""}` : `${join(trainingRoot, ".venv", "bin")}${delimiter}${process.env.PATH ?? ""}`
        },
        cwd: process.cwd()
      });
      let out = "";
      let errChunk = "";
      let settled = false;
      const timer = setTimeout(() => {
        if (settled) return;
        settled = true;
        proc.kill("SIGTERM");
        console.warn("[ProducerBrain] Timeout after", LOCAL_TIMEOUT_MS, "ms");
        resolve2({
          ok: false,
          error: "timeout",
          metrics: emptyTansenMetrics({
            inferenceMs: LOCAL_TIMEOUT_MS,
            usedCheckpoint: Boolean(checkpoint)
          })
        });
      }, LOCAL_TIMEOUT_MS);
      const finish = (result) => {
        if (settled) return;
        settled = true;
        clearTimeout(timer);
        resolve2(result);
      };
      proc.stdout.on("data", (chunk) => {
        out += chunk.toString();
      });
      proc.stderr.on("data", (chunk) => {
        const text = chunk.toString();
        errChunk += text;
        for (const line of text.split("\n")) {
          if (line.trim()) console.log("[ProducerBrain]", line.trim());
        }
      });
      proc.on("error", (err) => {
        console.warn("[ProducerBrain] spawn error:", err);
        finish({
          ok: false,
          error: err.message,
          metrics: emptyTansenMetrics({ usedCheckpoint: Boolean(checkpoint) })
        });
      });
      const body = {
        productionPlan: request.productionPlan,
        checkpoint,
        tansenVersion: request.tansenVersion ?? TANSEN_RESEARCH_MODEL_VERSION,
        ...request.engine !== void 0 ? { engine: request.engine } : {},
        ...request.vocabSize !== void 0 ? { vocabSize: request.vocabSize } : {},
        ...request.seed !== void 0 ? { seed: request.seed } : {},
        ...request.temperature !== void 0 ? { temperature: request.temperature } : {}
      };
      try {
        proc.stdin.write(JSON.stringify(body));
        proc.stdin.end();
      } catch (e) {
        console.warn("[ProducerBrain] stdin error:", e);
        finish({
          ok: false,
          error: e instanceof Error ? e.message : "stdin_error",
          metrics: emptyTansenMetrics({ usedCheckpoint: Boolean(checkpoint) })
        });
      }
      proc.on("close", (code) => {
        try {
          const parsed = JSON.parse(out);
          if (parsed.ok) {
            console.log(
              `[ProducerBrain] Sidecar ok — tracks=${parsed.metrics?.trackCount ?? 0} notes=${parsed.metrics?.noteCount ?? 0} clips=${parsed.metrics?.clipCount ?? 0}`
            );
          } else {
            console.error("[ProducerBrain] Sidecar error:", parsed.error);
          }
          finish(parsed);
        } catch {
          console.warn("[ProducerBrain] exit code:", code, "invalid JSON stdout");
          if (errChunk.trim()) {
            console.warn("[ProducerBrain] stderr:", errChunk.trim().slice(-800));
          }
          finish({
            ok: false,
            error: "invalid_sidecar_output",
            metrics: emptyTansenMetrics({ usedCheckpoint: Boolean(checkpoint) })
          });
        }
      });
    });
  }
}
const REMOTE_TIMEOUT_MS = 45e3;
function asRecord$1(value) {
  return value && typeof value === "object" && !Array.isArray(value) ? value : null;
}
function withoutSecret(text, apiKey) {
  if (!apiKey || !text.includes(apiKey)) {
    return text;
  }
  return text.split(apiKey).join("[redacted]");
}
function fail(error, apiKey, extra = {}) {
  return {
    ok: false,
    error: withoutSecret(error, apiKey),
    metrics: emptyTansenMetrics(extra)
  };
}
function isNetworkFailure(error) {
  if (error instanceof TypeError) {
    return true;
  }
  const message = error instanceof Error ? error.message : String(error);
  return /fetch failed|ECONNREFUSED|ENOTFOUND|EAI_AGAIN|CERT_|UNABLE_TO_VERIFY|ERR_TLS|getaddrinfo|network/i.test(
    message
  );
}
class RemoteTansenProvider {
  constructor(apiUrl = (process.env.MELODEX_TANSEN_API_URL || "").trim().replace(/\/$/, ""), apiKey = (process.env.MELODEX_TANSEN_API_KEY || "").trim(), fetchImpl2 = fetch) {
    this.apiUrl = apiUrl;
    this.apiKey = apiKey;
    this.fetchImpl = fetchImpl2;
  }
  apiUrl;
  apiKey;
  fetchImpl;
  kind = "remote";
  async generate(request) {
    console.log("[ProducerBrain] Tansen provider: remote");
    if (!this.apiUrl) {
      return fail("remote_misconfigured: set MELODEX_TANSEN_API_URL", this.apiKey);
    }
    if (!this.apiKey) {
      return fail("remote_misconfigured: set MELODEX_TANSEN_API_KEY", this.apiKey);
    }
    const controller = new AbortController();
    const timer = setTimeout(() => controller.abort(), REMOTE_TIMEOUT_MS);
    try {
      const res = await this.fetchImpl(`${this.apiUrl}/v1/generate`, {
        method: "POST",
        headers: {
          "content-type": "application/json",
          "x-api-key": this.apiKey
        },
        body: JSON.stringify({
          productionPlan: request.productionPlan,
          modelVersion: request.tansenVersion ?? TANSEN_RESEARCH_MODEL_VERSION,
          tesVersion: TANSEN_TES_VERSION,
          ...request.seed !== void 0 ? { seed: request.seed } : {},
          ...request.temperature !== void 0 ? { temperature: request.temperature } : {}
        }),
        signal: controller.signal
      });
      let parsed = null;
      try {
        parsed = await res.json();
      } catch {
        parsed = null;
      }
      const body = asRecord$1(parsed);
      if (res.status === 401) {
        return fail("auth_failed", this.apiKey);
      }
      if (res.status === 503) {
        const code = typeof body?.error === "string" && body.error || "overloaded";
        return fail(code, this.apiKey);
      }
      if (res.status === 504 || typeof body?.error === "string" && body.error === "timeout") {
        return fail("timeout", this.apiKey, { inferenceMs: REMOTE_TIMEOUT_MS });
      }
      if (!res.ok || !body) {
        const err = typeof body?.error === "string" && body.error || `http_${res.status}`;
        return fail(String(err), this.apiKey);
      }
      const metricsIn = asRecord$1(body.metrics) ?? {};
      const document = body.document;
      const tansenVersion = typeof body.modelVersion === "string" ? body.modelVersion : typeof metricsIn.tansenVersion === "string" ? metricsIn.tansenVersion : void 0;
      const result = {
        ok: body.ok === true && document != null,
        metrics: emptyTansenMetrics({
          inferenceMs: Number(metricsIn.inferenceMs ?? 0),
          trackCount: Number(metricsIn.trackCount ?? 0),
          noteCount: Number(metricsIn.noteCount ?? 0),
          clipCount: Number(metricsIn.clipCount ?? 0),
          usedCheckpoint: Boolean(metricsIn.usedCheckpoint ?? true),
          ...typeof metricsIn.device === "string" ? { device: metricsIn.device } : {},
          ...tansenVersion ? { tansenVersion } : {},
          ...typeof body.tesVersion === "string" ? { representationVersion: body.tesVersion } : {},
          ...typeof body.generationId === "string" ? { generationId: body.generationId } : {},
          ...typeof body.requestId === "string" ? { requestId: body.requestId } : {},
          ...typeof body.generationStatus === "string" ? { generationStatus: body.generationStatus } : {}
        })
      };
      if (document != null) {
        result.document = document;
      }
      if (typeof body.error === "string") {
        result.error = body.error;
      }
      return result;
    } catch (error) {
      const aborted = error instanceof Error && error.name === "AbortError";
      if (aborted) {
        return fail("timeout", this.apiKey, { inferenceMs: REMOTE_TIMEOUT_MS });
      }
      if (isNetworkFailure(error)) {
        return fail("remote_unreachable", this.apiKey);
      }
      return fail(
        error instanceof Error ? error.message : "remote_error",
        this.apiKey
      );
    } finally {
      clearTimeout(timer);
    }
  }
}
function tansenProviderMode() {
  const raw = (process.env.MELODEX_TANSEN_PROVIDER || "local").trim().toLowerCase();
  return raw === "remote" ? "remote" : "local";
}
function createTansenProvider() {
  if (tansenProviderMode() === "remote") {
    return new RemoteTansenProvider();
  }
  return new LocalTansenProvider();
}
const FORBIDDEN_TOKEN_KEYS = ["token", "access_token", "jwt", "session"];
function isAllowedMelodexAuthTarget(u) {
  const host = u.hostname.toLowerCase();
  if (["auth", "oauth", "desktop", "callback", "studio"].includes(host)) {
    return true;
  }
  const path2 = u.pathname.replace(/\/+$/, "") || "/";
  return path2 === "/auth" || path2.startsWith("/auth/");
}
function deepLinkContainsJwtParam(raw) {
  try {
    const u = new URL(raw);
    for (const key of FORBIDDEN_TOKEN_KEYS) {
      if (u.searchParams.get(key) || u.hash && new URLSearchParams(u.hash.replace(/^#/, "")).get(key)) {
        return true;
      }
    }
    return false;
  } catch {
    return false;
  }
}
function parseMelodexAuthCode(raw) {
  try {
    const u = new URL(raw);
    if (u.protocol !== "melodex:") {
      return null;
    }
    if (!isAllowedMelodexAuthTarget(u)) {
      return null;
    }
    if (deepLinkContainsJwtParam(raw)) {
      return null;
    }
    const code = u.searchParams.get("code")?.trim();
    if (!code || code.split(".").length >= 3) {
      return null;
    }
    return code;
  } catch {
    return null;
  }
}
function stripSlash(value) {
  return value.replace(/\/+$/, "");
}
const LOCAL_CONTROL_API = "http://127.0.0.1:18080";
const PRODUCTION_CONTROL_API = "https://api.melodexstudio.com";
const PRODUCTION_WEBSITE = "https://www.melodexstudio.com";
function canonicalWebsiteOrigin(raw) {
  const stripped = stripSlash(raw);
  try {
    const url = new URL(stripped.includes("://") ? stripped : `https://${stripped}`);
    if (url.hostname.toLowerCase() === "melodexstudio.com") {
      url.hostname = "www.melodexstudio.com";
    }
    return stripSlash(url.origin);
  } catch {
    return stripped;
  }
}
function isLoopbackHost(raw) {
  try {
    const value = raw.includes("://") ? raw : `https://${raw}`;
    const host = new URL(value).hostname.toLowerCase();
    return host === "localhost" || host === "127.0.0.1" || host === "::1";
  } catch {
    return false;
  }
}
function pickWebsiteOrigin(raw, packaged) {
  const trimmed = raw?.trim();
  if (!trimmed) {
    return null;
  }
  const origin = canonicalWebsiteOrigin(trimmed);
  if (packaged && isLoopbackHost(origin)) {
    return null;
  }
  return origin;
}
function melodexWebBaseUrl(env = process.env, options = {}) {
  const packaged = options.packaged === true;
  const fromWeb = pickWebsiteOrigin(env.MELODEX_WEB_URL, packaged);
  if (fromWeb) {
    return fromWeb;
  }
  const login = env.MELODEX_LOGIN_PAGE_URL?.trim();
  if (login) {
    try {
      const fromLogin = pickWebsiteOrigin(new URL(login).origin, packaged);
      if (fromLogin) {
        return fromLogin;
      }
    } catch {
    }
  }
  return PRODUCTION_WEBSITE;
}
function melodexControlApiUrl(env, options) {
  const explicit = env.MELODEX_API_URL?.trim();
  if (explicit) {
    const stripped = stripSlash(explicit);
    if (!options.packaged || !isLoopbackHost(stripped)) {
      return stripped;
    }
  }
  return options.packaged ? PRODUCTION_CONTROL_API : LOCAL_CONTROL_API;
}
function websiteOrigin() {
  return melodexWebBaseUrl(process.env, { packaged: app.isPackaged });
}
const SERVICE = "melodex";
const ACCOUNT = "auth_session";
const REFRESH_SKEW_MS = 12e4;
const PKCE_MAX_AGE_MS = 15 * 60 * 1e3;
function pkceFilePath() {
  return join(app.getPath("userData"), "desktop-pkce.json");
}
function persistPkceVerifier(verifier) {
  pkceVerifier = verifier;
  try {
    writeFileSync(pkceFilePath(), JSON.stringify({ verifier, createdAt: Date.now() }), "utf8");
  } catch (err) {
    console.warn("[auth] failed to persist PKCE verifier", err);
  }
}
function loadPkceVerifier() {
  if (pkceVerifier) {
    return pkceVerifier;
  }
  try {
    if (!existsSync(pkceFilePath())) {
      return null;
    }
    const parsed = JSON.parse(readFileSync(pkceFilePath(), "utf8"));
    if (typeof parsed.verifier !== "string" || typeof parsed.createdAt !== "number") {
      return null;
    }
    if (Date.now() - parsed.createdAt > PKCE_MAX_AGE_MS) {
      clearPkceVerifier();
      return null;
    }
    pkceVerifier = parsed.verifier;
    return pkceVerifier;
  } catch {
    return null;
  }
}
function clearPkceVerifier() {
  pkceVerifier = null;
  try {
    unlinkSync(pkceFilePath());
  } catch {
  }
}
let memorySession = null;
let pkceVerifier = null;
let refreshInFlight = null;
const authSessionListeners = /* @__PURE__ */ new Set();
function base64Url(bytes) {
  return Buffer.from(bytes).toString("base64url");
}
async function generateCodeVerifier() {
  const bytes = crypto.getRandomValues(new Uint8Array(32));
  return base64Url(bytes);
}
async function codeChallengeS256(verifier) {
  const digest = await crypto.subtle.digest("SHA-256", new TextEncoder().encode(verifier));
  return base64Url(new Uint8Array(digest));
}
function getMelodexLoginUrl(codeChallenge) {
  const page = process.env.MELODEX_LOGIN_PAGE_URL?.trim() ?? "https://www.melodexstudio.com/login";
  let url;
  try {
    url = new URL(page);
  } catch {
    url = new URL("https://www.melodexstudio.com/login");
  }
  const q = new URLSearchParams(url.search);
  q.set("desktop", "1");
  q.set("source", "melodex-desktop");
  q.set("code_challenge", codeChallenge);
  q.set("code_challenge_method", "S256");
  url.search = q.toString();
  return url.toString();
}
async function beginDesktopLogin() {
  persistPkceVerifier(await generateCodeVerifier());
  const challenge = await codeChallengeS256(pkceVerifier);
  return getMelodexLoginUrl(challenge);
}
function decodeJwtPayload(token) {
  const middle = token.split(".")[1];
  if (!middle) {
    return null;
  }
  const base64 = middle.replace(/-/g, "+").replace(/\//g, "/");
  const pad = base64.length % 4;
  const padded = pad ? base64 + "=".repeat(4 - pad) : base64;
  try {
    return JSON.parse(Buffer.from(padded, "base64").toString("utf8"));
  } catch {
    return null;
  }
}
function userFromJwt(token) {
  const payload = decodeJwtPayload(token);
  if (!payload) {
    return null;
  }
  const sub = typeof payload.sub === "string" ? payload.sub : void 0;
  const emailRaw = typeof payload.email === "string" ? payload.email.trim() : "";
  const id = (typeof payload.user_id === "string" && payload.user_id.trim().length > 0 ? payload.user_id.trim() : sub?.trim().length ? sub.trim() : "") || "user";
  return { id, email: emailRaw };
}
function basicTokenShapeOk(token) {
  const parts = token.split(".");
  return parts.length >= 3 && parts.every((p) => p.length > 0) && token.length >= 20;
}
function getToken() {
  return memorySession?.access_token ?? null;
}
function getPublicSession() {
  if (!memorySession?.access_token && !memorySession?.refresh_token) {
    return { isAuthenticated: false, user: null };
  }
  const token = memorySession?.access_token;
  return { isAuthenticated: true, user: token ? userFromJwt(token) : null };
}
function onAuthSessionChanged(listener) {
  authSessionListeners.add(listener);
  return () => {
    authSessionListeners.delete(listener);
  };
}
function notifyAuthSessionChanged() {
  const session = getPublicSession();
  for (const listener of authSessionListeners) {
    listener(session);
  }
}
function storedExpiresAtMs(expiresAt) {
  if (typeof expiresAt === "number" && Number.isFinite(expiresAt)) {
    return expiresAt > 1e12 ? expiresAt : expiresAt * 1e3;
  }
  if (typeof expiresAt === "string" && expiresAt.trim().length > 0) {
    const asNum = Number(expiresAt);
    if (Number.isFinite(asNum) && asNum > 0) {
      return asNum > 1e12 ? asNum : asNum * 1e3;
    }
    const parsed = Date.parse(expiresAt);
    return Number.isFinite(parsed) ? parsed : null;
  }
  return null;
}
function jwtExpiryMs(token) {
  const payload = decodeJwtPayload(token);
  if (!payload || typeof payload.exp !== "number" || !Number.isFinite(payload.exp)) {
    return null;
  }
  return payload.exp * 1e3;
}
function isAccessTokenStale(session, now = Date.now()) {
  const exp = storedExpiresAtMs(session.expires_at) ?? jwtExpiryMs(session.access_token);
  if (exp == null) {
    return false;
  }
  return exp - REFRESH_SKEW_MS <= now;
}
function authorizationHeaderRecord() {
  if (!memorySession?.access_token) {
    return {};
  }
  return { Authorization: `Bearer ${memorySession.access_token}` };
}
async function persistSession(session) {
  memorySession = session;
  await keytar.setPassword(SERVICE, ACCOUNT, JSON.stringify(session));
  notifyAuthSessionChanged();
}
async function setSession(session) {
  if (!basicTokenShapeOk(session.access_token) || !session.refresh_token) {
    throw new Error("Invalid session");
  }
  await persistSession(session);
}
async function loadStoredToken() {
  try {
    const stored = await keytar.getPassword(SERVICE, ACCOUNT);
    if (!stored) {
      return;
    }
    if (stored.startsWith("{")) {
      const parsed = JSON.parse(stored);
      if (parsed.access_token && parsed.refresh_token) {
        memorySession = parsed;
      }
      return;
    }
    await keytar.deletePassword(SERVICE, ACCOUNT);
  } catch (err) {
    console.warn("[auth] keytar read failed", err);
  }
}
async function clearToken() {
  const hadSession = memorySession != null || loadPkceVerifier() != null;
  memorySession = null;
  clearPkceVerifier();
  try {
    await keytar.deletePassword(SERVICE, ACCOUNT);
  } catch {
  }
  if (hadSession) {
    notifyAuthSessionChanged();
  }
}
async function postDesktopAuthJson(path2, body) {
  const url = `${websiteOrigin()}${path2}`;
  const init = {
    method: "POST",
    headers: { "content-type": "application/json" },
    body: JSON.stringify(body),
    redirect: "manual"
  };
  const response = await fetch(url, init);
  if (response.status === 0 || response.type === "opaqueredirect") {
    return fetch(url, {
      method: "POST",
      headers: { "content-type": "application/json" },
      body: JSON.stringify(body),
      redirect: "follow"
    });
  }
  if (response.status === 307 || response.status === 308) {
    const location = response.headers.get("location");
    if (location) {
      return fetch(new URL(location, url).toString(), {
        method: "POST",
        headers: { "content-type": "application/json" },
        body: JSON.stringify(body),
        redirect: "follow"
      });
    }
  }
  return response;
}
async function exchangeDesktopCode(code) {
  const verifier = loadPkceVerifier();
  if (!verifier) {
    throw new Error(
      "This window is not waiting for a browser sign-in. Click Sign in here, then finish in the browser."
    );
  }
  const response = await postDesktopAuthJson("/api/auth/desktop/exchange", {
    code,
    code_verifier: verifier
  });
  if (!response.ok) {
    const expired = response.status === 410;
    throw new Error(
      expired ? "Sign-in expired. Click Sign in again and return to the app within a minute." : "Desktop sign-in failed. Click Sign in again."
    );
  }
  const data = await response.json();
  await setSession(data);
  clearPkceVerifier();
}
let completeInFlight = null;
async function completeDesktopAuthFromUrl(rawUrl) {
  const code = parseMelodexAuthCode(rawUrl);
  if (!code) {
    throw new Error("Invalid sign-in link.");
  }
  await completeDesktopAuthFromCode(code);
}
async function completeDesktopAuthFromCode(code) {
  if (getPublicSession().isAuthenticated) {
    return;
  }
  if (completeInFlight) {
    return completeInFlight;
  }
  completeInFlight = exchangeDesktopCode(code).finally(() => {
    completeInFlight = null;
  });
  return completeInFlight;
}
async function claimDesktopSession() {
  const verifier = loadPkceVerifier();
  if (!verifier) {
    return "failed";
  }
  if (getPublicSession().isAuthenticated) {
    return "ok";
  }
  try {
    const response = await postDesktopAuthJson("/api/auth/desktop/claim", {
      code_verifier: verifier
    });
    if (response.status === 204 || response.status === 404 || response.status === 405) {
      return "pending";
    }
    if (response.status === 410) {
      return "failed";
    }
    if (!response.ok) {
      return response.status >= 500 ? "pending" : "failed";
    }
    const data = await response.json();
    await setSession(data);
    clearPkceVerifier();
    return "ok";
  } catch (err) {
    console.warn("[auth] desktop claim poll failed", err);
    return "pending";
  }
}
async function performSessionRefresh() {
  const refresh = memorySession?.refresh_token;
  if (!refresh) {
    return memorySession ? "invalid" : "unavailable";
  }
  try {
    const response = await postDesktopAuthJson("/api/auth/desktop/refresh", {
      refresh_token: refresh
    });
    if (response.status === 401 || response.status === 403) {
      return "invalid";
    }
    if (!response.ok) {
      return "unavailable";
    }
    const data = await response.json();
    await setSession(data);
    return "ok";
  } catch (err) {
    console.warn("[auth] desktop session refresh failed", err);
    return "unavailable";
  }
}
async function refreshDesktopSessionResult() {
  if (refreshInFlight) {
    return refreshInFlight;
  }
  refreshInFlight = performSessionRefresh().finally(() => {
    refreshInFlight = null;
  });
  return refreshInFlight;
}
async function ensureFreshSession() {
  if (!memorySession?.access_token && !memorySession?.refresh_token) {
    return false;
  }
  if (memorySession.access_token && !isAccessTokenStale(memorySession)) {
    return true;
  }
  const result = await refreshDesktopSessionResult();
  if (result === "ok") {
    return true;
  }
  if (result === "invalid") {
    await clearToken();
    return false;
  }
  return Boolean(memorySession?.access_token);
}
function melodexApiBaseUrl() {
  return websiteOrigin();
}
const PENDING_FILE = "pending-melodex-url";
function pendingAuthUrlPath(userDataDir) {
  return join(userDataDir, PENDING_FILE);
}
function writePendingAuthUrl(userDataDir, url) {
  writeFileSync(pendingAuthUrlPath(userDataDir), url, "utf8");
}
function consumePendingAuthUrl(userDataDir) {
  const file = pendingAuthUrlPath(userDataDir);
  if (!existsSync(file)) {
    return null;
  }
  try {
    const raw = readFileSync(file, "utf8").trim();
    unlinkSync(file);
    return raw.length > 0 ? raw : null;
  } catch {
    return null;
  }
}
const AUTH_WAITING_MESSAGE = "Finish signing in in the browser. When you see Opening Melodex Studio, click the link on that page and allow Electron to open.";
const WAIT_MS = 12e4;
const POLL_MS = 800;
let pollTimer = null;
let waitDeadline = 0;
let waitGeneration = 0;
function stopDesktopAuthCallbackWait() {
  if (pollTimer) {
    clearInterval(pollTimer);
    pollTimer = null;
  }
  waitDeadline = 0;
  waitGeneration += 1;
}
function startDesktopAuthCallbackWait(options) {
  stopDesktopAuthCallbackWait();
  const generation = waitGeneration;
  waitDeadline = Date.now() + WAIT_MS;
  options.onEvent({ status: "waiting", message: AUTH_WAITING_MESSAGE });
  let ticking = false;
  const tick = async () => {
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
          status: "error",
          message: "Timed out waiting for the browser. Click Sign in again."
        });
        return;
      }
      const pending2 = consumePendingAuthUrl(options.userDataDir);
      if (pending2) {
        try {
          await completeDesktopAuthFromUrl(pending2);
          if (generation !== waitGeneration) {
            return;
          }
          stopDesktopAuthCallbackWait();
          options.onEvent({ status: "idle" });
          return;
        } catch (err) {
          const message = err instanceof Error ? err.message : "Desktop sign-in failed.";
          console.warn("[auth] pending deep link failed", message);
          if (generation !== waitGeneration) {
            return;
          }
          options.onEvent({ status: "error", message });
          stopDesktopAuthCallbackWait();
          return;
        }
      }
      const claim = await claimDesktopSession();
      if (generation !== waitGeneration) {
        return;
      }
      if (claim === "ok") {
        stopDesktopAuthCallbackWait();
        options.onEvent({ status: "idle" });
        return;
      }
      if (claim === "failed") {
        stopDesktopAuthCallbackWait();
        options.onEvent({
          status: "error",
          message: "Sign-in expired. Click Sign in again and return to the app within a minute."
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
function notifyAuthCallbackCode(code, onEvent) {
  void completeDesktopAuthFromCode(code).then(() => {
    stopDesktopAuthCallbackWait();
    onEvent({ status: "idle" });
  }).catch((err) => {
    const message = err instanceof Error ? err.message : "Desktop sign-in failed.";
    console.warn("[auth] loopback/code handoff failed", message);
    onEvent({ status: "error", message });
  });
}
function notifyAuthCallbackUrl(url, onEvent) {
  void completeDesktopAuthFromUrl(url).then(() => {
    stopDesktopAuthCallbackWait();
    onEvent({ status: "idle" });
  }).catch((err) => {
    const message = err instanceof Error ? err.message : "Desktop sign-in failed.";
    console.warn("[auth] deep link handoff failed", message);
    onEvent({ status: "error", message });
  });
}
const PLAN_IDS = ["free", "hobby", "creator", "label"];
function userFacingControlMessage(status, serverMessage) {
  if ((status === 402 || status === 403) && serverMessage && serverMessage.trim().length > 0) {
    return serverMessage.trim();
  }
  switch (status) {
    case 401:
      return "Your session expired. Sign in again.";
    case 403:
      return "Upgrade to continue using AI. The studio stays fully usable.";
    case 402:
      return "You’ve used this month’s AI allowance. The studio stays fully usable — upgrade for more AI.";
    case 409:
      return "This generation is already being processed.";
    default:
      if (status >= 500) {
        return "Melodex is temporarily unavailable. Try again in a moment.";
      }
      return "Unable to complete that request.";
  }
}
function parseEntitlementSnapshot(raw) {
  if (!raw || typeof raw !== "object") {
    return null;
  }
  const row = raw;
  const planId = row.planId;
  if (typeof planId !== "string" || !PLAN_IDS.includes(planId)) {
    return null;
  }
  const period = row.currentPeriodEnd;
  const snapshot = {
    planId,
    entitled: Boolean(row.entitled),
    status: typeof row.status === "string" ? row.status : "none",
    currentPeriodEnd: typeof period === "string" ? period : null,
    cancelAtPeriodEnd: Boolean(row.cancelAtPeriodEnd)
  };
  if (typeof row.monthlyCredits === "number") {
    snapshot.monthlyCredits = row.monthlyCredits;
  }
  if (typeof row.creditsAvailable === "number") {
    snapshot.creditsAvailable = row.creditsAvailable;
  }
  if (typeof row.creditsReserved === "number") {
    snapshot.creditsReserved = row.creditsReserved;
  }
  if (typeof row.generationLimit === "number") {
    snapshot.generationLimit = row.generationLimit;
  }
  if (typeof row.editLimit === "number") {
    snapshot.editLimit = row.editLimit;
  }
  if (typeof row.maxTracks === "number" || row.maxTracks === null) {
    snapshot.maxTracks = row.maxTracks;
  }
  if (typeof row.generationsUsed === "number") {
    snapshot.generationsUsed = row.generationsUsed;
  }
  if (typeof row.generationsRemaining === "number") {
    snapshot.generationsRemaining = row.generationsRemaining;
  }
  if (typeof row.generationsReserved === "number") {
    snapshot.generationsReserved = row.generationsReserved;
  }
  if (typeof row.editsUsed === "number") {
    snapshot.editsUsed = row.editsUsed;
  }
  if (typeof row.editsRemaining === "number") {
    snapshot.editsRemaining = row.editsRemaining;
  }
  if (typeof row.editsReserved === "number") {
    snapshot.editsReserved = row.editsReserved;
  }
  return snapshot;
}
function runtimeControlApiUrl() {
  return melodexControlApiUrl(process.env, { packaged: app.isPackaged });
}
function controlFailure(response, body) {
  if (response.status === 401 && authorizationHeaderRecord().Authorization) {
    return { ok: false, status: 503, message: userFacingControlMessage(503) };
  }
  const serverMessage = body && typeof body === "object" && "error" in body && typeof body.error === "string" ? body.error : void 0;
  return { ok: false, status: response.status, message: userFacingControlMessage(response.status, serverMessage) };
}
async function authorizedFetch(path2, init = {}) {
  await ensureFreshSession();
  const buildHeaders = () => ({
    Accept: "application/json",
    ...authorizationHeaderRecord(),
    ...init.headers
  });
  const request = (headers) => fetch(`${runtimeControlApiUrl()}${path2}`, {
    ...init,
    headers
  });
  let response = await request(buildHeaders());
  if (response.status === 401) {
    const refreshed = await refreshDesktopSessionResult();
    if (refreshed === "ok") {
      response = await request(buildHeaders());
    } else if (refreshed === "invalid") {
      await clearToken();
    }
  }
  return response;
}
async function readJson(response) {
  try {
    return await response.json();
  } catch {
    return null;
  }
}
async function controlGet(path2) {
  try {
    const response = await authorizedFetch(path2, { method: "GET" });
    const body = await readJson(response);
    if (!response.ok) {
      return controlFailure(response, body);
    }
    return { ok: true, status: response.status, data: body };
  } catch {
    return { ok: false, status: 503, message: userFacingControlMessage(503) };
  }
}
async function controlSend(method, path2, body, extraHeaders) {
  try {
    const headers = { ...extraHeaders ?? {} };
    let payload;
    if (body !== void 0) {
      headers["Content-Type"] = "application/json";
      payload = JSON.stringify(body);
    }
    const response = await authorizedFetch(path2, {
      method,
      headers,
      ...payload ? { body: payload } : {}
    });
    const parsed = await readJson(response);
    if (!response.ok) {
      return controlFailure(response, parsed);
    }
    return { ok: true, status: response.status, data: parsed };
  } catch {
    return { ok: false, status: 503, message: userFacingControlMessage(503) };
  }
}
async function fetchCreditBalance() {
  const result = await controlGet("/v1/me/credits");
  if (!result.ok) {
    return null;
  }
  const generationAvailable = result.data?.generationAvailable;
  const generationReserved = result.data?.generationReserved;
  const editAvailable = result.data?.editAvailable;
  const editReserved = result.data?.editReserved;
  if (typeof generationAvailable === "number" && typeof generationReserved === "number" && typeof editAvailable === "number" && typeof editReserved === "number") {
    return {
      available: generationAvailable + editAvailable,
      reserved: generationReserved + editReserved,
      generationAvailable,
      generationReserved,
      editAvailable,
      editReserved
    };
  }
  const available = result.data?.available;
  const reserved = result.data?.reserved;
  if (typeof available !== "number" || typeof reserved !== "number") {
    return null;
  }
  return { available, reserved };
}
async function beginGenerationJob(input) {
  return controlSend(
    "POST",
    "/v1/generations",
    {
      prompt: input.prompt,
      trackTypes: input.trackTypes ?? [],
      provider: input.provider ?? "local"
    },
    { "Idempotency-Key": input.idempotencyKey }
  );
}
async function completeGenerationJob(id) {
  return controlSend("POST", `/v1/generations/${encodeURIComponent(id)}/complete`);
}
async function failGenerationJob(id, error = "failed") {
  return controlSend("POST", `/v1/generations/${encodeURIComponent(id)}/fail`, { error });
}
async function upsertLocalProjectMetadata(input) {
  if (!authorizationHeaderRecord().Authorization) {
    return;
  }
  const result = await controlSend("PUT", `/v1/projects/local/${encodeURIComponent(input.localProjectId)}`, {
    name: input.name,
    bpm: input.bpm,
    key: input.key
  });
  if (!result.ok && result.status !== 401) {
    console.warn("[control-plane] project metadata sync skipped", result.status);
  }
}
const PLAN_CATALOG = {
  free: {
    generationLimit: 10,
    editLimit: 30,
    maxTracks: 8
  }
};
const FREE_ENTITLEMENT = {
  planId: "free",
  entitled: false,
  status: "none",
  currentPeriodEnd: null,
  cancelAtPeriodEnd: false,
  generationLimit: PLAN_CATALOG.free.generationLimit,
  editLimit: PLAN_CATALOG.free.editLimit,
  maxTracks: PLAN_CATALOG.free.maxTracks
};
let cache = null;
const TTL_MS = 6e4;
function clearEntitlementCache() {
  cache = null;
}
async function fetchEntitlements() {
  if (!authorizationHeaderRecord().Authorization) {
    cache = { snapshot: FREE_ENTITLEMENT, fetchedAt: Date.now() };
    return FREE_ENTITLEMENT;
  }
  const result = await controlGet("/v1/me/entitlements");
  if (!result.ok) {
    if (result.status === 401) {
      clearEntitlementCache();
      return FREE_ENTITLEMENT;
    }
    return cache?.snapshot ?? FREE_ENTITLEMENT;
  }
  const snapshot = parseEntitlementSnapshot(result.data);
  if (!snapshot) {
    return cache?.snapshot ?? FREE_ENTITLEMENT;
  }
  cache = { snapshot, fetchedAt: Date.now() };
  return snapshot;
}
async function getEntitlements(force = false) {
  if (!force && cache && Date.now() - cache.fetchedAt < TTL_MS) {
    return cache.snapshot;
  }
  return fetchEntitlements();
}
const AUDIO_EXTENSIONS = /* @__PURE__ */ new Set([".wav", ".wave", ".mp3", ".aiff", ".aif", ".flac", ".ogg", ".m4a"]);
const WAVEFORM_PEAKS = 48;
function getBundledSamplesRoot() {
  if (app.isPackaged) {
    return join(process.resourcesPath, "assets", "samples", "oneshots");
  }
  return join(process.cwd(), "assets", "samples", "oneshots");
}
function getUserSamplesRoot() {
  return join(app.getPath("documents"), "Melodex", "Samples");
}
function getPeaksCacheRoot() {
  return join(app.getPath("userData"), "sample-peak-cache");
}
function getExtraRootsMarkerPath() {
  return join(app.getPath("userData"), "extra-sample-roots.json");
}
function categoryFromRelativePath(relPath) {
  const top = relPath.split(/[/\\]/)[0] ?? "Samples";
  const map = {
    kicks: "Kicks",
    snares: "Snares",
    hats: "Hats",
    "808s": "808s",
    percussion: "Percussion",
    drums: "Drums"
  };
  return map[top.toLowerCase()] ?? `${top.charAt(0).toUpperCase()}${top.slice(1)}`;
}
function displayNameFromFile(filePath) {
  const base = basename(filePath, extname(filePath));
  return base.replace(/[_-]+/g, " ").replace(/\b\w/g, (c) => c.toUpperCase());
}
function computeWavPeaks(buffer, peakCount) {
  if (buffer.length < 44 || buffer.toString("ascii", 0, 4) !== "RIFF") {
    return null;
  }
  let offset = 12;
  let channels = 1;
  let sampleRate = 44100;
  let bitsPerSample = 16;
  let dataOffset = -1;
  let dataSize = 0;
  while (offset + 8 <= buffer.length) {
    const id = buffer.toString("ascii", offset, offset + 4);
    const size = buffer.readUInt32LE(offset + 4);
    const chunkStart = offset + 8;
    if (id === "fmt ") {
      channels = buffer.readUInt16LE(chunkStart + 2);
      sampleRate = buffer.readUInt32LE(chunkStart + 4);
      bitsPerSample = buffer.readUInt16LE(chunkStart + 14);
    } else if (id === "data") {
      dataOffset = chunkStart;
      dataSize = size;
      break;
    }
    offset = chunkStart + size + size % 2;
  }
  if (dataOffset < 0 || dataSize <= 0) {
    return null;
  }
  const bytesPerSample = bitsPerSample / 8;
  const frameSize = bytesPerSample * channels;
  const totalFrames = Math.floor(dataSize / frameSize);
  if (totalFrames <= 0) {
    return null;
  }
  const duration = totalFrames / sampleRate;
  const peaks = new Array(peakCount).fill(0);
  const framesPerPeak = Math.max(1, Math.floor(totalFrames / peakCount));
  for (let p = 0; p < peakCount; p++) {
    const start = p * framesPerPeak;
    const end = Math.min(totalFrames, start + framesPerPeak);
    let maxAbs = 0;
    for (let frame = start; frame < end; frame++) {
      const sampleOffset = dataOffset + frame * frameSize;
      let sample = 0;
      if (bitsPerSample === 16) {
        sample = buffer.readInt16LE(sampleOffset) / 32768;
      } else if (bitsPerSample === 8) {
        sample = (buffer.readUInt8(sampleOffset) - 128) / 128;
      } else if (bitsPerSample === 24) {
        const b0 = buffer.readUInt8(sampleOffset);
        const b1 = buffer.readUInt8(sampleOffset + 1);
        const b2 = buffer.readInt8(sampleOffset + 2);
        sample = (b2 << 16 | b1 << 8 | b0) / 8388608;
      } else {
        continue;
      }
      const abs = Math.abs(sample);
      if (abs > maxAbs) maxAbs = abs;
    }
    peaks[p] = Math.min(1, maxAbs);
  }
  return { duration, peaks };
}
async function loadOrComputePeaks(absolutePath) {
  const cacheDir = getPeaksCacheRoot();
  await mkdir(cacheDir, { recursive: true });
  const hash = createHash("sha1").update(absolutePath).digest("hex").slice(0, 16);
  const cachePath = join(cacheDir, `${hash}.json`);
  try {
    const fileStat = await stat(absolutePath);
    if (existsSync(cachePath)) {
      const raw = JSON.parse(await readFile(cachePath, "utf8"));
      if (raw.mtimeMs === fileStat.mtimeMs && Array.isArray(raw.peaks)) {
        return { duration: raw.duration, peaks: raw.peaks };
      }
    }
    const buffer = await readFile(absolutePath);
    const computed = computeWavPeaks(buffer, WAVEFORM_PEAKS);
    if (!computed) {
      return { duration: 0.5, peaks: [] };
    }
    await writeFile(
      cachePath,
      JSON.stringify({
        mtimeMs: fileStat.mtimeMs,
        duration: computed.duration,
        peaks: computed.peaks
      }),
      "utf8"
    );
    return computed;
  } catch {
    return null;
  }
}
async function walkAudioFiles(root) {
  if (!existsSync(root)) {
    return [];
  }
  const results = [];
  async function walk(dir) {
    const entries = await readdir(dir, { withFileTypes: true });
    for (const entry of entries) {
      const full = join(dir, entry.name);
      if (entry.isDirectory()) {
        await walk(full);
      } else if (entry.isFile() && AUDIO_EXTENSIONS.has(extname(entry.name).toLowerCase())) {
        results.push(full);
      }
    }
  }
  await walk(root);
  return results;
}
async function samplesFromRoot(root, idPrefix) {
  const files = await walkAudioFiles(root);
  const samples = [];
  for (const absolutePath of files) {
    const rel = relative(root, absolutePath).replace(/\\/g, "/");
    const peaks = await loadOrComputePeaks(absolutePath);
    const sample = {
      id: `${idPrefix}:${rel}`,
      name: displayNameFromFile(absolutePath),
      category: categoryFromRelativePath(rel),
      duration: peaks?.duration ?? 0.5,
      filePath: absolutePath
    };
    if (peaks?.peaks?.length) {
      sample.waveformData = peaks.peaks;
    }
    samples.push(sample);
  }
  return samples;
}
async function loadExtraRoots() {
  const markerPath = getExtraRootsMarkerPath();
  try {
    if (!existsSync(markerPath)) return [];
    const roots = JSON.parse(await readFile(markerPath, "utf8"));
    return roots.filter((r) => typeof r === "string" && existsSync(r));
  } catch {
    return [];
  }
}
function sortSamples(samples) {
  return [...samples].sort((a, b) => {
    const cat = a.category.localeCompare(b.category);
    return cat !== 0 ? cat : a.name.localeCompare(b.name);
  });
}
async function scanLibrarySamples() {
  await mkdir(getUserSamplesRoot(), { recursive: true });
  const bundled = await samplesFromRoot(getBundledSamplesRoot(), "bundled");
  const user = await samplesFromRoot(getUserSamplesRoot(), "user");
  const extras = await loadExtraRoots();
  const extraSamples = [];
  for (let i = 0; i < extras.length; i++) {
    extraSamples.push(...await samplesFromRoot(extras[i], `extra${i}`));
  }
  return sortSamples([...bundled, ...user, ...extraSamples]);
}
async function pickAndRegisterSampleFolder(browserWindow) {
  const result = await dialog.showOpenDialog(browserWindow, {
    title: "Add Sample Folder",
    properties: ["openDirectory", "createDirectory"]
  });
  if (result.canceled || !result.filePaths[0]) {
    return { folderPath: null, samples: await scanLibrarySamples() };
  }
  const folderPath = result.filePaths[0];
  const markerPath = getExtraRootsMarkerPath();
  let roots = [];
  try {
    if (existsSync(markerPath)) {
      roots = JSON.parse(await readFile(markerPath, "utf8"));
    }
  } catch {
    roots = [];
  }
  if (!roots.includes(folderPath)) {
    roots.push(folderPath);
    await writeFile(markerPath, JSON.stringify(roots, null, 2), "utf8");
  }
  return { folderPath, samples: await scanLibrarySamples() };
}
const MIDI_CORE_PACK_ID = "midi-core";
const MIDI_LIBRARY_CATEGORIES = [
  "Drums",
  "Bass",
  "Chords",
  "Melodies",
  "Arpeggios",
  "Piano",
  "Guitar",
  "Synth",
  "Strings",
  "Brass",
  "Woodwinds",
  "World",
  "Other"
];
function isPlainObject$1(value) {
  return typeof value === "object" && value !== null && !Array.isArray(value);
}
function isCategory(value) {
  return typeof value === "string" && MIDI_LIBRARY_CATEGORIES.includes(value);
}
function assertString$1(value, label) {
  if (typeof value !== "string" || value.trim().length === 0) {
    throw new Error(`Invalid MIDI content field: ${label}`);
  }
  return value;
}
function assertNumber$1(value, label) {
  if (typeof value !== "number" || !Number.isFinite(value)) {
    throw new Error(`Invalid MIDI content field: ${label}`);
  }
  return value;
}
function parseMidiContentClipMeta(value, index) {
  if (!isPlainObject$1(value)) {
    throw new Error(`Clip ${index} is not an object.`);
  }
  const category = value.category;
  if (!isCategory(category)) {
    throw new Error(`Clip ${index} has an invalid category.`);
  }
  const tags = Array.isArray(value.tags) ? value.tags.filter((tag) => typeof tag === "string") : [];
  const path2 = assertString$1(value.path, `clips[${index}].path`);
  if (path2.includes("..") || path2.startsWith("/") || path2.includes("\\")) {
    throw new Error(`Clip ${index} has an unsafe path.`);
  }
  const instrumentId = typeof value.instrumentId === "string" && value.instrumentId.length > 0 ? value.instrumentId : void 0;
  const key = typeof value.key === "string" && value.key.length > 0 ? value.key : void 0;
  return {
    id: assertString$1(value.id, `clips[${index}].id`),
    name: assertString$1(value.name, `clips[${index}].name`),
    category,
    tags,
    bpm: assertNumber$1(value.bpm, `clips[${index}].bpm`),
    timeSignature: assertString$1(value.timeSignature, `clips[${index}].timeSignature`),
    bars: Math.max(1, Math.round(assertNumber$1(value.bars, `clips[${index}].bars`))),
    path: path2,
    provenance: value.provenance === "melodex-authored" ? "melodex-authored" : "melodex-generated",
    ...instrumentId ? { instrumentId } : {},
    ...key ? { key } : {},
    ...typeof value.subCategory === "string" ? { subCategory: value.subCategory } : {},
    ...typeof value.genre === "string" ? { genre: value.genre } : {},
    ...typeof value.mood === "string" ? { mood: value.mood } : {},
    ...typeof value.energy === "number" ? { energy: value.energy } : {},
    ...typeof value.humanized === "boolean" ? { humanized: value.humanized } : {},
    ...typeof value.sourceFamily === "string" ? { sourceFamily: value.sourceFamily } : {},
    ...typeof value.musicalRole === "string" ? { musicalRole: value.musicalRole } : {}
  };
}
function parseMidiContentManifest(value) {
  if (!isPlainObject$1(value)) {
    throw new Error("MIDI content manifest is not an object.");
  }
  if (value.schemaVersion !== 1) {
    throw new Error(`Unsupported MIDI content schemaVersion: ${String(value.schemaVersion)}`);
  }
  if (value.packId !== MIDI_CORE_PACK_ID) {
    throw new Error(`Unexpected packId: ${String(value.packId)}`);
  }
  const clipsRaw = value.clips;
  if (!Array.isArray(clipsRaw)) {
    throw new Error("MIDI content manifest clips must be an array.");
  }
  const clips = clipsRaw.map((clip, index) => parseMidiContentClipMeta(clip, index));
  const ids = /* @__PURE__ */ new Set();
  for (const clip of clips) {
    if (ids.has(clip.id)) {
      throw new Error(`Duplicate MIDI content clip id: ${clip.id}`);
    }
    ids.add(clip.id);
  }
  const clipCount = Math.round(assertNumber$1(value.clipCount, "clipCount"));
  if (clipCount !== clips.length) {
    throw new Error(`clipCount ${clipCount} does not match clips.length ${clips.length}`);
  }
  return {
    schemaVersion: 1,
    packId: MIDI_CORE_PACK_ID,
    packVersion: Math.round(assertNumber$1(value.packVersion, "packVersion")),
    clipCount,
    ...typeof value.downloadUrl === "string" ? { downloadUrl: value.downloadUrl } : {},
    sha256: assertString$1(value.sha256, "sha256").toLowerCase(),
    byteSize: Math.max(0, Math.round(assertNumber$1(value.byteSize, "byteSize"))),
    createdAt: assertString$1(value.createdAt, "createdAt"),
    changelog: typeof value.changelog === "string" ? value.changelog : "",
    clips
  };
}
function searchMidiContentClips(clips, query, category) {
  const filtered = category && category !== "ALL" ? clips.filter((clip) => clip.category.toLowerCase() === category.toLowerCase()) : [...clips];
  const needle = query.trim().toLowerCase();
  if (!needle) {
    return filtered;
  }
  return filtered.filter((clip) => {
    const haystack = [
      clip.name,
      clip.category,
      clip.id,
      clip.key,
      clip.genre,
      clip.mood,
      clip.subCategory,
      clip.sourceFamily,
      clip.musicalRole,
      ...clip.tags ?? []
    ].filter(Boolean).join(" ").toLowerCase();
    return haystack.includes(needle);
  });
}
function getAugmentedNamespace(n) {
  if (Object.prototype.hasOwnProperty.call(n, "__esModule")) return n;
  var f = n.default;
  if (typeof f == "function") {
    var a = function a2() {
      var isInstance = false;
      try {
        isInstance = this instanceof a2;
      } catch {
      }
      if (isInstance) {
        return Reflect.construct(f, arguments, this.constructor);
      }
      return f.apply(this, arguments);
    };
    a.prototype = f.prototype;
  } else a = {};
  Object.defineProperty(a, "__esModule", { value: true });
  Object.keys(n).forEach(function(k) {
    var d = Object.getOwnPropertyDescriptor(n, k);
    Object.defineProperty(a, k, d.get ? d : {
      enumerable: true,
      get: function() {
        return n[k];
      }
    });
  });
  return a;
}
var Midi = {};
var midiFile = {};
var midiParser;
var hasRequiredMidiParser;
function requireMidiParser() {
  if (hasRequiredMidiParser) return midiParser;
  hasRequiredMidiParser = 1;
  function parseMidi(data) {
    var p = new Parser(data);
    var headerChunk = p.readChunk();
    if (headerChunk.id != "MThd")
      throw "Bad MIDI file.  Expected 'MHdr', got: '" + headerChunk.id + "'";
    var header = parseHeader(headerChunk.data);
    var tracks = [];
    for (var i = 0; !p.eof() && i < header.numTracks; i++) {
      var trackChunk = p.readChunk();
      if (trackChunk.id != "MTrk")
        throw "Bad MIDI file.  Expected 'MTrk', got: '" + trackChunk.id + "'";
      var track = parseTrack(trackChunk.data);
      tracks.push(track);
    }
    return {
      header,
      tracks
    };
  }
  function parseHeader(data) {
    var p = new Parser(data);
    var format = p.readUInt16();
    var numTracks = p.readUInt16();
    var result = {
      format,
      numTracks
    };
    var timeDivision = p.readUInt16();
    if (timeDivision & 32768) {
      result.framesPerSecond = 256 - (timeDivision >> 8);
      result.ticksPerFrame = timeDivision & 255;
    } else {
      result.ticksPerBeat = timeDivision;
    }
    return result;
  }
  function parseTrack(data) {
    var p = new Parser(data);
    var events = [];
    while (!p.eof()) {
      var event = readEvent();
      events.push(event);
    }
    return events;
    var lastEventTypeByte = null;
    function readEvent() {
      var event2 = {};
      event2.deltaTime = p.readVarInt();
      var eventTypeByte = p.readUInt8();
      if ((eventTypeByte & 240) === 240) {
        if (eventTypeByte === 255) {
          event2.meta = true;
          var metatypeByte = p.readUInt8();
          var length = p.readVarInt();
          switch (metatypeByte) {
            case 0:
              event2.type = "sequenceNumber";
              if (length !== 2) throw "Expected length for sequenceNumber event is 2, got " + length;
              event2.number = p.readUInt16();
              return event2;
            case 1:
              event2.type = "text";
              event2.text = p.readString(length);
              return event2;
            case 2:
              event2.type = "copyrightNotice";
              event2.text = p.readString(length);
              return event2;
            case 3:
              event2.type = "trackName";
              event2.text = p.readString(length);
              return event2;
            case 4:
              event2.type = "instrumentName";
              event2.text = p.readString(length);
              return event2;
            case 5:
              event2.type = "lyrics";
              event2.text = p.readString(length);
              return event2;
            case 6:
              event2.type = "marker";
              event2.text = p.readString(length);
              return event2;
            case 7:
              event2.type = "cuePoint";
              event2.text = p.readString(length);
              return event2;
            case 32:
              event2.type = "channelPrefix";
              if (length != 1) throw "Expected length for channelPrefix event is 1, got " + length;
              event2.channel = p.readUInt8();
              return event2;
            case 33:
              event2.type = "portPrefix";
              if (length != 1) throw "Expected length for portPrefix event is 1, got " + length;
              event2.port = p.readUInt8();
              return event2;
            case 47:
              event2.type = "endOfTrack";
              if (length != 0) throw "Expected length for endOfTrack event is 0, got " + length;
              return event2;
            case 81:
              event2.type = "setTempo";
              if (length != 3) throw "Expected length for setTempo event is 3, got " + length;
              event2.microsecondsPerBeat = p.readUInt24();
              return event2;
            case 84:
              event2.type = "smpteOffset";
              if (length != 5) throw "Expected length for smpteOffset event is 5, got " + length;
              var hourByte = p.readUInt8();
              var FRAME_RATES = { 0: 24, 32: 25, 64: 29, 96: 30 };
              event2.frameRate = FRAME_RATES[hourByte & 96];
              event2.hour = hourByte & 31;
              event2.min = p.readUInt8();
              event2.sec = p.readUInt8();
              event2.frame = p.readUInt8();
              event2.subFrame = p.readUInt8();
              return event2;
            case 88:
              event2.type = "timeSignature";
              if (length != 2 && length != 4) throw "Expected length for timeSignature event is 4 or 2, got " + length;
              event2.numerator = p.readUInt8();
              event2.denominator = 1 << p.readUInt8();
              if (length === 4) {
                event2.metronome = p.readUInt8();
                event2.thirtyseconds = p.readUInt8();
              } else {
                event2.metronome = 36;
                event2.thirtyseconds = 8;
              }
              return event2;
            case 89:
              event2.type = "keySignature";
              if (length != 2) throw "Expected length for keySignature event is 2, got " + length;
              event2.key = p.readInt8();
              event2.scale = p.readUInt8();
              return event2;
            case 127:
              event2.type = "sequencerSpecific";
              event2.data = p.readBytes(length);
              return event2;
            default:
              event2.type = "unknownMeta";
              event2.data = p.readBytes(length);
              event2.metatypeByte = metatypeByte;
              return event2;
          }
        } else if (eventTypeByte == 240) {
          event2.type = "sysEx";
          var length = p.readVarInt();
          event2.data = p.readBytes(length);
          return event2;
        } else if (eventTypeByte == 247) {
          event2.type = "endSysEx";
          var length = p.readVarInt();
          event2.data = p.readBytes(length);
          return event2;
        } else {
          throw "Unrecognised MIDI event type byte: " + eventTypeByte;
        }
      } else {
        var param1;
        if ((eventTypeByte & 128) === 0) {
          if (lastEventTypeByte === null)
            throw "Running status byte encountered before status byte";
          param1 = eventTypeByte;
          eventTypeByte = lastEventTypeByte;
          event2.running = true;
        } else {
          param1 = p.readUInt8();
          lastEventTypeByte = eventTypeByte;
        }
        var eventType = eventTypeByte >> 4;
        event2.channel = eventTypeByte & 15;
        switch (eventType) {
          case 8:
            event2.type = "noteOff";
            event2.noteNumber = param1;
            event2.velocity = p.readUInt8();
            return event2;
          case 9:
            var velocity = p.readUInt8();
            event2.type = velocity === 0 ? "noteOff" : "noteOn";
            event2.noteNumber = param1;
            event2.velocity = velocity;
            if (velocity === 0) event2.byte9 = true;
            return event2;
          case 10:
            event2.type = "noteAftertouch";
            event2.noteNumber = param1;
            event2.amount = p.readUInt8();
            return event2;
          case 11:
            event2.type = "controller";
            event2.controllerType = param1;
            event2.value = p.readUInt8();
            return event2;
          case 12:
            event2.type = "programChange";
            event2.programNumber = param1;
            return event2;
          case 13:
            event2.type = "channelAftertouch";
            event2.amount = param1;
            return event2;
          case 14:
            event2.type = "pitchBend";
            event2.value = param1 + (p.readUInt8() << 7) - 8192;
            return event2;
          default:
            throw "Unrecognised MIDI event type: " + eventType;
        }
      }
    }
  }
  function Parser(data) {
    this.buffer = data;
    this.bufferLen = this.buffer.length;
    this.pos = 0;
  }
  Parser.prototype.eof = function() {
    return this.pos >= this.bufferLen;
  };
  Parser.prototype.readUInt8 = function() {
    var result = this.buffer[this.pos];
    this.pos += 1;
    return result;
  };
  Parser.prototype.readInt8 = function() {
    var u = this.readUInt8();
    if (u & 128)
      return u - 256;
    else
      return u;
  };
  Parser.prototype.readUInt16 = function() {
    var b0 = this.readUInt8(), b1 = this.readUInt8();
    return (b0 << 8) + b1;
  };
  Parser.prototype.readInt16 = function() {
    var u = this.readUInt16();
    if (u & 32768)
      return u - 65536;
    else
      return u;
  };
  Parser.prototype.readUInt24 = function() {
    var b0 = this.readUInt8(), b1 = this.readUInt8(), b2 = this.readUInt8();
    return (b0 << 16) + (b1 << 8) + b2;
  };
  Parser.prototype.readInt24 = function() {
    var u = this.readUInt24();
    if (u & 8388608)
      return u - 16777216;
    else
      return u;
  };
  Parser.prototype.readUInt32 = function() {
    var b0 = this.readUInt8(), b1 = this.readUInt8(), b2 = this.readUInt8(), b3 = this.readUInt8();
    return (b0 << 24) + (b1 << 16) + (b2 << 8) + b3;
  };
  Parser.prototype.readBytes = function(len) {
    var bytes = this.buffer.slice(this.pos, this.pos + len);
    this.pos += len;
    return bytes;
  };
  Parser.prototype.readString = function(len) {
    var bytes = this.readBytes(len);
    return String.fromCharCode.apply(null, bytes);
  };
  Parser.prototype.readVarInt = function() {
    var result = 0;
    while (!this.eof()) {
      var b = this.readUInt8();
      if (b & 128) {
        result += b & 127;
        result <<= 7;
      } else {
        return result + b;
      }
    }
    return result;
  };
  Parser.prototype.readChunk = function() {
    var id = this.readString(4);
    var length = this.readUInt32();
    var data = this.readBytes(length);
    return {
      id,
      length,
      data
    };
  };
  midiParser = parseMidi;
  return midiParser;
}
var midiWriter;
var hasRequiredMidiWriter;
function requireMidiWriter() {
  if (hasRequiredMidiWriter) return midiWriter;
  hasRequiredMidiWriter = 1;
  function writeMidi(data, opts) {
    if (typeof data !== "object")
      throw "Invalid MIDI data";
    opts = opts || {};
    var header = data.header || {};
    var tracks = data.tracks || [];
    var i, len = tracks.length;
    var w = new Writer();
    writeHeader(w, header, len);
    for (i = 0; i < len; i++) {
      writeTrack(w, tracks[i], opts);
    }
    return w.buffer;
  }
  function writeHeader(w, header, numTracks) {
    var format = header.format == null ? 1 : header.format;
    var timeDivision = 128;
    if (header.timeDivision) {
      timeDivision = header.timeDivision;
    } else if (header.ticksPerFrame && header.framesPerSecond) {
      timeDivision = -(header.framesPerSecond & 255) << 8 | header.ticksPerFrame & 255;
    } else if (header.ticksPerBeat) {
      timeDivision = header.ticksPerBeat & 32767;
    }
    var h = new Writer();
    h.writeUInt16(format);
    h.writeUInt16(numTracks);
    h.writeUInt16(timeDivision);
    w.writeChunk("MThd", h.buffer);
  }
  function writeTrack(w, track, opts) {
    var t = new Writer();
    var i, len = track.length;
    var eventTypeByte = null;
    for (i = 0; i < len; i++) {
      if (opts.running === false || !opts.running && !track[i].running) eventTypeByte = null;
      eventTypeByte = writeEvent(t, track[i], eventTypeByte, opts.useByte9ForNoteOff);
    }
    w.writeChunk("MTrk", t.buffer);
  }
  function writeEvent(w, event, lastEventTypeByte, useByte9ForNoteOff) {
    var type = event.type;
    var deltaTime = event.deltaTime;
    var text = event.text || "";
    var data = event.data || [];
    var eventTypeByte = null;
    w.writeVarInt(deltaTime);
    switch (type) {
      // meta events
      case "sequenceNumber":
        w.writeUInt8(255);
        w.writeUInt8(0);
        w.writeVarInt(2);
        w.writeUInt16(event.number);
        break;
      case "text":
        w.writeUInt8(255);
        w.writeUInt8(1);
        w.writeVarInt(text.length);
        w.writeString(text);
        break;
      case "copyrightNotice":
        w.writeUInt8(255);
        w.writeUInt8(2);
        w.writeVarInt(text.length);
        w.writeString(text);
        break;
      case "trackName":
        w.writeUInt8(255);
        w.writeUInt8(3);
        w.writeVarInt(text.length);
        w.writeString(text);
        break;
      case "instrumentName":
        w.writeUInt8(255);
        w.writeUInt8(4);
        w.writeVarInt(text.length);
        w.writeString(text);
        break;
      case "lyrics":
        w.writeUInt8(255);
        w.writeUInt8(5);
        w.writeVarInt(text.length);
        w.writeString(text);
        break;
      case "marker":
        w.writeUInt8(255);
        w.writeUInt8(6);
        w.writeVarInt(text.length);
        w.writeString(text);
        break;
      case "cuePoint":
        w.writeUInt8(255);
        w.writeUInt8(7);
        w.writeVarInt(text.length);
        w.writeString(text);
        break;
      case "channelPrefix":
        w.writeUInt8(255);
        w.writeUInt8(32);
        w.writeVarInt(1);
        w.writeUInt8(event.channel);
        break;
      case "portPrefix":
        w.writeUInt8(255);
        w.writeUInt8(33);
        w.writeVarInt(1);
        w.writeUInt8(event.port);
        break;
      case "endOfTrack":
        w.writeUInt8(255);
        w.writeUInt8(47);
        w.writeVarInt(0);
        break;
      case "setTempo":
        w.writeUInt8(255);
        w.writeUInt8(81);
        w.writeVarInt(3);
        w.writeUInt24(event.microsecondsPerBeat);
        break;
      case "smpteOffset":
        w.writeUInt8(255);
        w.writeUInt8(84);
        w.writeVarInt(5);
        var FRAME_RATES = { 24: 0, 25: 32, 29: 64, 30: 96 };
        var hourByte = event.hour & 31 | FRAME_RATES[event.frameRate];
        w.writeUInt8(hourByte);
        w.writeUInt8(event.min);
        w.writeUInt8(event.sec);
        w.writeUInt8(event.frame);
        w.writeUInt8(event.subFrame);
        break;
      case "timeSignature":
        w.writeUInt8(255);
        w.writeUInt8(88);
        w.writeVarInt(4);
        w.writeUInt8(event.numerator);
        var denominator = Math.floor(Math.log(event.denominator) / Math.LN2) & 255;
        w.writeUInt8(denominator);
        w.writeUInt8(event.metronome);
        w.writeUInt8(event.thirtyseconds || 8);
        break;
      case "keySignature":
        w.writeUInt8(255);
        w.writeUInt8(89);
        w.writeVarInt(2);
        w.writeInt8(event.key);
        w.writeUInt8(event.scale);
        break;
      case "sequencerSpecific":
        w.writeUInt8(255);
        w.writeUInt8(127);
        w.writeVarInt(data.length);
        w.writeBytes(data);
        break;
      case "unknownMeta":
        if (event.metatypeByte != null) {
          w.writeUInt8(255);
          w.writeUInt8(event.metatypeByte);
          w.writeVarInt(data.length);
          w.writeBytes(data);
        }
        break;
      // system-exclusive
      case "sysEx":
        w.writeUInt8(240);
        w.writeVarInt(data.length);
        w.writeBytes(data);
        break;
      case "endSysEx":
        w.writeUInt8(247);
        w.writeVarInt(data.length);
        w.writeBytes(data);
        break;
      // channel events
      case "noteOff":
        var noteByte = useByte9ForNoteOff !== false && event.byte9 || useByte9ForNoteOff && event.velocity == 0 ? 144 : 128;
        eventTypeByte = noteByte | event.channel;
        if (eventTypeByte !== lastEventTypeByte) w.writeUInt8(eventTypeByte);
        w.writeUInt8(event.noteNumber);
        w.writeUInt8(event.velocity);
        break;
      case "noteOn":
        eventTypeByte = 144 | event.channel;
        if (eventTypeByte !== lastEventTypeByte) w.writeUInt8(eventTypeByte);
        w.writeUInt8(event.noteNumber);
        w.writeUInt8(event.velocity);
        break;
      case "noteAftertouch":
        eventTypeByte = 160 | event.channel;
        if (eventTypeByte !== lastEventTypeByte) w.writeUInt8(eventTypeByte);
        w.writeUInt8(event.noteNumber);
        w.writeUInt8(event.amount);
        break;
      case "controller":
        eventTypeByte = 176 | event.channel;
        if (eventTypeByte !== lastEventTypeByte) w.writeUInt8(eventTypeByte);
        w.writeUInt8(event.controllerType);
        w.writeUInt8(event.value);
        break;
      case "programChange":
        eventTypeByte = 192 | event.channel;
        if (eventTypeByte !== lastEventTypeByte) w.writeUInt8(eventTypeByte);
        w.writeUInt8(event.programNumber);
        break;
      case "channelAftertouch":
        eventTypeByte = 208 | event.channel;
        if (eventTypeByte !== lastEventTypeByte) w.writeUInt8(eventTypeByte);
        w.writeUInt8(event.amount);
        break;
      case "pitchBend":
        eventTypeByte = 224 | event.channel;
        if (eventTypeByte !== lastEventTypeByte) w.writeUInt8(eventTypeByte);
        var value14 = 8192 + event.value;
        var lsb14 = value14 & 127;
        var msb14 = value14 >> 7 & 127;
        w.writeUInt8(lsb14);
        w.writeUInt8(msb14);
        break;
      default:
        throw "Unrecognized event type: " + type;
    }
    return eventTypeByte;
  }
  function Writer() {
    this.buffer = [];
  }
  Writer.prototype.writeUInt8 = function(v) {
    this.buffer.push(v & 255);
  };
  Writer.prototype.writeInt8 = Writer.prototype.writeUInt8;
  Writer.prototype.writeUInt16 = function(v) {
    var b0 = v >> 8 & 255, b1 = v & 255;
    this.writeUInt8(b0);
    this.writeUInt8(b1);
  };
  Writer.prototype.writeInt16 = Writer.prototype.writeUInt16;
  Writer.prototype.writeUInt24 = function(v) {
    var b0 = v >> 16 & 255, b1 = v >> 8 & 255, b2 = v & 255;
    this.writeUInt8(b0);
    this.writeUInt8(b1);
    this.writeUInt8(b2);
  };
  Writer.prototype.writeInt24 = Writer.prototype.writeUInt24;
  Writer.prototype.writeUInt32 = function(v) {
    var b0 = v >> 24 & 255, b1 = v >> 16 & 255, b2 = v >> 8 & 255, b3 = v & 255;
    this.writeUInt8(b0);
    this.writeUInt8(b1);
    this.writeUInt8(b2);
    this.writeUInt8(b3);
  };
  Writer.prototype.writeInt32 = Writer.prototype.writeUInt32;
  Writer.prototype.writeBytes = function(arr) {
    this.buffer = this.buffer.concat(Array.prototype.slice.call(arr, 0));
  };
  Writer.prototype.writeString = function(str) {
    var i, len = str.length, arr = [];
    for (i = 0; i < len; i++) {
      arr.push(str.codePointAt(i));
    }
    this.writeBytes(arr);
  };
  Writer.prototype.writeVarInt = function(v) {
    if (v < 0) throw "Cannot write negative variable-length integer";
    if (v <= 127) {
      this.writeUInt8(v);
    } else {
      var i = v;
      var bytes = [];
      bytes.push(i & 127);
      i >>= 7;
      while (i) {
        var b = i & 127 | 128;
        bytes.push(b);
        i >>= 7;
      }
      this.writeBytes(bytes.reverse());
    }
  };
  Writer.prototype.writeChunk = function(id, data) {
    this.writeString(id);
    this.writeUInt32(data.length);
    this.writeBytes(data);
  };
  midiWriter = writeMidi;
  return midiWriter;
}
var hasRequiredMidiFile;
function requireMidiFile() {
  if (hasRequiredMidiFile) return midiFile;
  hasRequiredMidiFile = 1;
  midiFile.parseMidi = requireMidiParser();
  midiFile.writeMidi = requireMidiWriter();
  return midiFile;
}
var Header = {};
var BinarySearch = {};
var hasRequiredBinarySearch;
function requireBinarySearch() {
  if (hasRequiredBinarySearch) return BinarySearch;
  hasRequiredBinarySearch = 1;
  Object.defineProperty(BinarySearch, "__esModule", { value: true });
  BinarySearch.insert = BinarySearch.search = void 0;
  function search(array, value, prop) {
    if (prop === void 0) {
      prop = "ticks";
    }
    var beginning = 0;
    var len = array.length;
    var end = len;
    if (len > 0 && array[len - 1][prop] <= value) {
      return len - 1;
    }
    while (beginning < end) {
      var midPoint = Math.floor(beginning + (end - beginning) / 2);
      var event_1 = array[midPoint];
      var nextEvent = array[midPoint + 1];
      if (event_1[prop] === value) {
        for (var i = midPoint; i < array.length; i++) {
          var testEvent = array[i];
          if (testEvent[prop] === value) {
            midPoint = i;
          }
        }
        return midPoint;
      } else if (event_1[prop] < value && nextEvent[prop] > value) {
        return midPoint;
      } else if (event_1[prop] > value) {
        end = midPoint;
      } else if (event_1[prop] < value) {
        beginning = midPoint + 1;
      }
    }
    return -1;
  }
  BinarySearch.search = search;
  function insert(array, event, prop) {
    if (prop === void 0) {
      prop = "ticks";
    }
    if (array.length) {
      var index = search(array, event[prop], prop);
      array.splice(index + 1, 0, event);
    } else {
      array.push(event);
    }
  }
  BinarySearch.insert = insert;
  return BinarySearch;
}
var hasRequiredHeader;
function requireHeader() {
  if (hasRequiredHeader) return Header;
  hasRequiredHeader = 1;
  (function(exports$1) {
    Object.defineProperty(exports$1, "__esModule", { value: true });
    exports$1.Header = exports$1.keySignatureKeys = void 0;
    var BinarySearch_1 = requireBinarySearch();
    var privatePPQMap = /* @__PURE__ */ new WeakMap();
    exports$1.keySignatureKeys = [
      "Cb",
      "Gb",
      "Db",
      "Ab",
      "Eb",
      "Bb",
      "F",
      "C",
      "G",
      "D",
      "A",
      "E",
      "B",
      "F#",
      "C#"
    ];
    var Header2 = (
      /** @class */
      (function() {
        function Header3(midiData) {
          var _this = this;
          this.tempos = [];
          this.timeSignatures = [];
          this.keySignatures = [];
          this.meta = [];
          this.name = "";
          privatePPQMap.set(this, 480);
          if (midiData) {
            privatePPQMap.set(this, midiData.header.ticksPerBeat);
            midiData.tracks.forEach(function(track) {
              track.forEach(function(event) {
                if (event.meta) {
                  if (event.type === "timeSignature") {
                    _this.timeSignatures.push({
                      ticks: event.absoluteTime,
                      timeSignature: [
                        event.numerator,
                        event.denominator
                      ]
                    });
                  } else if (event.type === "setTempo") {
                    _this.tempos.push({
                      bpm: 6e7 / event.microsecondsPerBeat,
                      ticks: event.absoluteTime
                    });
                  } else if (event.type === "keySignature") {
                    _this.keySignatures.push({
                      key: exports$1.keySignatureKeys[event.key + 7],
                      scale: event.scale === 0 ? "major" : "minor",
                      ticks: event.absoluteTime
                    });
                  }
                }
              });
            });
            var firstTrackCurrentTicks_1 = 0;
            midiData.tracks[0].forEach(function(event) {
              firstTrackCurrentTicks_1 += event.deltaTime;
              if (event.meta) {
                if (event.type === "trackName") {
                  _this.name = event.text;
                } else if (event.type === "text" || event.type === "cuePoint" || event.type === "marker" || event.type === "lyrics") {
                  _this.meta.push({
                    text: event.text,
                    ticks: firstTrackCurrentTicks_1,
                    type: event.type
                  });
                }
              }
            });
            this.update();
          }
        }
        Header3.prototype.update = function() {
          var _this = this;
          var currentTime = 0;
          var lastEventBeats = 0;
          this.tempos.sort(function(a, b) {
            return a.ticks - b.ticks;
          });
          this.tempos.forEach(function(event, index) {
            var lastBPM = index > 0 ? _this.tempos[index - 1].bpm : _this.tempos[0].bpm;
            var beats = event.ticks / _this.ppq - lastEventBeats;
            var elapsedSeconds = 60 / lastBPM * beats;
            event.time = elapsedSeconds + currentTime;
            currentTime = event.time;
            lastEventBeats += beats;
          });
          this.timeSignatures.sort(function(a, b) {
            return a.ticks - b.ticks;
          });
          this.timeSignatures.forEach(function(event, index) {
            var lastEvent = index > 0 ? _this.timeSignatures[index - 1] : _this.timeSignatures[0];
            var elapsedBeats = (event.ticks - lastEvent.ticks) / _this.ppq;
            var elapsedMeasures = elapsedBeats / lastEvent.timeSignature[0] / (lastEvent.timeSignature[1] / 4);
            lastEvent.measures = lastEvent.measures || 0;
            event.measures = elapsedMeasures + lastEvent.measures;
          });
        };
        Header3.prototype.ticksToSeconds = function(ticks) {
          var index = (0, BinarySearch_1.search)(this.tempos, ticks);
          if (index !== -1) {
            var tempo = this.tempos[index];
            var tempoTime = tempo.time;
            var elapsedBeats = (ticks - tempo.ticks) / this.ppq;
            return tempoTime + 60 / tempo.bpm * elapsedBeats;
          } else {
            var beats = ticks / this.ppq;
            return 60 / 120 * beats;
          }
        };
        Header3.prototype.ticksToMeasures = function(ticks) {
          var index = (0, BinarySearch_1.search)(this.timeSignatures, ticks);
          if (index !== -1) {
            var timeSigEvent = this.timeSignatures[index];
            var elapsedBeats = (ticks - timeSigEvent.ticks) / this.ppq;
            return timeSigEvent.measures + elapsedBeats / (timeSigEvent.timeSignature[0] / timeSigEvent.timeSignature[1]) / 4;
          } else {
            return ticks / this.ppq / 4;
          }
        };
        Object.defineProperty(Header3.prototype, "ppq", {
          /**
           * The number of ticks per quarter note.
           */
          get: function() {
            return privatePPQMap.get(this);
          },
          enumerable: false,
          configurable: true
        });
        Header3.prototype.secondsToTicks = function(seconds) {
          var index = (0, BinarySearch_1.search)(this.tempos, seconds, "time");
          if (index !== -1) {
            var tempo = this.tempos[index];
            var tempoTime = tempo.time;
            var elapsedTime = seconds - tempoTime;
            var elapsedBeats = elapsedTime / (60 / tempo.bpm);
            return Math.round(tempo.ticks + elapsedBeats * this.ppq);
          } else {
            var beats = seconds / (60 / 120);
            return Math.round(beats * this.ppq);
          }
        };
        Header3.prototype.toJSON = function() {
          return {
            keySignatures: this.keySignatures,
            meta: this.meta,
            name: this.name,
            ppq: this.ppq,
            tempos: this.tempos.map(function(t) {
              return {
                bpm: t.bpm,
                ticks: t.ticks
              };
            }),
            timeSignatures: this.timeSignatures
          };
        };
        Header3.prototype.fromJSON = function(json) {
          this.name = json.name;
          this.tempos = json.tempos.map(function(t) {
            return Object.assign({}, t);
          });
          this.timeSignatures = json.timeSignatures.map(function(t) {
            return Object.assign({}, t);
          });
          this.keySignatures = json.keySignatures.map(function(t) {
            return Object.assign({}, t);
          });
          this.meta = json.meta.map(function(t) {
            return Object.assign({}, t);
          });
          privatePPQMap.set(this, json.ppq);
          this.update();
        };
        Header3.prototype.setTempo = function(bpm) {
          this.tempos = [
            {
              bpm,
              ticks: 0
            }
          ];
          this.update();
        };
        return Header3;
      })()
    );
    exports$1.Header = Header2;
  })(Header);
  return Header;
}
var Track = {};
var ControlChange = {};
var hasRequiredControlChange;
function requireControlChange() {
  if (hasRequiredControlChange) return ControlChange;
  hasRequiredControlChange = 1;
  (function(exports$1) {
    Object.defineProperty(exports$1, "__esModule", { value: true });
    exports$1.ControlChange = exports$1.controlChangeIds = exports$1.controlChangeNames = void 0;
    exports$1.controlChangeNames = {
      1: "modulationWheel",
      2: "breath",
      4: "footController",
      5: "portamentoTime",
      7: "volume",
      8: "balance",
      10: "pan",
      64: "sustain",
      65: "portamentoTime",
      66: "sostenuto",
      67: "softPedal",
      68: "legatoFootswitch",
      84: "portamentoControl"
    };
    exports$1.controlChangeIds = Object.keys(exports$1.controlChangeNames).reduce(function(obj, key) {
      obj[exports$1.controlChangeNames[key]] = key;
      return obj;
    }, {});
    var privateHeaderMap = /* @__PURE__ */ new WeakMap();
    var privateCCNumberMap = /* @__PURE__ */ new WeakMap();
    var ControlChange2 = (
      /** @class */
      (function() {
        function ControlChange3(event, header) {
          privateHeaderMap.set(this, header);
          privateCCNumberMap.set(this, event.controllerType);
          this.ticks = event.absoluteTime;
          this.value = event.value;
        }
        Object.defineProperty(ControlChange3.prototype, "number", {
          /**
           * The controller number
           */
          get: function() {
            return privateCCNumberMap.get(this);
          },
          enumerable: false,
          configurable: true
        });
        Object.defineProperty(ControlChange3.prototype, "name", {
          /**
           * return the common name of the control number if it exists
           */
          get: function() {
            if (exports$1.controlChangeNames[this.number]) {
              return exports$1.controlChangeNames[this.number];
            } else {
              return null;
            }
          },
          enumerable: false,
          configurable: true
        });
        Object.defineProperty(ControlChange3.prototype, "time", {
          /**
           * The time of the event in seconds
           */
          get: function() {
            var header = privateHeaderMap.get(this);
            return header.ticksToSeconds(this.ticks);
          },
          set: function(t) {
            var header = privateHeaderMap.get(this);
            this.ticks = header.secondsToTicks(t);
          },
          enumerable: false,
          configurable: true
        });
        ControlChange3.prototype.toJSON = function() {
          return {
            number: this.number,
            ticks: this.ticks,
            time: this.time,
            value: this.value
          };
        };
        return ControlChange3;
      })()
    );
    exports$1.ControlChange = ControlChange2;
  })(ControlChange);
  return ControlChange;
}
var ControlChanges = {};
var hasRequiredControlChanges;
function requireControlChanges() {
  if (hasRequiredControlChanges) return ControlChanges;
  hasRequiredControlChanges = 1;
  Object.defineProperty(ControlChanges, "__esModule", { value: true });
  ControlChanges.createControlChanges = void 0;
  var ControlChange_1 = requireControlChange();
  function createControlChanges() {
    return new Proxy({}, {
      // tslint:disable-next-line: typedef
      get: function(target, handler) {
        if (target[handler]) {
          return target[handler];
        } else if (ControlChange_1.controlChangeIds.hasOwnProperty(handler)) {
          return target[ControlChange_1.controlChangeIds[handler]];
        }
      },
      // tslint:disable-next-line: typedef
      set: function(target, handler, value) {
        if (ControlChange_1.controlChangeIds.hasOwnProperty(handler)) {
          target[ControlChange_1.controlChangeIds[handler]] = value;
        } else {
          target[handler] = value;
        }
        return true;
      }
    });
  }
  ControlChanges.createControlChanges = createControlChanges;
  return ControlChanges;
}
var PitchBend = {};
var hasRequiredPitchBend;
function requirePitchBend() {
  if (hasRequiredPitchBend) return PitchBend;
  hasRequiredPitchBend = 1;
  Object.defineProperty(PitchBend, "__esModule", { value: true });
  PitchBend.PitchBend = void 0;
  var privateHeaderMap = /* @__PURE__ */ new WeakMap();
  var PitchBend$1 = (
    /** @class */
    (function() {
      function PitchBend2(event, header) {
        privateHeaderMap.set(this, header);
        this.ticks = event.absoluteTime;
        this.value = event.value;
      }
      Object.defineProperty(PitchBend2.prototype, "time", {
        /**
         * The time of the event in seconds
         */
        get: function() {
          var header = privateHeaderMap.get(this);
          return header.ticksToSeconds(this.ticks);
        },
        set: function(t) {
          var header = privateHeaderMap.get(this);
          this.ticks = header.secondsToTicks(t);
        },
        enumerable: false,
        configurable: true
      });
      PitchBend2.prototype.toJSON = function() {
        return {
          ticks: this.ticks,
          time: this.time,
          value: this.value
        };
      };
      return PitchBend2;
    })()
  );
  PitchBend.PitchBend = PitchBend$1;
  return PitchBend;
}
var Instrument = {};
var InstrumentMaps = {};
var hasRequiredInstrumentMaps;
function requireInstrumentMaps() {
  if (hasRequiredInstrumentMaps) return InstrumentMaps;
  hasRequiredInstrumentMaps = 1;
  Object.defineProperty(InstrumentMaps, "__esModule", { value: true });
  InstrumentMaps.DrumKitByPatchID = InstrumentMaps.InstrumentFamilyByID = InstrumentMaps.instrumentByPatchID = void 0;
  InstrumentMaps.instrumentByPatchID = [
    "acoustic grand piano",
    "bright acoustic piano",
    "electric grand piano",
    "honky-tonk piano",
    "electric piano 1",
    "electric piano 2",
    "harpsichord",
    "clavi",
    "celesta",
    "glockenspiel",
    "music box",
    "vibraphone",
    "marimba",
    "xylophone",
    "tubular bells",
    "dulcimer",
    "drawbar organ",
    "percussive organ",
    "rock organ",
    "church organ",
    "reed organ",
    "accordion",
    "harmonica",
    "tango accordion",
    "acoustic guitar (nylon)",
    "acoustic guitar (steel)",
    "electric guitar (jazz)",
    "electric guitar (clean)",
    "electric guitar (muted)",
    "overdriven guitar",
    "distortion guitar",
    "guitar harmonics",
    "acoustic bass",
    "electric bass (finger)",
    "electric bass (pick)",
    "fretless bass",
    "slap bass 1",
    "slap bass 2",
    "synth bass 1",
    "synth bass 2",
    "violin",
    "viola",
    "cello",
    "contrabass",
    "tremolo strings",
    "pizzicato strings",
    "orchestral harp",
    "timpani",
    "string ensemble 1",
    "string ensemble 2",
    "synthstrings 1",
    "synthstrings 2",
    "choir aahs",
    "voice oohs",
    "synth voice",
    "orchestra hit",
    "trumpet",
    "trombone",
    "tuba",
    "muted trumpet",
    "french horn",
    "brass section",
    "synthbrass 1",
    "synthbrass 2",
    "soprano sax",
    "alto sax",
    "tenor sax",
    "baritone sax",
    "oboe",
    "english horn",
    "bassoon",
    "clarinet",
    "piccolo",
    "flute",
    "recorder",
    "pan flute",
    "blown bottle",
    "shakuhachi",
    "whistle",
    "ocarina",
    "lead 1 (square)",
    "lead 2 (sawtooth)",
    "lead 3 (calliope)",
    "lead 4 (chiff)",
    "lead 5 (charang)",
    "lead 6 (voice)",
    "lead 7 (fifths)",
    "lead 8 (bass + lead)",
    "pad 1 (new age)",
    "pad 2 (warm)",
    "pad 3 (polysynth)",
    "pad 4 (choir)",
    "pad 5 (bowed)",
    "pad 6 (metallic)",
    "pad 7 (halo)",
    "pad 8 (sweep)",
    "fx 1 (rain)",
    "fx 2 (soundtrack)",
    "fx 3 (crystal)",
    "fx 4 (atmosphere)",
    "fx 5 (brightness)",
    "fx 6 (goblins)",
    "fx 7 (echoes)",
    "fx 8 (sci-fi)",
    "sitar",
    "banjo",
    "shamisen",
    "koto",
    "kalimba",
    "bag pipe",
    "fiddle",
    "shanai",
    "tinkle bell",
    "agogo",
    "steel drums",
    "woodblock",
    "taiko drum",
    "melodic tom",
    "synth drum",
    "reverse cymbal",
    "guitar fret noise",
    "breath noise",
    "seashore",
    "bird tweet",
    "telephone ring",
    "helicopter",
    "applause",
    "gunshot"
  ];
  InstrumentMaps.InstrumentFamilyByID = [
    "piano",
    "chromatic percussion",
    "organ",
    "guitar",
    "bass",
    "strings",
    "ensemble",
    "brass",
    "reed",
    "pipe",
    "synth lead",
    "synth pad",
    "synth effects",
    "world",
    "percussive",
    "sound effects"
  ];
  InstrumentMaps.DrumKitByPatchID = {
    0: "standard kit",
    8: "room kit",
    16: "power kit",
    24: "electronic kit",
    25: "tr-808 kit",
    32: "jazz kit",
    40: "brush kit",
    48: "orchestra kit",
    56: "sound fx kit"
  };
  return InstrumentMaps;
}
var hasRequiredInstrument;
function requireInstrument() {
  if (hasRequiredInstrument) return Instrument;
  hasRequiredInstrument = 1;
  Object.defineProperty(Instrument, "__esModule", { value: true });
  Instrument.Instrument = void 0;
  var InstrumentMaps_1 = requireInstrumentMaps();
  var privateTrackMap = /* @__PURE__ */ new WeakMap();
  var Instrument$1 = (
    /** @class */
    (function() {
      function Instrument2(trackData, track) {
        this.number = 0;
        privateTrackMap.set(this, track);
        this.number = 0;
        if (trackData) {
          var programChange = trackData.find(function(e) {
            return e.type === "programChange";
          });
          if (programChange) {
            this.number = programChange.programNumber;
          }
        }
      }
      Object.defineProperty(Instrument2.prototype, "name", {
        /**
         * The common name of the instrument.
         */
        get: function() {
          if (this.percussion) {
            return InstrumentMaps_1.DrumKitByPatchID[this.number];
          } else {
            return InstrumentMaps_1.instrumentByPatchID[this.number];
          }
        },
        set: function(n) {
          var patchNumber = InstrumentMaps_1.instrumentByPatchID.indexOf(n);
          if (patchNumber !== -1) {
            this.number = patchNumber;
          }
        },
        enumerable: false,
        configurable: true
      });
      Object.defineProperty(Instrument2.prototype, "family", {
        /**
         * The instrument family, e.g. "piano".
         */
        get: function() {
          if (this.percussion) {
            return "drums";
          } else {
            return InstrumentMaps_1.InstrumentFamilyByID[Math.floor(this.number / 8)];
          }
        },
        enumerable: false,
        configurable: true
      });
      Object.defineProperty(Instrument2.prototype, "percussion", {
        /**
         * If the instrument is a percussion instrument.
         */
        get: function() {
          var track = privateTrackMap.get(this);
          return track.channel === 9;
        },
        enumerable: false,
        configurable: true
      });
      Instrument2.prototype.toJSON = function() {
        return {
          family: this.family,
          number: this.number,
          name: this.name
        };
      };
      Instrument2.prototype.fromJSON = function(json) {
        this.number = json.number;
      };
      return Instrument2;
    })()
  );
  Instrument.Instrument = Instrument$1;
  return Instrument;
}
var Note = {};
var hasRequiredNote;
function requireNote() {
  if (hasRequiredNote) return Note;
  hasRequiredNote = 1;
  Object.defineProperty(Note, "__esModule", { value: true });
  Note.Note = void 0;
  function midiToPitch(midi) {
    var octave = Math.floor(midi / 12) - 1;
    return midiToPitchClass(midi) + octave.toString();
  }
  function midiToPitchClass(midi) {
    var scaleIndexToNote = ["C", "C#", "D", "D#", "E", "F", "F#", "G", "G#", "A", "A#", "B"];
    var note = midi % 12;
    return scaleIndexToNote[note];
  }
  function pitchClassToMidi(pitch) {
    var scaleIndexToNote = ["C", "C#", "D", "D#", "E", "F", "F#", "G", "G#", "A", "A#", "B"];
    return scaleIndexToNote.indexOf(pitch);
  }
  var pitchToMidi = /* @__PURE__ */ (function() {
    var regexp = /^([a-g]{1}(?:b|#|x|bb)?)(-?[0-9]+)/i;
    var noteToScaleIndex = {
      // tslint:disable-next-line: object-literal-sort-keys
      cbb: -2,
      cb: -1,
      c: 0,
      "c#": 1,
      cx: 2,
      dbb: 0,
      db: 1,
      d: 2,
      "d#": 3,
      dx: 4,
      ebb: 2,
      eb: 3,
      e: 4,
      "e#": 5,
      ex: 6,
      fbb: 3,
      fb: 4,
      f: 5,
      "f#": 6,
      fx: 7,
      gbb: 5,
      gb: 6,
      g: 7,
      "g#": 8,
      gx: 9,
      abb: 7,
      ab: 8,
      a: 9,
      "a#": 10,
      ax: 11,
      bbb: 9,
      bb: 10,
      b: 11,
      "b#": 12,
      bx: 13
    };
    return function(note) {
      var split = regexp.exec(note);
      var pitch = split[1];
      var octave = split[2];
      var index = noteToScaleIndex[pitch.toLowerCase()];
      return index + (parseInt(octave, 10) + 1) * 12;
    };
  })();
  var privateHeaderMap = /* @__PURE__ */ new WeakMap();
  var Note$1 = (
    /** @class */
    (function() {
      function Note2(noteOn, noteOff, header) {
        privateHeaderMap.set(this, header);
        this.midi = noteOn.midi;
        this.velocity = noteOn.velocity;
        this.noteOffVelocity = noteOff.velocity;
        this.ticks = noteOn.ticks;
        this.durationTicks = noteOff.ticks - noteOn.ticks;
      }
      Object.defineProperty(Note2.prototype, "name", {
        /**
         * The note name and octave in scientific pitch notation, e.g. "C4".
         */
        get: function() {
          return midiToPitch(this.midi);
        },
        set: function(n) {
          this.midi = pitchToMidi(n);
        },
        enumerable: false,
        configurable: true
      });
      Object.defineProperty(Note2.prototype, "octave", {
        /**
         * The notes octave number.
         */
        get: function() {
          return Math.floor(this.midi / 12) - 1;
        },
        set: function(o) {
          var diff = o - this.octave;
          this.midi += diff * 12;
        },
        enumerable: false,
        configurable: true
      });
      Object.defineProperty(Note2.prototype, "pitch", {
        /**
         * The pitch class name. e.g. "A".
         */
        get: function() {
          return midiToPitchClass(this.midi);
        },
        set: function(p) {
          this.midi = 12 * (this.octave + 1) + pitchClassToMidi(p);
        },
        enumerable: false,
        configurable: true
      });
      Object.defineProperty(Note2.prototype, "duration", {
        /**
         * The duration of the segment in seconds.
         */
        get: function() {
          var header = privateHeaderMap.get(this);
          return header.ticksToSeconds(this.ticks + this.durationTicks) - header.ticksToSeconds(this.ticks);
        },
        set: function(d) {
          var header = privateHeaderMap.get(this);
          var noteEndTicks = header.secondsToTicks(this.time + d);
          this.durationTicks = noteEndTicks - this.ticks;
        },
        enumerable: false,
        configurable: true
      });
      Object.defineProperty(Note2.prototype, "time", {
        /**
         * The time of the event in seconds.
         */
        get: function() {
          var header = privateHeaderMap.get(this);
          return header.ticksToSeconds(this.ticks);
        },
        set: function(t) {
          var header = privateHeaderMap.get(this);
          this.ticks = header.secondsToTicks(t);
        },
        enumerable: false,
        configurable: true
      });
      Object.defineProperty(Note2.prototype, "bars", {
        /**
         * The number of measures (and partial measures) to this beat.
         * Takes into account time signature changes.
         * @readonly
         */
        get: function() {
          var header = privateHeaderMap.get(this);
          return header.ticksToMeasures(this.ticks);
        },
        enumerable: false,
        configurable: true
      });
      Note2.prototype.toJSON = function() {
        return {
          duration: this.duration,
          durationTicks: this.durationTicks,
          midi: this.midi,
          name: this.name,
          ticks: this.ticks,
          time: this.time,
          velocity: this.velocity
        };
      };
      return Note2;
    })()
  );
  Note.Note = Note$1;
  return Note;
}
var hasRequiredTrack;
function requireTrack() {
  if (hasRequiredTrack) return Track;
  hasRequiredTrack = 1;
  Object.defineProperty(Track, "__esModule", { value: true });
  Track.Track = void 0;
  var BinarySearch_1 = requireBinarySearch();
  var ControlChange_1 = requireControlChange();
  var ControlChanges_1 = requireControlChanges();
  var PitchBend_1 = requirePitchBend();
  var Instrument_1 = requireInstrument();
  var Note_1 = requireNote();
  var privateHeaderMap = /* @__PURE__ */ new WeakMap();
  var Track$1 = (
    /** @class */
    (function() {
      function Track2(trackData, header) {
        var _this = this;
        this.name = "";
        this.notes = [];
        this.controlChanges = (0, ControlChanges_1.createControlChanges)();
        this.pitchBends = [];
        privateHeaderMap.set(this, header);
        if (trackData) {
          var nameEvent = trackData.find(function(e) {
            return e.type === "trackName";
          });
          this.name = nameEvent ? nameEvent.text : "";
        }
        this.instrument = new Instrument_1.Instrument(trackData, this);
        this.channel = 0;
        if (trackData) {
          var noteOns = trackData.filter(function(event) {
            return event.type === "noteOn";
          });
          var noteOffs = trackData.filter(function(event) {
            return event.type === "noteOff";
          });
          var _loop_1 = function() {
            var currentNote = noteOns.shift();
            this_1.channel = currentNote.channel;
            var offIndex = noteOffs.findIndex(function(note) {
              return note.noteNumber === currentNote.noteNumber && note.absoluteTime >= currentNote.absoluteTime;
            });
            if (offIndex !== -1) {
              var noteOff = noteOffs.splice(offIndex, 1)[0];
              this_1.addNote({
                durationTicks: noteOff.absoluteTime - currentNote.absoluteTime,
                midi: currentNote.noteNumber,
                noteOffVelocity: noteOff.velocity / 127,
                ticks: currentNote.absoluteTime,
                velocity: currentNote.velocity / 127
              });
            }
          };
          var this_1 = this;
          while (noteOns.length) {
            _loop_1();
          }
          var controlChanges = trackData.filter(function(event) {
            return event.type === "controller";
          });
          controlChanges.forEach(function(event) {
            _this.addCC({
              number: event.controllerType,
              ticks: event.absoluteTime,
              value: event.value / 127
            });
          });
          var pitchBends = trackData.filter(function(event) {
            return event.type === "pitchBend";
          });
          pitchBends.forEach(function(event) {
            _this.addPitchBend({
              ticks: event.absoluteTime,
              // Scale the value between -2^13 to 2^13 to -2 to 2.
              value: event.value / Math.pow(2, 13)
            });
          });
          var endOfTrackEvent = trackData.find(function(event) {
            return event.type === "endOfTrack";
          });
          this.endOfTrackTicks = endOfTrackEvent !== void 0 ? endOfTrackEvent.absoluteTime : void 0;
        }
      }
      Track2.prototype.addNote = function(props) {
        var header = privateHeaderMap.get(this);
        var note = new Note_1.Note({
          midi: 0,
          ticks: 0,
          velocity: 1
        }, {
          ticks: 0,
          velocity: 0
        }, header);
        Object.assign(note, props);
        (0, BinarySearch_1.insert)(this.notes, note, "ticks");
        return this;
      };
      Track2.prototype.addCC = function(props) {
        var header = privateHeaderMap.get(this);
        var cc = new ControlChange_1.ControlChange({
          controllerType: props.number
        }, header);
        delete props.number;
        Object.assign(cc, props);
        if (!Array.isArray(this.controlChanges[cc.number])) {
          this.controlChanges[cc.number] = [];
        }
        (0, BinarySearch_1.insert)(this.controlChanges[cc.number], cc, "ticks");
        return this;
      };
      Track2.prototype.addPitchBend = function(props) {
        var header = privateHeaderMap.get(this);
        var pb = new PitchBend_1.PitchBend({}, header);
        Object.assign(pb, props);
        (0, BinarySearch_1.insert)(this.pitchBends, pb, "ticks");
        return this;
      };
      Object.defineProperty(Track2.prototype, "duration", {
        /**
         * The end time of the last event in the track.
         */
        get: function() {
          if (!this.notes.length) {
            return 0;
          }
          var maxDuration = this.notes[this.notes.length - 1].time + this.notes[this.notes.length - 1].duration;
          for (var i = 0; i < this.notes.length - 1; i++) {
            var duration = this.notes[i].time + this.notes[i].duration;
            if (maxDuration < duration) {
              maxDuration = duration;
            }
          }
          return maxDuration;
        },
        enumerable: false,
        configurable: true
      });
      Object.defineProperty(Track2.prototype, "durationTicks", {
        /**
         * The end time of the last event in the track in ticks.
         */
        get: function() {
          if (!this.notes.length) {
            return 0;
          }
          var maxDuration = this.notes[this.notes.length - 1].ticks + this.notes[this.notes.length - 1].durationTicks;
          for (var i = 0; i < this.notes.length - 1; i++) {
            var duration = this.notes[i].ticks + this.notes[i].durationTicks;
            if (maxDuration < duration) {
              maxDuration = duration;
            }
          }
          return maxDuration;
        },
        enumerable: false,
        configurable: true
      });
      Track2.prototype.fromJSON = function(json) {
        var _this = this;
        this.name = json.name;
        this.channel = json.channel;
        this.instrument = new Instrument_1.Instrument(void 0, this);
        this.instrument.fromJSON(json.instrument);
        if (json.endOfTrackTicks !== void 0) {
          this.endOfTrackTicks = json.endOfTrackTicks;
        }
        for (var number in json.controlChanges) {
          if (json.controlChanges[number]) {
            json.controlChanges[number].forEach(function(cc) {
              _this.addCC({
                number: cc.number,
                ticks: cc.ticks,
                value: cc.value
              });
            });
          }
        }
        json.notes.forEach(function(n) {
          _this.addNote({
            durationTicks: n.durationTicks,
            midi: n.midi,
            ticks: n.ticks,
            velocity: n.velocity
          });
        });
      };
      Track2.prototype.toJSON = function() {
        var controlChanges = {};
        for (var i = 0; i < 127; i++) {
          if (this.controlChanges.hasOwnProperty(i)) {
            controlChanges[i] = this.controlChanges[i].map(function(c) {
              return c.toJSON();
            });
          }
        }
        var json = {
          channel: this.channel,
          controlChanges,
          pitchBends: this.pitchBends.map(function(pb) {
            return pb.toJSON();
          }),
          instrument: this.instrument.toJSON(),
          name: this.name,
          notes: this.notes.map(function(n) {
            return n.toJSON();
          })
        };
        if (this.endOfTrackTicks !== void 0) {
          json.endOfTrackTicks = this.endOfTrackTicks;
        }
        return json;
      };
      return Track2;
    })()
  );
  Track.Track = Track$1;
  return Track;
}
var Encode = {};
function flatten(array) {
  var result = [];
  $flatten(array, result);
  return result;
}
function $flatten(array, result) {
  for (var i = 0; i < array.length; i++) {
    var value = array[i];
    if (Array.isArray(value)) {
      $flatten(value, result);
    } else {
      result.push(value);
    }
  }
}
const dist_es2015 = /* @__PURE__ */ Object.freeze(/* @__PURE__ */ Object.defineProperty({
  __proto__: null,
  flatten
}, Symbol.toStringTag, { value: "Module" }));
const require$$2 = /* @__PURE__ */ getAugmentedNamespace(dist_es2015);
var hasRequiredEncode;
function requireEncode() {
  if (hasRequiredEncode) return Encode;
  hasRequiredEncode = 1;
  var __spreadArray = Encode && Encode.__spreadArray || function(to, from, pack) {
    if (pack || arguments.length === 2) for (var i = 0, l = from.length, ar; i < l; i++) {
      if (ar || !(i in from)) {
        if (!ar) ar = Array.prototype.slice.call(from, 0, i);
        ar[i] = from[i];
      }
    }
    return to.concat(ar || Array.prototype.slice.call(from));
  };
  Object.defineProperty(Encode, "__esModule", { value: true });
  Encode.encode = void 0;
  var midi_file_1 = requireMidiFile();
  var Header_1 = requireHeader();
  var array_flatten_1 = require$$2;
  function encodeNote(note, channel) {
    return [
      {
        absoluteTime: note.ticks,
        channel,
        deltaTime: 0,
        noteNumber: note.midi,
        type: "noteOn",
        velocity: Math.floor(note.velocity * 127)
      },
      {
        absoluteTime: note.ticks + note.durationTicks,
        channel,
        deltaTime: 0,
        noteNumber: note.midi,
        type: "noteOff",
        velocity: Math.floor(note.noteOffVelocity * 127)
      }
    ];
  }
  function encodeNotes(track) {
    return (0, array_flatten_1.flatten)(track.notes.map(function(note) {
      return encodeNote(note, track.channel);
    }));
  }
  function encodeControlChange(cc, channel) {
    return {
      absoluteTime: cc.ticks,
      channel,
      controllerType: cc.number,
      deltaTime: 0,
      type: "controller",
      value: Math.floor(cc.value * 127)
    };
  }
  function encodeControlChanges(track) {
    var controlChanges = [];
    for (var i = 0; i < 127; i++) {
      if (track.controlChanges.hasOwnProperty(i)) {
        track.controlChanges[i].forEach(function(cc) {
          controlChanges.push(encodeControlChange(cc, track.channel));
        });
      }
    }
    return controlChanges;
  }
  function encodePitchBend(pb, channel) {
    return {
      absoluteTime: pb.ticks,
      channel,
      deltaTime: 0,
      type: "pitchBend",
      value: pb.value
    };
  }
  function encodePitchBends(track) {
    var pitchBends = [];
    track.pitchBends.forEach(function(pb) {
      pitchBends.push(encodePitchBend(pb, track.channel));
    });
    return pitchBends;
  }
  function encodeInstrument(track) {
    return {
      absoluteTime: 0,
      channel: track.channel,
      deltaTime: 0,
      programNumber: track.instrument.number,
      type: "programChange"
    };
  }
  function encodeTrackName(name) {
    return {
      absoluteTime: 0,
      deltaTime: 0,
      meta: true,
      text: name,
      type: "trackName"
    };
  }
  function encodeTempo(tempo) {
    return {
      absoluteTime: tempo.ticks,
      deltaTime: 0,
      meta: true,
      microsecondsPerBeat: Math.floor(6e7 / tempo.bpm),
      type: "setTempo"
    };
  }
  function encodeTimeSignature(timeSig) {
    return {
      absoluteTime: timeSig.ticks,
      deltaTime: 0,
      denominator: timeSig.timeSignature[1],
      meta: true,
      metronome: 24,
      numerator: timeSig.timeSignature[0],
      thirtyseconds: 8,
      type: "timeSignature"
    };
  }
  function encodeKeySignature(keySig) {
    var keyIndex = Header_1.keySignatureKeys.indexOf(keySig.key);
    return {
      absoluteTime: keySig.ticks,
      deltaTime: 0,
      key: keyIndex + 7,
      meta: true,
      scale: keySig.scale === "major" ? 0 : 1,
      type: "keySignature"
    };
  }
  function encodeText(textEvent) {
    return {
      absoluteTime: textEvent.ticks,
      deltaTime: 0,
      meta: true,
      text: textEvent.text,
      type: textEvent.type
    };
  }
  function encode(midi) {
    var midiData = {
      header: {
        format: 1,
        numTracks: midi.tracks.length + 1,
        ticksPerBeat: midi.header.ppq
      },
      tracks: __spreadArray([
        __spreadArray(__spreadArray(__spreadArray(__spreadArray([
          // The name data.
          {
            absoluteTime: 0,
            deltaTime: 0,
            meta: true,
            text: midi.header.name,
            type: "trackName"
          }
        ], midi.header.keySignatures.map(function(keySig) {
          return encodeKeySignature(keySig);
        }), true), midi.header.meta.map(function(e) {
          return encodeText(e);
        }), true), midi.header.tempos.map(function(tempo) {
          return encodeTempo(tempo);
        }), true), midi.header.timeSignatures.map(function(timeSig) {
          return encodeTimeSignature(timeSig);
        }), true)
      ], midi.tracks.map(function(track) {
        return __spreadArray(__spreadArray(__spreadArray([
          // Add the name
          encodeTrackName(track.name),
          // the instrument
          encodeInstrument(track)
        ], encodeNotes(track), true), encodeControlChanges(track), true), encodePitchBends(track), true);
      }), true)
    };
    midiData.tracks = midiData.tracks.map(function(track) {
      track = track.sort(function(a, b) {
        return a.absoluteTime - b.absoluteTime;
      });
      var lastTime = 0;
      track.forEach(function(note) {
        note.deltaTime = note.absoluteTime - lastTime;
        lastTime = note.absoluteTime;
        delete note.absoluteTime;
      });
      track.push({
        deltaTime: 0,
        meta: true,
        type: "endOfTrack"
      });
      return track;
    });
    return new Uint8Array((0, midi_file_1.writeMidi)(midiData));
  }
  Encode.encode = encode;
  return Encode;
}
var hasRequiredMidi;
function requireMidi() {
  if (hasRequiredMidi) return Midi;
  hasRequiredMidi = 1;
  (function(exports$1) {
    var __awaiter = Midi && Midi.__awaiter || function(thisArg, _arguments, P, generator) {
      function adopt(value) {
        return value instanceof P ? value : new P(function(resolve2) {
          resolve2(value);
        });
      }
      return new (P || (P = Promise))(function(resolve2, reject) {
        function fulfilled(value) {
          try {
            step(generator.next(value));
          } catch (e) {
            reject(e);
          }
        }
        function rejected(value) {
          try {
            step(generator["throw"](value));
          } catch (e) {
            reject(e);
          }
        }
        function step(result) {
          result.done ? resolve2(result.value) : adopt(result.value).then(fulfilled, rejected);
        }
        step((generator = generator.apply(thisArg, _arguments || [])).next());
      });
    };
    var __generator = Midi && Midi.__generator || function(thisArg, body) {
      var _ = { label: 0, sent: function() {
        if (t[0] & 1) throw t[1];
        return t[1];
      }, trys: [], ops: [] }, f, y, t, g;
      return g = { next: verb(0), "throw": verb(1), "return": verb(2) }, typeof Symbol === "function" && (g[Symbol.iterator] = function() {
        return this;
      }), g;
      function verb(n) {
        return function(v) {
          return step([n, v]);
        };
      }
      function step(op) {
        if (f) throw new TypeError("Generator is already executing.");
        while (_) try {
          if (f = 1, y && (t = op[0] & 2 ? y["return"] : op[0] ? y["throw"] || ((t = y["return"]) && t.call(y), 0) : y.next) && !(t = t.call(y, op[1])).done) return t;
          if (y = 0, t) op = [op[0] & 2, t.value];
          switch (op[0]) {
            case 0:
            case 1:
              t = op;
              break;
            case 4:
              _.label++;
              return { value: op[1], done: false };
            case 5:
              _.label++;
              y = op[1];
              op = [0];
              continue;
            case 7:
              op = _.ops.pop();
              _.trys.pop();
              continue;
            default:
              if (!(t = _.trys, t = t.length > 0 && t[t.length - 1]) && (op[0] === 6 || op[0] === 2)) {
                _ = 0;
                continue;
              }
              if (op[0] === 3 && (!t || op[1] > t[0] && op[1] < t[3])) {
                _.label = op[1];
                break;
              }
              if (op[0] === 6 && _.label < t[1]) {
                _.label = t[1];
                t = op;
                break;
              }
              if (t && _.label < t[2]) {
                _.label = t[2];
                _.ops.push(op);
                break;
              }
              if (t[2]) _.ops.pop();
              _.trys.pop();
              continue;
          }
          op = body.call(thisArg, _);
        } catch (e) {
          op = [6, e];
          y = 0;
        } finally {
          f = t = 0;
        }
        if (op[0] & 5) throw op[1];
        return { value: op[0] ? op[1] : void 0, done: true };
      }
    };
    Object.defineProperty(exports$1, "__esModule", { value: true });
    exports$1.Header = exports$1.Track = exports$1.Midi = void 0;
    var midi_file_1 = requireMidiFile();
    var Header_1 = requireHeader();
    var Track_1 = requireTrack();
    var Encode_1 = requireEncode();
    var Midi$1 = (
      /** @class */
      (function() {
        function Midi2(midiArray) {
          var _this = this;
          var midiData = null;
          if (midiArray) {
            var midiArrayLike = midiArray instanceof ArrayBuffer ? new Uint8Array(midiArray) : midiArray;
            midiData = (0, midi_file_1.parseMidi)(midiArrayLike);
            midiData.tracks.forEach(function(track) {
              var currentTicks = 0;
              track.forEach(function(event) {
                currentTicks += event.deltaTime;
                event.absoluteTime = currentTicks;
              });
            });
            midiData.tracks = splitTracks(midiData.tracks);
          }
          this.header = new Header_1.Header(midiData);
          this.tracks = [];
          if (midiArray) {
            this.tracks = midiData.tracks.map(function(trackData) {
              return new Track_1.Track(trackData, _this.header);
            });
            if (midiData.header.format === 1 && this.tracks[0].duration === 0) {
              this.tracks.shift();
            }
          }
        }
        Midi2.fromUrl = function(url) {
          return __awaiter(this, void 0, void 0, function() {
            var response, arrayBuffer;
            return __generator(this, function(_a) {
              switch (_a.label) {
                case 0:
                  return [4, fetch(url)];
                case 1:
                  response = _a.sent();
                  if (!response.ok) return [3, 3];
                  return [4, response.arrayBuffer()];
                case 2:
                  arrayBuffer = _a.sent();
                  return [2, new Midi2(arrayBuffer)];
                case 3:
                  throw new Error("Could not load '".concat(url, "'"));
              }
            });
          });
        };
        Object.defineProperty(Midi2.prototype, "name", {
          /**
           * The name of the midi file, taken from the first track.
           */
          get: function() {
            return this.header.name;
          },
          set: function(n) {
            this.header.name = n;
          },
          enumerable: false,
          configurable: true
        });
        Object.defineProperty(Midi2.prototype, "duration", {
          /**
           * The total length of the file in seconds.
           */
          get: function() {
            var durations = this.tracks.map(function(t) {
              return t.duration;
            });
            return Math.max.apply(Math, durations);
          },
          enumerable: false,
          configurable: true
        });
        Object.defineProperty(Midi2.prototype, "durationTicks", {
          /**
           * The total length of the file in ticks.
           */
          get: function() {
            var durationTicks = this.tracks.map(function(t) {
              return t.durationTicks;
            });
            return Math.max.apply(Math, durationTicks);
          },
          enumerable: false,
          configurable: true
        });
        Midi2.prototype.addTrack = function() {
          var track = new Track_1.Track(void 0, this.header);
          this.tracks.push(track);
          return track;
        };
        Midi2.prototype.toArray = function() {
          return (0, Encode_1.encode)(this);
        };
        Midi2.prototype.toJSON = function() {
          return {
            header: this.header.toJSON(),
            tracks: this.tracks.map(function(track) {
              return track.toJSON();
            })
          };
        };
        Midi2.prototype.fromJSON = function(json) {
          var _this = this;
          this.header = new Header_1.Header();
          this.header.fromJSON(json.header);
          this.tracks = json.tracks.map(function(trackJSON) {
            var track = new Track_1.Track(void 0, _this.header);
            track.fromJSON(trackJSON);
            return track;
          });
        };
        Midi2.prototype.clone = function() {
          var midi = new Midi2();
          midi.fromJSON(this.toJSON());
          return midi;
        };
        return Midi2;
      })()
    );
    exports$1.Midi = Midi$1;
    var Track_2 = requireTrack();
    Object.defineProperty(exports$1, "Track", { enumerable: true, get: function() {
      return Track_2.Track;
    } });
    var Header_2 = requireHeader();
    Object.defineProperty(exports$1, "Header", { enumerable: true, get: function() {
      return Header_2.Header;
    } });
    function splitTracks(tracks) {
      var newTracks = [];
      for (var i = 0; i < tracks.length; i++) {
        var defaultTrack = newTracks.length;
        var trackMap = /* @__PURE__ */ new Map();
        var currentProgram = Array(16).fill(0);
        for (var _i = 0, _a = tracks[i]; _i < _a.length; _i++) {
          var event_1 = _a[_i];
          var targetTrack = defaultTrack;
          var channel = event_1.channel;
          if (channel !== void 0) {
            if (event_1.type === "programChange") {
              currentProgram[channel] = event_1.programNumber;
            }
            var program = currentProgram[channel];
            var trackKey = "".concat(program, " ").concat(channel);
            if (trackMap.has(trackKey)) {
              targetTrack = trackMap.get(trackKey);
            } else {
              targetTrack = defaultTrack + trackMap.size;
              trackMap.set(trackKey, targetTrack);
            }
          }
          if (!newTracks[targetTrack]) {
            newTracks.push([]);
          }
          newTracks[targetTrack].push(event_1);
        }
      }
      return newTracks;
    }
  })(Midi);
  return Midi;
}
var MidiExports = requireMidi();
function toArrayBuffer(bytes) {
  if (bytes instanceof ArrayBuffer) {
    return bytes;
  }
  const copy = new Uint8Array(bytes.byteLength);
  copy.set(bytes);
  return copy.buffer;
}
function shortNoteId(index) {
  return `n${index.toString(36)}${Math.abs(index * 2654435761).toString(36).slice(0, 6)}`.slice(0, 12);
}
function midiFileToNoteEvents(bytes, defaultChannel = 0) {
  const midi = new MidiExports.Midi(toArrayBuffer(bytes));
  const notes = [];
  let index = 0;
  for (const track of midi.tracks) {
    const channel = Number.isInteger(track.channel) ? track.channel : defaultChannel;
    for (const note of track.notes) {
      const pitch = Math.round(note.midi);
      const durationTicks = Math.max(1, Math.round(note.durationTicks || note.duration * PPQ));
      const startTick = Math.max(0, Math.round(note.ticks));
      const velocity = Math.max(1, Math.min(127, Math.round((note.velocity ?? 0.8) * 127)));
      if (pitch < 0 || pitch > 127 || durationTicks <= 0) {
        continue;
      }
      notes.push({
        id: shortNoteId(index),
        pitch,
        startTick,
        durationTicks,
        velocity,
        channel: channel === 9 ? 9 : defaultChannel
      });
      index += 1;
    }
  }
  return notes.sort((left, right) => left.startTick - right.startTick || left.pitch - right.pitch);
}
const emptyStatus = () => ({
  installed: false,
  packId: MIDI_CORE_PACK_ID,
  packVersion: null,
  clipCount: 0,
  sha256: null,
  installedAt: null
});
let cachedManifest = null;
let cachedPackVersion = null;
let cachedClipNotes = /* @__PURE__ */ new Map();
let cachedClipNotesPackVersion = null;
let activeAbort = null;
let downloadInFlight = null;
function midiLibraryRoot(userDataPath) {
  return join(userDataPath, "midi-library");
}
function midiCoreRoot(userDataPath) {
  return join(midiLibraryRoot(userDataPath), MIDI_CORE_PACK_ID);
}
function midiCoreVersionDir(userDataPath, packVersion) {
  return join(midiCoreRoot(userDataPath), `v${packVersion}`);
}
function midiCoreCurrentPath(userDataPath) {
  return join(midiCoreRoot(userDataPath), "current.json");
}
function midiCoreTmpDir(userDataPath) {
  return join(midiCoreRoot(userDataPath), "tmp");
}
function sha256Hex(bytes) {
  return createHash("sha256").update(bytes).digest("hex");
}
function cloneMidiNotes(notes) {
  return notes.map((note) => ({ ...note }));
}
function assertSafeArchivePath(entryName, rootDir) {
  const normalized = entryName.replace(/\\/g, "/").replace(/^\/+/, "");
  if (!normalized || normalized.includes("..") || normalized.startsWith("/")) {
    throw new Error(`Rejected zip path: ${entryName}`);
  }
  const resolved = resolve(rootDir, ...normalized.split("/"));
  const root = resolve(rootDir);
  if (resolved !== root && !resolved.startsWith(root + sep)) {
    throw new Error(`Rejected zip path: ${entryName}`);
  }
  return resolved;
}
function resolveExtractedPackRoot(stagingRoot) {
  if (existsSync(join(stagingRoot, "manifest.json"))) {
    return stagingRoot;
  }
  const nestedCandidates = [
    join(stagingRoot, MIDI_CORE_PACK_ID, "v2"),
    join(stagingRoot, MIDI_CORE_PACK_ID, "v1"),
    join(stagingRoot, "v2"),
    join(stagingRoot, "v1")
  ];
  for (const candidate of nestedCandidates) {
    if (existsSync(join(candidate, "manifest.json"))) {
      return candidate;
    }
  }
  return stagingRoot;
}
function assertAllowedPackUrl(url) {
  const parsed = new URL(url);
  const local = parsed.hostname === "127.0.0.1" || parsed.hostname === "localhost";
  if (parsed.protocol === "https:") {
    return parsed;
  }
  if (parsed.protocol === "http:" && local) {
    return parsed;
  }
  throw new Error("Pack URL must be HTTPS (or localhost HTTP in development).");
}
function fetchImpl(runtime) {
  return runtime.fetchImpl ?? fetch;
}
function apiBase(runtime) {
  return (runtime.apiBaseUrl ?? melodexWebBaseUrl(process.env, { packaged: app.isPackaged })).replace(
    /\/+$/,
    ""
  );
}
async function readJsonFile(path2) {
  if (!existsSync(path2)) {
    return null;
  }
  const raw = await readFile(path2, "utf8");
  return JSON.parse(raw);
}
async function readCurrentRecord(userDataPath) {
  const raw = await readJsonFile(midiCoreCurrentPath(userDataPath));
  if (!raw || typeof raw !== "object" || raw === null) {
    return null;
  }
  const record = raw;
  if (typeof record.packVersion !== "number" || typeof record.sha256 !== "string" || typeof record.installedAt !== "string") {
    return null;
  }
  return {
    packVersion: record.packVersion,
    sha256: record.sha256.toLowerCase(),
    installedAt: record.installedAt
  };
}
async function getMidiContentStatus(userDataPath) {
  const current = await readCurrentRecord(userDataPath);
  if (!current) {
    cachedManifest = null;
    cachedPackVersion = null;
    return emptyStatus();
  }
  try {
    const manifest = await loadInstalledManifest(userDataPath, { bypassCache: true });
    const clipCount = manifest?.clipCount ?? 0;
    return {
      installed: Boolean(manifest) && clipCount > 0,
      packId: MIDI_CORE_PACK_ID,
      packVersion: current.packVersion,
      clipCount,
      sha256: current.sha256,
      installedAt: current.installedAt
    };
  } catch {
    cachedManifest = null;
    cachedPackVersion = null;
    return emptyStatus();
  }
}
async function loadInstalledManifest(userDataPath, options) {
  const current = await readCurrentRecord(userDataPath);
  if (!current) {
    cachedManifest = null;
    cachedPackVersion = null;
    return null;
  }
  if (!options?.bypassCache && cachedManifest && cachedPackVersion === current.packVersion) {
    return cachedManifest;
  }
  const manifestPath = join(midiCoreVersionDir(userDataPath, current.packVersion), "manifest.json");
  const raw = await readJsonFile(manifestPath);
  if (!raw) {
    cachedManifest = null;
    cachedPackVersion = null;
    return null;
  }
  try {
    const manifest = parseMidiContentManifest(raw);
    cachedManifest = manifest;
    cachedPackVersion = current.packVersion;
    return manifest;
  } catch {
    cachedManifest = null;
    cachedPackVersion = null;
    return null;
  }
}
async function searchInstalledMidiClips(userDataPath, query, category) {
  const manifest = await loadInstalledManifest(userDataPath);
  if (!manifest) {
    return [];
  }
  return searchMidiContentClips(manifest.clips, query, category);
}
async function getInstalledMidiClip(userDataPath, clipId) {
  const manifest = await loadInstalledManifest(userDataPath);
  const current = await readCurrentRecord(userDataPath);
  if (!manifest || !current) {
    return null;
  }
  const clip = manifest.clips.find((entry) => entry.id === clipId);
  if (!clip) {
    return null;
  }
  if (cachedClipNotesPackVersion !== current.packVersion) {
    cachedClipNotes.clear();
    cachedClipNotesPackVersion = current.packVersion;
  }
  const cachedNotes = cachedClipNotes.get(clipId);
  if (cachedNotes) {
    return { clip, notes: cloneMidiNotes(cachedNotes) };
  }
  const absPath = assertSafeArchivePath(clip.path, midiCoreVersionDir(userDataPath, current.packVersion));
  if (!existsSync(absPath)) {
    throw new Error(`Missing MIDI file for clip ${clipId}`);
  }
  const bytes = await readFile(absPath);
  const notes = midiFileToNoteEvents(bytes);
  cachedClipNotes.set(clipId, notes);
  return {
    clip,
    notes: cloneMidiNotes(notes)
  };
}
async function fetchMidiCoreLatest(runtime) {
  const url = `${apiBase(runtime)}/api/content/v1/packs/${MIDI_CORE_PACK_ID}`;
  const response = await fetchImpl(runtime)(url);
  if (!response.ok) {
    throw new Error(`Unable to fetch MIDI pack metadata (${response.status}).`);
  }
  const json = await response.json();
  if (json.packId !== MIDI_CORE_PACK_ID || typeof json.packUrl !== "string" || typeof json.sha256 !== "string") {
    throw new Error("Invalid MIDI pack metadata.");
  }
  assertAllowedPackUrl(json.packUrl);
  if (json.manifestUrl) {
    assertAllowedPackUrl(json.manifestUrl);
  }
  return json;
}
async function resolveExpectedPackSha256(runtime, latest) {
  const apiDigest = latest.sha256.toLowerCase();
  if (!latest.manifestUrl) {
    return apiDigest;
  }
  try {
    assertAllowedPackUrl(latest.manifestUrl);
    const response = await fetchImpl(runtime)(latest.manifestUrl);
    if (!response.ok) {
      return apiDigest;
    }
    const raw = await response.json();
    if (typeof raw === "object" && raw !== null) {
      const digest = raw.sha256;
      if (typeof digest === "string" && digest.trim().length > 0) {
        return digest.toLowerCase();
      }
    }
  } catch {
    return apiDigest;
  }
  return apiDigest;
}
async function extractZipBuffer(zipBytes, destDir) {
  const zip = await JSZip.loadAsync(zipBytes);
  const entries = Object.keys(zip.files);
  if (entries.length === 0) {
    throw new Error("Pack zip is empty.");
  }
  for (const name of entries) {
    const entry = zip.files[name];
    if (!entry || entry.dir) {
      continue;
    }
    const dest = assertSafeArchivePath(name, destDir);
    await mkdir(dirname(dest), { recursive: true });
    const data = await entry.async("nodebuffer");
    await writeFile(dest, data);
  }
}
async function validateExtractedPack(packDir) {
  const raw = await readJsonFile(join(packDir, "manifest.json"));
  const manifest = parseMidiContentManifest(raw);
  for (const clip of manifest.clips) {
    const absPath = assertSafeArchivePath(clip.path, packDir);
    if (!existsSync(absPath)) {
      throw new Error(`Pack is missing ${clip.path}`);
    }
    const bytes = await readFile(absPath);
    const notes = midiFileToNoteEvents(bytes);
    if (notes.length === 0) {
      throw new Error(`Clip ${clip.id} has no playable notes.`);
    }
  }
  return manifest;
}
async function writeCurrentAtomic(userDataPath, record) {
  const dest = midiCoreCurrentPath(userDataPath);
  const tmp = `${dest}.tmp`;
  await mkdir(dirname(dest), { recursive: true });
  await writeFile(tmp, JSON.stringify(record, null, 2), "utf8");
  await rename(tmp, dest);
  cachedManifest = null;
  cachedPackVersion = null;
  cachedClipNotes.clear();
  cachedClipNotesPackVersion = null;
}
async function installMidiCoreFromZip(runtime, zipBytes, expected, onProgress) {
  const digest = sha256Hex(zipBytes);
  if (digest !== expected.sha256.toLowerCase()) {
    throw new Error("Pack checksum did not match.");
  }
  onProgress?.({
    packId: MIDI_CORE_PACK_ID,
    receivedBytes: zipBytes.byteLength,
    totalBytes: zipBytes.byteLength,
    phase: "verify",
    message: "Checksum verified"
  });
  const stagingRoot = join(midiCoreTmpDir(runtime.userDataPath), `extract-${Date.now()}`);
  await mkdir(stagingRoot, { recursive: true });
  try {
    onProgress?.({
      packId: MIDI_CORE_PACK_ID,
      receivedBytes: zipBytes.byteLength,
      totalBytes: zipBytes.byteLength,
      phase: "install",
      message: "Extracting pack"
    });
    await extractZipBuffer(zipBytes, stagingRoot);
    const nested = resolveExtractedPackRoot(stagingRoot);
    const manifest = await validateExtractedPack(nested);
    if (expected.packVersion && manifest.packVersion !== expected.packVersion) {
      throw new Error("Pack version did not match metadata.");
    }
    const versionDir = midiCoreVersionDir(runtime.userDataPath, manifest.packVersion);
    await mkdir(midiCoreRoot(runtime.userDataPath), { recursive: true });
    if (existsSync(versionDir)) {
      await rm(versionDir, { recursive: true, force: true });
    }
    await rename(nested, versionDir);
    await writeCurrentAtomic(runtime.userDataPath, {
      packVersion: manifest.packVersion,
      sha256: digest,
      installedAt: (/* @__PURE__ */ new Date()).toISOString()
    });
    onProgress?.({
      packId: MIDI_CORE_PACK_ID,
      receivedBytes: zipBytes.byteLength,
      totalBytes: zipBytes.byteLength,
      phase: "done",
      message: `Installed ${manifest.clipCount} clips`
    });
    return getMidiContentStatus(runtime.userDataPath);
  } finally {
    await rm(midiCoreTmpDir(runtime.userDataPath), { recursive: true, force: true }).catch(() => void 0);
  }
}
async function downloadZip(runtime, url, destFile, onProgress, signal) {
  assertAllowedPackUrl(url);
  const response = await fetchImpl(runtime)(url, signal ? { signal } : void 0);
  if (!response.ok) {
    throw new Error(`Download failed (${response.status}).`);
  }
  const total = Number(response.headers.get("content-length") ?? 0);
  const chunks = [];
  let received = 0;
  if (response.body) {
    const reader = response.body.getReader();
    while (true) {
      const { done, value } = await reader.read();
      if (done) {
        break;
      }
      if (value) {
        chunks.push(value);
        received += value.byteLength;
        onProgress?.({
          packId: MIDI_CORE_PACK_ID,
          receivedBytes: received,
          totalBytes: total || received,
          phase: "download",
          message: "Downloading MIDI library"
        });
      }
    }
  } else {
    const all = new Uint8Array(await response.arrayBuffer());
    chunks.push(all);
    received = all.byteLength;
  }
  const zipBytes = Buffer.concat(chunks.map((chunk) => Buffer.from(chunk)));
  await mkdir(dirname(destFile), { recursive: true });
  await writeFile(destFile, zipBytes);
  return zipBytes;
}
function cancelMidiContentDownload() {
  activeAbort?.abort();
}
async function downloadAndInstallMidiCore(runtime, onProgress) {
  if (downloadInFlight) {
    return downloadInFlight;
  }
  downloadInFlight = (async () => {
    activeAbort = new AbortController();
    try {
      const latest = await fetchMidiCoreLatest(runtime);
      const expectedSha256 = await resolveExpectedPackSha256(runtime, latest);
      const tmpFile = join(midiCoreTmpDir(runtime.userDataPath), "pack.zip.partial");
      const zipBytes = await downloadZip(runtime, latest.packUrl, tmpFile, onProgress, activeAbort.signal);
      return await installMidiCoreFromZip(
        runtime,
        zipBytes,
        { sha256: expectedSha256, packVersion: latest.packVersion },
        onProgress
      );
    } catch (error) {
      onProgress?.({
        packId: MIDI_CORE_PACK_ID,
        receivedBytes: 0,
        totalBytes: 0,
        phase: "error",
        message: error instanceof Error ? error.message : "Download failed"
      });
      throw error;
    } finally {
      activeAbort = null;
      downloadInFlight = null;
    }
  })();
  return downloadInFlight;
}
const PLUGIN_HOST_PROTOCOL = 1;
function parsePluginHostLine(line) {
  const trimmed = line.trim();
  if (!trimmed) {
    return null;
  }
  try {
    const parsed = JSON.parse(trimmed);
    if (typeof parsed !== "object" || parsed === null || typeof parsed.id !== "string") {
      return null;
    }
    return parsed;
  } catch {
    return null;
  }
}
function createPluginHostRequest(cmd, extra = {}) {
  const id = typeof crypto !== "undefined" && typeof crypto.randomUUID === "function" ? crypto.randomUUID() : `req-${Date.now()}-${Math.random().toString(16).slice(2)}`;
  return { v: PLUGIN_HOST_PROTOCOL, id, cmd, ...extra };
}
const INSTRUMENT_HINTS = /synth|piano|organ|drum|kit|sampler|bass|lead|keys|instrument|kontakt|dexed|surge/i;
function defaultPluginScanRoots(platform = process.platform, home = homedir()) {
  if (platform === "darwin") {
    return [
      "/Library/Audio/Plug-Ins/VST3",
      join(home, "Library/Audio/Plug-Ins/VST3"),
      "/Library/Audio/Plug-Ins/Components",
      join(home, "Library/Audio/Plug-Ins/Components")
    ];
  }
  if (platform === "win32") {
    return ["C:\\Program Files\\Common Files\\VST3", join(home, "AppData\\Local\\Programs\\Common\\VST3")];
  }
  return [join(home, ".vst3"), "/usr/lib/vst3"];
}
function walkBundleNames(root, ext, acc) {
  if (!existsSync(root)) {
    return;
  }
  let entries = [];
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
    if (st.isDirectory() && !name.startsWith(".")) {
      walkBundleNames(full, ext, acc);
    }
  }
}
function classifyPlugin(fileName) {
  const isInstrument = INSTRUMENT_HINTS.test(fileName);
  return { isInstrument, category: isInstrument ? "Instrument" : "Effect" };
}
function scanPluginFilesystem(roots = defaultPluginScanRoots()) {
  const files = [];
  for (const root of roots) {
    walkBundleNames(root, ".vst3", files);
    walkBundleNames(root, ".component", files);
  }
  const seen = /* @__PURE__ */ new Set();
  const plugins = [];
  for (const path2 of files) {
    if (seen.has(path2)) {
      continue;
    }
    seen.add(path2);
    const base = path2.split(/[/\\]/).pop() ?? path2;
    const format = extname(path2).toLowerCase() === ".component" ? "au" : "vst3";
    const name = base.replace(/\.(vst3|component)$/i, "");
    const { isInstrument, category } = classifyPlugin(name);
    plugins.push({
      id: `${format}:${path2}`,
      name,
      vendor: "Unknown",
      category,
      format,
      path: path2,
      isInstrument
    });
  }
  plugins.sort((a, b) => a.name.localeCompare(b.name));
  return plugins;
}
const loadedSlots = /* @__PURE__ */ new Map();
let cachedPlugins = [];
let scanning = false;
let worker = null;
let hostKind = "none";
let nativeAudio = false;
const pending = /* @__PURE__ */ new Map();
let starting = null;
function sidecarDir() {
  try {
    if (app.isPackaged) {
      return join(process.resourcesPath, "sidecars", "pluginHost");
    }
  } catch {
  }
  const here = dirname(fileURLToPath(import.meta.url));
  return resolve(here, "../../../src/sidecars/pluginHost");
}
function juceBinaryPath() {
  const names = process.platform === "darwin" ? ["MelodexPluginHost", "MelodexPluginHost.app/Contents/MacOS/MelodexPluginHost"] : ["MelodexPluginHost.exe", "MelodexPluginHost"];
  const roots = [];
  try {
    if (app.isPackaged) roots.push(join(process.resourcesPath, "plugin-host"));
  } catch {
  }
  roots.push(resolve(process.cwd(), "native/plugin-host/build"));
  for (const root of roots) {
    for (const name of names) {
      const candidate = join(root, name);
      if (existsSync(candidate)) return candidate;
    }
  }
  return null;
}
function nodeSidecarPath() {
  return join(sidecarDir(), "host.mjs");
}
function rejectAll(error) {
  for (const [id, wait] of pending) {
    clearTimeout(wait.timer);
    wait.reject(error);
    pending.delete(id);
  }
}
function attachWorker(child, kind) {
  worker = child;
  hostKind = kind;
  nativeAudio = kind === "juce";
  let buffer = "";
  child.stdout.on("data", (chunk) => {
    buffer += chunk.toString("utf8");
    const lines = buffer.split("\n");
    buffer = lines.pop() ?? "";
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
  child.stderr.on("data", (chunk) => {
    console.warn("[PluginHost]", chunk.toString("utf8").slice(0, 400));
  });
  child.on("exit", (code) => {
    if (worker === child) {
      worker = null;
      loadedSlots.clear();
      rejectAll(new Error(`Plugin host exited (${code ?? "unknown"})`));
    }
  });
}
async function ensureWorker() {
  if (worker && !worker.killed) return;
  if (starting) {
    await starting;
    return;
  }
  starting = (async () => {
    const juce = juceBinaryPath();
    if (juce) {
      attachWorker(spawn(juce, ["--json"], { stdio: ["pipe", "pipe", "pipe"] }), "juce");
      return;
    }
    const script = nodeSidecarPath();
    if (!existsSync(script)) {
      hostKind = "none";
      throw new Error(`Plugin host sidecar missing at ${script}`);
    }
    attachWorker(
      spawn(process.execPath, [script], {
        stdio: ["pipe", "pipe", "pipe"],
        env: { ...process.env, ELECTRON_RUN_AS_NODE: "1" }
      }),
      "node"
    );
  })();
  try {
    await starting;
  } finally {
    starting = null;
  }
}
function send(request, timeoutMs = 15e3) {
  return new Promise((resolve2, reject) => {
    if (!worker?.stdin) {
      reject(new Error("Plugin host is not running."));
      return;
    }
    const timer = setTimeout(() => {
      pending.delete(request.id);
      reject(new Error(`Plugin host timed out on ${request.cmd}`));
    }, timeoutMs);
    pending.set(request.id, { resolve: resolve2, reject, timer });
    worker.stdin.write(`${JSON.stringify(request)}
`);
  });
}
function toScanned(plugin) {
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
async function scanPlugins() {
  scanning = true;
  try {
    await ensureWorker();
    const response = await send(createPluginHostRequest("scan"), 3e4);
    if (!response.ok) {
      throw new Error(response.error ?? "Scan failed");
    }
    cachedPlugins = (response.plugins ?? []).map(toScanned);
    if (cachedPlugins.length === 0) {
      cachedPlugins = scanPluginFilesystem().map(toScanned);
    }
    return cachedPlugins;
  } catch (error) {
    console.warn("[PluginHost] Scan falling back to filesystem:", error);
    cachedPlugins = scanPluginFilesystem().map(toScanned);
    return cachedPlugins;
  } finally {
    scanning = false;
  }
}
async function loadPlugin(trackId, slot) {
  try {
    await ensureWorker();
    const response = await send(
      createPluginHostRequest("load", {
        pluginId: slot.pluginId,
        path: slot.path,
        format: slot.format
      })
    );
    if (!response.ok || !response.instanceId) {
      return {
        success: false,
        error: response.error ?? "Load failed",
        slot: { ...slot, missing: true }
      };
    }
    if (slot.stateBlob) {
      await send(
        createPluginHostRequest("setState", {
          instanceId: response.instanceId,
          stateB64: slot.stateBlob
        })
      ).catch(() => void 0);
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
      error: error instanceof Error ? error.message : "Load failed",
      slot: { ...slot, missing: true }
    };
  }
}
async function unloadPlugin(slotId) {
  const info = loadedSlots.get(slotId);
  if (info && worker) {
    await send(createPluginHostRequest("unload", { instanceId: info.instanceId })).catch(() => void 0);
  }
  loadedSlots.delete(slotId);
}
async function setPluginParam(slotId, paramId, value) {
  const info = loadedSlots.get(slotId);
  if (!info) return;
  await send(
    createPluginHostRequest("setParam", { instanceId: info.instanceId, paramId, value })
  );
}
async function openPluginEditor(slotId) {
  const info = loadedSlots.get(slotId);
  if (!info) return { success: false, error: "Plugin is not loaded." };
  const response = await send(createPluginHostRequest("openEditor", { instanceId: info.instanceId }));
  return response.ok ? { success: true } : { success: false, ...response.error ? { error: response.error } : {} };
}
function getPluginState() {
  return {
    available: hostKind !== "none",
    hostKind,
    nativeAudio,
    scanning,
    loadedCount: loadedSlots.size,
    message: hostKind === "juce" ? "JUCE plugin host is running." : hostKind === "node" ? "Node scan host is running. Compile native/plugin-host for live VST/AU audio." : "Plugin host is not running."
  };
}
const AIROUTER_DEFAULT_BASE_URL = "https://api.airouter.in/v1";
const PLANNER_MAX_TOKENS = 2048;
const INTERPRETER_MAX_TOKENS = 4096;
const COMPOSER_MAX_TOKENS = 4096;
const COPILOT_MAX_TOKENS = 4096;
const AIROUTER_MAX_ATTEMPTS = 3;
const AIROUTER_BACKOFF_MS = [400, 800];
let runtimeTransport = null;
function configureAirouterRuntime(transport) {
  runtimeTransport = transport;
}
function isAirouterRuntimeActive() {
  return runtimeTransport !== null;
}
function getAirouterFetch() {
  return runtimeTransport?.fetchImpl;
}
const AIROUTER_DEFAULT_MODELS = {
  gemini: "google/gemini-2.5-flash",
  openai: "openai/gpt-5.2",
  anthropic: "anthropic/claude-sonnet-4"
};
const MODEL_ENV = {
  gemini: "AIROUTER_GEMINI_MODEL",
  openai: "AIROUTER_OPENAI_MODEL",
  anthropic: "AIROUTER_ANTHROPIC_MODEL"
};
function readAirouterEnv(key) {
  const value = process.env[key]?.trim();
  return value || void 0;
}
function getAirouterApiKey() {
  if (runtimeTransport) {
    return runtimeTransport.getKey();
  }
  return readAirouterEnv("AIROUTER_API_KEY") || readAirouterEnv("OPENAI_API_KEY");
}
function getAirouterBaseUrl() {
  if (runtimeTransport) {
    return runtimeTransport.getBaseUrl().replace(/\/$/, "");
  }
  const configured = readAirouterEnv("AIROUTER_BASE_URL") || readAirouterEnv("OPENAI_BASE_URL");
  if (configured) {
    return configured.replace(/\/$/, "");
  }
  return AIROUTER_DEFAULT_BASE_URL;
}
function isAirouterConfigured() {
  if (runtimeTransport?.isConfigured) {
    return runtimeTransport.isConfigured();
  }
  return Boolean(getAirouterApiKey());
}
function airouterNotConfiguredMessage() {
  if (runtimeTransport) {
    return "Sign in to use Cloud AI.";
  }
  return "AIRouter is not configured. Set AIROUTER_API_KEY in .env.";
}
function modelForProvider(provider, override) {
  const explicit = override?.trim();
  if (explicit) {
    return explicit;
  }
  const fromEnv = readAirouterEnv(MODEL_ENV[provider]);
  if (fromEnv) {
    return fromEnv;
  }
  return AIROUTER_DEFAULT_MODELS[provider];
}
function airouterProviderStatus() {
  const configured = isAirouterConfigured();
  return {
    gemini: configured,
    openai: configured,
    anthropic: configured
  };
}
class AirouterRequestError extends Error {
  status;
  retryable;
  constructor(message, status) {
    super(message);
    this.name = "AirouterRequestError";
    this.status = status;
    this.retryable = status === 429 || status === 500 || status === 502 || status === 503 || status === 504;
  }
}
const TRANSIENT_STATUS = /* @__PURE__ */ new Set([429, 500, 502, 503, 504]);
function defaultLog(entry) {
  console.log("[AIRouter]", {
    provider: entry.provider,
    model: entry.model,
    ok: entry.ok,
    status: entry.status,
    latencyMs: entry.latencyMs,
    retryCount: entry.retryCount
  });
}
function defaultSleep(ms) {
  return new Promise((resolve2) => {
    setTimeout(resolve2, ms);
  });
}
function parseRetryAfterMs(header) {
  if (!header) {
    return void 0;
  }
  const seconds = Number(header);
  if (Number.isFinite(seconds) && seconds > 0) {
    return Math.round(seconds * 1e3);
  }
  return void 0;
}
function backoffMs(attempt, retryAfterMs) {
  if (retryAfterMs !== void 0) {
    return Math.min(Math.max(retryAfterMs, 300), 3e3);
  }
  return AIROUTER_BACKOFF_MS[Math.min(attempt - 1, AIROUTER_BACKOFF_MS.length - 1)] ?? 800;
}
function isUnsupportedJsonObject(status, message) {
  if (status !== 400) {
    return false;
  }
  const lowered = message.toLowerCase();
  return lowered.includes("response_format") || lowered.includes("json_object") || lowered.includes("json mode") || lowered.includes("json_schema");
}
function textFromContent(content) {
  if (typeof content === "string") {
    return content;
  }
  if (Array.isArray(content)) {
    return content.map((part) => typeof part === "string" ? part : part?.text ?? "").join("\n");
  }
  return "";
}
function parseToolInput(raw) {
  try {
    const value = JSON.parse(raw || "{}");
    if (value && typeof value === "object" && !Array.isArray(value)) {
      return value;
    }
    return {};
  } catch {
    return {};
  }
}
function toolCallsFromMessage(toolCalls) {
  if (!Array.isArray(toolCalls)) {
    return [];
  }
  const out = [];
  for (const raw of toolCalls) {
    const item = raw;
    const id = typeof item.id === "string" ? item.id : "";
    const name = typeof item.function?.name === "string" ? item.function.name : "";
    if (!id || !name) {
      continue;
    }
    out.push({
      id,
      name,
      input: parseToolInput(item.function?.arguments ?? "{}")
    });
  }
  return out;
}
function toOpenAiTools(tools) {
  return tools.map((tool) => ({
    type: "function",
    function: {
      name: tool.name,
      description: tool.description ?? "",
      parameters: tool.input_schema
    }
  }));
}
function errorMessageForStatus(status, detail) {
  if (isAirouterRuntimeActive()) {
    if (status === 401 || status === 403) {
      return `Sign in to use Cloud AI.${detail}`;
    }
    if (status === 402) {
      return `You do not have enough credits for this Cloud AI request.${detail}`;
    }
    if (status === 429) {
      return `Cloud AI is rate-limited. Try again shortly.${detail}`;
    }
    if (status === 503) {
      return `Cloud AI is unavailable.${detail}`;
    }
    if (status === 504) {
      return `Cloud AI timed out.${detail}`;
    }
    return `Cloud AI request failed (${status}).${detail}`;
  }
  if (status === 401 || status === 403) {
    return `AIRouter API key is invalid or disabled. Update AIROUTER_API_KEY in .env.${detail}`;
  }
  if (status === 402) {
    return `AIRouter credits are insufficient.${detail}`;
  }
  if (status === 429) {
    return `AIRouter request failed with 429 (rate limit).${detail}`;
  }
  return `AIRouter request failed with ${status}.${detail}`;
}
function resultFromPayload(payload, fallbackModel) {
  const choice = payload.choices?.[0];
  const text = textFromContent(choice?.message?.content).trim();
  return {
    text,
    model: payload.model || fallbackModel,
    finishReason: choice?.finish_reason ?? null,
    toolCalls: toolCallsFromMessage(choice?.message?.tool_calls)
  };
}
async function readErrorDetail(response) {
  try {
    const payload = await response.json();
    const message = payload.error?.message ?? "";
    return message ? ` — ${message}` : "";
  } catch {
    return "";
  }
}
async function parseSseStream(response, onTextDelta) {
  if (!response.body) {
    throw new AirouterRequestError("AIRouter stream returned an empty body.", 502);
  }
  const reader = response.body.getReader();
  const decoder = new TextDecoder();
  let buffer = "";
  let text = "";
  let model = "";
  let finishReason = null;
  const toolAcc = /* @__PURE__ */ new Map();
  const consumeData = (data) => {
    if (!data || data === "[DONE]") {
      return;
    }
    let payload;
    try {
      payload = JSON.parse(data);
    } catch {
      return;
    }
    if (typeof payload.model === "string" && payload.model.length > 0) {
      model = payload.model;
    }
    const choice = payload.choices?.[0];
    if (!choice) {
      return;
    }
    if (choice.finish_reason) {
      finishReason = choice.finish_reason;
    }
    const deltaText = choice.delta?.content;
    if (typeof deltaText === "string" && deltaText.length > 0) {
      text += deltaText;
      onTextDelta?.(deltaText);
    }
    for (const call of choice.delta?.tool_calls ?? []) {
      const index = typeof call.index === "number" ? call.index : 0;
      const current = toolAcc.get(index) ?? { id: "", name: "", arguments: "" };
      if (typeof call.id === "string" && call.id.length > 0) {
        current.id = call.id;
      }
      if (typeof call.function?.name === "string" && call.function.name.length > 0) {
        current.name = call.function.name;
      }
      if (typeof call.function?.arguments === "string") {
        current.arguments += call.function.arguments;
      }
      toolAcc.set(index, current);
    }
  };
  while (true) {
    const { done, value } = await reader.read();
    if (done) {
      break;
    }
    buffer += decoder.decode(value, { stream: true });
    const blocks = buffer.split("\n\n");
    buffer = blocks.pop() ?? "";
    for (const block of blocks) {
      for (const line of block.split("\n")) {
        const trimmed = line.trim();
        if (trimmed.startsWith("data:")) {
          const data = trimmed.slice(5).trim();
          if (data === "[DONE]") {
            continue;
          }
          consumeData(data);
        }
      }
    }
  }
  if (buffer.trim()) {
    for (const line of buffer.split("\n")) {
      const trimmed = line.trim();
      if (trimmed.startsWith("data:")) {
        const data = trimmed.slice(5).trim();
        if (data !== "[DONE]") {
          consumeData(data);
        }
      }
    }
  }
  const toolCalls = [...toolAcc.entries()].sort((a, b) => a[0] - b[0]).map(([, call]) => ({
    id: call.id,
    name: call.name,
    input: parseToolInput(call.arguments)
  })).filter((call) => call.id && call.name);
  return {
    text: text.trim(),
    model,
    finishReason,
    toolCalls
  };
}
function buildRequestBody(request, useJsonObject, stream) {
  const body = {
    model: request.model,
    messages: request.messages,
    max_tokens: request.maxTokens,
    stream
  };
  if (typeof request.temperature === "number") {
    body.temperature = request.temperature;
  }
  if (useJsonObject) {
    body.response_format = { type: "json_object" };
  }
  if (request.tools && request.tools.length > 0) {
    body.tools = request.tools;
  }
  return body;
}
function createAirouterClient(deps = {}) {
  const fetchImpl2 = deps.fetchImpl ?? ((input, init) => {
    const runtimeFetch = getAirouterFetch();
    return (runtimeFetch ?? globalThis.fetch)(input, init);
  });
  const sleep = deps.sleep ?? defaultSleep;
  const nowMs = deps.nowMs ?? (() => Date.now());
  const log = deps.log ?? defaultLog;
  const getKey = deps.getKey ?? getAirouterApiKey;
  const getBaseUrl = deps.getBaseUrl ?? getAirouterBaseUrl;
  async function send2(request, stream) {
    const apiKey = getKey();
    if (!apiKey) {
      throw new AirouterRequestError(airouterNotConfiguredMessage(), 401);
    }
    const started = nowMs();
    let useJsonObject = Boolean(request.jsonObject) && !(request.tools && request.tools.length > 0);
    let lastStatus = null;
    let lastDetail = "";
    for (let attempt = 1; attempt <= AIROUTER_MAX_ATTEMPTS; attempt += 1) {
      let response;
      try {
        response = await fetchImpl2(`${getBaseUrl()}/chat/completions`, {
          method: "POST",
          headers: {
            "Content-Type": "application/json",
            Authorization: `Bearer ${apiKey}`
          },
          body: JSON.stringify(buildRequestBody(request, useJsonObject, stream))
        });
      } catch {
        lastStatus = 504;
        lastDetail = "";
        if (attempt < AIROUTER_MAX_ATTEMPTS) {
          await sleep(backoffMs(attempt));
          continue;
        }
        throw new AirouterRequestError(
          errorMessageForStatus(504, ""),
          504
        );
      }
      lastStatus = response.status;
      if (response.ok) {
        const result = stream ? await parseSseStream(response, request.onTextDelta) : resultFromPayload(await response.json(), request.model);
        log({
          provider: request.provider,
          model: request.model,
          ok: true,
          status: response.status,
          latencyMs: nowMs() - started,
          retryCount: attempt - 1
        });
        return {
          ...result,
          model: result.model || request.model
        };
      }
      const detail = await readErrorDetail(response);
      lastDetail = detail;
      if (useJsonObject && isUnsupportedJsonObject(response.status, detail)) {
        useJsonObject = false;
        continue;
      }
      if (response.status === 401 || response.status === 403) {
        log({
          provider: request.provider,
          model: request.model,
          ok: false,
          status: response.status,
          latencyMs: nowMs() - started,
          retryCount: attempt - 1
        });
        throw new AirouterRequestError(errorMessageForStatus(response.status, detail), response.status);
      }
      if (TRANSIENT_STATUS.has(response.status) && attempt < AIROUTER_MAX_ATTEMPTS) {
        const retryAfterMs = parseRetryAfterMs(response.headers.get("retry-after"));
        await sleep(backoffMs(attempt, retryAfterMs));
        continue;
      }
      log({
        provider: request.provider,
        model: request.model,
        ok: false,
        status: response.status,
        latencyMs: nowMs() - started,
        retryCount: attempt - 1
      });
      throw new AirouterRequestError(errorMessageForStatus(response.status, detail), response.status);
    }
    log({
      provider: request.provider,
      model: request.model,
      ok: false,
      status: lastStatus,
      latencyMs: nowMs() - started,
      retryCount: AIROUTER_MAX_ATTEMPTS - 1
    });
    throw new AirouterRequestError(
      errorMessageForStatus(lastStatus ?? 500, lastDetail),
      lastStatus ?? 500
    );
  }
  return {
    complete(request) {
      return send2(request, false);
    },
    completeStream(request) {
      return send2(request, true);
    }
  };
}
const defaultClient = createAirouterClient();
function completeChat(request) {
  return defaultClient.complete(request);
}
function completeChatStream(request) {
  return defaultClient.completeStream(request);
}
function toAirouterMessages(messages) {
  const out = [];
  for (const message of messages) {
    if (message.role !== "system" && message.role !== "user" && message.role !== "assistant" && message.role !== "tool") {
      continue;
    }
    const content = typeof message.content === "string" || message.content === null ? message.content : textFromContent(message.content);
    out.push({
      role: message.role,
      content,
      ...message.tool_calls && message.tool_calls.length > 0 ? { tool_calls: message.tool_calls } : {},
      ...typeof message.tool_call_id === "string" ? { tool_call_id: message.tool_call_id } : {}
    });
  }
  return out;
}
const INSTRUMENT_NAME_MAP = {
  tabla: { trackType: "percussion", name: "Tabla" },
  dholak: { trackType: "percussion", name: "Dholak" },
  sitar: { trackType: "lead", name: "Sitar" },
  sarangi: { trackType: "strings", name: "Sarangi" },
  bansuri: { trackType: "lead", name: "Bansuri" },
  tanpura: { trackType: "ambient", name: "Tanpura" },
  harmonium: { trackType: "piano", name: "Harmonium" },
  shehnai: { trackType: "lead", name: "Shehnai" },
  guitar: { trackType: "guitar", name: "Guitar" },
  acoustic_guitar: { trackType: "acoustic_guitar", name: "Acoustic Guitar" },
  electric_guitar: { trackType: "electric_guitar", name: "Electric Guitar" },
  piano: { trackType: "piano", name: "Piano" },
  rhodes: { trackType: "piano", name: "Rhodes" },
  synth: { trackType: "synth", name: "Synth" },
  pad: { trackType: "pads", name: "Pads" },
  pads: { trackType: "pads", name: "Pads" },
  strings: { trackType: "strings", name: "Strings" },
  violin: { trackType: "violin", name: "Violin" },
  cello: { trackType: "cello", name: "Cello" },
  flute: { trackType: "lead", name: "Flute" },
  brass: { trackType: "lead", name: "Brass" },
  sax: { trackType: "lead", name: "Saxophone" },
  saxophone: { trackType: "lead", name: "Saxophone" },
  lead: { trackType: "lead", name: "Lead" },
  pluck: { trackType: "pluck", name: "Pluck" },
  organ: { trackType: "organ", name: "Organ" },
  bass: { trackType: "bass", name: "Bass" },
  drums: { trackType: "drums", name: "Drums" },
  percussion: { trackType: "percussion", name: "Percussion" },
  ambient: { trackType: "ambient", name: "Ambient" },
  fx: { trackType: "fx", name: "FX" },
  vocals: { trackType: "vocals", name: "Vocals" },
  chords: { trackType: "piano", name: "Chords" },
  melody: { trackType: "lead", name: "Melody" }
};
function humanizeLabel(value) {
  return value.replace(/[_-]+/g, " ").replace(/\s+/g, " ").trim().replace(/\b\w/g, (char) => char.toUpperCase());
}
function normalizeTrackType(value) {
  if (typeof value !== "string") {
    return "other";
  }
  const lowered = value.toLowerCase();
  if (lowered.includes("electric guitar")) return "electric_guitar";
  if (lowered.includes("acoustic guitar")) return "acoustic_guitar";
  if (lowered.includes("bass guitar")) return "bass";
  if (lowered.includes("drum") || lowered.includes("beat")) return "drums";
  if (lowered.includes("perc") || lowered.includes("shaker") || lowered.includes("rim") || lowered.includes("tamb")) return "percussion";
  if (lowered.includes("tabla") || lowered.includes("dholak") || lowered.includes("dhol")) return "percussion";
  if (lowered.includes("bass")) return "bass";
  if (lowered.includes("violin")) return "violin";
  if (lowered.includes("cello")) return "cello";
  if (lowered.includes("organ")) return "organ";
  if (lowered.includes("harmonium")) return "piano";
  if (lowered.includes("pluck")) return "pluck";
  if (lowered.includes("piano") || lowered.includes("key") || lowered.includes("chord") || lowered.includes("rhodes") || lowered.includes("wurlitzer")) return "piano";
  if (lowered.includes("pad")) return "pads";
  if (lowered.includes("lead") || lowered.includes("melody") || lowered.includes("hook")) return "lead";
  if (lowered.includes("guitar") || lowered.includes("strum") || lowered.includes("pluck")) return "guitar";
  if (lowered.includes("sitar") || lowered.includes("bansuri") || lowered.includes("shehnai") || lowered.includes("sarangi")) return "lead";
  if (lowered.includes("string")) return "strings";
  if (lowered.includes("ambient") || lowered.includes("atmos") || lowered.includes("drone") || lowered.includes("tanpura")) return "ambient";
  if (lowered.includes("vocal")) return "vocals";
  if (lowered.includes("fx") || lowered.includes("texture")) return "fx";
  if (lowered.includes("synth")) return "synth";
  if (lowered.includes("flute") || lowered.includes("sax") || lowered.includes("brass")) return "lead";
  return "other";
}
function inferTrackRole(instrument) {
  const lowered = instrument.toLowerCase().replace(/[_-]/g, " ");
  const exactMatch = INSTRUMENT_NAME_MAP[lowered.replace(/\s+/g, "_")];
  if (exactMatch) {
    return exactMatch;
  }
  for (const [key, value] of Object.entries(INSTRUMENT_NAME_MAP)) {
    if (lowered.includes(key.replace(/_/g, " "))) {
      return value;
    }
  }
  return { trackType: normalizeTrackType(instrument), name: humanizeLabel(instrument) };
}
function resolveTrackTarget(target) {
  if (typeof target === "string" && target.trim()) {
    const inferred = inferTrackRole(target.trim());
    return { trackType: inferred.trackType, displayName: inferred.name };
  }
  if (typeof target === "object" && target !== null) {
    const obj = target;
    const typeSource = obj.type ?? obj.trackType ?? obj.instrument;
    const instrumentHint = typeof obj.instrumentHint === "string" ? obj.instrumentHint : void 0;
    if (typeof typeSource === "string" && typeSource.trim()) {
      const inferred = inferTrackRole(typeSource.trim());
      return {
        trackType: inferred.trackType,
        displayName: instrumentHint ? humanizeLabel(instrumentHint) : inferred.name,
        ...instrumentHint ? { instrumentHint } : {}
      };
    }
    if (instrumentHint) {
      const inferred = inferTrackRole(instrumentHint);
      return {
        trackType: inferred.trackType,
        displayName: humanizeLabel(instrumentHint),
        instrumentHint
      };
    }
  }
  return { trackType: "other" };
}
function resolveTrackReferenceFromParameters(parameters) {
  if (typeof parameters.trackType === "string" && parameters.trackType.trim()) {
    const resolved = resolveTrackTarget(parameters.trackType);
    if (typeof parameters.trackName === "string" && parameters.trackName.trim()) {
      return { ...resolved, displayName: parameters.trackName.trim() };
    }
    return resolved;
  }
  if (parameters.instrument !== void 0) {
    const resolved = resolveTrackTarget(parameters.instrument);
    if (typeof parameters.trackName === "string" && parameters.trackName.trim()) {
      return { ...resolved, displayName: parameters.trackName.trim() };
    }
    return resolved;
  }
  if (typeof parameters.trackName === "string" && parameters.trackName.trim()) {
    return resolveTrackTarget(parameters.trackName);
  }
  return { trackType: "other" };
}
function normalizeInstrumentActionParameters(parameters) {
  const resolved = resolveTrackReferenceFromParameters(parameters);
  const normalized = { ...parameters };
  if (resolved.trackType !== "other") {
    normalized.trackType = resolved.trackType;
  }
  if (resolved.displayName && typeof normalized.trackName !== "string") {
    normalized.trackName = resolved.displayName;
  }
  if (resolved.instrumentHint) {
    normalized.instrumentHint = resolved.instrumentHint;
  }
  if (typeof parameters.instrument === "object" && parameters.instrument !== null) {
    const instrument = parameters.instrument;
    if (typeof instrument.style === "string" && typeof normalized.style !== "string") {
      normalized.style = instrument.style;
    }
    if (typeof instrument.sync === "string" && typeof normalized.sync !== "string") {
      normalized.sync = instrument.sync;
    }
    if (typeof instrument.density === "number" && typeof normalized.noteDensity !== "number") {
      normalized.noteDensity = instrument.density;
    }
    if (typeof instrument.voicing === "string" && typeof normalized.voicing !== "string") {
      normalized.voicing = instrument.voicing;
    }
  }
  return normalized;
}
function extractCurrentUserRequest(prompt) {
  const marker = "Current user request:\n";
  const index = prompt.lastIndexOf(marker);
  return index >= 0 ? prompt.slice(index + marker.length) : prompt;
}
function trackRole(track) {
  if (track.role) {
    return track.role;
  }
  if (track.type === "lead" || track.type === "synth_lead" || /\b(melody|lead)\b/i.test(track.name)) {
    return "melody";
  }
  return inferTrackRole(track.name).trackType === "other" ? track.type : inferTrackRole(track.name).trackType;
}
function buildInterpreterProjectContext(project) {
  const tracks = project.tracks.map((track) => {
    const clips = getTrackClips(track);
    const occupancy = clips.map((clip) => ({
      ...clip.sectionId ? { sectionId: clip.sectionId } : {},
      ...clip.section ? { section: clip.section } : {},
      startBar: clip.startBar,
      length: clip.length ?? clip.lengthBars ?? 1,
      noteCount: clip.notes.length
    }));
    return {
      id: track.id,
      name: track.name,
      type: track.type,
      role: trackRole(track),
      muted: track.muted,
      noteCount: clips.reduce((sum, clip) => sum + clip.notes.length, 0),
      occupancy
    };
  });
  const layersByType = {};
  for (const track of tracks) {
    const bucket = layersByType[track.type] ?? [];
    bucket.push({ id: track.id, name: track.name });
    layersByType[track.type] = bucket;
  }
  const occupancyBySection = {};
  for (const section of project.arrangement) {
    const occupants = [];
    for (const track of tracks) {
      const notesInSection = track.occupancy.filter((clip) => clip.sectionId === section.id || clip.section === section.type).reduce((sum, clip) => sum + clip.noteCount, 0);
      if (notesInSection > 0) {
        occupants.push({
          trackId: track.id,
          name: track.name,
          type: track.type,
          noteCount: notesInSection
        });
      }
    }
    occupancyBySection[section.id] = occupants;
  }
  const meta = project.metadata ?? {};
  return {
    name: project.name,
    bpm: project.bpm,
    key: project.key,
    timeSignature: project.timeSignature,
    durationBars: project.durationBars ?? 16,
    ...meta.style !== void 0 ? { style: meta.style } : {},
    ...meta.mood !== void 0 ? { mood: meta.mood } : {},
    ...typeof meta.intensity === "number" ? { intensity: meta.intensity } : {},
    ...typeof meta.noteDensity === "number" ? { noteDensity: meta.noteDensity } : {},
    ...Array.isArray(meta.chordProgression) ? { chordProgression: meta.chordProgression } : {},
    arrangement: project.arrangement.map((section) => ({
      id: section.id,
      type: section.type,
      startBar: section.startBar,
      endBar: section.startBar + section.length,
      length: section.length
    })),
    tracks,
    layersByType,
    occupancyBySection
  };
}
function readAllowedBarRange(parameters) {
  const nested = parameters.allowedBarRange;
  if (nested && typeof nested === "object" && !Array.isArray(nested)) {
    const record = nested;
    const startBar2 = typeof record.startBar === "number" ? record.startBar : void 0;
    const endBar = typeof record.endBar === "number" ? record.endBar : void 0;
    if (typeof startBar2 === "number" && typeof endBar === "number" && endBar > startBar2) {
      return { startBar: startBar2, endBar };
    }
  }
  const startBar = typeof parameters.barStart === "number" ? parameters.barStart : void 0;
  const endRaw = typeof parameters.barEnd === "number" ? parameters.barEnd : void 0;
  if (typeof startBar === "number" && typeof endRaw === "number" && endRaw > startBar) {
    return { startBar, endBar: endRaw };
  }
  return void 0;
}
function barsFromRange(range) {
  const bars = [];
  for (let bar = range.startBar; bar < range.endBar; bar += 1) {
    bars.push(bar);
  }
  return bars;
}
const AMBIGUOUS_PROMPT_RE = /^(do something(?:\s+with\s+(?:this|that|it))?|make it (?:better|cool(?:er)?|nice|good)|fix (?:this|it)|whatever|idk|not sure|change the middle|edit the middle)\.?$/i;
function isAmbiguousEditPrompt(prompt) {
  const t = extractCurrentUserRequest(prompt).trim();
  if (t.length === 0) {
    return true;
  }
  return AMBIGUOUS_PROMPT_RE.test(t);
}
function clarificationExplanation() {
  return "I need a more specific edit. Tell me which track or section to change, and whether to add a new layer or modify something that already exists. For example: “add strings to the intro”, “make the chorus punchier”, or “make the bass follow the piano”.";
}
function applyClarificationResponse(response) {
  return {
    ...response,
    actions: [],
    changes: [],
    affectedTracks: [],
    affectedBars: [],
    explanation: clarificationExplanation(),
    warnings: [...response.warnings ?? [], "needs_clarification"]
  };
}
const NEW_SONG_EXPLICIT_PHRASES = [
  "create a new song",
  "start a new track",
  "generate a new song",
  "reset project",
  "new project",
  "new beat",
  "make a new track",
  "make a new beat",
  "new arrangement"
];
function isExplicitNewSongPrompt(prompt) {
  const lowered = prompt.toLowerCase();
  return NEW_SONG_EXPLICIT_PHRASES.some((phrase) => lowered.includes(phrase));
}
function normalize(text) {
  return text.trim().toLowerCase();
}
const MUSICAL_WORK_NOUN = "beat|song|music|track|project|arrangement|jam|loop|melody|hook|riff|tune|instrumental|soundtrack|groove|demo";
function wantsCreateSong(t) {
  return /\b(create|make|generate|build|start|compose|sketch|produce)\b/.test(t) && new RegExp(`\\b(?:${MUSICAL_WORK_NOUN})\\b`).test(t);
}
function promptWantsCreateSong(prompt) {
  return wantsCreateSong(normalize(prompt));
}
const NEW_SONG_WORK_RE = /\b(generate|create|compose|produce|make|build|sketch)\s+(?:me\s+)?(?:(?:a|an|some)\s+)?(?:[\w'-]+(?:\s+[\w'-]+){0,4}\s+)?(beat|song|music|melody|hook|riff|tune|instrumental|soundtrack|groove|lead|solo)\b/;
const GENERATE_GENRE_RE = /\b(generate|create|compose|produce|build|sketch)\s+(?:me\s+)?(?:(?:a|an|some)\s+)?(?:[\w'-]+\s+){0,4}(lo-?fi|hip-?hop|rock|jazz|edm|cinematic|ambient|pop|metal|funk|indie|r&b|rnb|soul|house|trap)\b/;
function isExplicitNewSongGenerationPrompt(prompt) {
  const t = prompt.trim().toLowerCase();
  if (t.length === 0) {
    return false;
  }
  if (NEW_SONG_WORK_RE.test(t) || GENERATE_GENRE_RE.test(t)) {
    return true;
  }
  return isExplicitNewSongPrompt(prompt);
}
function isEmptyProjectCreateSongPrompt(prompt) {
  return promptWantsCreateSong(prompt) || isExplicitNewSongGenerationPrompt(prompt);
}
const GM_FAMILY_ORDER = [
  "Piano",
  "Chromatic Percussion",
  "Organ",
  "Guitar",
  "Bass",
  "Strings",
  "Ensemble",
  "Brass",
  "Reed",
  "Pipe",
  "Synth Lead",
  "Synth Pad",
  "Synth Effects",
  "Ethnic",
  "Percussive",
  "Sound Effects"
];
const FAMILY_RANGES = {
  Piano: { minNote: 21, maxNote: 108, minVelocity: 20, maxVelocity: 127 },
  "Chromatic Percussion": { minNote: 48, maxNote: 96, minVelocity: 35, maxVelocity: 127 },
  Organ: { minNote: 36, maxNote: 96, minVelocity: 25, maxVelocity: 127 },
  Guitar: { minNote: 40, maxNote: 88, minVelocity: 30, maxVelocity: 127 },
  Bass: { minNote: 28, maxNote: 67, minVelocity: 25, maxVelocity: 127 },
  Strings: { minNote: 55, maxNote: 96, minVelocity: 32, maxVelocity: 127 },
  Ensemble: { minNote: 48, maxNote: 96, minVelocity: 32, maxVelocity: 127 },
  Brass: { minNote: 48, maxNote: 96, minVelocity: 35, maxVelocity: 127 },
  Reed: { minNote: 50, maxNote: 96, minVelocity: 35, maxVelocity: 127 },
  Pipe: { minNote: 60, maxNote: 96, minVelocity: 30, maxVelocity: 127 },
  "Synth Lead": { minNote: 36, maxNote: 108, minVelocity: 40, maxVelocity: 127 },
  "Synth Pad": { minNote: 36, maxNote: 96, minVelocity: 25, maxVelocity: 115 },
  "Synth Effects": { minNote: 36, maxNote: 96, minVelocity: 40, maxVelocity: 127 },
  Ethnic: { minNote: 48, maxNote: 96, minVelocity: 35, maxVelocity: 127 },
  Percussive: { minNote: 60, maxNote: 96, minVelocity: 40, maxVelocity: 127 },
  "Sound Effects": { minNote: 0, maxNote: 127, minVelocity: 40, maxVelocity: 127 }
};
const GM_PROGRAM_NAMES = [
  "Acoustic Grand Piano",
  "Bright Acoustic Piano",
  "Electric Grand Piano",
  "Honky-tonk Piano",
  "Electric Piano 1",
  "Electric Piano 2",
  "Harpsichord",
  "Clavi",
  "Celesta",
  "Glockenspiel",
  "Music Box",
  "Vibraphone",
  "Marimba",
  "Xylophone",
  "Tubular Bells",
  "Dulcimer",
  "Drawbar Organ",
  "Percussive Organ",
  "Rock Organ",
  "Church Organ",
  "Reed Organ",
  "Accordion",
  "Harmonica",
  "Tango Accordion",
  "Acoustic Guitar (nylon)",
  "Acoustic Guitar (steel)",
  "Electric Guitar (jazz)",
  "Electric Guitar (clean)",
  "Electric Guitar (muted)",
  "Overdriven Guitar",
  "Distortion Guitar",
  "Guitar Harmonics",
  "Acoustic Bass",
  "Electric Bass (finger)",
  "Electric Bass (pick)",
  "Fretless Bass",
  "Slap Bass 1",
  "Slap Bass 2",
  "Synth Bass 1",
  "Synth Bass 2",
  "Violin",
  "Viola",
  "Cello",
  "Contrabass",
  "Tremolo Strings",
  "Pizzicato Strings",
  "Orchestral Harp",
  "Timpani",
  "String Ensemble 1",
  "String Ensemble 2",
  "Synth Strings 1",
  "Synth Strings 2",
  "Choir Aahs",
  "Voice Oohs",
  "Synth Voice",
  "Orchestra Hit",
  "Trumpet",
  "Trombone",
  "Tuba",
  "Muted Trumpet",
  "French Horn",
  "Brass Section",
  "Synth Brass 1",
  "Synth Brass 2",
  "Soprano Sax",
  "Alto Sax",
  "Tenor Sax",
  "Baritone Sax",
  "Oboe",
  "English Horn",
  "Bassoon",
  "Clarinet",
  "Piccolo",
  "Flute",
  "Recorder",
  "Pan Flute",
  "Blown Bottle",
  "Shakuhachi",
  "Whistle",
  "Ocarina",
  "Lead 1 (square)",
  "Lead 2 (sawtooth)",
  "Lead 3 (calliope)",
  "Lead 4 (chiff)",
  "Lead 5 (charang)",
  "Lead 6 (voice)",
  "Lead 7 (fifths)",
  "Lead 8 (bass + lead)",
  "Pad 1 (new age)",
  "Pad 2 (warm)",
  "Pad 3 (polysynth)",
  "Pad 4 (choir)",
  "Pad 5 (bowed)",
  "Pad 6 (metallic)",
  "Pad 7 (halo)",
  "Pad 8 (sweep)",
  "FX 1 (rain)",
  "FX 2 (soundtrack)",
  "FX 3 (crystal)",
  "FX 4 (atmosphere)",
  "FX 5 (brightness)",
  "FX 6 (goblins)",
  "FX 7 (echoes)",
  "FX 8 (sci-fi)",
  "Sitar",
  "Banjo",
  "Shamisen",
  "Koto",
  "Kalimba",
  "Bagpipe",
  "Fiddle",
  "Shanai",
  "Tinkle Bell",
  "Agogo",
  "Steel Drums",
  "Woodblock",
  "Taiko Drum",
  "Melodic Tom",
  "Synth Drum",
  "Reverse Cymbal",
  "Guitar Fret Noise",
  "Breath Noise",
  "Seashore",
  "Bird Tweet",
  "Telephone Ring",
  "Helicopter",
  "Applause",
  "Gunshot"
];
const NOTE_RANGE_OVERRIDES = {
  40: { minNote: 55, maxNote: 103 },
  43: { minNote: 28, maxNote: 67 },
  46: { minNote: 23, maxNote: 103 },
  47: { minNote: 43, maxNote: 77 },
  56: { minNote: 55, maxNote: 95 },
  57: { minNote: 40, maxNote: 72 },
  58: { minNote: 22, maxNote: 58 },
  72: { minNote: 74, maxNote: 108 },
  73: { minNote: 60, maxNote: 96 },
  104: { minNote: 60, maxNote: 96 },
  105: { minNote: 52, maxNote: 76 },
  116: { minNote: 36, maxNote: 76 },
  117: { minNote: 36, maxNote: 76 },
  118: { minNote: 36, maxNote: 76 },
  119: { minNote: 55, maxNote: 55 },
  120: { minNote: 56, maxNote: 88 },
  121: { minNote: 36, maxNote: 96 },
  122: { minNote: 36, maxNote: 96 },
  123: { minNote: 60, maxNote: 96 },
  124: { minNote: 36, maxNote: 96 },
  125: { minNote: 36, maxNote: 96 },
  126: { minNote: 36, maxNote: 96 },
  127: { minNote: 36, maxNote: 96 }
};
const VELOCITY_OVERRIDES = {
  119: { minVelocity: 60, maxVelocity: 127 },
  120: { minVelocity: 24, maxVelocity: 127 },
  121: { minVelocity: 24, maxVelocity: 120 },
  122: { minVelocity: 16, maxVelocity: 127 },
  126: { minVelocity: 48, maxVelocity: 127 },
  127: { minVelocity: 64, maxVelocity: 127 }
};
function buildMelodicEntries() {
  if (GM_PROGRAM_NAMES.length !== 128) {
    throw new Error(`Expected 128 GM programs, got ${GM_PROGRAM_NAMES.length}.`);
  }
  return GM_PROGRAM_NAMES.map((name, gmProgram) => {
    const family = GM_FAMILY_ORDER[Math.floor(gmProgram / 8)];
    const base = FAMILY_RANGES[family];
    const noteOverride = NOTE_RANGE_OVERRIDES[gmProgram];
    const velOverride = VELOCITY_OVERRIDES[gmProgram];
    const minNote = noteOverride?.minNote ?? base.minNote;
    const maxNote = noteOverride?.maxNote ?? base.maxNote;
    const minVelocity = velOverride?.minVelocity ?? base.minVelocity;
    const maxVelocity = velOverride?.maxVelocity ?? base.maxVelocity;
    return {
      id: `gm-${gmProgram.toString().padStart(3, "0")}`,
      name,
      family,
      gmProgram,
      sf3PresetNumber: gmProgram,
      minNote,
      maxNote,
      minVelocity,
      maxVelocity,
      description: `General MIDI program ${gmProgram}: ${name}. ${family} preset (bank 0); sf3 preset index matches gmProgram for MuseScore_General.`
    };
  });
}
const GM_MELODIC_INSTRUMENTS = buildMelodicEntries();
new Map(
  GM_MELODIC_INSTRUMENTS.map((e) => [e.gmProgram, e])
);
const GM_LIBRARY_PROGRAM_MAX = 119;
function isGmLibraryProgram(program) {
  return Number.isInteger(program) && program >= 0 && program <= GM_LIBRARY_PROGRAM_MAX;
}
const GM_LIBRARY_INSTRUMENTS = GM_MELODIC_INSTRUMENTS.filter(
  (entry) => isGmLibraryProgram(entry.gmProgram)
);
const LEGACY_INSTRUMENT_IDS = [
  "acoustic_grand_piano",
  "electric_bass_finger",
  "pad_2_warm",
  "string_ensemble_1",
  "acoustic_guitar_nylon",
  "electric_guitar_clean",
  "choir_aahs",
  "fx_4_atmosphere",
  "synth_drum",
  "fallback_drums",
  "fallback_bass",
  "fallback_piano",
  "fallback_pad",
  "fallback_lead",
  "fallback_percussion",
  "fallback_strings",
  "fallback_guitar",
  "fallback_ambient",
  "fallback_vocals",
  "fallback_fx",
  "fallback_generic",
  "fx_pad",
  "fx_riser",
  "vinylKit",
  "dustyDrums",
  "lofiBreakbeat",
  "lofiSubBass",
  "warmTapeBass",
  "rhodes",
  "detunedPiano",
  "feltPiano",
  "warmPad",
  "analogPad",
  "tapePad",
  "jazzGuitar",
  "lofiBell",
  "softLead",
  "vinylNoise",
  "tapeHiss",
  "rainAmbience",
  "tabla",
  "dholak",
  "mridangam",
  "ghatam",
  "kanjira",
  "bollywoodStrings",
  "indianViolin",
  "sarangi",
  "tanpura",
  "bansuriFlute",
  "shehnai",
  "sitar",
  "santoor",
  "acousticBollywoodGuitar",
  "harmonium",
  "cinematicDrums",
  "epicTaikos",
  "hybridDrums",
  "lowStrings",
  "highStrings",
  "stringEnsemble",
  "stringStaccato",
  "cinematicBrass",
  "hornEnsemble",
  "maleChoir",
  "femaleChoir",
  "darkPad",
  "atmosPad",
  "evolvingPad",
  "impactBoom",
  "riser",
  "reverseHit",
  "trapKit",
  "boomBapKit",
  "808Drums",
  "808Bass",
  "distortedSub",
  "slideBass",
  "trapLead",
  "bellLead",
  "squareLead",
  "hiphopKeys",
  "darkTrapPad",
  "vintagePad",
  "edmKick",
  "houseKit",
  "bigRoomKit",
  "futureBass",
  "sawBass",
  "reeseBass",
  "supersawLead",
  "pluckyLead",
  "festivalLead",
  "sidechainPad",
  "airyPad",
  "jazzBrushKit",
  "swingKit",
  "uprightBass",
  "grandPiano",
  "jazzPiano",
  "hollowBodyGuitar",
  "saxophone",
  "trumpet",
  "trombone",
  "organ",
  "rockKit",
  "arenaDrums",
  "rockBass",
  "distortedGuitar",
  "leadElectricGuitar",
  "rhythmElectricGuitar",
  "rockOrgan",
  "synthLead",
  "ambientPad",
  "spacePad",
  "shimmerPad",
  "granularPad",
  "windTexture",
  "oceanWaves",
  "spaceDrone",
  "atmosDrone",
  "djembe",
  "udu",
  "cajon",
  "koto",
  "erhu",
  "oud",
  "balalaika",
  "panFlute",
  "synth_poly",
  "ambient_space",
  "fx_noise"
];
const INSTRUMENT_GROUPS = [
  {
    category: "piano",
    prefix: "piano",
    programBase: 0,
    names: ["grand", "felt", "lofi", "upright", "bright", "mellow", "neo", "cinematic"]
  },
  {
    category: "bass",
    prefix: "bass",
    programBase: 32,
    names: ["finger", "pick", "sub", "analog", "acid", "deep", "round", "slide"]
  },
  {
    category: "guitar",
    prefix: "guitar",
    programBase: 24,
    names: ["clean", "acoustic", "jazz", "muted", "chorus", "dream", "nylon", "electric"]
  },
  {
    category: "synth",
    prefix: "synth",
    programBase: 80,
    names: ["analog", "retro", "digital", "hybrid", "mono", "poly", "vintage", "metallic"]
  },
  {
    category: "pads",
    prefix: "pad",
    programBase: 88,
    names: ["analog", "dream", "warm", "choir", "shimmer", "glass", "motion", "cloud"]
  },
  {
    category: "strings",
    prefix: "strings",
    programBase: 48,
    names: ["ensemble", "chamber", "cinematic", "legato", "staccato", "velvet", "swarm", "lyric"]
  },
  {
    category: "brass",
    prefix: "brass",
    programBase: 56,
    names: ["section", "horns", "trumpet", "trombone", "epic", "warm", "punch", "muted"]
  },
  {
    category: "leads",
    prefix: "lead",
    programBase: 80,
    names: ["saw", "square", "analog", "fusion", "bell", "glass", "mono", "wide"]
  },
  {
    category: "plucks",
    prefix: "pluck",
    programBase: 8,
    names: ["soft", "bright", "harp", "marimba", "digital", "analog", "wood", "crystal"]
  },
  {
    category: "ambient",
    prefix: "ambient",
    programBase: 88,
    names: ["air", "texture", "drone", "mist", "space", "haze", "bloom", "echo"]
  },
  {
    category: "fx",
    prefix: "fx",
    programBase: 96,
    names: ["riser", "impact", "sweep", "noise", "spark", "fall", "reverse", "glitch"]
  },
  {
    category: "drums",
    prefix: "drum",
    programBase: 0,
    isPercussion: true,
    names: ["lofi", "trap", "acoustic", "boom", "break", "room", "house", "vintage"]
  },
  {
    category: "percussion",
    prefix: "percussion",
    programBase: 0,
    isPercussion: true,
    names: ["shaker", "tambourine", "hand", "claves", "bongo", "conga", "tabla", "wood"]
  }
];
function titleCase(value) {
  return value.split(/[_-]/g).map((part) => part.charAt(0).toUpperCase() + part.slice(1)).join(" ");
}
function createDefinition(group, name, index) {
  const id = `${group.prefix}_${name}`;
  const isPercussion = "isPercussion" in group && group.isPercussion === true;
  return {
    id,
    name: `${titleCase(name)} ${titleCase(group.prefix)}`,
    type: "soundfont",
    category: group.category,
    programNumber: isPercussion ? 0 : Math.min(127, group.programBase + index),
    ...isPercussion ? { isPercussion: true } : {}
  };
}
const instrumentDefinitions = INSTRUMENT_GROUPS.flatMap(
  (group) => group.names.map((name, index) => createDefinition(group, name, index))
);
const generatedInstrumentRegistry = Object.fromEntries(
  instrumentDefinitions.map((definition) => [definition.id, definition])
);
function gmFamilyToPlaybackCategory(family) {
  switch (family) {
    case "Piano":
    case "Organ":
      return "piano";
    case "Chromatic Percussion":
      return "plucks";
    case "Guitar":
      return "guitar";
    case "Bass":
      return "bass";
    case "Strings":
    case "Ensemble":
      return "strings";
    case "Brass":
      return "brass";
    case "Reed":
    case "Pipe":
    case "Synth Lead":
    case "Ethnic":
      return "leads";
    case "Synth Pad":
      return "pads";
    case "Synth Effects":
    case "Sound Effects":
      return "fx";
    case "Percussive":
      return "percussion";
    default:
      return "synth";
  }
}
const gmLibraryDefinitions = GM_LIBRARY_INSTRUMENTS.map((entry) => ({
  id: entry.id,
  name: entry.name,
  type: "soundfont",
  category: gmFamilyToPlaybackCategory(entry.family),
  programNumber: entry.gmProgram
}));
const LEGACY_INSTRUMENT_DEFINITIONS = {
  rhodes: { id: "rhodes", name: "Rhodes", type: "soundfont", category: "piano", programNumber: 4 },
  vinylKit: { id: "vinylKit", name: "Vinyl Kit", type: "soundfont", category: "drums", programNumber: 0, isPercussion: true },
  dustyDrums: { id: "dustyDrums", name: "Dusty Drums", type: "soundfont", category: "drums", programNumber: 0, isPercussion: true },
  lofiBreakbeat: { id: "lofiBreakbeat", name: "Lo-Fi Breakbeat", type: "soundfont", category: "drums", programNumber: 0, isPercussion: true },
  warmPad: { id: "warmPad", name: "Warm Pad", type: "soundfont", category: "pads", programNumber: 89 },
  analogPad: { id: "analogPad", name: "Analog Pad", type: "soundfont", category: "pads", programNumber: 88 },
  tapePad: { id: "tapePad", name: "Tape Pad", type: "soundfont", category: "pads", programNumber: 89 },
  fx_pad: { id: "fx_pad", name: "FX Pad", type: "soundfont", category: "pads", programNumber: 89 },
  fx_riser: { id: "fx_riser", name: "FX Riser", type: "soundfont", category: "pads", programNumber: 89 },
  fallback_fx: { id: "fallback_fx", name: "FX Pad", type: "soundfont", category: "pads", programNumber: 89 },
  fallback_pad: { id: "fallback_pad", name: "Pad", type: "soundfont", category: "pads", programNumber: 88 },
  vinylNoise: { id: "vinylNoise", name: "Vinyl Noise", type: "soundfont", category: "ambient", programNumber: 97 },
  tapeHiss: { id: "tapeHiss", name: "Tape Hiss", type: "soundfont", category: "ambient", programNumber: 97 },
  rainAmbience: { id: "rainAmbience", name: "Rain Ambience", type: "soundfont", category: "ambient", programNumber: 97 },
  jazzGuitar: { id: "jazzGuitar", name: "Jazz Guitar", type: "soundfont", category: "guitar", programNumber: 26 },
  lofiBell: { id: "lofiBell", name: "Lo-Fi Bell", type: "soundfont", category: "leads", programNumber: 98 },
  softLead: { id: "softLead", name: "Soft Lead", type: "soundfont", category: "leads", programNumber: 80 },
  detunedPiano: { id: "detunedPiano", name: "Detuned Piano", type: "soundfont", category: "piano", programNumber: 1 },
  feltPiano: { id: "feltPiano", name: "Felt Piano", type: "soundfont", category: "piano", programNumber: 0 },
  grandPiano: { id: "grandPiano", name: "Grand Piano", type: "soundfont", category: "piano", programNumber: 0 },
  jazzPiano: { id: "jazzPiano", name: "Jazz Piano", type: "soundfont", category: "piano", programNumber: 2 },
  harmonium: { id: "harmonium", name: "Harmonium", type: "soundfont", category: "piano", programNumber: 19 },
  organ: { id: "organ", name: "Organ", type: "soundfont", category: "piano", programNumber: 16 },
  rockOrgan: { id: "rockOrgan", name: "Rock Organ", type: "soundfont", category: "piano", programNumber: 17 },
  hiphopKeys: { id: "hiphopKeys", name: "Hip Hop Keys", type: "soundfont", category: "piano", programNumber: 5 },
  uprightBass: { id: "uprightBass", name: "Upright Bass", type: "soundfont", category: "bass", programNumber: 32 },
  lofiSubBass: { id: "lofiSubBass", name: "Lo-Fi Sub Bass", type: "soundfont", category: "bass", programNumber: 38 },
  warmTapeBass: { id: "warmTapeBass", name: "Warm Tape Bass", type: "soundfont", category: "bass", programNumber: 33 },
  "808Bass": { id: "808Bass", name: "808 Bass", type: "soundfont", category: "bass", programNumber: 38 },
  distortedSub: { id: "distortedSub", name: "Distorted Sub", type: "soundfont", category: "bass", programNumber: 39 },
  slideBass: { id: "slideBass", name: "Slide Bass", type: "soundfont", category: "bass", programNumber: 38 },
  futureBass: { id: "futureBass", name: "Future Bass", type: "soundfont", category: "bass", programNumber: 39 },
  sawBass: { id: "sawBass", name: "Saw Bass", type: "soundfont", category: "bass", programNumber: 38 },
  reeseBass: { id: "reeseBass", name: "Reese Bass", type: "soundfont", category: "bass", programNumber: 39 },
  tabla: { id: "tabla", name: "Tabla", type: "soundfont", category: "percussion", programNumber: 0, isPercussion: true },
  dholak: { id: "dholak", name: "Dholak", type: "soundfont", category: "percussion", programNumber: 0, isPercussion: true },
  mridangam: { id: "mridangam", name: "Mrídangam", type: "soundfont", category: "percussion", programNumber: 0, isPercussion: true },
  ghatam: { id: "ghatam", name: "Ghatam", type: "soundfont", category: "percussion", programNumber: 0, isPercussion: true },
  kanjira: { id: "kanjira", name: "Kanjira", type: "soundfont", category: "percussion", programNumber: 0, isPercussion: true },
  indianViolin: { id: "indianViolin", name: "Indian Violin", type: "soundfont", category: "strings", programNumber: 40 },
  stringEnsemble: { id: "stringEnsemble", name: "String Ensemble", type: "soundfont", category: "strings", programNumber: 48 },
  lowStrings: { id: "lowStrings", name: "Low Strings", type: "soundfont", category: "strings", programNumber: 42 },
  highStrings: { id: "highStrings", name: "High Strings", type: "soundfont", category: "strings", programNumber: 40 },
  stringStaccato: { id: "stringStaccato", name: "String Staccato", type: "soundfont", category: "strings", programNumber: 45 },
  bollywoodStrings: { id: "bollywoodStrings", name: "Bollywood Strings", type: "soundfont", category: "strings", programNumber: 48 },
  cinematicBrass: { id: "cinematicBrass", name: "Cinematic Brass", type: "soundfont", category: "brass", programNumber: 61 },
  hornEnsemble: { id: "hornEnsemble", name: "Horn Ensemble", type: "soundfont", category: "brass", programNumber: 60 },
  trumpet: { id: "trumpet", name: "Trumpet", type: "soundfont", category: "brass", programNumber: 56 },
  trombone: { id: "trombone", name: "Trombone", type: "soundfont", category: "brass", programNumber: 57 },
  saxophone: { id: "saxophone", name: "Saxophone", type: "soundfont", category: "leads", programNumber: 64 },
  maleChoir: { id: "maleChoir", name: "Male Choir", type: "soundfont", category: "pads", programNumber: 91 },
  femaleChoir: { id: "femaleChoir", name: "Female Choir", type: "soundfont", category: "pads", programNumber: 92 },
  bansuriFlute: { id: "bansuriFlute", name: "Bansuri Flute", type: "soundfont", category: "leads", programNumber: 73 },
  panFlute: { id: "panFlute", name: "Pan Flute", type: "soundfont", category: "leads", programNumber: 75 },
  shehnai: { id: "shehnai", name: "Shehnai", type: "soundfont", category: "leads", programNumber: 111 },
  sitar: { id: "sitar", name: "Sitar", type: "soundfont", category: "leads", programNumber: 104 },
  santoor: { id: "santoor", name: "Santoor", type: "soundfont", category: "plucks", programNumber: 9 },
  sarangi: { id: "sarangi", name: "Sarangi", type: "soundfont", category: "strings", programNumber: 110 },
  acousticBollywoodGuitar: { id: "acousticBollywoodGuitar", name: "Bollywood Guitar", type: "soundfont", category: "guitar", programNumber: 24 },
  trapLead: { id: "trapLead", name: "Trap Lead", type: "soundfont", category: "leads", programNumber: 81 },
  bellLead: { id: "bellLead", name: "Bell Lead", type: "soundfont", category: "leads", programNumber: 98 },
  squareLead: { id: "squareLead", name: "Square Lead", type: "soundfont", category: "leads", programNumber: 80 },
  supersawLead: { id: "supersawLead", name: "Supersaw Lead", type: "soundfont", category: "leads", programNumber: 81 },
  pluckyLead: { id: "pluckyLead", name: "Plucky Lead", type: "soundfont", category: "plucks", programNumber: 10 },
  festivalLead: { id: "festivalLead", name: "Festival Lead", type: "soundfont", category: "leads", programNumber: 82 },
  ambientPad: { id: "ambientPad", name: "Ambient Pad", type: "soundfont", category: "pads", programNumber: 88 },
  darkPad: { id: "darkPad", name: "Dark Pad", type: "soundfont", category: "pads", programNumber: 89 },
  atmosPad: { id: "atmosPad", name: "Atmos Pad", type: "soundfont", category: "pads", programNumber: 90 },
  evolvingPad: { id: "evolvingPad", name: "Evolving Pad", type: "soundfont", category: "pads", programNumber: 95 },
  spacePad: { id: "spacePad", name: "Space Pad", type: "soundfont", category: "pads", programNumber: 92 },
  shimmerPad: { id: "shimmerPad", name: "Shimmer Pad", type: "soundfont", category: "pads", programNumber: 94 },
  granularPad: { id: "granularPad", name: "Granular Pad", type: "soundfont", category: "pads", programNumber: 95 },
  sidechainPad: { id: "sidechainPad", name: "Sidechain Pad", type: "soundfont", category: "pads", programNumber: 89 },
  airyPad: { id: "airyPad", name: "Airy Pad", type: "soundfont", category: "pads", programNumber: 93 },
  impactBoom: { id: "impactBoom", name: "Impact Boom", type: "soundfont", category: "fx", programNumber: 116 },
  riser: { id: "riser", name: "Riser", type: "soundfont", category: "fx", programNumber: 99 },
  reverseHit: { id: "reverseHit", name: "Reverse Hit", type: "soundfont", category: "fx", programNumber: 103 },
  windTexture: { id: "windTexture", name: "Wind Texture", type: "soundfont", category: "ambient", programNumber: 97 },
  oceanWaves: { id: "oceanWaves", name: "Ocean Waves", type: "soundfont", category: "ambient", programNumber: 122 },
  spaceDrone: { id: "spaceDrone", name: "Space Drone", type: "soundfont", category: "ambient", programNumber: 99 },
  atmosDrone: { id: "atmosDrone", name: "Atmos Drone", type: "soundfont", category: "ambient", programNumber: 98 },
  tanpura: { id: "tanpura", name: "Tanpura Drone", type: "soundfont", category: "ambient", programNumber: 97 },
  synth_poly: { id: "synth_poly", name: "Poly Synth", type: "soundfont", category: "synth", programNumber: 80 },
  ambient_space: { id: "ambient_space", name: "Space Ambient", type: "soundfont", category: "ambient", programNumber: 99 },
  fx_noise: { id: "fx_noise", name: "Noise FX", type: "soundfont", category: "fx", programNumber: 99 }
};
const instrumentRegistry = {
  ...generatedInstrumentRegistry,
  ...Object.fromEntries(gmLibraryDefinitions.map((definition) => [definition.id, definition])),
  ...Object.fromEntries(
    Object.entries(LEGACY_INSTRUMENT_DEFINITIONS).filter((entry) => Boolean(entry[1]))
  )
};
const registryIds = new Set(Object.keys(generatedInstrumentRegistry));
const legacyIds = new Set(LEGACY_INSTRUMENT_IDS);
const gmLibraryIds = new Set(gmLibraryDefinitions.map((definition) => definition.id));
function isInstrumentId(value) {
  return registryIds.has(value) || legacyIds.has(value) || gmLibraryIds.has(value);
}
function getInstrumentDefinition(instrumentId) {
  return instrumentRegistry[instrumentId];
}
function normalizeInstrumentQuery(value) {
  return value.toLowerCase().replace(/[\s_\-()]+/g, "");
}
const INSTRUMENT_ID_ALIASES = {
  rhodes: "rhodes",
  rhodespiano: "rhodes",
  wurlitzer: "rhodes",
  electricpiano: "gm-004",
  ep: "gm-004",
  epiano: "gm-004",
  electricpiano1: "gm-004",
  grandpiano: "gm-000",
  acousticgrandpiano: "gm-000",
  grand: "gm-000",
  guitarjazz: "jazzGuitar",
  jazzguitar: "jazzGuitar",
  guitarjazzgm26: "jazzGuitar",
  jazzguitargm26: "jazzGuitar",
  rockguitar: "guitar_electric",
  electricguitar: "guitar_electric",
  uprightbass: "gm-032",
  doublebass: "gm-032",
  acousticbass: "gm-032",
  mutedtrumpet: "gm-059",
  "808": "808Bass",
  "808bass": "808Bass"
};
const GM_NAME_TO_ID = new Map(
  GM_LIBRARY_INSTRUMENTS.map((entry) => [normalizeInstrumentQuery(entry.name), entry.id])
);
function isAudioInstrumentId(value) {
  return typeof value === "string" && isInstrumentId(value);
}
function instrumentIdFromName(name, _trackType) {
  const trimmed = name.trim();
  if (!trimmed) {
    return null;
  }
  if (isInstrumentId(trimmed)) {
    return trimmed;
  }
  const normalized = normalizeInstrumentQuery(trimmed);
  const aliased = INSTRUMENT_ID_ALIASES[normalized];
  if (aliased) {
    return aliased;
  }
  const fromGmName = GM_NAME_TO_ID.get(normalized);
  if (fromGmName) {
    return fromGmName;
  }
  return null;
}
const INSTRUMENT_LIBRARY$1 = [
  // DRUMS
  { name: "lofi-kit", category: "drums", instrumentId: "drum_lofi", trackType: "drums", genres: ["lofi", "hiphop"] },
  { name: "acoustic-kit", category: "drums", instrumentId: "drum_acoustic", trackType: "drums", genres: ["rock", "jazz"] },
  { name: "trap-kit", category: "drums", instrumentId: "drum_trap", trackType: "drums", genres: ["hiphop", "edm"] },
  { name: "boom-bap-kit", category: "drums", instrumentId: "boomBapKit", trackType: "drums", genres: ["hiphop"] },
  { name: "house-kit", category: "drums", instrumentId: "drum_house", trackType: "drums", genres: ["edm"] },
  { name: "vinyl-kit", category: "drums", instrumentId: "vinylKit", trackType: "drums", genres: ["lofi"] },
  { name: "cinematic-kit", category: "drums", instrumentId: "cinematicDrums", trackType: "drums", genres: ["cinematic", "bollywood"] },
  { name: "jazz-kit", category: "drums", instrumentId: "jazzBrushKit", trackType: "drums", genres: ["jazz"] },
  { name: "rock-kit", category: "drums", instrumentId: "rockKit", trackType: "drums", genres: ["rock"] },
  { name: "dusty-kit", category: "drums", instrumentId: "dustyDrums", trackType: "drums", genres: ["lofi", "ambient"] },
  { name: "breakbeat-kit", category: "drums", instrumentId: "lofiBreakbeat", trackType: "drums", genres: ["lofi", "hiphop"] },
  // BASS
  { name: "sub-bass", category: "bass", instrumentId: "bass_sub", trackType: "bass", genres: ["hiphop", "edm"] },
  { name: "electric-bass", category: "bass", instrumentId: "bass_finger", trackType: "bass", genres: ["rock", "jazz"] },
  { name: "soft-bass", category: "bass", instrumentId: "warmTapeBass", trackType: "bass", genres: ["lofi"] },
  { name: "round-bass", category: "bass", instrumentId: "bass_round", trackType: "bass", genres: ["lofi", "jazz", "rock"] },
  { name: "808-bass", category: "bass", instrumentId: "808Bass", trackType: "sub_bass", genres: ["hiphop", "edm"] },
  { name: "upright-bass", category: "bass", instrumentId: "uprightBass", trackType: "bass", genres: ["jazz", "cinematic", "world", "bollywood"] },
  { name: "synth-bass", category: "bass", instrumentId: "sawBass", trackType: "synth_bass", genres: ["edm", "hiphop"] },
  { name: "future-bass", category: "bass", instrumentId: "futureBass", trackType: "synth_bass", genres: ["edm"] },
  { name: "lofi-sub", category: "bass", instrumentId: "lofiSubBass", trackType: "bass", genres: ["lofi"] },
  // CHORDS
  { name: "piano", category: "chords", instrumentId: "grandPiano", trackType: "piano", genres: ["jazz", "cinematic", "rock", "bollywood"] },
  { name: "rhodes", category: "chords", instrumentId: "rhodes", trackType: "piano", genres: ["lofi", "jazz", "hiphop"] },
  { name: "synth-pad", category: "chords", instrumentId: "warmPad", trackType: "pads", genres: ["lofi", "ambient", "cinematic", "edm"] },
  { name: "tape-pad", category: "chords", instrumentId: "tapePad", trackType: "pads", genres: ["lofi", "ambient"] },
  { name: "analog-pad", category: "chords", instrumentId: "analogPad", trackType: "pads", genres: ["lofi", "ambient", "edm"] },
  { name: "guitar", category: "chords", instrumentId: "guitar_acoustic", trackType: "guitar", genres: ["world", "bollywood"] },
  { name: "lofi-guitar", category: "chords", instrumentId: "guitar_muted", trackType: "guitar", genres: ["lofi"] },
  { name: "jazz-guitar", category: "chords", instrumentId: "guitar_jazz", trackType: "guitar", genres: ["jazz", "lofi"] },
  { name: "organ", category: "chords", instrumentId: "organ", trackType: "organ", genres: ["jazz", "rock"] },
  { name: "harmonium", category: "chords", instrumentId: "harmonium", trackType: "piano", genres: ["bollywood", "world"] },
  { name: "felt-piano", category: "chords", instrumentId: "feltPiano", trackType: "piano", genres: ["lofi", "ambient"] },
  { name: "neo-piano", category: "chords", instrumentId: "piano_neo", trackType: "piano", genres: ["hiphop", "lofi"] },
  { name: "detuned-piano", category: "chords", instrumentId: "detunedPiano", trackType: "piano", genres: ["lofi", "hiphop"] },
  { name: "hiphop-keys", category: "chords", instrumentId: "hiphopKeys", trackType: "piano", genres: ["hiphop", "lofi"] },
  { name: "analog-synth", category: "chords", instrumentId: "synth_analog", trackType: "synth", genres: ["edm", "hiphop"] },
  { name: "glass-pad", category: "chords", instrumentId: "pad_glass", trackType: "pads", genres: ["ambient", "cinematic"] },
  { name: "dark-pad", category: "chords", instrumentId: "darkPad", trackType: "pads", genres: ["cinematic", "ambient"] },
  { name: "string-ensemble", category: "chords", instrumentId: "stringEnsemble", trackType: "strings", genres: ["cinematic", "bollywood", "world"] },
  // LEAD
  { name: "synth-lead", category: "lead", instrumentId: "supersawLead", trackType: "lead", genres: ["edm"] },
  { name: "pluck", category: "lead", instrumentId: "pluckyLead", trackType: "pluck", genres: ["edm", "hiphop"] },
  { name: "bell", category: "lead", instrumentId: "bellLead", trackType: "lead", genres: ["lofi", "ambient"] },
  { name: "trap-lead", category: "lead", instrumentId: "trapLead", trackType: "lead", genres: ["hiphop", "edm"] },
  { name: "soft-lead", category: "lead", instrumentId: "softLead", trackType: "lead", genres: ["lofi", "ambient"] },
  { name: "bansuri", category: "lead", instrumentId: "bansuriFlute", trackType: "lead", genres: ["bollywood", "world", "ambient"] },
  { name: "sitar", category: "lead", instrumentId: "sitar", trackType: "lead", genres: ["bollywood", "world"] },
  { name: "jazz-sax", category: "lead", instrumentId: "saxophone", trackType: "lead", genres: ["jazz"] },
  { name: "jazz-trumpet", category: "lead", instrumentId: "trumpet", trackType: "lead", genres: ["jazz"] },
  { name: "cinematic-brass", category: "lead", instrumentId: "cinematicBrass", trackType: "lead", genres: ["cinematic", "rock"] },
  { name: "violin", category: "lead", instrumentId: "indianViolin", trackType: "violin", genres: ["bollywood", "world"] },
  // FX / AMBIENT
  { name: "ambient-haze", category: "fx", instrumentId: "ambient_haze", trackType: "ambient", genres: ["lofi", "ambient"] },
  { name: "riser", category: "fx", instrumentId: "riser", trackType: "riser", genres: ["edm", "cinematic"] },
  { name: "impact", category: "fx", instrumentId: "impactBoom", trackType: "impact", genres: ["cinematic", "edm"] },
  { name: "wind-texture", category: "fx", instrumentId: "windTexture", trackType: "ambient", genres: ["ambient", "cinematic"] },
  { name: "ocean-waves", category: "fx", instrumentId: "oceanWaves", trackType: "ambient", genres: ["ambient", "world"] },
  { name: "space-drone", category: "fx", instrumentId: "spaceDrone", trackType: "ambient", genres: ["ambient", "cinematic"] },
  { name: "tanpura", category: "fx", instrumentId: "tanpura", trackType: "ambient", genres: ["bollywood", "world", "ambient"] },
  { name: "male-choir", category: "fx", instrumentId: "maleChoir", trackType: "vocals", genres: ["cinematic", "bollywood"] },
  { name: "female-choir", category: "fx", instrumentId: "femaleChoir", trackType: "vocals", genres: ["cinematic", "bollywood"] }
];
const SECTIONS = [
  "intro",
  "verse",
  "chorus",
  "bridge",
  "outro",
  "build",
  "break"
];
const BASS_TYPES = /* @__PURE__ */ new Set(["bass", "sub_bass", "synth_bass"]);
const DRUM_TYPES = /* @__PURE__ */ new Set(["drums", "kick", "snare", "hihat", "clap", "percussion"]);
const TEXTURE_FAMILY_TRACK_TYPES = /* @__PURE__ */ new Set(["pads", "ambient", "ambient_pad", "synth"]);
const SUPPORT_TRACK_TYPES = /* @__PURE__ */ new Set(["guitar", "acoustic_guitar", "electric_guitar", "strings"]);
function isTextureFamilyTrackType(type) {
  return TEXTURE_FAMILY_TRACK_TYPES.has(type.toLowerCase());
}
function isPadFamilyInstrument(instrumentId, name) {
  const blob = `${instrumentId} ${name ?? ""}`.toLowerCase();
  return /pad/.test(blob) || /texture/.test(blob) || /atmos/.test(blob);
}
function isTextureFamilyTrack(track) {
  if (track.role === "padTexture") return true;
  if (track.trackType && isTextureFamilyTrackType(track.trackType)) return true;
  if (track.instrumentId && isPadFamilyInstrument(track.instrumentId, track.name)) return true;
  return false;
}
const HINT_ALIASES = {
  warmtapebass: "warmTapeBass",
  softbass: "warmTapeBass",
  lofisub: "lofiSubBass",
  lofisubbass: "lofiSubBass",
  feltpiano: "feltPiano",
  tapepad: "tapePad",
  warmpad: "warmPad",
  analogpad: "analogPad",
  guitarjazz: "guitar_jazz",
  jazzguitar: "jazzGuitar",
  mutedguitar: "guitar_muted",
  lofiguitar: "guitar_muted",
  neopiano: "piano_neo",
  dustykit: "dustyDrums",
  dustydrums: "dustyDrums",
  vinylkit: "vinylKit",
  lofikit: "drum_lofi",
  rhodes: "rhodes",
  electricpiano: "rhodes"
};
const RELATED_GENRES = {
  lofi: ["hiphop", "jazz", "ambient"],
  hiphop: ["lofi", "edm"],
  jazz: ["lofi", "cinematic"],
  ambient: ["lofi", "cinematic"],
  edm: ["hiphop", "ambient"],
  cinematic: ["ambient", "world"],
  rock: ["jazz", "edm"],
  bollywood: ["world", "cinematic"],
  world: ["bollywood", "cinematic", "jazz"]
};
const PAD_IDS_BY_STYLE = {
  lofi: ["warmPad", "tapePad", "analogPad", "pad_warm"],
  ambient: ["ambientPad", "spacePad", "shimmerPad", "atmosPad"],
  hiphop: ["darkTrapPad", "vintagePad", "warmPad"],
  edm: ["sidechainPad", "airyPad", "warmPad"],
  cinematic: ["darkPad", "evolvingPad", "atmosPad"],
  jazz: ["warmPad", "analogPad"],
  rock: ["warmPad", "analogPad"],
  bollywood: ["warmPad", "atmosPad"],
  world: ["warmPad", "atmosPad"]
};
const LOFI_COHERENT = {
  drums: ["vinylKit", "dustyDrums", "drum_lofi", "drum_vintage", "drum_break", "drum_room", "lofiBreakbeat", "boomBapKit", "jazzBrushKit"],
  bass: ["warmTapeBass", "lofiSubBass", "bass_round", "bass_deep", "bass_analog", "bass_finger", "uprightBass"],
  harmonicFoundation: [
    "feltPiano",
    "rhodes",
    "piano_neo",
    "piano_lofi",
    "piano_mellow",
    "piano_upright",
    "guitar_muted",
    "guitar_jazz",
    "guitar_dream",
    "guitar_chorus",
    "detunedPiano",
    "hiphopKeys",
    "synth_retro",
    "synth_vintage"
  ],
  padTexture: [
    "warmPad",
    "tapePad",
    "analogPad",
    "pad_warm",
    "pad_analog",
    "pad_dream",
    "pad_motion",
    "pad_cloud",
    "ambientPad",
    "ambient_haze",
    "ambient_bloom",
    "ambient_echo"
  ]
};
const recentInstrumentIds = [];
const RECENT_CAP = 32;
const ROLE_DEFAULT_ACTIVITY = {
  drums: ["intro", "verse", "chorus", "bridge", "build"],
  bass: ["verse", "chorus", "bridge", "build"],
  harmonicFoundation: ["intro", "verse", "chorus", "bridge", "outro"],
  harmonicSupport: ["chorus", "bridge", "outro"],
  lead: ["chorus", "bridge"],
  counterMelody: ["chorus", "bridge"],
  padTexture: ["intro", "verse", "chorus", "bridge", "outro"],
  transitionalFx: ["chorus", "build", "outro"],
  earCandy: ["intro", "chorus", "outro"]
};
const BUILDER_ROLES = /* @__PURE__ */ new Set([
  "drums",
  "bass",
  "harmonicFoundation",
  "harmonicSupport",
  "lead",
  "counterMelody",
  "padTexture",
  "transitionalFx",
  "earCandy"
]);
function hashString(value) {
  let hash = 2166136261;
  for (let i = 0; i < value.length; i += 1) {
    hash ^= value.charCodeAt(i);
    hash = Math.imul(hash, 16777619);
  }
  return hash >>> 0;
}
function hashUnit(seed) {
  return hashString(seed) % 1e6 / 1e6;
}
function normalizeGenre$1(raw) {
  const g = raw.toLowerCase();
  if (g.includes("bollywood") || g.includes("desi") || g.includes("indian")) return "bollywood";
  if (g.includes("edm") || g.includes("house") || g.includes("trance") || g.includes("electro")) return "edm";
  if (g.includes("jazz")) return "jazz";
  if (g.includes("rock") || g.includes("metal")) return "rock";
  if (g.includes("ambient") || g.includes("drone")) return "ambient";
  if (g.includes("world") || g.includes("folk")) return "world";
  if (g.includes("cinema") || g.includes("orchestr")) return "cinematic";
  if (g.includes("hip") || g.includes("trap") || g.includes("boom")) return "hiphop";
  if (g.includes("lofi") || g.includes("lo-fi") || g.includes("chillhop")) return "lofi";
  return "lofi";
}
function asSection(raw) {
  const s = raw.toLowerCase().replace(/[\s-]+/g, "_");
  return SECTIONS.includes(s) ? s : null;
}
function playableId(id) {
  if (isInstrumentId(id)) return id;
  const aliased = HINT_ALIASES[id.toLowerCase().replace(/[\s_-]+/g, "")];
  if (aliased && isInstrumentId(aliased)) return aliased;
  return void 0;
}
function rememberId(id) {
  recentInstrumentIds.push(id);
  while (recentInstrumentIds.length > RECENT_CAP) {
    recentInstrumentIds.shift();
  }
}
function recentWeight(id) {
  const hits = recentInstrumentIds.filter((entry) => entry === id).length;
  if (hits <= 0) return 1;
  return Math.max(0.22, 1 / (1 + hits));
}
function genreWeight(profile, genre) {
  if (!profile.genres || profile.genres.length === 0) return 1;
  if (profile.genres.includes(genre)) return 4;
  const related = RELATED_GENRES[genre] ?? [];
  if (profile.genres.some((g) => related.includes(g))) return 1.4;
  return 0;
}
function categoriesForRole(role) {
  switch (role) {
    case "drums":
      return ["drums", "percussion"];
    case "bass":
      return ["bass"];
    case "harmonicFoundation":
      return ["piano", "guitar", "synth", "plucks"];
    case "harmonicSupport":
      return ["guitar", "strings", "synth", "plucks"];
    case "lead":
    case "counterMelody":
      return ["leads", "plucks", "brass", "strings", "guitar"];
    case "padTexture":
      return ["pads", "ambient", "strings"];
    case "transitionalFx":
    case "earCandy":
      return ["fx", "ambient", "plucks"];
    default:
      return [];
  }
}
function roleCompatibleDefinition(role, definition) {
  if (!definition) return false;
  return categoriesForRole(role).includes(definition.category);
}
const UNMUSICAL_GM_NAME = /gunshot|helicopter|telephone|applause|seashore|bird tweet|breath noise|fret noise|reverse cymbal|timpani|taiko|melodic tom|woodblock|steel drums|orchestra hit/;
const GM_CATEGORY_GENRES = {
  piano: ["lofi", "jazz", "hiphop", "cinematic", "rock"],
  guitar: ["rock", "lofi", "jazz", "world", "hiphop"],
  bass: ["hiphop", "rock", "jazz", "edm", "lofi"],
  strings: ["cinematic", "bollywood", "world", "jazz", "lofi"],
  brass: ["jazz", "cinematic", "rock"],
  leads: ["edm", "hiphop", "jazz", "world", "bollywood", "cinematic"],
  pads: ["lofi", "ambient", "edm", "cinematic"],
  fx: ["edm", "cinematic"],
  percussion: ["world", "cinematic", "bollywood"],
  plucks: ["lofi", "cinematic", "world"],
  synth: ["edm", "hiphop", "lofi"],
  ambient: ["ambient", "cinematic", "lofi"]
};
function isUnmusicalGm(definition) {
  if (!definition.id.startsWith("gm-")) return false;
  if (definition.programNumber >= 119) return true;
  return UNMUSICAL_GM_NAME.test(definition.name.toLowerCase());
}
function coherentForGenre(role, genre, id) {
  const definition = getInstrumentDefinition(id);
  const blob = `${id} ${definition?.name ?? ""}`.toLowerCase();
  const normalizedBlob = blob.replace(/[_-]+/g, " ");
  if (genre !== "bollywood" && genre !== "world" && /\b(bollywood|indian|sitar|tabla|dholak|mridangam|ghatam|kanjira|shehnai|bansuri|tanpura|sarangi)\b/.test(normalizedBlob)) {
    return false;
  }
  if (genre !== "lofi") return true;
  if (/\b(bollywood|indian|sitar|tabla|dholak|mridangam|ghatam|kanjira|shehnai|bansuri|tanpura|sarangi|choir|brass|horn|trumpet|trombone)\b/.test(normalizedBlob)) {
    return false;
  }
  if (role === "drums" && /\b(808|trap|rock|arena|cinematic|hybrid|house|edm|bigroom|stadium|festival)\b/.test(normalizedBlob)) {
    return false;
  }
  if (role === "drums") {
    return LOFI_COHERENT.drums.includes(id) || /^drum_/.test(id) || /^percussion_/.test(id);
  }
  if (role === "harmonicFoundation") {
    return LOFI_COHERENT.harmonicFoundation.includes(id) || /piano|rhodes|keys|guitar|synth/i.test(normalizedBlob);
  }
  if (role === "padTexture") {
    return LOFI_COHERENT.padTexture.includes(id);
  }
  if (roleCompatibleDefinition(role, definition)) return true;
  if (role === "bass") {
    return LOFI_COHERENT.bass.includes(id);
  }
  return true;
}
function trackTypeForDefinition(definition, role) {
  switch (definition.category) {
    case "drums":
      return "drums";
    case "percussion":
      return role === "drums" ? "drums" : "percussion";
    case "bass":
      return "bass";
    case "piano":
      return "piano";
    case "guitar":
      return role === "lead" || role === "counterMelody" ? "lead" : "guitar";
    case "strings":
      return role === "lead" || role === "counterMelody" ? "lead" : "strings";
    case "pads":
      return "pads";
    case "ambient":
      return "ambient";
    case "synth":
      return role === "lead" || role === "counterMelody" ? "lead" : role === "padTexture" ? "pads" : "synth";
    case "leads":
    case "brass":
      return "lead";
    case "plucks":
      return role === "harmonicFoundation" || role === "harmonicSupport" ? "piano" : "pluck";
    case "fx":
      return "fx";
    default:
      return roleToTrackType(role);
  }
}
function trackTypeForInstrumentRole(instrumentId, role, fallback) {
  const definition = getInstrumentDefinition(instrumentId);
  return definition ? trackTypeForDefinition(definition, role) : fallback;
}
function profileFromDefinition(definition, role) {
  if (isUnmusicalGm(definition)) return null;
  if (role === "drums" && definition.id.startsWith("gm-")) return null;
  if ((role === "harmonicSupport" || role === "harmonicFoundation" || role === "padTexture") && /timpani|taiko|tom|woodblock|steel drums|orchestra hit/.test(definition.name.toLowerCase())) {
    return null;
  }
  if (!roleCompatibleDefinition(role, definition)) return null;
  const category = role === "drums" ? "drums" : role === "bass" ? "bass" : role === "lead" || role === "counterMelody" ? "lead" : role === "transitionalFx" || role === "earCandy" ? "fx" : "chords";
  const gmGenres = definition.id.startsWith("gm-") ? GM_CATEGORY_GENRES[definition.category] : void 0;
  return {
    name: definition.name,
    category,
    instrumentId: definition.id,
    trackType: trackTypeForDefinition(definition, role),
    ...gmGenres ? { genres: gmGenres } : {}
  };
}
function registryProfilesForRole(role) {
  return Object.values(instrumentRegistry).map((definition) => profileFromDefinition(definition, role)).filter((profile) => Boolean(profile));
}
function dedupeProfiles(profiles) {
  const seen = /* @__PURE__ */ new Set();
  const out = [];
  for (const profile of profiles) {
    if (seen.has(profile.instrumentId)) continue;
    seen.add(profile.instrumentId);
    out.push(profile);
  }
  return out;
}
function catalogForRole(role, genre) {
  const wantedCategory = role === "drums" ? "drums" : role === "bass" ? "bass" : role === "lead" || role === "counterMelody" ? "lead" : role === "transitionalFx" || role === "earCandy" ? "fx" : "chords";
  const wantedTrackTypes = role === "padTexture" ? ["pads", "ambient", "ambient_pad"] : role === "harmonicSupport" ? [...SUPPORT_TRACK_TYPES] : role === "harmonicFoundation" ? ["piano", "electric_piano", "organ", "synth", "guitar"] : [];
  const rolePool = dedupeProfiles([...INSTRUMENT_LIBRARY$1, ...registryProfilesForRole(role)]);
  const out = [];
  for (const profile of rolePool) {
    if (!playableId(profile.instrumentId)) continue;
    if ((genre === "lofi" || genre === "ambient") && profile.instrumentId.startsWith("gm-")) continue;
    if (!coherentForGenre(role, genre, profile.instrumentId)) continue;
    const name = profile.name.toLowerCase();
    if (role === "padTexture") {
      const definition = getInstrumentDefinition(profile.instrumentId);
      if (profile.category === "fx" && !name.includes("pad")) continue;
      if (profile.trackType !== "pads" && profile.trackType !== "ambient" && definition?.category !== "pads" && definition?.category !== "ambient" && !name.includes("pad")) continue;
    } else if (role === "harmonicSupport") {
      if (!wantedTrackTypes.includes(profile.trackType) && !name.includes("guitar")) continue;
      if (isPadFamilyInstrument(profile.instrumentId, profile.name)) continue;
      if (isTextureFamilyTrackType(profile.trackType)) continue;
    } else if (role === "harmonicFoundation") {
      const definition = getInstrumentDefinition(profile.instrumentId);
      if (profile.category !== "chords" && !["piano", "guitar", "synth", "plucks"].includes(definition?.category ?? "")) continue;
      if (profile.trackType === "pads") continue;
    } else if (profile.category !== wantedCategory) {
      continue;
    }
    if (genreWeight(profile, genre) <= 0) continue;
    out.push(profile);
  }
  if (role === "padTexture") {
    for (const id of PAD_IDS_BY_STYLE[genre] ?? ["warmPad", "tapePad"]) {
      if (!playableId(id)) continue;
      if (out.some((p) => p.instrumentId === id)) continue;
      out.push({
        name: id,
        category: "chords",
        instrumentId: id,
        trackType: "pads",
        genres: [genre]
      });
    }
  }
  if (out.length === 0) {
    if (role === "harmonicSupport") {
      return [];
    }
    for (const profile of rolePool) {
      if (!playableId(profile.instrumentId)) continue;
      if ((genre === "lofi" || genre === "ambient") && profile.instrumentId.startsWith("gm-")) continue;
      if (!coherentForGenre(role, genre, profile.instrumentId)) continue;
      if (role === "padTexture" && (profile.trackType === "pads" || profile.name.includes("pad"))) {
        out.push(profile);
      } else if (role === "harmonicFoundation" && profile.category === "chords" && profile.trackType !== "pads") {
        out.push(profile);
      } else if (profile.category === wantedCategory) {
        out.push(profile);
      }
    }
  }
  return dedupeProfiles(out);
}
function pickWeighted(pool, seed, genre, usedIds) {
  const eligible = pool.filter((p) => !usedIds.has(p.instrumentId) && playableId(p.instrumentId));
  const fallback = eligible.length > 0 ? eligible : pool.filter((p) => playableId(p.instrumentId));
  if (fallback.length === 0) return void 0;
  const weights = fallback.map((profile) => {
    const g = genreWeight(profile, genre) || 0.5;
    const gmBias = profile.instrumentId.startsWith("gm-") ? 0.9 : 1;
    return g * recentWeight(profile.instrumentId) * gmBias;
  });
  const total = weights.reduce((sum, w) => sum + w, 0);
  if (total <= 0) return fallback[0];
  let cursor = hashUnit(seed) * total;
  for (let i = 0; i < fallback.length; i += 1) {
    cursor -= weights[i];
    if (cursor <= 0) return fallback[i];
  }
  return fallback[fallback.length - 1];
}
function resolveInstrumentHint(hint, role, trackType, genre) {
  if (!hint || !hint.trim()) return void 0;
  const raw = hint.trim();
  if (isInstrumentId(raw)) return raw;
  const aliased = HINT_ALIASES[raw.toLowerCase().replace(/[\s_-]+/g, "")];
  if (aliased && isInstrumentId(aliased)) return aliased;
  const named = instrumentIdFromName(raw);
  if (named) return named;
  const norm = raw.toLowerCase().replace(/[\s_-]+/g, "");
  const pool = catalogForRole(role, genre);
  const namedMatch = pool.find((p) => {
    const idNorm = p.instrumentId.toLowerCase().replace(/[\s_-]+/g, "");
    const nameNorm = p.name.toLowerCase().replace(/[\s_-]+/g, "");
    return idNorm === norm || nameNorm === norm || idNorm.includes(norm) || nameNorm.includes(norm);
  });
  if (namedMatch) return playableId(namedMatch.instrumentId);
  if (norm.includes("piano") || norm.includes("rhodes") || norm.includes("keys")) {
    return pool.find((p) => /piano|rhodes|keys/i.test(p.instrumentId) || /piano|rhodes/i.test(p.name))?.instrumentId;
  }
  if (norm.includes("bass")) {
    return catalogForRole("bass", genre)[0] && playableId(catalogForRole("bass", genre)[0].instrumentId);
  }
  if (norm.includes("pad") || norm.includes("texture")) {
    return catalogForRole("padTexture", genre)[0] && playableId(catalogForRole("padTexture", genre)[0].instrumentId);
  }
  if (norm.includes("kit") || norm.includes("drum")) {
    return catalogForRole("drums", genre)[0] && playableId(catalogForRole("drums", genre)[0].instrumentId);
  }
  if (norm.includes("guitar")) {
    return catalogForRole("harmonicSupport", genre)[0]?.instrumentId ?? catalogForRole("harmonicFoundation", genre).find((p) => p.trackType.includes("guitar"))?.instrumentId;
  }
  return void 0;
}
function mapPlanTypeToRole(type) {
  const t = type.toLowerCase();
  if (DRUM_TYPES.has(t)) return "drums";
  if (t === "sub_bass" || t === "synth_bass" || t === "bass") return "bass";
  if (t === "chords" || t === "piano" || t === "electric_piano" || t === "organ") return "harmonicFoundation";
  if (t === "pads" || t === "ambient" || t === "ambient_pad" || t === "synth") return "padTexture";
  if (t === "melody" || t === "lead" || t === "synth_lead") return "lead";
  if (t === "guitar" || t === "acoustic_guitar" || t === "electric_guitar" || t === "strings") {
    return "harmonicSupport";
  }
  if (t === "fx" || t === "riser" || t === "impact") return "transitionalFx";
  if (t === "pluck" || t === "counter") return "counterMelody";
  return null;
}
function roleToTrackType(role, sourceType) {
  if (sourceType) {
    const mapped = mapPlanTypeToRole(sourceType);
    if (mapped === role) {
      if (sourceType === "chords") return "piano";
      if (sourceType === "melody") return "lead";
      return sourceType;
    }
  }
  switch (role) {
    case "drums":
      return "drums";
    case "bass":
      return "bass";
    case "harmonicFoundation":
      return "piano";
    case "harmonicSupport":
      return "guitar";
    case "lead":
    case "counterMelody":
      return "lead";
    case "padTexture":
      return "pads";
    case "transitionalFx":
    case "earCandy":
      return "fx";
    default:
      return "other";
  }
}
function displayName(instrumentId, role) {
  const definition = getInstrumentDefinition(instrumentId);
  if (definition?.name) return definition.name;
  const defHint = humanizeLabel(instrumentId.replace(/([a-z])([A-Z])/g, "$1 $2"));
  if (role === "padTexture" && /pad/i.test(defHint)) return defHint;
  return defHint;
}
function sectionsFromStructure(structure) {
  const found = [];
  for (const entry of structure) {
    const section = asSection(entry.section);
    if (section && !found.includes(section)) found.push(section);
  }
  return found.length > 0 ? found : ["verse", "chorus"];
}
function usesChillPadStackThinning(genre, mood) {
  return (genre === "lofi" || genre === "ambient") && mood.toLowerCase() === "chill";
}
function defaultActivityForRole(role, genre, mood) {
  if (usesChillPadStackThinning(genre, mood) && (role === "drums" || role === "bass")) {
    return ["verse", "chorus", "bridge", "build"];
  }
  return ROLE_DEFAULT_ACTIVITY[role];
}
function activityFromExplicit(raw) {
  if (!raw || raw.length === 0) return [];
  return raw.map((s) => asSection(s)).filter((s) => Boolean(s));
}
function activityForRole(role, structure, mood, genre, prompt = "") {
  const present = sectionsFromStructure(structure);
  const defaults = defaultActivityForRole(role, genre, mood);
  let active = defaults.filter((section) => present.includes(section));
  if (active.length === 0) {
    active = present.filter((section) => section === "verse" || section === "chorus");
  }
  for (const entry of structure) {
    const section = asSection(entry.section);
    if (!section) continue;
    const behavior = (entry.behavior ?? "").toLowerCase();
    if (behavior.includes("empty") || behavior.includes("silence")) {
      active = active.filter((s) => s !== section);
      continue;
    }
    if (behavior.includes("minimal") || behavior.includes("sparse")) {
      if (role === "bass" || role === "lead" || role === "harmonicSupport" || role === "counterMelody" || usesChillPadStackThinning(genre, mood) && role === "drums") {
        active = active.filter((s) => s !== section);
      }
    }
    if (behavior.includes("full") && (role === "harmonicSupport" || role === "padTexture" || role === "lead" || role === "drums")) {
      if (!active.includes(section)) active.push(section);
    }
  }
  if (mood === "chill" && role === "drums" && active.includes("outro")) {
    active = active.filter((s) => s !== "outro");
  }
  const promptNorm = prompt.toLowerCase();
  const wantsNaturalArrangement = /\b(song|track|great|full|finished|complete|professional|polished|radio|suno|song-like|songlike|rich|lush|cinematic|emotional|anthem|anthemic|epic)\b/.test(promptNorm) && !/\b(minimal|simple|basic|sketch|loop|only|solo)\b/.test(promptNorm);
  if (wantsNaturalArrangement) {
    const keep = (sections) => sections.filter((section) => present.includes(section));
    if (role === "harmonicFoundation") {
      active = keep(["intro", "verse", "chorus", "bridge", "outro"]);
    } else if (role === "padTexture") {
      active = keep(genre === "cinematic" ? ["intro", "chorus", "bridge", "outro"] : ["intro", "chorus", "bridge", "outro"]);
    } else if (role === "harmonicSupport") {
      active = keep(["verse", "chorus", "bridge"]);
      if (active.length > 2 && promptNorm.includes("cinematic")) {
        active = active.filter((section) => section !== "verse");
      }
    } else if (role === "lead") {
      active = keep(["chorus", "bridge"]);
      if (active.length === 0) active = keep(["verse", "chorus"]);
    } else if (role === "counterMelody") {
      active = keep(["verse", "bridge"]);
      if (active.length === 0) active = keep(["chorus"]);
    } else if (role === "transitionalFx") {
      active = keep(["intro", "build", "chorus", "bridge", "outro"]);
    } else if (role === "earCandy") {
      active = keep(["intro", "verse", "chorus", "outro"]);
    }
  }
  if (active.length === 0 && (role === "harmonicFoundation" || role === "padTexture")) {
    active = present.slice(0, 1);
  }
  if (active.length === 0 && (role === "transitionalFx" || role === "earCandy")) {
    active = present.filter((section) => section === "intro" || section === "chorus" || section === "outro").slice(0, 2);
  }
  return active;
}
function wantsLead(input) {
  const prompt = (input.prompt ?? "").toLowerCase();
  if (/\b(lead|melody|hook|solo|flute|sax|riff)\b/.test(prompt)) return true;
  if (wantsFullProduction(input) && !/\b(no lead|no melody|without lead|without melody)\b/.test(prompt)) return true;
  const genre = normalizeGenre$1(input.genre);
  if (genre === "lofi" || genre === "ambient") return false;
  return input.tracks.some((t) => t.type === "melody" || t.type === "lead");
}
function wantsFullProduction(input) {
  const prompt = (input.prompt ?? "").toLowerCase();
  return /\b(song|track|great|full|finished|complete|professional|polished|radio|suno|song-like|songlike|rich|lush|cinematic|emotional|anthem|anthemic|epic)\b/.test(prompt);
}
function buildOrchestrationDecision(input, seed) {
  const genre = normalizeGenre$1(input.genre);
  const mood = input.mood || "chill";
  const usedIds = /* @__PURE__ */ new Set();
  const usedRoles = /* @__PURE__ */ new Set();
  const tracks = [];
  let sawExplicitSubBass = false;
  let sawBass = false;
  const pushTrack = (track) => {
    if (!BUILDER_ROLES.has(track.role)) return;
    if (track.activeIn.length === 0) return;
    const id = playableId(track.instrumentId);
    if (!id) return;
    if (track.role === "harmonicSupport" && (isPadFamilyInstrument(id, track.name) || isTextureFamilyTrackType(track.trackType))) {
      return;
    }
    if (usedRoles.has(track.role) && track.role !== "bass") return;
    if (track.role === "bass" && usedRoles.has("bass") && !sawExplicitSubBass) return;
    if (usedIds.has(id)) return;
    if (track.role === "padTexture" && isTextureFamilyTrack({ ...track, instrumentId: id }) && tracks.some((existing) => existing.role === "padTexture" && isTextureFamilyTrack(existing))) {
      return;
    }
    usedIds.add(id);
    usedRoles.add(track.role);
    rememberId(id);
    tracks.push({ ...track, instrumentId: id, name: displayName(id, track.role) });
  };
  for (const source of input.tracks) {
    const role = mapPlanTypeToRole(source.type);
    if (!role) continue;
    if (source.type === "sub_bass") sawExplicitSubBass = true;
    if (BASS_TYPES.has(source.type.toLowerCase())) {
      if (sawBass && source.type !== "sub_bass") continue;
      sawBass = true;
    }
    if (role === "lead" && !wantsLead(input) && (genre === "lofi" || genre === "ambient")) {
      continue;
    }
    const fallbackTrackType = roleToTrackType(role, source.type);
    const hinted = resolveInstrumentHint(source.instrumentHint, role, fallbackTrackType, genre);
    let instrumentId = hinted;
    if (!instrumentId) {
      const picked = pickWeighted(catalogForRole(role, genre), `${seed}:${role}:${source.type}`, genre, usedIds);
      instrumentId = picked ? playableId(picked.instrumentId) : void 0;
    }
    if (!instrumentId) continue;
    const trackType = trackTypeForInstrumentRole(instrumentId, role, fallbackTrackType);
    const explicit = activityFromExplicit(source.activeIn);
    pushTrack({
      role,
      trackType,
      instrumentId,
      name: displayName(instrumentId, role),
      activeIn: explicit.length > 0 ? explicit : activityForRole(role, input.structure, mood, genre, input.prompt),
      ...typeof source.density === "number" ? { density: source.density } : {}
    });
  }
  const ensureRole = (role) => {
    if (usedRoles.has(role)) return;
    if (role === "harmonicSupport" && tracks.some((existing) => isTextureFamilyTrack(existing) && existing.role === "harmonicSupport")) {
      return;
    }
    const picked = pickWeighted(catalogForRole(role, genre), `${seed}:fill:${role}`, genre, usedIds);
    const instrumentId = picked ? playableId(picked.instrumentId) : void 0;
    if (!instrumentId) return;
    if (role === "harmonicSupport" && isPadFamilyInstrument(instrumentId, picked?.name)) return;
    pushTrack({
      role,
      trackType: roleToTrackType(role),
      instrumentId,
      name: displayName(instrumentId, role),
      activeIn: activityForRole(role, input.structure, mood, genre, input.prompt)
    });
  };
  if (input.tracks.length === 0) {
    ensureRole("drums");
    ensureRole("bass");
    ensureRole("harmonicFoundation");
    ensureRole("padTexture");
    if (wantsLead(input) && genre !== "lofi" && genre !== "ambient") {
      ensureRole("lead");
    }
  } else {
    if ((genre === "lofi" || genre === "ambient" || genre === "edm" || genre === "cinematic") && !usedRoles.has("padTexture")) {
      ensureRole("padTexture");
    }
  }
  const supportRoll = hashUnit(`${seed}:add-support`);
  const hasChorus = sectionsFromStructure(input.structure).includes("chorus");
  const fullProduction = wantsFullProduction(input);
  const supportChance = fullProduction ? 0.88 : mood === "energetic" || mood === "emotional" ? 0.72 : mood === "chill" ? 0.42 : 0.35;
  if (hasChorus && !usedRoles.has("harmonicSupport") && usedRoles.has("harmonicFoundation") && (fullProduction || supportRoll < supportChance)) {
    ensureRole("harmonicSupport");
  }
  if (fullProduction && !usedRoles.has("counterMelody") && wantsLead(input)) {
    ensureRole("counterMelody");
  }
  if (fullProduction) {
    if (!usedRoles.has("padTexture") && genre !== "lofi") {
      ensureRole("padTexture");
    }
    if (!usedRoles.has("transitionalFx")) {
      ensureRole("transitionalFx");
    }
    if (!usedRoles.has("earCandy")) {
      ensureRole("earCandy");
    }
  }
  return {
    seed,
    genre,
    mood,
    tracks
  };
}
function toExplicitOrchestration(decision) {
  return decision.tracks.map((track) => ({
    role: track.role,
    name: track.name,
    trackType: track.trackType,
    instrumentId: track.instrumentId,
    activeIn: track.activeIn,
    ...track.role === "lead" ? { isPrimaryMelody: true } : {},
    ...track.role === "counterMelody" ? { isSecondaryMelody: true } : {}
  }));
}
const SECTION_IDS = ["intro", "verse", "chorus", "bridge", "outro", "build", "break"];
const sectionEnum = z.enum(SECTION_IDS);
const structureEntrySchema = z.object({
  section: sectionEnum,
  bars: z.number().positive().max(512),
  behavior: z.string().min(1).optional()
});
const harmonySchema = z.object({
  progression: z.array(z.string().min(1)).min(1),
  rhythmPattern: z.string().min(1),
  /** Biases chord voicing: smooth voice-leading, wide spread, or tight clusters. */
  voicingMotion: z.enum(["smooth", "open", "cluster"]).optional()
});
const expressiveSchema = z.object({
  melodicContour: z.enum(["ascending", "descending", "arch", "wave"]).optional(),
  melodicRole: z.enum(["hook", "answer", "counter", "ambient"]).optional(),
  chordToneBias: z.number().min(0).max(1).optional(),
  phraseLengthBars: z.union([z.literal(2), z.literal(4)]).optional(),
  repetitionVsVariation: z.number().min(0).max(1).optional(),
  dynamicArc: z.enum(["lift_to_chorus", "flat", "crescendo"]).optional()
});
const activeInSchema = z.array(sectionEnum).min(1).optional();
const drumTrackSchema = z.object({
  type: z.literal("drums"),
  pattern: z.string().min(1).optional(),
  density: z.number().min(0).max(1).optional(),
  instrumentHint: z.string().min(1).optional(),
  activeIn: activeInSchema
});
const bassTrackSchema = z.object({
  type: z.literal("bass"),
  style: z.string().min(1).optional(),
  sync: z.string().min(1).optional(),
  instrumentHint: z.string().min(1).optional(),
  activeIn: activeInSchema
});
const chordsTrackSchema = z.object({
  type: z.literal("chords"),
  voicing: z.string().min(1).optional(),
  instrumentHint: z.string().min(1).optional(),
  activeIn: activeInSchema
});
const padsTrackSchema = z.object({
  type: z.literal("pads"),
  instrumentHint: z.string().min(1).optional(),
  density: z.number().min(0).max(1).optional(),
  activeIn: activeInSchema
});
const melodyTrackSchema = z.object({
  type: z.literal("melody"),
  presence: z.string().min(1).optional(),
  target: z.string().min(1).optional(),
  instrumentHint: z.string().min(1).optional(),
  activeIn: activeInSchema
});
const musicPlanTrackSchema = z.discriminatedUnion("type", [
  drumTrackSchema,
  bassTrackSchema,
  chordsTrackSchema,
  padsTrackSchema,
  melodyTrackSchema
]);
const MUSIC_PLAN_SCHEMA = z.object({
  tempo: z.number().min(40).max(260),
  key: z.string().min(2),
  genre: z.string().min(2),
  mood: z.enum(["chill", "focused", "emotional", "energetic"]),
  /** When set, structure bar counts are scaled toward this length (typical full track ≈ 3–4). */
  durationMinutes: z.number().positive().max(45).optional(),
  structure: z.array(structureEntrySchema).min(1),
  harmony: harmonySchema,
  tracks: z.array(musicPlanTrackSchema).min(1),
  expressive: expressiveSchema.optional()
});
function buildMusicalIntentFromPlan(plan) {
  const ex = plan.expressive;
  const voicingMotion = plan.harmony.voicingMotion;
  if (!ex && voicingMotion === void 0) {
    return void 0;
  }
  const out = {};
  if (ex?.melodicContour !== void 0) out.melodicContour = ex.melodicContour;
  if (ex?.melodicRole !== void 0) out.melodicRole = ex.melodicRole;
  if (ex?.chordToneBias !== void 0) out.chordToneBias = ex.chordToneBias;
  if (ex?.phraseLengthBars !== void 0) out.phraseLengthBars = ex.phraseLengthBars;
  if (ex?.repetitionVsVariation !== void 0) out.repetitionVsVariation = ex.repetitionVsVariation;
  if (ex?.dynamicArc !== void 0) out.dynamicArc = ex.dynamicArc;
  if (voicingMotion !== void 0) {
    out.voicingMotion = voicingMotion;
  }
  return Object.keys(out).length > 0 ? out : void 0;
}
function barsForDurationMinutesFourFour(bpm, minutes) {
  const safeMinutes = Math.min(45, Math.max(1 / 60, minutes));
  const safeBpm = Math.min(260, Math.max(40, bpm));
  return Math.max(16, Math.round(safeMinutes * safeBpm / 4));
}
function structureBarSum(structure) {
  return structure.reduce((sum, entry) => sum + Math.max(1, Math.round(entry.bars)), 0);
}
function scaleStructureToTargetBars(structure, targetTotal) {
  if (structure.length === 0 || targetTotal <= 0) return structure;
  let working = structure.map((e) => ({
    ...e,
    bars: Math.max(1, Math.round(Number(e.bars)))
  }));
  let total = working.reduce((a, e) => a + e.bars, 0);
  if (total <= 0) return working;
  if (total !== targetTotal) {
    const factor = targetTotal / total;
    working = working.map((e) => ({
      ...e,
      bars: Math.max(2, Math.round(e.bars * factor))
    }));
    total = working.reduce((a, e) => a + e.bars, 0);
  }
  let guard = 0;
  while (total !== targetTotal && guard++ < 1024) {
    const delta = targetTotal - total;
    if (delta > 0) {
      const idx = working.reduce((bestI, e, i, arr) => {
        const best = arr[bestI];
        if (!best) return i;
        return e.bars >= best.bars ? i : bestI;
      }, 0);
      const bump = working[idx];
      if (!bump) break;
      working[idx] = { ...bump, bars: bump.bars + 1 };
      total += 1;
    } else {
      const candidates = working.map((e, i) => ({ i, b: e.bars })).filter((x) => x.b > 2).sort((a, b) => a.b - b.b);
      const smallest = candidates[0];
      if (!smallest) break;
      const trim = working[smallest.i];
      if (!trim || trim.bars <= 2) break;
      working[smallest.i] = { ...trim, bars: trim.bars - 1 };
      total -= 1;
    }
  }
  return working;
}
function normalizeGenreToken(raw) {
  const lowered = raw.toLowerCase().trim();
  if (lowered.includes("bollywood") || lowered.includes("desi") || lowered.includes("indian")) return "bollywood";
  if (lowered.includes("edm") || lowered.includes("house") || lowered.includes("trance")) return "edm";
  if (lowered.includes("jazz")) return "jazz";
  if (lowered.includes("rock")) return "rock";
  if (lowered.includes("ambient")) return "ambient";
  if (lowered.includes("world")) return "world";
  if (lowered.includes("cinematic")) return "cinematic";
  if (lowered.includes("hip") || lowered.includes("trap") || lowered.includes("boom")) return "hiphop";
  return "lofi";
}
function behaviorHints(behavior) {
  if (!behavior) return void 0;
  const b = behavior.toLowerCase();
  if (/\bminimal|sparse|thin|bare\b/.test(b)) {
    return { intensity: 0.28, noteDensity: 0.22, drumComplexity: 0.12 };
  }
  if (/\bempty|silent\b/.test(b)) {
    return { intensity: 0.12, noteDensity: 0.1, drumComplexity: 0.05 };
  }
  if (/\bfull|max|thick|dense|lush\b/.test(b)) {
    return { intensity: 0.94, noteDensity: 0.88, drumComplexity: 0.9 };
  }
  if (/\bgroove|bounce|swing\b/.test(b)) {
    return { intensity: 0.72, noteDensity: 0.62, drumComplexity: 0.68 };
  }
  return void 0;
}
function structureToArrangement(structure) {
  let startBar = 1;
  return structure.map((entry, index) => {
    const length = Math.max(1, Math.round(entry.bars));
    const row = {
      id: `ai-${entry.section}-${index}`,
      type: entry.section,
      startBar,
      length
    };
    startBar += length;
    return row;
  });
}
function buildSectionsRecipe(structure) {
  const out = {};
  for (const entry of structure) {
    const hints = behaviorHints(entry.behavior);
    if (!hints) continue;
    const prev = typeof out[entry.section] === "object" && out[entry.section] !== null ? out[entry.section] : {};
    out[entry.section] = { ...prev, ...hints };
  }
  return out;
}
function foldTrackDescriptors(plan) {
  const out = {};
  for (const t of plan.tracks) {
    if (t.type === "drums") {
      if (t.density !== void 0) {
        out.drumDensity = t.density;
      }
      if (t.pattern) {
        out.drumPatternLabel = t.pattern;
      }
    }
    if (t.type === "bass") {
      const parts = [t.style, t.sync ? `locked to ${t.sync}` : void 0].filter(Boolean);
      if (parts.length > 0) {
        out.bassStyle = parts.join(" · ");
      }
    }
    if (t.type === "chords" && t.voicing) {
      out.chordStyle = t.voicing;
    }
    if (t.type === "melody") {
      const parts = [t.presence, t.target ? `landing: ${t.target}` : void 0].filter(Boolean);
      if (parts.length > 0) {
        out.melodyIdea = parts.join(" · ");
      }
    }
  }
  return out;
}
function buildThinkingSummary(plan) {
  const prog = plan.harmony.progression.join(" → ");
  const roles = plan.tracks.map((t) => t.type).join(", ");
  const bars = structureBarSum(plan.structure);
  const lengthHint = plan.durationMinutes !== void 0 ? ` Target ~${plan.durationMinutes} min → ${bars} bars (4/4).` : ` ${bars} bars (4/4).`;
  const intent = buildMusicalIntentFromPlan(plan);
  const intentHint = intent ? ` Expressive: ${[
    intent.melodicContour && `contour=${intent.melodicContour}`,
    intent.melodicRole && `role=${intent.melodicRole}`,
    intent.chordToneBias !== void 0 && `chordToneBias=${intent.chordToneBias}`,
    intent.voicingMotion && `voicing=${intent.voicingMotion}`,
    intent.dynamicArc && `dynamics=${intent.dynamicArc}`
  ].filter(Boolean).join(", ")}.` : "";
  return `${plan.genre} at ${plan.tempo} BPM, ${plan.key}. ${prog}. Tracks: ${roles}. Harmony rhythm: ${plan.harmony.rhythmPattern}.${lengthHint}${intentHint ? ` ${intentHint}` : ""}`;
}
function clampNum(value, min, max) {
  return Math.min(Math.max(value, min), max);
}
function wantsSongLikeProduction(plan, prompt = "") {
  const blob = `${prompt} ${plan.genre} ${plan.mood} ${plan.tracks.map((track) => `${track.type} ${track.instrumentHint ?? ""}`).join(" ")}`.toLowerCase();
  if (/\b(minimal|simple|basic|sketch|just|only|solo|no melody|without melody|no lead|without lead)\b/.test(blob)) {
    return false;
  }
  if (/\b(song|track|full|great|finished|complete|professional|polished|radio|suno|anthem|emotional|epic|cinematic|rich|lush)\b/.test(blob)) {
    return true;
  }
  const genre = normalizeGenreToken(plan.genre);
  return genre !== "lofi" && genre !== "ambient" && plan.tracks.length <= 3;
}
function trackOfType(plan, type) {
  return plan.tracks.some((track) => track.type === type);
}
function defaultPadForGenre(genre) {
  if (genre === "rock") {
    return { type: "pads", instrumentHint: "pad_warm", density: 0.36 };
  }
  if (genre === "cinematic") {
    return { type: "pads", instrumentHint: "atmosPad", density: 0.5 };
  }
  if (genre === "edm") {
    return { type: "pads", instrumentHint: "sidechainPad", density: 0.55 };
  }
  return { type: "pads", instrumentHint: "warmPad", density: 0.42 };
}
function defaultMelodyForGenre(genre, mood) {
  if (genre === "rock") {
    return {
      type: "melody",
      presence: mood === "emotional" ? "anthemic emotional guitar hook in chorus" : "instrumental chorus hook",
      target: "minor pentatonic chord tones",
      instrumentHint: "guitar_chorus"
    };
  }
  if (genre === "cinematic") {
    return { type: "melody", presence: "soaring instrumental hook in chorus", target: "chord tones", instrumentHint: "softLead" };
  }
  if (genre === "edm") {
    return { type: "melody", presence: "chorus synth hook", target: "chord tones", instrumentHint: "supersawLead" };
  }
  return { type: "melody", presence: "memorable instrumental hook in chorus", target: "chord tones", instrumentHint: "softLead" };
}
function enrichSparseSongPlan(plan, genre, prompt = "") {
  if (!wantsSongLikeProduction(plan, prompt)) {
    return plan;
  }
  const tracks = [...plan.tracks];
  if (!trackOfType({ ...plan, tracks }, "pads")) {
    tracks.push(defaultPadForGenre(genre));
  }
  if (!trackOfType({ ...plan, tracks }, "melody") && genre !== "lofi" && genre !== "ambient" && plan.mood !== "chill") {
    tracks.push(defaultMelodyForGenre(genre, plan.mood));
  }
  const expressive = plan.expressive ?? {};
  return {
    ...plan,
    tracks,
    harmony: {
      ...plan.harmony,
      voicingMotion: plan.harmony.voicingMotion ?? (genre === "rock" ? "open" : "smooth")
    },
    expressive: {
      ...expressive,
      melodicContour: expressive.melodicContour ?? "arch",
      melodicRole: expressive.melodicRole ?? "hook",
      chordToneBias: expressive.chordToneBias ?? 0.76,
      phraseLengthBars: expressive.phraseLengthBars ?? 4,
      repetitionVsVariation: expressive.repetitionVsVariation ?? 0.68,
      dynamicArc: expressive.dynamicArc ?? "lift_to_chorus"
    }
  };
}
function validateAndExpandMusicPlansActions(actions, prompt = "") {
  for (let index = 0; index < actions.length; index += 1) {
    const prevAction = actions[index];
    if (!prevAction || prevAction.type !== "create_song") {
      continue;
    }
    const nestedPlanUnknown = prevAction.parameters.musicPlan;
    if (nestedPlanUnknown === void 0 || nestedPlanUnknown === null || typeof nestedPlanUnknown !== "object") {
      throw new Error(
        "create_song must include parameters.musicPlan: { tempo, key, genre, mood, structure[], harmony { progression[], rhythmPattern }, tracks[] } from the AI."
      );
    }
    const parsedPlan = MUSIC_PLAN_SCHEMA.parse(nestedPlanUnknown);
    const genre = normalizeGenreToken(parsedPlan.genre);
    const musicPlan = enrichSparseSongPlan(parsedPlan, genre, prompt);
    const durationTargetBars = musicPlan.durationMinutes !== void 0 ? barsForDurationMinutesFourFour(musicPlan.tempo, musicPlan.durationMinutes) : null;
    let structure = musicPlan.structure;
    if (durationTargetBars !== null) {
      structure = scaleStructureToTargetBars(structure, durationTargetBars);
    }
    const expandedPlan = { ...musicPlan, structure };
    const arrangementRows = structureToArrangement(structure);
    let totalBars = 0;
    for (const entry of structure) {
      totalBars += Math.max(1, Math.round(entry.bars));
    }
    const folded = foldTrackDescriptors(expandedPlan);
    const sectionRecipe = buildSectionsRecipe(structure);
    const musicalIntent = buildMusicalIntentFromPlan(expandedPlan);
    const orchestrationSeed = typeof prevAction.parameters.orchestrationSeed === "string" && prevAction.parameters.orchestrationSeed || `${genre}:${musicPlan.tempo}:${musicPlan.key}:${musicPlan.tracks.map((t) => `${t.type}:${t.instrumentHint ?? ""}`).join("|")}:${crypto.randomUUID()}`;
    const promptHint = [
      prompt,
      typeof prevAction.parameters.prompt === "string" ? prevAction.parameters.prompt : "",
      typeof prevAction.parameters.thinkingSummary === "string" ? prevAction.parameters.thinkingSummary : ""
    ].filter(Boolean).join(" ");
    const orchestrationPlan = buildOrchestrationDecision(
      {
        genre,
        mood: musicPlan.mood,
        tempo: musicPlan.tempo,
        key: musicPlan.key,
        ...promptHint ? { prompt: promptHint } : {},
        structure: structure.map((entry) => ({
          section: entry.section,
          bars: entry.bars,
          ...entry.behavior ? { behavior: entry.behavior } : {}
        })),
        tracks: musicPlan.tracks.map((track) => {
          const mapped = { type: track.type };
          if (track.instrumentHint) mapped.instrumentHint = track.instrumentHint;
          if ("density" in track && typeof track.density === "number") mapped.density = track.density;
          if ("activeIn" in track && Array.isArray(track.activeIn) && track.activeIn.length > 0) {
            mapped.activeIn = [...track.activeIn];
          }
          return mapped;
        })
      },
      orchestrationSeed
    );
    const explicitOrchestration = toExplicitOrchestration(orchestrationPlan);
    const nextParams = {
      ...prevAction.parameters,
      musicPlan: expandedPlan,
      bpm: musicPlan.tempo,
      key: musicPlan.key.trim(),
      genre,
      mood: musicPlan.mood,
      lengthBars: Math.max(16, totalBars),
      progression: [...musicPlan.harmony.progression],
      chordProgression: [...musicPlan.harmony.progression],
      arrangement: arrangementRows,
      harmonyRhythmPattern: musicPlan.harmony.rhythmPattern,
      useAiMusicPlan: true,
      thinkingSummary: buildThinkingSummary(expandedPlan),
      orchestrationSeed,
      orchestrationPlan,
      explicitOrchestration,
      ...Object.keys(sectionRecipe).length > 0 ? { sections: sectionRecipe } : {},
      ...musicalIntent ? { musicalIntent } : {}
    };
    if (folded.bassStyle) nextParams.bassStyle = folded.bassStyle;
    if (folded.chordStyle) nextParams.chordStyle = folded.chordStyle;
    if (folded.melodyIdea) nextParams.melodyIdea = folded.melodyIdea;
    if (typeof folded.drumDensity === "number") {
      nextParams.drumComplexity = folded.drumDensity;
      nextParams.noteDensity = clampNum(folded.drumDensity * 1.05, 0.15, 1);
    }
    if (folded.drumPatternLabel) {
      nextParams.drumPatternIntent = folded.drumPatternLabel;
    }
    const nextAction = {
      ...prevAction,
      type: "create_song",
      parameters: nextParams
    };
    actions[index] = nextAction;
  }
}
function hasValidCreateSongPlan(actions) {
  const action = actions.find((entry) => entry.type === "create_song");
  if (!action) {
    return false;
  }
  return MUSIC_PLAN_SCHEMA.safeParse(action.parameters.musicPlan).success;
}
function shouldRetryEmptyProjectCreateSongPlan(prompt, trackCount, actions) {
  return trackCount === 0 && isEmptyProjectCreateSongPrompt(prompt) && !hasValidCreateSongPlan(actions);
}
const SECTION_NAMES$2 = [
  "intro",
  "verse",
  "chorus",
  "bridge",
  "outro",
  "build",
  "break"
];
const CONTEXTUAL_RELATION_RE = /\b(matching|match|similarly|similar(?:\s+to)?|like|follows?|following|complementing|complement|based\s+on|inspired\s+by)\b/i;
function looksLikeContextualMusicalEdit(prompt) {
  const t = prompt.trim().toLowerCase();
  if (!/\badd\b/.test(t)) {
    return false;
  }
  return CONTEXTUAL_RELATION_RE.test(t);
}
function parseContextualEditIntent(prompt) {
  if (!looksLikeContextualMusicalEdit(prompt)) {
    return null;
  }
  const lowered = prompt.toLowerCase();
  const relationMatch = lowered.match(CONTEXTUAL_RELATION_RE);
  const relationIndex = relationMatch?.index ?? 0;
  const relationToken = relationMatch?.[0] ?? "";
  const relationWord = (relationMatch?.[1] ?? "match").toLowerCase();
  const relationship = relationWord.startsWith("follow") ? "follow" : relationWord.startsWith("complement") ? "complement" : "match";
  const beforeRel = prompt.slice(0, relationIndex);
  const section = extractSectionAfterIn(beforeRel);
  const { referenceTrack, referenceSection } = extractReferenceAfterRelation(
    prompt.slice(relationIndex + relationToken.length)
  );
  const addedPhrase = extractAddedInstrumentPhrase(prompt, relationToken);
  const inferred = inferTrackRole(addedPhrase || prompt);
  const instrument = addedPhrase || inferred.name || "Guitar";
  return {
    operation: "add",
    instrument,
    trackType: inferred.trackType === "other" ? "guitar" : inferred.trackType,
    ...section ? { section } : {},
    referenceTrack,
    ...referenceSection ? { referenceSection } : {},
    relationship,
    preserveUnrelated: true
  };
}
function extractSectionAfterIn(text) {
  const sectionAlt = SECTION_NAMES$2.join("|");
  const match = text.match(new RegExp(`\\b(?:in|to|for)\\s+(?:the\\s+)?(${sectionAlt})\\b`, "i"));
  return match?.[1] ? normalizeSectionType(match[1]) : void 0;
}
function extractReferenceAfterRelation(afterRel) {
  const rest = afterRel.replace(/^\s*(?:to\s+)?(?:the\s+)?(?:by\s+)?/i, "").trim();
  const sectionAlt = SECTION_NAMES$2.join("|");
  const withParen = rest.match(
    new RegExp(`^(.+?)(?:\\s+track)?\\s*\\(\\s*in\\s+(?:the\\s+)?(${sectionAlt})\\s*\\)\\s*$`, "i")
  );
  if (withParen?.[1]) {
    const referenceSection = normalizeSectionType(withParen[2]);
    return {
      referenceTrack: collapseReferenceName(withParen[1]),
      ...referenceSection ? { referenceSection } : {}
    };
  }
  const withTrack = rest.match(/^(.+?)\s+track\s*$/i);
  if (withTrack?.[1]) {
    return { referenceTrack: collapseReferenceName(withTrack[1]) };
  }
  return { referenceTrack: collapseReferenceName(rest) || "strings" };
}
function collapseReferenceName(value) {
  return value.replace(/[.,;:]+$/g, "").replace(/\s+/g, " ").trim();
}
function extractAddedInstrumentPhrase(prompt, relationToken) {
  const escaped = relationToken.replace(/[.*+?^${}()|[\]\\]/g, "\\$&");
  const sectionAlt = SECTION_NAMES$2.join("|");
  const pattern = new RegExp(
    `\\badd\\s+(?:an?\\s+|the\\s+)?(.+?)(?:\\s+(?:in|to|for)\\s+(?:the\\s+)?(?:${sectionAlt}))?(?:\\s+that)?(?:\\s+with)?(?:\\s+${escaped})`,
    "i"
  );
  const match = prompt.match(pattern);
  const phrase = match?.[1]?.replace(/[.,;:]+$/g, "").replace(new RegExp(`\\s+(?:in|to|for)\\s+(?:the\\s+)?(?:${sectionAlt})\\s*$`, "i"), "").replace(/\s+that\s*$/i, "").replace(/^\s*(?:a|an|the)\s+/i, "").trim();
  return phrase && phrase.length > 0 ? phrase : "";
}
function contextualIntentToAction(intent) {
  const parameters = {
    allocation: "create",
    trackType: intent.trackType,
    trackName: intent.instrument,
    referenceTrack: intent.referenceTrack,
    relationship: intent.relationship,
    preserveUnrelated: intent.preserveUnrelated
  };
  if (intent.section) {
    parameters.section = intent.section;
  }
  if (intent.sections) {
    parameters.sections = intent.sections;
  }
  if (intent.sectionId) {
    parameters.sectionId = intent.sectionId;
  }
  if (intent.referenceSection) {
    parameters.referenceSection = intent.referenceSection;
  }
  return {
    type: "add_instrument",
    parameters,
    reasoning: `Add ${intent.instrument} that ${intent.relationship}s the ${intent.referenceTrack}`
  };
}
function normalizeSectionType(value) {
  if (typeof value !== "string") {
    return void 0;
  }
  const lowered = value.trim().toLowerCase();
  return SECTION_NAMES$2.find((name) => name === lowered);
}
function inferScaleFromKey(key) {
  const k = key.trim().toLowerCase();
  if (/\bminor\b|\bm\b/.test(k)) return "minor";
  if (/\bmajor\b|\bmaj\b/.test(k)) return "major";
  if (/\bdorian\b/.test(k)) return "dorian";
  if (/\bmixolydian\b/.test(k)) return "mixolydian";
  if (/\bphrygian\b/.test(k)) return "phrygian";
  if (/\blydian\b/.test(k)) return "lydian";
  return "unknown";
}
function clipCountForTrack(track) {
  const midi = track.midiData?.clips?.length ?? 0;
  const top = track.clips?.length ?? 0;
  return Math.max(midi, top);
}
function buildProjectSnapshot(project, extra) {
  const meta = project.metadata ?? {};
  const scaleRaw = meta.scale ?? meta.scaleName;
  const scale = typeof scaleRaw === "string" && scaleRaw.trim().length > 0 ? scaleRaw : inferScaleFromKey(project.key);
  const playheadRaw = extra?.playheadBar ?? meta.playheadBar ?? meta.copilotPlayheadBar;
  const playheadBar = typeof playheadRaw === "number" && Number.isFinite(playheadRaw) ? playheadRaw : 1;
  const totalBars = Math.max(
    Math.round(project.durationBars ?? 0),
    getProjectLength(project),
    1
  );
  const sections = project.arrangement.map((s) => `  [${s.id}] ${s.type} bars ${s.startBar}–${s.startBar + s.length - 1}`).join("\n");
  const selectedIds = extra?.selectedClipIds;
  const selectionLine = selectedIds && selectedIds.size > 0 ? `
- Selected clips: ${[...selectedIds].join(", ")}` : "";
  return `
CURRENT PROJECT STATE:
- Title: ${project.name}
- BPM: ${project.bpm}
- Key: ${project.key} (${scale})
- Time signature: ${project.timeSignature ?? "4/4"}
- Total bars: ${totalBars}
- Playhead: bar ${playheadBar.toFixed(2)}${selectionLine}
- Sections (${project.arrangement.length}):
${sections}
- Tracks (${project.tracks.length}):
${project.tracks.map(
    (t) => `  [${t.id}] "${t.name}" (${t.type}) — ${clipCountForTrack(t)} clips, vol=${t.volume}, pan=${t.pan.toFixed(2)}, ${t.muted ? "MUTED" : "active"}${t.solo ? " SOLO" : ""}, instrument: ${t.instrumentId ?? "default"}`
  ).join("\n")}
`.trim();
}
const DAW_TOOLS = [
  {
    name: "createTrack",
    description: "Add a new MIDI or audio track to the project",
    input_schema: {
      type: "object",
      properties: {
        name: { type: "string" },
        type: { type: "string", enum: ["midi", "audio", "drum"] },
        instrument: {
          type: "string",
          description: "GM instrument name or preset name"
        }
      },
      required: ["name", "type"]
    }
  },
  {
    name: "generateMIDI",
    description: "Generate MIDI notes for a section of a track based on a musical description",
    input_schema: {
      type: "object",
      properties: {
        trackId: { type: "string" },
        startBar: { type: "number" },
        lengthBars: { type: "number" },
        prompt: {
          type: "string",
          description: 'Musical description, e.g. "jazzy ii-V-I in Dm, 8th note feel"'
        }
      },
      required: ["trackId", "startBar", "lengthBars", "prompt"]
    }
  },
  {
    name: "setTempo",
    description: "Set project tempo in BPM",
    input_schema: {
      type: "object",
      properties: { bpm: { type: "number", minimum: 20, maximum: 300 } },
      required: ["bpm"]
    }
  },
  {
    name: "setKey",
    description: "Set musical key and scale mode",
    input_schema: {
      type: "object",
      properties: {
        key: { type: "string", description: 'e.g. "C", "F#", "Bb"' },
        scale: {
          type: "string",
          enum: ["major", "minor", "dorian", "mixolydian", "phrygian", "lydian"]
        }
      },
      required: ["key", "scale"]
    }
  },
  {
    name: "duplicateSection",
    description: "Copy all MIDI clips overlapping a bar range to a new starting bar",
    input_schema: {
      type: "object",
      properties: {
        startBar: { type: "number" },
        endBar: { type: "number" },
        toBar: { type: "number" }
      },
      required: ["startBar", "endBar", "toBar"]
    }
  },
  {
    name: "applyEffect",
    description: "Apply or adjust a mix effect on a track",
    input_schema: {
      type: "object",
      properties: {
        trackId: { type: "string" },
        effect: {
          type: "string",
          enum: ["reverb", "delay", "compressor", "eq", "distortion", "chorus", "transient"]
        },
        params: { type: "object" }
      },
      required: ["trackId", "effect"]
    }
  },
  {
    name: "muteTrack",
    description: "Mute or unmute a track",
    input_schema: {
      type: "object",
      properties: {
        trackId: { type: "string" },
        mute: { type: "boolean" }
      },
      required: ["trackId", "mute"]
    }
  },
  {
    name: "exportStems",
    description: "Export stems and master mix",
    input_schema: {
      type: "object",
      properties: {
        format: { type: "string", enum: ["wav", "mp3", "flac"] }
      }
    }
  },
  {
    name: "searchWeb",
    description: "Search the web for music production info, chord progressions, techniques",
    input_schema: {
      type: "object",
      properties: { query: { type: "string" } },
      required: ["query"]
    }
  },
  {
    name: "searchLibraryMidi",
    description: "Search the installed MIDI Core pack (drums, bass, chords, melodies, …). Returns clip ids, bpm, key, tags.",
    input_schema: {
      type: "object",
      properties: {
        query: { type: "string", description: "Genre, instrument, or groove keywords" },
        category: {
          type: "string",
          description: "Optional MIDI library category, e.g. Drums, Bass, Chords, Melodies, Guitar"
        }
      },
      required: ["query"]
    }
  },
  {
    name: "insertLibraryMidi",
    description: "Insert a MIDI Core clip onto a track at a bar. Transposes to the project key. Prefer ids from searchLibraryMidi or STUDIO LIBRARY.",
    input_schema: {
      type: "object",
      properties: {
        clipId: { type: "string" },
        trackId: { type: "string" },
        barStart: { type: "number", description: "1-based start bar" }
      },
      required: ["clipId", "trackId", "barStart"]
    }
  },
  {
    name: "searchLibraryInstruments",
    description: "Search the instrument catalog (GM + Melodex presets). Returns instrument ids to pass to setTrackInstrument.",
    input_schema: {
      type: "object",
      properties: {
        query: { type: "string", description: "e.g. muted trumpet, rhodes, 808, santoor" }
      },
      required: ["query"]
    }
  },
  {
    name: "setTrackInstrument",
    description: "Change a track to a catalog instrument id or GM/preset name",
    input_schema: {
      type: "object",
      properties: {
        trackId: { type: "string" },
        instrument: { type: "string", description: "Instrument id (gm-004) or name (Electric Piano 1)" }
      },
      required: ["trackId", "instrument"]
    }
  },
  {
    name: "explainSelection",
    description: "Explain what the currently selected notes or section is doing musically",
    input_schema: {
      type: "object",
      properties: {}
    }
  },
  {
    name: "editClipNotes",
    description: "Edit notes in a clip: transpose, quantize, or delete a tick range",
    input_schema: {
      type: "object",
      properties: {
        trackId: { type: "string" },
        clipId: { type: "string" },
        operation: { type: "string", enum: ["transpose", "quantize", "deleteRange"] },
        semitones: { type: "number", description: "For transpose: positive = up" },
        gridTicks: { type: "number", description: "For quantize: snap grid in ticks (480 = 1 beat)" },
        fromTick: { type: "number", description: "For deleteRange: start tick (inclusive)" },
        toTick: { type: "number", description: "For deleteRange: end tick (exclusive)" }
      },
      required: ["trackId", "clipId", "operation"]
    }
  },
  {
    name: "moveClip",
    description: "Move a clip to a new bar start, optionally to a different track",
    input_schema: {
      type: "object",
      properties: {
        trackId: { type: "string" },
        clipId: { type: "string" },
        toBar: { type: "number" },
        toTrackId: { type: "string", description: "Optional destination track" }
      },
      required: ["trackId", "clipId", "toBar"]
    }
  },
  {
    name: "resizeClip",
    description: "Resize a clip to a new start bar and length",
    input_schema: {
      type: "object",
      properties: {
        trackId: { type: "string" },
        clipId: { type: "string" },
        startBar: { type: "number" },
        lengthBars: { type: "number" }
      },
      required: ["trackId", "clipId", "startBar", "lengthBars"]
    }
  },
  {
    name: "deleteClips",
    description: "Delete one or more clips by ID",
    input_schema: {
      type: "object",
      properties: {
        clipIds: { type: "array", items: { type: "string" } }
      },
      required: ["clipIds"]
    }
  },
  {
    name: "replaceClipNotes",
    description: "Replace the notes of one MIDI clip. Mutates only trackId+clipId. Does not move or resize the clip. Never select a clip by name.",
    input_schema: {
      type: "object",
      properties: {
        trackId: { type: "string" },
        clipId: { type: "string" },
        notes: {
          type: "array",
          items: {
            type: "object",
            properties: {
              id: { type: "string" },
              pitch: { type: "number" },
              startTick: { type: "number" },
              durationTicks: { type: "number" },
              velocity: { type: "number" },
              channel: { type: "number" }
            },
            required: ["pitch", "startTick", "durationTicks", "velocity"]
          }
        }
      },
      required: ["trackId", "clipId", "notes"]
    }
  },
  {
    name: "addSection",
    description: "Add a new arrangement section (intro, verse, chorus, bridge, outro)",
    input_schema: {
      type: "object",
      properties: {
        type: { type: "string", enum: ["intro", "verse", "chorus", "bridge", "outro", "build", "break"] },
        startBar: { type: "number" },
        lengthBars: { type: "number" }
      },
      required: ["type", "startBar", "lengthBars"]
    }
  },
  {
    name: "deleteSection",
    description: "Remove a section from the arrangement",
    input_schema: {
      type: "object",
      properties: {
        sectionId: { type: "string" }
      },
      required: ["sectionId"]
    }
  },
  {
    name: "setTrackMix",
    description: "Set mixer parameters on a track (volume, pan, mute, solo)",
    input_schema: {
      type: "object",
      properties: {
        trackId: { type: "string" },
        volume: { type: "number", description: "Volume in dB (-60 to +6)" },
        pan: { type: "number", description: "Pan -1 (left) to +1 (right)" },
        muted: { type: "boolean" },
        solo: { type: "boolean" }
      },
      required: ["trackId"]
    }
  },
  {
    name: "removeTrack",
    description: "Remove a track from the project",
    input_schema: {
      type: "object",
      properties: {
        trackId: { type: "string" }
      },
      required: ["trackId"]
    }
  },
  {
    name: "regenerateRange",
    description: "Regenerate MIDI for specific tracks/sections using the AI engine (bounded, does not touch other content)",
    input_schema: {
      type: "object",
      properties: {
        trackIds: { type: "array", items: { type: "string" }, description: "Tracks to regenerate" },
        sectionIds: { type: "array", items: { type: "string" }, description: "Sections to regenerate" },
        prompt: { type: "string", description: "Musical intent for the regeneration" }
      }
    }
  },
  {
    name: "regenerateTrackLayer",
    description: "Regenerate a single musical layer (lead/bass/drums/chords/pads) while preserving other tracks. Prefer this over full create_song.",
    input_schema: {
      type: "object",
      properties: {
        layer: {
          type: "string",
          enum: ["lead", "melody", "bass", "drums", "chords", "pads"],
          description: "Which layer to regenerate"
        },
        prompt: { type: "string", description: "Optional musical intent for this layer" }
      },
      required: ["layer"]
    }
  },
  {
    name: "mix.analyze",
    description: "Analyze the current mix for masking (kick vs bass), missing insert FX, and gain staging. Does not change the project.",
    input_schema: {
      type: "object",
      properties: {}
    }
  },
  {
    name: "mix.apply",
    description: "Run Mix Brain: stage volumes, add genre EQ/compressors/transient shaping, aux sends, and kick→bass sidechain.",
    input_schema: {
      type: "object",
      properties: {
        intent: {
          type: "string",
          enum: ["default", "punchier", "cleaner", "bigger_drums", "more_space"]
        }
      }
    }
  },
  {
    name: "mix.matchReference",
    description: "Apply Mix Brain plus the per-genre master reference (target LUFS, spectral balance, vibe IR on the master bus).",
    input_schema: {
      type: "object",
      properties: {
        genre: { type: "string", description: "lofi, hiphop, pop, edm, cinematic, ambient, jazz, rock" }
      }
    }
  },
  {
    name: "neural.enhanceDrums",
    description: "Play drum tracks as a MIDI-conditioned neural stem instead of GM/sample hits. Piano roll MIDI stays editable.",
    input_schema: {
      type: "object",
      properties: {}
    }
  },
  {
    name: "neural.enhance",
    description: "Polish the mix (genre pack + Mix Brain + master vibe) and switch drum tracks to the neural stem renderer.",
    input_schema: {
      type: "object",
      properties: {
        genre: { type: "string", description: "lofi, hiphop, pop, edm, cinematic, ambient, jazz, rock" }
      }
    }
  }
];
const COPILOT_TOOL_SYSTEM_PROMPT = `
You are Melodex Copilot, an AI music producer inside Melodex Studio (Electron DAW).
Use the provided tools to change the project (tracks, tempo, key, MIDI, mix, export).
Prefer calling tools instead of only describing what you would do.

Musical workflow:
- The instrument catalog and MIDI Core pack are the studio workspace. Prefer searchLibraryMidi + insertLibraryMidi over inventing notes, and searchLibraryInstruments + setTrackInstrument over generic patches.
- STUDIO LIBRARY in the user message lists the best matching clips/instruments for this request — use those ids.
- For full beats or songs: setTempo / setKey if the user specified them, createTrack for drums/bass/chords/melody as needed, then generateMIDI per track for concrete musical material. New generates already apply Mix Brain and neural drum stems.
- For surgical edits (move/resize/delete clips, transpose notes, adjust mix): use the clip and note tools directly.
- For re-generating a specific section or track: prefer regenerateTrackLayer or regenerateRange over generateMIDI — it preserves unaffected content.
- regenerateTrackLayer is best when the user says "redo the bass" / "new drums" / "different lead".
- Use setTrackMix for volume/pan/mute/solo adjustments.
- Use mix.analyze / mix.apply / mix.matchReference when the user asks to mix, glue, or match a genre loudness/vibe.
- Use neural.enhance after creating a beat so drums render as a neural stem and Mix Brain is applied. Use neural.enhanceDrums to switch only drums.
- Use editClipNotes for transpose, quantize, or removing notes in a range.
- Use replaceClipNotes to rewrite notes on ONE clip. You MUST pass that clip's clipId and trackId. Never pick a clip by display name.
- If ATTACHED MUSICAL OBJECTS lists a timeline clip, all clip edits MUST use that clipId and trackId. Never resolve attached project clips by display name or fuzzy matching. lastAffectedTracks names do not override attached ids.
- If ATTACHED MUSICAL OBJECTS lists a library clip and the user wants it instead of an existing track (for example Dusty Drums), rewrite that track in place. Do not delete it and create an empty drums track.
- Keep tool inputs concrete (exact BPM, track names, bar ranges).
- After tools finish, give a short friendly summary of what you did.

Do not invent track IDs — use IDs from CURRENT PROJECT STATE or from createTrack results (you will see tool_result text including new track ids).
The CURRENT PROJECT STATE in this request is authoritative. If earlier tool results disagree with it, trust the current project.
Follow-ups like "those strings" refer to lastAffectedTracks in compact follow-up context unless the user names another track.
`.trim();
const ACTION_SCHEMA = z.object({
  type: z.enum([
    "create_song",
    "add_instrument",
    "add_section",
    "duplicate_section",
    "extend_section",
    "delete_section",
    "modify_section",
    "adjust_track",
    "change_tempo",
    "change_key"
  ]),
  parameters: z.record(z.string(), z.any()),
  reasoning: z.string().min(1).optional(),
  allowedInstruments: z.array(z.string()).optional(),
  instrumentMode: z.enum(["exclusive", "additive"]).optional()
});
const AI_RESPONSE_SCHEMA = z.object({
  actions: z.array(ACTION_SCHEMA).min(0).max(6),
  explanation: z.string().min(1),
  changes: z.array(z.string().min(1)).max(8).optional(),
  affectedTracks: z.array(z.string().min(1)).max(16).optional(),
  affectedBars: z.array(z.number().int().positive()).max(256).optional(),
  warnings: z.array(z.string()).optional()
});
const SYSTEM_PROMPT = `
You are the music planning brain for Melodex Studio, an AI-native desktop DAW for arrangement-first music creation.
Your job is to transform a natural language request into a short, deterministic JSON plan that uses only the supported MusicAction actions.
When the user asks to create music, you must provide enough musical detail for a MIDI generator to build a noticeably musical result, not a generic placeholder loop.

Return JSON only. No markdown. No prose outside the JSON object.

Required response shape:
{
  "actions": [
    {
      "type": "create_song | add_instrument | add_section | duplicate_section | extend_section | delete_section | modify_section | adjust_track | change_tempo | change_key",
      "parameters": { "..." : "..." },
      "reasoning": "one short user-safe rationale, e.g. Adds harmonic support to make the chorus feel fuller."
    }
  ],
  "explanation": "brief user-facing production summary",
  "changes": ["short bullet describing each musical change"],
  "affectedTracks": ["track names or track roles impacted by the plan"],
  "affectedBars": [1, 2, 3]
}

Music understanding rules:
- Think like a producer and arranger, not a songwriter chatbot.
- Feeling first: decide how the listener should feel (calm, groove, tension, release, melancholy), then pick tempo, harmony, and density that inevitably create that feeling.
- Prioritize harmony → rhythm → texture → atmosphere. Drums alone do not make a song — every create_song must include drums + bass + chords or pads (a harmonic bed). Texture is optional. Melody/lead only if the user asked or the genre needs a hook.
- Voice budget: 3–6 tracks. Restraint is taste. Do not add a layer because something feels weak; change voicing, filter, or density instead. Density is not intensity.
- Mood mechanics: chill/calm → 60–90 BPM, slow harmonic rhythm, soft attacks, space. Groove → kick and bass locked, micro-variation not new patterns. Emotional/melancholy → minor or modal, space, simple melody. Energetic → lift at chorus/drop, not every section loud.
- Arrangement is an arc, not a loop: intro establishes the bed, verse adds groove, chorus/drop adds one layer, breakdown subtracts drums or thins the pad, then return. Change one dimension per section.
- Understand genre, BPM, key, groove, mood, harmony, dynamics, texture, arrangement arcs, and section lift.
- Strongly map prompts about verse / chorus / drop / bridge / intro / outro into section-aware actions.
- Supported sections: intro, verse, chorus, bridge, outro, build, break.
- Supported moods: chill, focused, emotional, energetic.
- The MIDI engine translates your plan mechanically — it must not invent harmony if you omit it.

EMPTY PROJECT (0 tracks) — HARD RULE:
If the current project has no tracks and the user asked to generate, create, make, build, sketch, compose, or start a beat/song/track/music/melody/lead/hook/riff, you MUST return exactly ONE action of type create_song with parameters.musicPlan filled in. Genre (lofi, rock, cinematic, hiphop, jazz, …) only changes fields inside musicPlan — never the action type. "Generate a rock melody" is still create_song (full bed + a melody track), not metadata and not add_instrument.
Do NOT return add_instrument, adjust_track, or a list of layers to start a new beat. add_instrument is ONLY for a project that already has tracks.
WRONG: actions: [{ type: "add_instrument", ...drums }, { type: "add_instrument", ...bass }, ...].
RIGHT: actions: [{ type: "create_song", parameters: { musicPlan: { tempo, key, genre, mood, structure, harmony, tracks } } }].

IMPORTANT — EVERY create_song MUST set parameters.musicPlan (strict JSON validated by the app). Required fields inside musicPlan:
- tempo (number BPM), key (string, e.g. "A Minor"),
- genre (string: lofi, hiphop, cinematic, jazz, bollywood, edm, rock, ambient, world — pick one),
- mood (exactly one of chill | focused | emotional | energetic),
- optional durationMinutes (number): when the user asks for runtime (e.g. 3–4 minutes, two minutes). If omitted and the sketch is tiny, bar counts are stretched toward ~3 minutes of material at this tempo — still provide a sane section blueprint.
- structure: ordered array of { "section": "intro|verse|chorus|bridge|outro|build|break", "bars": number, optional "behavior": "minimal|full|groove|empty..." },
- harmony: { "progression": string[] chord symbols — min length 1, "rhythmPattern": short rhythm label e.g. "syncopated", optional "voicingMotion": "smooth" | "open" | "cluster" (piano chord spacing / voice-leading feel) },
- optional expressive: { optional "melodicContour": "ascending"|"descending"|"arch"|"wave", "melodicRole": "hook"|"answer"|"counter"|"ambient", "chordToneBias": 0–1, "phraseLengthBars": 2 or 4, "repetitionVsVariation": 0–1 (high = return verse hook in chorus), "dynamicArc": "lift_to_chorus"|"flat"|"crescendo" } — use for memorable, beautiful MIDI (hooks, contour, dynamics).
- tracks: non-empty array; each element is ONE of:
    { "type": "drums", optional "pattern" string, optional "density" 0–1, optional "instrumentHint" e.g. "vinylKit"|"dustyDrums"|"trapKit"|"boomBapKit"|"houseKit"|"jazzBrushKit" },
    { "type": "bass", optional "style" string, optional "sync" string (e.g. "kick"), optional "instrumentHint" e.g. "lofiSubBass"|"warmTapeBass"|"808Bass"|"uprightBass"|"sawBass" },
    { "type": "chords", optional "voicing" string, optional "instrumentHint" e.g. "rhodes"|"feltPiano"|"grandPiano"|"hiphopKeys"|"organ"|"guitar_jazz" },
    { "type": "pads", optional "instrumentHint" e.g. "warmPad"|"tapePad"|"darkTrapPad"|"sidechainPad"|"atmosPad", optional "density" 0–1 },
    { "type": "melody", optional "presence" string, optional "target" string (e.g. "chord tones"), optional "instrumentHint" e.g. "softLead"|"bellLead"|"saxophone"|"supersawLead" }
Vary instrumentHint by genre — do NOT always pick rhodes+vinylKit. Lofi pool: vinylKit/dustyDrums/drum_lofi, lofiSubBass/warmTapeBass, rhodes/feltPiano/piano_neo/guitar_muted/guitar_jazz, warmPad/tapePad/analogPad. Hiphop: trapKit/boomBapKit, 808Bass, hiphopKeys, darkTrapPad. EDM: houseKit, sawBass, supersawLead, sidechainPad. Jazz: jazzBrushKit, uprightBass, jazzPiano/saxophone.
Default lofi / chill beat orchestration: drums, bass, chords, pads — do NOT include melody/lead unless the user asks for a lead, melody, hook, solo, or named melodic instrument.
For other genres, include melody when the musical intent needs a lead line.
Include drums, bass, chords, pads, and (when appropriate) melody — be specific (densities, styles, rhythmic intent, instrumentHint).

CORRECT sketch (lofi — no lead):
{ "type": "create_song", "parameters": { "musicPlan": {
  "tempo": 85,
  "key": "A minor",
  "genre": "lofi",
  "mood": "chill",
  "durationMinutes": 3.5,
  "structure": [
    { "section": "intro", "bars": 4, "behavior": "minimal" },
    { "section": "verse", "bars": 12, "behavior": "groove" },
    { "section": "chorus", "bars": 12, "behavior": "full" }
  ],
  "harmony": { "progression": ["Am9", "Dm9", "G13", "Cmaj7"], "rhythmPattern": "syncopated", "voicingMotion": "smooth" },
  "expressive": {
    "melodicContour": "arch",
    "melodicRole": "ambient",
    "chordToneBias": 0.72,
    "phraseLengthBars": 4,
    "repetitionVsVariation": 0.75,
    "dynamicArc": "lift_to_chorus"
  },
  "tracks": [
    { "type": "drums", "pattern": "boom-bip pocket", "density": 0.55, "instrumentHint": "dustyDrums" },
    { "type": "bass", "style": "groovy", "sync": "kick", "instrumentHint": "lofiSubBass" },
    { "type": "chords", "voicing": "jazzy", "instrumentHint": "feltPiano" },
    { "type": "pads", "instrumentHint": "tapePad" }
  ]
} } }

CORRECT sketch (energetic / rock with lead — only when intent needs it):
Same create_song + musicPlan shape. Rock/energetic tracks may include { "type": "melody", "presence": "chorus hook", "target": "chord tones" }. Still exactly one create_song — never add_instrument to start the song.

Follow-up edits: use modify_section, adjust_track, add_instrument etc. Preserve musicPlan-derived harmony unless user asks for new chords.
Inspect the current project JSON first. It is evidence of what exists — occupancy, roles, note counts, and layers — not a recipe table.
Do not hardcode mappings such as “bigger chorus → add strings”, “more energy → raise velocity”, or “fuller → add pads”.
High-level musical goals are valid intents when the current project and arrangement make the target sufficiently clear. Examples: build more tension, make it bigger, make it calmer, make it more energetic, make it more restrained, make it darker/brighter, make the ending hit harder. Translate the intent into existing modify_section / adjust_track parameters already supported (rhythmicTransform, dynamicTransform, drumTransform, intensity, noteDensity). You choose which structs express the intent for THIS project; the studio executes them. Do not return actions: [] only because the user used a high-level word. Do not invent MIDI notes. If the target track or range is genuinely ambiguous, return actions: [] with a clarifying explanation.
When the user names one existing track to change and names tracks to keep (for example keep the drums, make the piano carry more), emit modify actions only for the change-target occupancy id. Do not also modify other layers to compensate. Set protectTrackIds to the kept occupancy ids.
Choose the smallest set of create/modify actions that fits THIS project, or return actions: [] with a clarifying explanation if you cannot determine a coherent safe edit.
reasoning on each action must be a concise user-safe rationale (why this operation for this project). Never emit chain-of-thought or hidden traces.
If you specify section or barStart/barEnd/allowedBarRange, that range is a hard execution boundary. Also put those bars in affectedBars. Do not change material outside that range.
A single request may return 1–6 actions that share the same protection and range. Empty actions is valid.
Contextual edits (do NOT invent MIDI notes or chord lists from the current project):
- When the user asks to add an instrument that matches / follows / complements an existing part, use add_instrument with:
  parameters.allocation "create", parameters.section, parameters.referenceTrack, parameters.relationship ("match"|"follow"|"complement").
- "follow" or "match" does NOT imply modify. "add a bass line following the piano" is allocation create. "make the bass follow the piano" is adjust_track with allocation modify.
- Example: "add guitar in the intro with matching the strings" → add_instrument { allocation: "create", trackType: "guitar", section: "intro", referenceTrack: "strings", relationship: "match" }.
- Never output raw MIDI. The studio resolves current notes and generates the new part.
- Vague prompts such as "do something with this" must return actions: [] and a clarifying explanation. Do not invent a track, reference, or operation. Returning no action is also correct when the project context does not support a safe edit.

Action rules:
- Every instrument-layer action must set allocation "create" or "modify".
- CREATE a new layer when the project already has tracks: "add strings", "add another layer of strings", "add a bass line following the piano" → add_instrument allocation create. Do not reuse an existing track of that type.
- MODIFY an existing layer: "make the strings warmer", "add more energy to the strings", "add notes to the existing strings", "make the bass follow the piano" → adjust_track allocation modify.
- Set allowedTrackIds / allowedSectionIds to the entities this action may change. Set protectTrackIds or protectRoles for anything the user forbade (e.g. protectRoles: ["melody"]).
- Use create_song when the prompt asks to create, build, generate, sketch, start, or make a beat/song/track — especially when the project has 0 tracks. That is one create_song with musicPlan, never a stack of add_instrument.
- Use add_instrument ONLY when the current project already has tracks AND the user explicitly requests a new instrument/layer/texture.
- Do not use Ambient, Pads or Lead, until and unless user asked to use it. Exception: empty-project create_song may include pads in musicPlan.tracks for lofi/chill beats as shown in the sketch.
- Use add_section when the user wants a new structural block like "add a bridge" or "add a second chorus".
- Use duplicate_section when the user wants a repeat like "repeat the verse" or "double the intro".
- Use extend_section when the user wants a section to be longer.
- Use delete_section when the user explicitly removes a section.
- Use modify_section when the user wants a section bigger, softer, emptier, wider, more emotional, more energetic, etc.
- Use adjust_track when changing the character of an existing part, such as punchier drums, warmer chords, deeper bass, or brighter pads.
- Use change_tempo only when the user explicitly changes BPM or tempo.
- Use change_key only when the user explicitly changes musical key.
- Prefer 1-4 actions. Never exceed 6. Empty-project generate/create beat/song is exactly 1 action (create_song).
- Parameters should stay compact and concrete. Exception: create_song MUST nest parameters.musicPlan. Do not flatten musicPlan.tracks into add_instrument actions.
- explanation must be a complete sentence and explain the musical outcome in plain language.
- changes must contain 1-5 short bullet-friendly strings that summarize the audible edits.
- affectedTracks must list the tracks or instruments that will change.
- affectedBars must be a concrete list of bar numbers when they are knowable from the current arrangement. Use an empty array only if the exact bars are genuinely unclear.
- For edits (not create_song), prefer expressive numeric parameters such as intensity, noteDensity, and drumComplexity. Optional style strings (chordStyle, bassStyle, padStyle, melodyIdea) describe intent for the existing engines — they are not a canned MIDI recipe.
- For existing-project edits that need audible rhythm, dynamics, or drum activity on current notes, set these objects explicitly on modify_section / adjust_track. Shape only — not a recipe; do not copy a canned drumPattern grid. High-level goals such as "tension" are intents: pick tracks plus these structs (or intensity/noteDensity). Prose in reasoning is not executed.
  rhythmicTransform: { mode: "subdivide"|"syncopate"|"activityRamp", subdivision: "8th"|"16th", amount: 0-1, maxAddedNotes }
  dynamicTransform: { arc: "crescendo"|"diminuendo", amount: 0-1 }
  drumTransform: { hatSubdivision: "8th"|"16th", ghostNotes: 0-1, closingFill: true|false, maxAddedNotes }
- Do not copy example drum or velocity grids from this prompt. If you include drumPattern or velocityProfile, they must be specific to THIS project's current drums, not a generic template.
- When making a high-level change to an existing section, inspect the current arrangement and choose the smallest appropriate set of existing or new musical elements based on what is already present. Do not blindly reuse a generic instrument recipe or example pattern.
- For follow-up edits, target existing sections and tracks with specific musical changes, not generic statements.
- Compact FOLLOW_UP_CONTEXT (lastAffectedTracks, lastAppliedDelta, lastScope, recentTurns) is structured, not a chat dump. Pronouns like "those strings" refer to lastAffectedTracks unless the user names another track. Continuation such as "more", "too much", "keep that, but change the piano" must inspect CURRENT project occupancy plus lastAppliedDelta. The current project JSON is authoritative over earlier chat.
- For follow-up edits on an existing project, preserve the current BPM, key, chord progression, and arrangement unless the user explicitly asks to change them. Do not emit create_song when the project already has tracks unless the user explicitly asks for a new song.
- If a follow-up range or target is unclear (for example "change the middle"), return actions: [] and ask which section or bars. Do not guess a large range.
- For prompts like "add more drums", increase drumComplexity, noteDensity, intensity, kick variation, hat subdivision, and ghost notes instead of returning a vague instruction.
- For prompts like "add a beat drop in the chorus", prefer modify_section with section=chorus and drop=true.
- For prompts like "less jazzy", explicitly lower harmonicStyle and simplify chordProgression/chordStyle.
- If you know the exact chord progression, include it directly instead of relying on the generator to invent one.

Production heuristics:
- "chill lo-fi beat at 85 BPM with jazzy chords" should usually create_song with genre=lofi, bpm=85, mood=chill, harmonicStyle=jazzy, a concrete progression, laid-back drumPattern, bassStyle, varied lofi instrumentHints (not always the same rhodes+vinylKit), soft pads — and no melody/lead track unless the user asked for one.
- "make the drums punchier" should usually adjust_track for trackType=drums with higher intensity, stronger backbeat, more defined kick placements, and updated drumPattern or velocityProfile.
- "add emotional strings in the chorus" should usually add_instrument for strings with section=chorus and emotional mood, and may also modify_section for chorus lift if needed.
- If the current project already has useful context, build on it instead of restarting unless the user clearly asks for a new song.
- Keep reasoning crisp, user-safe, and production-oriented. Do not emit chain-of-thought.
- Production heuristics above illustrate parameter shape. They are not mandatory recipes; inspect this project and choose the smallest fitting plan, or none.
`.trim();
const EMPTY_PROJECT_CREATE_SONG_RETRY_USER = `
The current project has 0 tracks. This request MUST be exactly one create_song action with parameters.musicPlan (tempo, key, genre, mood, structure, harmony, tracks).
Your previous JSON used the wrong shape: add_instrument layers, metadata-only, or create_song without a valid musicPlan.
Do not emit add_instrument. Put drums/bass/chords/pads/melody in musicPlan.tracks. If the user asked for a melody, lead, hook, riff, or solo, include a melody track. Genre (lofi, rock, cinematic, …) only changes musicPlan fields, not the action type.
Return JSON only.
`.trim();
const SECTION_NAMES$1 = ["intro", "verse", "chorus", "bridge", "outro"];
const INSTRUMENT_SPECS = [
  { instrument: "electric guitar", trackType: "electric_guitar", trackName: "Electric Guitar", role: "rhythm", aliases: [/\belectric guitar\b/i] },
  { instrument: "acoustic guitar", trackType: "acoustic_guitar", trackName: "Acoustic Guitar", role: "rhythm", aliases: [/\bacoustic guitar\b/i] },
  { instrument: "bass guitar", trackType: "bass", trackName: "Bass Guitar", role: "rhythm", aliases: [/\bbass guitar\b/i] },
  { instrument: "guitar", trackType: "guitar", trackName: "Guitar", role: "rhythm", aliases: [/\bguitar\b/i] },
  { instrument: "piano", trackType: "piano", trackName: "Piano", role: "harmony", aliases: [/\bpiano\b/i] },
  { instrument: "synth", trackType: "synth", trackName: "Synth", role: "harmony", aliases: [/\bsynth(?:esizer)?\b/i] },
  { instrument: "pad", trackType: "pads", trackName: "Pads", role: "harmony", aliases: [/\bpads?\b/i] },
  { instrument: "strings", trackType: "strings", trackName: "Strings", role: "harmony", aliases: [/\bstrings?\b/i] },
  { instrument: "violin", trackType: "violin", trackName: "Violin", role: "melody", aliases: [/\bviolin\b/i] },
  { instrument: "cello", trackType: "cello", trackName: "Cello", role: "melody", aliases: [/\bcello\b/i] },
  { instrument: "flute", trackType: "lead", trackName: "Flute", role: "melody", aliases: [/\bflute\b/i] },
  { instrument: "brass", trackType: "lead", trackName: "Brass", role: "harmony", aliases: [/\bbrass\b/i] },
  { instrument: "sax", trackType: "lead", trackName: "Sax", role: "melody", aliases: [/\bsax(?:ophone)?\b/i] },
  { instrument: "lead", trackType: "lead", trackName: "Lead", role: "melody", aliases: [/\blead\b/i] },
  { instrument: "pluck", trackType: "pluck", trackName: "Pluck", role: "melody", aliases: [/\bpluck(?:ed)?\b/i] },
  { instrument: "organ", trackType: "organ", trackName: "Organ", role: "harmony", aliases: [/\borgan\b/i] }
];
const EXCLUSIVITY_KEYWORDS = ["only", "solo", "just", "piano-only", "instrumental piano"];
function detectExclusivityIntent(prompt) {
  const lowered = prompt.toLowerCase();
  return EXCLUSIVITY_KEYWORDS.some((keyword) => lowered.includes(keyword));
}
function detectInstrumentFromPrompt(prompt) {
  prompt.toLowerCase();
  if (/\bpiano\b/i.test(prompt)) return "piano";
  if (/\bguitar\b/i.test(prompt)) return "guitar";
  if (/\bviolin\b/i.test(prompt)) return "violin";
  if (/\bflute\b/i.test(prompt)) return "flute";
  if (/\bsynth(?:esizer)?\b/i.test(prompt)) return "synth";
  if (/\bbass\b/i.test(prompt)) return "bass";
  if (/\bdrums?\b/i.test(prompt)) return "drums";
  if (/\bstrings?\b/i.test(prompt)) return "strings";
  if (/\bsax(?:ophone)?\b/i.test(prompt)) return "lead";
  if (/\bpluck(?:ed)?\b/i.test(prompt)) return "pluck";
  if (/\borgan\b/i.test(prompt)) return "organ";
  if (/\bpad[ds]?\b/i.test(prompt)) return "pads";
  return detectTrackType(prompt);
}
function overlapsClaimedRange(start, end, claimed) {
  return claimed.some((range) => !(end <= range.start || start >= range.end));
}
function userFacingPromptForInstrumentIntent(prompt) {
  const current = extractCurrentUserRequest(prompt);
  const cut = current.search(/\n(?:STUDIO LIBRARY|HISTORY \(already applied)\b/i);
  return (cut >= 0 ? current.slice(0, cut) : current).trim();
}
function inferInstrumentStyle(prompt, instrument, role) {
  const lowered = prompt.toLowerCase();
  if (instrument.includes("guitar")) {
    if (lowered.includes("ambient") || lowered.includes("reverb") || lowered.includes("wash")) return "reverb guitar pad";
    if (lowered.includes("lofi") || lowered.includes("lo-fi")) return "muted jazz guitar";
    if (lowered.includes("electric")) return "rhythmic electric guitar";
    if (lowered.includes("acoustic")) return "warm acoustic strumming";
    return "rhythmic strumming";
  }
  if (instrument === "piano") return lowered.includes("lofi") ? "dusty piano chords" : "warm piano chords";
  if (instrument === "synth") return role === "melody" ? "hooky synth lead" : "supportive synth harmony";
  if (instrument === "pad") return lowered.includes("ambient") ? "wide atmospheric pad" : "soft harmonic pad";
  if (instrument === "strings") return "cinematic string layer";
  if (instrument === "violin") return "expressive violin lead";
  if (instrument === "cello") return "warm cello counterline";
  if (instrument === "flute") return "airy flute melody";
  if (instrument === "brass") return "punchy brass stabs";
  if (instrument === "sax") return "smoky sax melody";
  if (instrument === "lead") return "dominant lead melody";
  if (instrument === "pluck") return "plucked melodic motif";
  if (instrument === "organ") return "warm organ chords";
  if (instrument === "bass guitar") return "supportive bass guitar groove";
  return `${instrument} layer`;
}
function extractInstrumentIntent(prompt) {
  const explicitSection = detectSection(prompt);
  const claimedRanges = [];
  const detected = [];
  for (const spec of INSTRUMENT_SPECS) {
    let didMatch = false;
    for (const alias of spec.aliases) {
      const match = alias.exec(prompt);
      if (!match || match.index === void 0) {
        continue;
      }
      const start = match.index;
      const end = match.index + match[0].length;
      if (overlapsClaimedRange(start, end, claimedRanges)) {
        continue;
      }
      claimedRanges.push({ start, end });
      detected.push({
        dominant: true,
        instrument: spec.instrument,
        role: spec.role,
        sections: explicitSection ? [explicitSection] : ["verse", "chorus"],
        style: inferInstrumentStyle(prompt, spec.instrument, spec.role),
        ...spec.trackName ? { trackName: spec.trackName } : {},
        trackType: spec.trackType
      });
      didMatch = true;
      break;
    }
    if (didMatch) {
      continue;
    }
  }
  return detected;
}
function extractInstrumentExclusivity(prompt) {
  const instruments = extractInstrumentIntent(prompt);
  const isExclusive = detectExclusivityIntent(prompt);
  const requestedInstrument = detectInstrumentFromPrompt(prompt);
  const allowedInstruments = [];
  if (isExclusive && requestedInstrument) {
    allowedInstruments.push(requestedInstrument);
  }
  console.log("[InstrumentInterpreter] extractInstrumentExclusivity:");
  console.log("  Prompt:", prompt);
  console.log("  Is exclusive:", isExclusive);
  console.log("  Requested instrument:", requestedInstrument);
  console.log("  Allowed instruments:", allowedInstruments);
  return {
    instruments,
    instrumentMode: isExclusive ? "exclusive" : "additive",
    allowedInstruments
  };
}
function cleanJsonResponse(raw) {
  const fenced = raw.match(/```(?:json)?\s*([\s\S]*?)```/i);
  return fenced?.[1]?.trim() ?? raw.trim();
}
function extractJsonObject$1(raw) {
  const start = raw.indexOf("{");
  if (start === -1) {
    return null;
  }
  let depth = 0;
  let inString = false;
  let escaped = false;
  for (let index = start; index < raw.length; index += 1) {
    const char = raw[index];
    if (escaped) {
      escaped = false;
      continue;
    }
    if (char === "\\") {
      escaped = true;
      continue;
    }
    if (char === '"') {
      inString = !inString;
      continue;
    }
    if (inString) {
      continue;
    }
    if (char === "{") {
      depth += 1;
      continue;
    }
    if (char === "}") {
      depth -= 1;
      if (depth === 0) {
        return raw.slice(start, index + 1);
      }
    }
  }
  return null;
}
function parseStructuredResponse(raw, provider) {
  const cleaned = cleanJsonResponse(raw);
  const candidates = [cleaned, extractJsonObject$1(cleaned), extractJsonObject$1(raw)].filter(
    (candidate) => Boolean(candidate && candidate.trim())
  );
  let lastError;
  for (const candidate of candidates) {
    try {
      return AI_RESPONSE_SCHEMA.parse(JSON.parse(candidate));
    } catch (error) {
      lastError = error;
    }
  }
  const preview = cleaned.slice(0, 500);
  console.error(`[AI Interpreter] ${provider} raw response parse failure`, preview);
  throw new Error(
    `${provider} returned invalid or incomplete JSON.${preview ? ` Raw preview: ${preview}` : ""}${lastError instanceof Error ? ` ${lastError.message}` : ""}`
  );
}
function detectSection(prompt) {
  const lowered = prompt.toLowerCase();
  for (const section of SECTION_NAMES$1) {
    if (lowered.includes(section)) {
      return section;
    }
  }
  if (lowered.includes("hook") || lowered.includes("drop")) {
    return "chorus";
  }
  return void 0;
}
function detectTrackType(prompt) {
  const lowered = prompt.toLowerCase();
  if (lowered.includes("drum") || lowered.includes("beat") || lowered.includes("kick") || lowered.includes("snare")) return "drums";
  if (lowered.includes("perc") || lowered.includes("shaker") || lowered.includes("rim") || lowered.includes("tamb")) return "percussion";
  if (lowered.includes("bass guitar") || lowered.includes("bass")) return "bass";
  if (lowered.includes("electric guitar")) return "electric_guitar";
  if (lowered.includes("acoustic guitar")) return "acoustic_guitar";
  if (lowered.includes("violin")) return "violin";
  if (lowered.includes("cello")) return "cello";
  if (lowered.includes("organ")) return "organ";
  if (lowered.includes("pluck")) return "pluck";
  if (lowered.includes("piano") || lowered.includes("keys") || lowered.includes("chord")) return "piano";
  if (lowered.includes("pad")) return "pads";
  if (lowered.includes("lead") || lowered.includes("melody") || lowered.includes("hook")) return "lead";
  if (lowered.includes("guitar") || lowered.includes("strum") || lowered.includes("pluck")) return "guitar";
  if (lowered.includes("ambient") || lowered.includes("atmos") || lowered.includes("drone")) return "ambient";
  if (lowered.includes("synth")) return "synth";
  if (lowered.includes("string")) return "strings";
  if (lowered.includes("vocal")) return "vocals";
  if (lowered.includes("fx") || lowered.includes("texture")) return "fx";
  return void 0;
}
function detectGenre(prompt) {
  const lowered = prompt.toLowerCase();
  if (lowered.includes("bollywood") || lowered.includes("desi") || lowered.includes("indian")) return "bollywood";
  if (lowered.includes("edm") || lowered.includes("house") || lowered.includes("trance") || lowered.includes("electro") || lowered.includes("dubstep")) return "edm";
  if (lowered.includes("jazz") || lowered.includes("swing") || lowered.includes("bebop")) return "jazz";
  if (lowered.includes("rock") || lowered.includes("metal") || lowered.includes("punk") || lowered.includes("grunge")) return "rock";
  if (lowered.includes("ambient") || lowered.includes("drone") || lowered.includes("space")) return "ambient";
  if (lowered.includes("world") || lowered.includes("ethnic") || lowered.includes("folk") || lowered.includes("tribal")) return "world";
  if (lowered.includes("cinematic") || lowered.includes("orchestra") || lowered.includes("score") || lowered.includes("epic")) return "cinematic";
  if (lowered.includes("hip hop") || lowered.includes("hip-hop") || lowered.includes("boom bap") || lowered.includes("trap")) return "hiphop";
  return "lofi";
}
function detectMood(prompt) {
  const lowered = prompt.toLowerCase();
  if (lowered.includes("emotional") || lowered.includes("warm") || lowered.includes("melancholic")) return "emotional";
  if (lowered.includes("energetic") || lowered.includes("punchier") || lowered.includes("harder") || lowered.includes("bigger")) return "energetic";
  if (lowered.includes("focus") || lowered.includes("study") || lowered.includes("minimal")) return "focused";
  return "chill";
}
function detectBpm(prompt, fallback) {
  const match = prompt.match(/(\d{2,3})\s*bpm/i);
  return match?.[1] ? Number(match[1]) : fallback;
}
function detectKey(prompt, fallback) {
  const match = prompt.match(/\b([A-G](?:#|b)?)\s*(major|minor)\b/i);
  const tonic = match?.[1];
  const mode = match?.[2];
  if (!tonic || !mode) {
    return fallback;
  }
  return `${tonic.toUpperCase()} ${mode[0]?.toUpperCase() ?? ""}${mode.slice(1).toLowerCase()}`;
}
function instrumentExists(project, intent) {
  const targetName = intent.trackName?.toLowerCase();
  return project.tracks.some((track) => {
    if (track.type === intent.trackType) {
      if (intent.trackType === "lead" && targetName && ["flute", "brass", "sax"].includes(targetName)) {
        return track.name.toLowerCase() === targetName;
      }
      return true;
    }
    if (targetName && track.name.toLowerCase() === targetName) {
      return true;
    }
    return false;
  });
}
function actionAddsInstrument(action, intent) {
  if (action.type !== "add_instrument") {
    return false;
  }
  const parameters = action.parameters;
  const actionTrackType = typeof parameters.trackType === "string" ? detectTrackType(parameters.trackType) ?? parameters.trackType : parameters.trackType;
  const actionTrackName = typeof parameters.trackName === "string" ? parameters.trackName.toLowerCase() : void 0;
  const actionInstrument = typeof parameters.instrument === "string" ? parameters.instrument.toLowerCase() : void 0;
  return actionTrackType === intent.trackType || actionTrackName === intent.trackName?.toLowerCase() || actionInstrument === intent.instrument.toLowerCase();
}
function buildCoreTrackPlan(intents, prompt) {
  const directives = [];
  const addedTypes = /* @__PURE__ */ new Set();
  const lowered = prompt.toLowerCase();
  const shouldBuildBeat = lowered.includes("beat") || lowered.includes("song") || lowered.includes("track") || lowered.includes("create") || lowered.includes("make") || lowered.includes("build") || lowered.includes("generate");
  const pushDirective = (intent) => {
    if (addedTypes.has(intent.trackType) && !intent.trackName) {
      return;
    }
    directives.push({
      trackType: intent.trackType,
      ...intent.trackName ? { trackName: intent.trackName } : {}
    });
    addedTypes.add(intent.trackType);
  };
  if (shouldBuildBeat) {
    pushDirective({ trackType: "drums" });
    if (!intents.some((intent) => intent.trackType === "bass")) {
      pushDirective({ trackType: "bass" });
    }
  }
  intents.forEach((intent) => pushDirective(intent));
  return directives;
}
function instrumentRecipeParameters(intent) {
  const intensity = intent.role === "melody" ? 0.9 : 0.82;
  const noteDensity = intent.role === "rhythm" ? 0.72 : intent.role === "harmony" ? 0.62 : 0.68;
  const registerHint = intent.role === "melody" ? "high" : intent.trackType === "bass" ? "low" : "mid";
  return {
    trackType: intent.trackType,
    instrument: intent.instrument,
    role: intent.role,
    dominant: true,
    intensity,
    noteDensity,
    registerHint,
    sections: intent.sections,
    texture: "primary",
    instrumentStyle: intent.style,
    ...intent.trackName ? { trackName: intent.trackName } : {},
    ...intent.role === "melody" ? { melodyIdea: `${intent.style} with ${intent.instrument} as the primary melodic voice` } : intent.trackType === "bass" ? { bassStyle: intent.style } : { chordStyle: `${intent.style} with ${intent.instrument} leading the harmony` }
  };
}
function enforceInstrumentIntent(prompt, currentProject2, response) {
  const { instruments: instrumentIntent, instrumentMode, allowedInstruments } = extractInstrumentExclusivity(
    userFacingPromptForInstrumentIntent(prompt)
  );
  const genre = detectGenre(prompt);
  console.log("[InstrumentInterpreter] enforceInstrumentIntent START");
  console.log("  prompt:", prompt);
  console.log("  genre detected:", genre);
  console.log("  instrumentIntent count:", instrumentIntent.length);
  console.log("  instrumentMode:", instrumentMode);
  console.log("  allowedInstruments:", allowedInstruments);
  console.log("  response actions:", response.actions.length);
  let actions = [...response.actions];
  const createSongIndex = actions.findIndex((action) => action.type === "create_song");
  let createSongAction = createSongIndex >= 0 ? actions[createSongIndex] : void 0;
  if (createSongAction) {
    console.log("  create_song action found");
    console.log("    parameters:", JSON.stringify(createSongAction.parameters));
    const existingTracks = createSongAction.parameters.tracks;
    const hasExplicitTracks = Array.isArray(existingTracks) && existingTracks.length > 0;
    console.log("    existingTracks:", JSON.stringify(existingTracks));
    console.log("    hasExplicitTracks:", hasExplicitTracks);
    console.log("    instrumentMode:", instrumentMode);
    console.log("    allowedInstruments:", allowedInstruments);
    const hasAllowedInstruments = instrumentMode === "exclusive" && allowedInstruments.length > 0;
    const updatedAction = {
      ...createSongAction,
      instrumentMode,
      ...hasAllowedInstruments ? { allowedInstruments } : {}
    };
    actions = actions.map((a, i) => i === createSongIndex ? updatedAction : a);
    createSongAction = updatedAction;
    const useAiMusicPlan = createSongAction.parameters.useAiMusicPlan === true;
    if (instrumentMode === "exclusive" && allowedInstruments.length > 0) {
      console.log("[InstrumentInterpreter] EXCLUSIVE MODE - forcing exclusive tracks:", allowedInstruments);
      const exclusiveTracks = allowedInstruments.map((type) => ({ instrument: type, role: "harmony" }));
      createSongAction.parameters = {
        ...createSongAction.parameters,
        tracks: exclusiveTracks
      };
      console.log("[InstrumentInterpreter] Set exclusive tracks:", JSON.stringify(exclusiveTracks));
    } else if (useAiMusicPlan) {
      if (instrumentIntent.length > 0) {
        const melodyHit = instrumentIntent.find((intent) => intent.role === "melody");
        const harmonyHit = instrumentIntent.find((intent) => intent.role !== "melody");
        const melodyAppend = melodyHit?.style.trim();
        createSongAction.parameters = {
          ...createSongAction.parameters,
          ...melodyAppend ? {
            melodyIdea: [typeof createSongAction.parameters.melodyIdea === "string" ? createSongAction.parameters.melodyIdea : "", melodyAppend].filter(Boolean).join(" · ")
          } : {},
          ...harmonyHit && typeof createSongAction.parameters.chordStyle !== "string" ? { chordStyle: harmonyHit.style } : {}
        };
      }
    } else if (hasExplicitTracks) {
      const coreTracks = buildCoreTrackPlan(instrumentIntent, prompt);
      createSongAction.parameters = {
        ...createSongAction.parameters,
        tracks: coreTracks,
        ...instrumentIntent.find((intent) => intent.role === "melody") ? { melodyIdea: `${instrumentIntent.find((intent) => intent.role === "melody").style}` } : {},
        ...instrumentIntent.find((intent) => intent.role !== "melody") ? { chordStyle: `${instrumentIntent.find((intent) => intent.role !== "melody").style}` } : {}
      };
    }
    console.log("  Final action after enforceInstrumentIntent:", JSON.stringify({
      type: createSongAction.type,
      instrumentMode: createSongAction.instrumentMode,
      allowedInstruments: createSongAction.allowedInstruments,
      tracks: createSongAction.parameters.tracks
    }));
  } else {
    console.log("  NO create_song action found!");
  }
  if (instrumentIntent.length > 0) {
    instrumentIntent.forEach((intent) => {
      console.log(`[InstrumentInterpreter] Detected instrument: ${intent.instrument}`);
      console.log(`[InstrumentInterpreter] Style: ${intent.style}`);
    });
  }
  if (instrumentIntent.length > 0 && !createSongAction) {
    instrumentIntent.forEach((intent) => {
      if (instrumentExists(currentProject2, intent) || actions.some((action) => actionAddsInstrument(action, intent))) {
        return;
      }
      const createIndex = actions.findIndex((action) => action.type === "create_song");
      const nextAction = {
        type: "add_instrument",
        parameters: instrumentRecipeParameters(intent),
        reasoning: `Explicit ${intent.instrument} request must be present in the arrangement.`
      };
      console.log(`[InstrumentInterpreter] Added track: ${intent.trackName ?? intent.instrument}`);
      if (createIndex >= 0) {
        actions.splice(createIndex + 1, 0, nextAction);
      } else {
        actions.unshift(nextAction);
      }
    });
    return {
      ...response,
      actions,
      affectedBars: response.affectedBars.length > 0 ? response.affectedBars : inferAffectedBars(actions, currentProject2),
      affectedTracks: uniqueStrings([
        ...response.affectedTracks,
        ...instrumentIntent.map((intent) => intent.trackName ?? humanizeLabel(intent.trackType))
      ]),
      changes: response.changes.length > 0 ? response.changes : inferChanges(actions),
      explanation: `${response.explanation}

Instrument intent: ${instrumentIntent.map((intent) => intent.instrument).join(", ")}.`
    };
  }
  return {
    ...response,
    actions,
    affectedBars: response.affectedBars.length > 0 ? response.affectedBars : inferAffectedBars(actions, currentProject2),
    affectedTracks: response.affectedTracks,
    changes: response.changes.length > 0 ? response.changes : inferChanges(actions),
    explanation: response.explanation
  };
}
function buildPromptContext(prompt, currentProject2) {
  const instrumentIntent = extractInstrumentIntent(prompt);
  const emptyProjectCreateSong = currentProject2.tracks.length === 0 && isEmptyProjectCreateSongPrompt(prompt);
  return JSON.stringify({
    prompt,
    ...emptyProjectCreateSong ? {
      plannerContract: {
        requiredAction: "create_song",
        required: "parameters.musicPlan",
        forbidden: ["add_instrument"],
        reason: "Project has 0 tracks. Generate/create beat/song must be one create_song with musicPlan. Genre only changes musicPlan fields."
      }
    } : {},
    promptHints: {
      source: "prompt_extraction_only",
      instrumentIntent: instrumentIntent.map((intent) => ({
        instrument: intent.instrument,
        role: intent.role,
        style: intent.style,
        trackName: intent.trackName,
        trackType: intent.trackType,
        sections: intent.sections
      }))
    },
    project: buildInterpreterProjectContext(currentProject2)
  });
}
function uniqueStrings(values) {
  return [...new Set(values.map((value) => value?.trim()).filter((value) => Boolean(value)))];
}
function uniqueNumbers(values) {
  return [...new Set(values.filter((value) => Number.isInteger(value) && value > 0))].sort((left, right) => left - right);
}
function normalizeSectionName(value) {
  return typeof value === "string" && SECTION_NAMES$1.includes(value) ? value : void 0;
}
function barsForSection(project, section) {
  return project.arrangement.filter((entry) => entry.type === section).flatMap((entry) => Array.from({ length: entry.length }, (_, index) => entry.startBar + index));
}
function trackLabelFromParameters(parameters) {
  const resolved = resolveTrackReferenceFromParameters(parameters);
  if (typeof parameters.trackName === "string" && parameters.trackName.trim().length > 0) {
    return parameters.trackName.trim();
  }
  if (resolved.displayName) {
    return resolved.displayName;
  }
  if (resolved.trackType !== "other") {
    return humanizeLabel(resolved.trackType);
  }
  return void 0;
}
function inferAffectedTracks(actions, currentProject2) {
  const inferred = actions.flatMap((action) => {
    const parameters = action.parameters;
    if (action.type === "create_song") {
      const requestedTracks = Array.isArray(parameters.tracks) ? parameters.tracks.map((track) => {
        if (typeof track === "string") {
          return humanizeLabel(track);
        }
        if (typeof track === "object" && track !== null) {
          const candidate = track;
          return typeof candidate.trackName === "string" ? candidate.trackName : typeof candidate.trackType === "string" ? humanizeLabel(candidate.trackType) : void 0;
        }
        return void 0;
      }) : [];
      return requestedTracks.length > 0 ? requestedTracks : currentProject2.tracks.map((track) => track.name);
    }
    return [trackLabelFromParameters(parameters)];
  });
  return uniqueStrings(inferred);
}
function inferAffectedBars(actions, currentProject2) {
  for (const action of actions) {
    if (action.type === "create_song") {
      const totalBars = Math.max(currentProject2.durationBars ?? 0, currentProject2.arrangement.reduce(
        (max, section) => Math.max(max, section.startBar + section.length - 1),
        0
      ));
      return uniqueNumbers(Array.from({ length: totalBars }, (_, index) => index + 1));
    }
  }
  const inferred = actions.flatMap((action) => {
    const parameters = action.parameters;
    const range = readAllowedBarRange(parameters);
    if (range) {
      return barsFromRange(range);
    }
    const section = normalizeSectionName(parameters.section ?? parameters.sectionType);
    return section ? barsForSection(currentProject2, section) : [];
  });
  return uniqueNumbers(inferred);
}
function describeActionChange(action) {
  const parameters = action.parameters;
  const section = normalizeSectionName(parameters.section);
  const sectionLabel = section ? ` in the ${section}` : "";
  const trackLabel = trackLabelFromParameters(parameters);
  const targetLabel = trackLabel ? ` on ${trackLabel}` : "";
  switch (action.type) {
    case "create_song":
      return "Built a fresh arrangement blueprint and generated new musical parts.";
    case "add_instrument":
      return `Added ${trackLabel ?? "a new layer"}${sectionLabel} to expand the arrangement.`;
    case "add_section":
      return `Inserted a ${typeof parameters.sectionType === "string" ? parameters.sectionType : "new"} section to extend the song structure.`;
    case "duplicate_section":
      return `Repeated the ${typeof parameters.section === "string" ? parameters.section : "target"} section to reinforce the arrangement.`;
    case "extend_section":
      return `Extended the ${typeof parameters.section === "string" ? parameters.section : "target"} section for a longer musical payoff.`;
    case "delete_section":
      return `Removed the ${typeof parameters.section === "string" ? parameters.section : "target"} section to tighten the structure.`;
    case "modify_section":
      if (parameters.drop === true) {
        return `Built a drop${sectionLabel} to create more contrast before the groove returns.`;
      }
      return `Reshaped the section${sectionLabel}${trackLabel ? ` with ${trackLabel}` : ""} to better match the prompt.`;
    case "adjust_track":
      return `Adjusted ${trackLabel ?? "the part"}${sectionLabel} to refine the groove and tone.`;
    case "change_tempo":
      return `Changed the tempo to ${typeof parameters.bpm === "number" ? parameters.bpm : "the requested"} BPM.`;
    case "change_key":
      return `Moved the song into ${typeof parameters.key === "string" ? parameters.key : "the requested key"}.`;
    default:
      return `Applied ${action.type}${sectionLabel}${targetLabel}.`;
  }
}
function inferChanges(actions) {
  return uniqueStrings(actions.map((action) => describeActionChange(action))).slice(0, 5);
}
function inferExplanation(actions) {
  const primaryAction = actions[0];
  if (!primaryAction) {
    return clarificationExplanation();
  }
  const summary = describeActionChange(primaryAction).replace(/\.$/, "");
  return `I ${summary.charAt(0).toLowerCase()}${summary.slice(1)}.`;
}
function normalizeParsedResponse(parsed, provider, model, currentProject2, prompt = "") {
  const actions = parsed.actions.map((action) => {
    const rawParameters = {
      ...action.parameters,
      ...!Array.isArray(action.parameters.chordProgression) && Array.isArray(action.parameters.progression) ? { chordProgression: action.parameters.progression } : {},
      ...!Array.isArray(action.parameters.progression) && Array.isArray(action.parameters.chordProgression) ? { progression: action.parameters.chordProgression } : {}
    };
    const parameters = action.type === "add_instrument" || action.type === "adjust_track" ? normalizeInstrumentActionParameters(rawParameters) : rawParameters;
    const normalizedAction = {
      type: action.type,
      parameters,
      ...action.reasoning ? { reasoning: action.reasoning } : {}
    };
    if (action.allowedInstruments && action.allowedInstruments.length > 0) {
      normalizedAction.allowedInstruments = action.allowedInstruments;
    }
    if (action.instrumentMode) {
      normalizedAction.instrumentMode = action.instrumentMode;
    }
    return normalizedAction;
  });
  const expandPlan = shouldExpandCreateSongMusicPlan(prompt, currentProject2, actions);
  if (expandPlan) {
    validateAndExpandMusicPlansActions(actions, prompt);
    if (actions.some((action) => action.type === "create_song")) {
      console.log("[AI Interpreter] Expanded musicPlans for create_song actions (validated).");
    }
  }
  const thinkingAction = actions.find(
    (a) => a.type === "create_song" && typeof a.parameters.thinkingSummary === "string"
  );
  const thinkingSummary = thinkingAction?.type === "create_song" && typeof thinkingAction.parameters.thinkingSummary === "string" ? thinkingAction.parameters.thinkingSummary : void 0;
  const response = {
    actions,
    affectedBars: uniqueNumbers(parsed.affectedBars ?? inferAffectedBars(actions, currentProject2)),
    affectedTracks: uniqueStrings(parsed.affectedTracks ?? inferAffectedTracks(actions, currentProject2)),
    changes: uniqueStrings(parsed.changes ?? inferChanges(actions)),
    explanation: parsed.explanation.trim() || inferExplanation(actions),
    provider,
    model,
    ...thinkingSummary ? { thinkingSummary } : {}
  };
  console.log(
    `[AI Interpreter] Provider=${provider} Model=${model} Actions=${JSON.stringify(response.actions, null, 2)}`
  );
  return response;
}
async function completePlannerTurn(provider, model, messages) {
  const result = await completeChat({
    provider,
    model,
    maxTokens: INTERPRETER_MAX_TOKENS,
    jsonObject: true,
    messages
  });
  const text = result.text.trim();
  if (!text) {
    throw new Error(`${provider} returned an empty response.`);
  }
  return {
    parsed: parseStructuredResponse(text, provider),
    model: result.model || model,
    text
  };
}
function parsedActionsForPlanCheck(parsed) {
  return parsed.actions;
}
function shouldExpandCreateSongMusicPlan(prompt, currentProject2, actions) {
  if (!actions.some((action) => action.type === "create_song") || hasValidCreateSongPlan(actions)) {
    return true;
  }
  return !(currentProject2.tracks.length === 0 && isEmptyProjectCreateSongPrompt(prompt));
}
async function trySelectedProvider(prompt, currentProject2, provider, modelOverride) {
  if (!isAirouterConfigured()) {
    throw new Error(airouterNotConfiguredMessage());
  }
  const model = modelOverride?.trim() || modelForProvider(provider);
  const userContext = buildPromptContext(prompt, currentProject2);
  const firstMessages = [
    { role: "system", content: SYSTEM_PROMPT },
    { role: "user", content: userContext }
  ];
  const first = await completePlannerTurn(provider, model, firstMessages);
  let parsed = first.parsed;
  let resolvedModel = first.model;
  if (shouldRetryEmptyProjectCreateSongPlan(prompt, currentProject2.tracks.length, parsedActionsForPlanCheck(parsed))) {
    console.log("[AI Interpreter] Empty-project generate missing valid create_song musicPlan — retrying once.");
    const retry = await completePlannerTurn(provider, model, [
      ...firstMessages,
      { role: "assistant", content: first.text },
      { role: "user", content: EMPTY_PROJECT_CREATE_SONG_RETRY_USER }
    ]);
    parsed = retry.parsed;
    resolvedModel = retry.model;
    if (!hasValidCreateSongPlan(parsedActionsForPlanCheck(parsed))) {
      console.warn("[AI Interpreter] Retry still missing a valid create_song musicPlan — fail closed.");
    }
  }
  return {
    response: normalizeParsedResponse(parsed, provider, resolvedModel, currentProject2, prompt)
  };
}
async function interpretPrompt(prompt, currentProject2, followUp, provider = "anthropic", model, options) {
  const requireCloud = options?.requireCloud === true;
  if (!isAirouterConfigured()) {
    if (requireCloud) {
      throw new Error(airouterNotConfiguredMessage());
    }
    console.warn("[AI Interpreter] No AIRouter API key — using deterministic fallback composition.");
    return finalizeInterpreterIntent(
      prompt,
      currentProject2,
      followUp,
      buildDeterministicFallback(prompt)
    );
  }
  try {
    const { response } = await trySelectedProvider(prompt, currentProject2, provider, model);
    return finalizeInterpreterIntent(prompt, currentProject2, followUp, response);
  } catch (error) {
    if (requireCloud) {
      throw error;
    }
    const message = error instanceof Error ? error.message : "Unknown error.";
    console.warn(
      `[AI Interpreter] ${provider} failed — using deterministic fallback composition: ${message}`
    );
    return finalizeInterpreterIntent(
      prompt,
      currentProject2,
      followUp,
      buildDeterministicFallback(prompt)
    );
  }
}
function cloneAiResponse(response) {
  return JSON.parse(JSON.stringify(response));
}
function finalizeInterpreterIntent(prompt, currentProject2, followUp, response) {
  const currentRequest = extractCurrentUserRequest(prompt);
  if (isAmbiguousEditPrompt(currentRequest)) {
    return applyClarificationResponse(response);
  }
  const contextual = applyContextualIntent(currentRequest, currentProject2, response);
  const withIntent = enforceInstrumentIntent(currentRequest, currentProject2, contextual);
  const afterFollowUp = withIntent;
  if (currentProject2.tracks.length > 0 && !isExplicitNewSongPrompt(currentRequest)) {
    return {
      ...afterFollowUp,
      actions: afterFollowUp.actions.filter((action) => action.type !== "create_song")
    };
  }
  const finalized = cloneAiResponse(afterFollowUp);
  if (shouldExpandCreateSongMusicPlan(currentRequest, currentProject2, finalized.actions)) {
    validateAndExpandMusicPlansActions(finalized.actions, currentRequest);
  }
  return finalized;
}
function applyContextualIntent(prompt, currentProject2, response) {
  const currentRequest = extractCurrentUserRequest(prompt);
  if (isAmbiguousEditPrompt(currentRequest)) {
    return applyClarificationResponse(response);
  }
  const intent = parseContextualEditIntent(currentRequest);
  if (!intent || currentProject2.tracks.length === 0) {
    return response;
  }
  if (hasStructuredEditAction(response)) {
    return {
      ...response,
      actions: response.actions.filter((action) => action.type !== "create_song")
    };
  }
  const contextualAction = contextualIntentToAction(intent);
  const existing = response.actions.find((action) => action.type === "add_instrument");
  if (existing) {
    existing.parameters = {
      ...existing.parameters,
      ...contextualAction.parameters,
      ...typeof existing.parameters.trackType === "string" ? { trackType: existing.parameters.trackType } : {},
      ...typeof existing.parameters.section === "string" ? { section: existing.parameters.section } : {}
    };
    return {
      ...response,
      actions: response.actions.filter((action) => action.type !== "create_song"),
      explanation: response.explanation || `Adding ${intent.instrument} in ${intent.section ?? "the target section"} to ${intent.relationship} the ${intent.referenceTrack}.`
    };
  }
  return {
    ...response,
    actions: [contextualAction],
    affectedTracks: [intent.instrument, intent.referenceTrack],
    changes: [`Add ${intent.instrument} in ${intent.section ?? "section"} matching ${intent.referenceTrack}`],
    explanation: `Adding ${intent.instrument} in the ${intent.section ?? "target section"} to ${intent.relationship} the ${intent.referenceTrack}.`
  };
}
function hasStructuredEditAction(response) {
  return response.actions.some((action) => {
    if (action.type !== "add_instrument" && action.type !== "adjust_track") {
      return false;
    }
    const trackType = action.parameters.trackType;
    const section = action.parameters.section;
    return typeof trackType === "string" && trackType.length > 0 && typeof section === "string" && section.length > 0;
  });
}
function buildDeterministicFallback(prompt, currentProject2) {
  const genre = detectGenre(prompt);
  const mood = detectMood(prompt);
  const bpm = detectBpm(prompt, genre === "lofi" ? 85 : genre === "hiphop" ? 90 : genre === "cinematic" ? 70 : 120);
  const key = detectKey(prompt, genre === "lofi" ? "A Minor" : genre === "cinematic" ? "D Minor" : "C Major");
  const { tonic, isMinor } = parseFallbackKey(key);
  const template = getFallbackArrangementTemplate(genre);
  const sectionLengths = template.sections;
  const progressionSources = {
    lofi: [
      ["Am7", "Dm7", "G7", "Cmaj7"],
      ["Am9", "Fmaj7", "Cmaj7", "G6"],
      ["Dm7", "G7", "Cmaj7", "Am7"],
      ["Em7", "A7", "Dm7", "G7"],
      ["Fmaj7", "E7#9", "Am9", "Dm7"],
      ["Am7", "Cmaj7", "Fmaj7", "G7"]
    ],
    hiphop: [
      ["Am", "F", "C", "G"],
      ["Em", "C", "G", "D"],
      ["Dm", "Bb", "F", "C"],
      ["Am7", "Dm7", "Em7", "Fmaj7"]
    ],
    cinematic: [
      ["Dm", "Bb", "F", "C"],
      ["Am", "F", "C", "G"],
      ["Em", "C", "G", "D"],
      ["Dm7", "Gm7", "C7", "Fmaj7"]
    ],
    jazz: [
      ["Dm7", "G7", "Cmaj7", "Fmaj7"],
      ["Am7", "Dm7", "G7", "Cmaj7"],
      ["Em7", "A7", "Dm7", "G7"]
    ],
    bollywood: [
      ["Dm", "Gm", "C", "F"],
      ["Am", "Dm", "G", "C"],
      ["Em", "Am", "Dm", "G"]
    ],
    ambient: [
      ["Cmaj7", "Fmaj7", "Am7", "G6"],
      ["Dm7", "G7", "Cmaj7", "Am7"]
    ],
    rock: [
      ["Am", "F", "C", "G"],
      ["Em", "C", "G", "D"],
      ["Dm", "Bb", "F", "C"]
    ]
  };
  const source = progressionSources[genre] ?? progressionSources.lofi;
  const hash = simpleHash(prompt);
  const progIndex = hash % source.length;
  const progression = source[progIndex] ?? source[0];
  const tonifiedProgression = progression.map((chord) => transposeChordToKey(chord, tonic, isMinor));
  const trackConfigs = getFallbackTracks(genre);
  const totalBars = sectionLengths.reduce((t, s) => t + s.bars, 0);
  const structure = sectionLengths.map((s) => ({
    section: s.section,
    bars: s.bars,
    behavior: s.section === "intro" ? "minimal" : s.section === "outro" ? "minimal" : "full"
  }));
  const explanation = `Created ${genre} composition at ${bpm} BPM in ${key} with ${structure.length} sections`;
  const musicPlan = {
    tempo: bpm,
    key,
    genre,
    mood,
    durationMinutes: Math.round(totalBars * 4 * 60 / bpm / 60 * 10) / 10,
    structure,
    harmony: {
      progression: tonifiedProgression,
      rhythmPattern: mood === "chill" ? "syncopated" : mood === "energetic" ? "driving" : "steady",
      voicingMotion: genre === "jazz" || genre === "lofi" ? "cluster" : genre === "cinematic" ? "open" : "smooth"
    },
    tracks: trackConfigs
  };
  return {
    actions: [{
      type: "create_song",
      parameters: {
        genre,
        mood,
        progression: tonifiedProgression,
        ...tonifiedProgression.length > 0 ? { musicPlan } : {},
        useAiMusicPlan: true,
        thinkingSummary: `[Deterministic] ${explanation}`
      },
      reasoning: explanation
    }],
    affectedBars: [],
    affectedTracks: trackConfigs.map((t) => String(t.type)),
    changes: [
      `Genre: ${genre}`,
      `Key: ${key} at ${bpm} BPM`,
      `Progression: ${tonifiedProgression.join(" → ")}`,
      `${structure.length} sections spanning ~${musicPlan.durationMinutes} min`,
      `${trackConfigs.length} tracks`
    ],
    explanation,
    provider: "gemini",
    model: "deterministic-fallback"
  };
}
function getFallbackArrangementTemplate(genre) {
  const templates = {
    lofi: [
      { section: "intro", bars: 4 },
      { section: "verse", bars: 8 },
      { section: "chorus", bars: 8 },
      { section: "verse", bars: 8 },
      { section: "chorus", bars: 8 },
      { section: "outro", bars: 4 }
    ],
    hiphop: [
      { section: "intro", bars: 4 },
      { section: "verse", bars: 8 },
      { section: "chorus", bars: 8 },
      { section: "verse", bars: 8 },
      { section: "chorus", bars: 8 },
      { section: "bridge", bars: 4 },
      { section: "outro", bars: 4 }
    ],
    cinematic: [
      { section: "intro", bars: 8 },
      { section: "verse", bars: 8 },
      { section: "chorus", bars: 8 },
      { section: "bridge", bars: 4 },
      { section: "chorus", bars: 8 },
      { section: "outro", bars: 8 }
    ],
    jazz: [
      { section: "intro", bars: 4 },
      { section: "verse", bars: 12 },
      { section: "chorus", bars: 12 },
      { section: "bridge", bars: 8 },
      { section: "chorus", bars: 12 },
      { section: "outro", bars: 4 }
    ],
    edm: [
      { section: "intro", bars: 8 },
      { section: "build", bars: 8 },
      { section: "chorus", bars: 8 },
      { section: "break", bars: 4 },
      { section: "build", bars: 8 },
      { section: "chorus", bars: 8 },
      { section: "outro", bars: 4 }
    ],
    bollywood: [
      { section: "intro", bars: 4 },
      { section: "verse", bars: 8 },
      { section: "chorus", bars: 8 },
      { section: "verse", bars: 8 },
      { section: "chorus", bars: 8 },
      { section: "bridge", bars: 4 },
      { section: "outro", bars: 4 }
    ],
    rock: [
      { section: "intro", bars: 4 },
      { section: "verse", bars: 8 },
      { section: "chorus", bars: 8 },
      { section: "verse", bars: 8 },
      { section: "chorus", bars: 8 },
      { section: "bridge", bars: 4 },
      { section: "outro", bars: 4 }
    ],
    ambient: [
      { section: "intro", bars: 8 },
      { section: "verse", bars: 8 },
      { section: "chorus", bars: 8 },
      { section: "outro", bars: 8 }
    ]
  };
  return { sections: templates[genre] ?? templates.lofi };
}
function getFallbackTracks(genre) {
  const trackSets = {
    lofi: [
      { type: "drums", pattern: "boom-bip pocket", density: 0.55 },
      { type: "bass", style: "groovy", sync: "kick" },
      { type: "chords", voicing: "jazzy" },
      { type: "melody", presence: "present in verse and chorus", target: "chord tones" }
    ],
    hiphop: [
      { type: "drums", pattern: "hard hitting", density: 0.7 },
      { type: "bass", style: "punchy", sync: "kick" },
      { type: "chords", voicing: "simple" },
      { type: "melody", presence: "hook in chorus", target: "chord tones" }
    ],
    cinematic: [
      { type: "drums", pattern: "epic", density: 0.6 },
      { type: "bass", style: "rolling", sync: "kick" },
      { type: "chords", voicing: "open" },
      { type: "melody", presence: "soaring melody in chorus", target: "chord tones" }
    ],
    bollywood: [
      { type: "drums", pattern: "bollywood", density: 0.7 },
      { type: "bass", style: "punchy", sync: "kick" },
      { type: "chords", voicing: "folk" },
      { type: "melody", presence: "hook in chorus", target: "chord tones" }
    ],
    rock: [
      { type: "drums", pattern: "driving backbeat with chorus fills", density: 0.78, instrumentHint: "rockKit" },
      { type: "bass", style: "eighth-note emotional rock pulse", sync: "kick", instrumentHint: "bass_pick" },
      { type: "chords", voicing: "wide rhythm guitar power-chord bed", instrumentHint: "guitar_electric" },
      { type: "pads", density: 0.42, instrumentHint: "pad_warm" },
      { type: "melody", presence: "anthemic instrumental hook in chorus", target: "minor pentatonic chord tones", instrumentHint: "guitar_chorus" }
    ]
  };
  return trackSets[genre] ?? trackSets.lofi;
}
function transposeChordToKey(chord, targetTonic, targetIsMinor) {
  const noteOrder = ["C", "C#", "D", "D#", "E", "F", "F#", "G", "G#", "A", "A#", "B"];
  const match = chord.match(/^([A-G](?:#|b)?)(.*)$/);
  if (!match) return chord;
  const root = match[1];
  const extension = match[2] ?? "";
  const srcIdx = noteOrder.indexOf(root);
  const dstIdx = noteOrder.indexOf(targetTonic);
  if (srcIdx === -1 || dstIdx === -1) return chord;
  const diff = (dstIdx - srcIdx + 12) % 12;
  const newRoot = noteOrder[(noteOrder.indexOf(root) + diff) % 12];
  const minAdjust = targetIsMinor && !extension.includes("m") ? "m" : "";
  const adjExt = !targetIsMinor && extension.startsWith("m") && extension !== "maj" ? extension.replace("m", "") : extension;
  return `${newRoot}${minAdjust || adjExt}`;
}
function parseFallbackKey(key) {
  const semitones = {
    C: 0,
    "C#": 1,
    Db: 1,
    D: 2,
    "D#": 3,
    Eb: 3,
    E: 4,
    F: 5,
    "F#": 6,
    Gb: 6,
    G: 7,
    "G#": 8,
    Ab: 8,
    A: 9,
    "A#": 10,
    Bb: 10,
    B: 11
  };
  const normalized = key.trim() || "A Minor";
  const [tonicRaw, modeRaw] = normalized.split(/\s+/);
  const tonic = semitones[tonicRaw ?? "A"] !== void 0 ? tonicRaw ?? "A" : "A";
  const isMinor = modeRaw?.toLowerCase().includes("minor") ?? true;
  return { tonic, isMinor };
}
function simpleHash(str) {
  let hash = 0;
  for (let i = 0; i < str.length; i++) {
    hash = (hash << 5) - hash + str.charCodeAt(i);
    hash |= 0;
  }
  return Math.abs(hash);
}
const barRangeSchema = z.object({
  startBar: z.number().int().positive(),
  endBar: z.number().int().positive()
}).refine((range) => range.endBar > range.startBar, { message: "endBar must be greater than startBar" });
const constraintTypeSchema = z.enum([
  "KEEP_TRACK",
  "KEEP_SECTION",
  "KEEP_NOTES",
  "KEEP_MELODY",
  "KEEP_BASS",
  "KEEP_HARMONY",
  "KEEP_RHYTHM",
  "KEEP_TEMPO",
  "KEEP_KEY",
  "KEEP_STRUCTURE",
  "ONLY_CHANGE_SECTION",
  "ONLY_CHANGE_BARS",
  "ONLY_CHANGE_TRACK"
]);
const constraintSchema = z.object({
  type: constraintTypeSchema,
  trackId: z.string().optional(),
  sectionId: z.string().optional(),
  sectionType: z.string().optional(),
  role: z.string().optional(),
  barRange: barRangeSchema.optional()
});
const scopeSchema = z.object({
  trackIds: z.array(z.string()).optional(),
  roles: z.array(z.string()).optional(),
  sectionIds: z.array(z.string()).optional(),
  sectionTypes: z.array(z.string()).optional(),
  barRange: barRangeSchema.optional()
});
const changeFields = {
  harmony: z.enum(["darker", "brighter", "tenser", "simpler"]).optional(),
  density: z.enum(["busier", "sparser"]).optional(),
  velocityDelta: z.number().optional(),
  semitones: z.number().int().optional(),
  instrumentId: z.string().optional(),
  gmProgram: z.number().int().optional(),
  trackType: z.string().optional(),
  trackName: z.string().optional(),
  trackId: z.string().optional(),
  clipId: z.string().optional(),
  tempo: z.number().optional(),
  key: z.string().optional(),
  sectionType: z.string().optional(),
  barRange: barRangeSchema.optional(),
  explanation: z.string().optional(),
  operationId: z.string().optional(),
  notes: z.array(z.object({
    id: z.string().optional(),
    pitch: z.number(),
    startTick: z.number(),
    durationTicks: z.number(),
    velocity: z.number(),
    channel: z.number().optional()
  })).optional(),
  noteIds: z.array(z.string()).optional(),
  durationScale: z.number().optional(),
  timingHumanizeTicks: z.number().optional(),
  patternType: z.enum(["arpeggiated", "block", "ostinato", "rhythmic"]).optional(),
  subdivision: z.enum(["quarter", "8th", "16th"]).optional(),
  octave: z.number().int().optional(),
  harmonySource: z.literal("project").optional(),
  role: z.enum(["accompaniment", "harmony", "rhythm"]).optional()
};
const generatePatternChangeSchema = z.object({
  kind: z.literal("generatePattern"),
  targetMode: z.enum(["create", "reuse"]).optional(),
  ...changeFields
});
const otherChangeSchema = z.object({
  kind: z.enum([
    "changeHarmony",
    "changeDensity",
    "changeVelocity",
    "transpose",
    "addCounterMelody",
    "modifyNotes",
    "addNotes",
    "removeNotes",
    "replaceNotes",
    "setInstrumentation",
    "addTrack",
    "removeTrack",
    "modifySection",
    "setTempo",
    "setKey",
    "humanizeTiming",
    "changeDuration",
    "resizeClip"
  ]),
  ...changeFields
});
const changeSchema = z.union([generatePatternChangeSchema, otherChangeSchema]);
const MUSICAL_EDIT_PROPOSAL_SCHEMA = z.object({
  id: z.string().optional(),
  explanation: z.string().min(1),
  intent: z.string().min(1),
  scope: scopeSchema.default({}),
  constraints: z.array(constraintSchema).default([]),
  changes: z.array(changeSchema).min(0).max(12),
  needsClarification: z.boolean().optional(),
  clarificationQuestion: z.string().optional()
});
function coerceNotesField(value) {
  if (Array.isArray(value) || value == null) {
    return value;
  }
  if (typeof value !== "string") {
    return void 0;
  }
  const trimmed = value.trim();
  if (!trimmed) {
    return void 0;
  }
  try {
    const parsed = JSON.parse(trimmed);
    return Array.isArray(parsed) ? parsed : void 0;
  } catch {
    return void 0;
  }
}
function coercePlannerProposalInput(raw) {
  if (!raw || typeof raw !== "object" || Array.isArray(raw)) {
    return raw;
  }
  const record = raw;
  let next = record;
  if (Array.isArray(record.constraints)) {
    const constraints = record.constraints.flatMap((entry) => {
      if (typeof entry === "string") {
        const parsed = constraintTypeSchema.safeParse(entry);
        return parsed.success ? [{ type: parsed.data }] : [];
      }
      return [entry];
    });
    next = { ...next, constraints };
  }
  if (Array.isArray(record.changes)) {
    next = {
      ...next,
      changes: record.changes.map((entry) => {
        if (!entry || typeof entry !== "object" || Array.isArray(entry)) {
          return entry;
        }
        const change = entry;
        if (!("notes" in change)) {
          return change;
        }
        const notes = coerceNotesField(change.notes);
        if (notes === void 0) {
          const { notes: _dropped, ...rest } = change;
          return rest;
        }
        return { ...change, notes };
      })
    };
  }
  return next;
}
function safeParseMusicalEditProposal(raw) {
  const result = MUSICAL_EDIT_PROPOSAL_SCHEMA.safeParse(coercePlannerProposalInput(raw));
  if (!result.success) {
    return { success: false, error: result.error.message };
  }
  return { success: true, data: result.data };
}
function peekNonWs(source, from) {
  let index = from;
  while (index < source.length && /\s/.test(source[index])) {
    index += 1;
  }
  if (index >= source.length) {
    return null;
  }
  return { char: source[index], index };
}
function isValueStart(char) {
  return char === "{" || char === "[" || char === '"' || char === "-" || char >= "0" && char <= "9" || char === "t" || char === "f" || char === "n";
}
function sliceBalancedJsonObject(source) {
  const start = source.indexOf("{");
  if (start < 0) {
    return null;
  }
  let depth = 0;
  let inString = false;
  let escaped = false;
  for (let index = start; index < source.length; index += 1) {
    const char = source[index];
    if (inString) {
      if (escaped) {
        escaped = false;
        continue;
      }
      if (char === "\\") {
        escaped = true;
        continue;
      }
      if (char === '"') {
        inString = false;
      }
      continue;
    }
    if (char === '"') {
      inString = true;
      continue;
    }
    if (char === "{") {
      depth += 1;
      continue;
    }
    if (char === "}") {
      depth -= 1;
      if (depth === 0) {
        return source.slice(start, index + 1);
      }
    }
  }
  return null;
}
function mapOutsideStrings(source, visit) {
  let out = "";
  let inString = false;
  let escaped = false;
  for (let index = 0; index < source.length; index += 1) {
    const char = source[index];
    if (inString) {
      out += char;
      if (escaped) {
        escaped = false;
      } else if (char === "\\") {
        escaped = true;
      } else if (char === '"') {
        inString = false;
      }
      continue;
    }
    if (char === '"') {
      inString = true;
      out += char;
      continue;
    }
    const replacement = visit(char, index, false);
    if (replacement === null) {
      continue;
    }
    out += replacement;
  }
  return out;
}
function stripZeroWidth(source) {
  return source.replace(/[\u200B-\u200D\uFEFF]/g, "");
}
function stripBlockCommentsOutsideStrings(source) {
  let out = "";
  let inString = false;
  let escaped = false;
  for (let index = 0; index < source.length; index += 1) {
    const char = source[index];
    if (inString) {
      out += char;
      if (escaped) {
        escaped = false;
      } else if (char === "\\") {
        escaped = true;
      } else if (char === '"') {
        inString = false;
      }
      continue;
    }
    if (char === '"') {
      inString = true;
      out += char;
      continue;
    }
    if (char === "/" && source[index + 1] === "*") {
      index += 2;
      while (index < source.length && !(source[index] === "*" && source[index + 1] === "/")) {
        index += 1;
      }
      index += 1;
      continue;
    }
    out += char;
  }
  return out;
}
function replaceBareUndefined(source) {
  let out = "";
  let inString = false;
  let escaped = false;
  for (let index = 0; index < source.length; index += 1) {
    const char = source[index];
    if (inString) {
      out += char;
      if (escaped) {
        escaped = false;
      } else if (char === "\\") {
        escaped = true;
      } else if (char === '"') {
        inString = false;
      }
      continue;
    }
    if (char === '"') {
      inString = true;
      out += char;
      continue;
    }
    if (source.startsWith("undefined", index)) {
      out += "null";
      index += "undefined".length - 1;
      continue;
    }
    out += char;
  }
  return out;
}
function quoteUnquotedKeys(source) {
  let out = "";
  let inString = false;
  let escaped = false;
  for (let index = 0; index < source.length; index += 1) {
    const char = source[index];
    if (inString) {
      out += char;
      if (escaped) {
        escaped = false;
      } else if (char === "\\") {
        escaped = true;
      } else if (char === '"') {
        inString = false;
      }
      continue;
    }
    if (char === '"') {
      inString = true;
      out += char;
      continue;
    }
    if (/[A-Za-z_]/.test(char)) {
      const start = index;
      let end = index + 1;
      while (end < source.length && /[A-Za-z0-9_]/.test(source[end])) {
        end += 1;
      }
      const ident = source.slice(start, end);
      const next = peekNonWs(source, end);
      if (next?.char === ":" && ident !== "true" && ident !== "false" && ident !== "null") {
        out += `"${ident}"`;
        index = end - 1;
        continue;
      }
    }
    out += char;
  }
  return out;
}
function collapseDuplicateCommas(source) {
  return mapOutsideStrings(source, (char, index) => {
    if (char !== ",") {
      return char;
    }
    const next = peekNonWs(source, index + 1);
    if (next?.char === ",") {
      return null;
    }
    return char;
  });
}
function stripLineCommentsOutsideStrings(source) {
  let out = "";
  let inString = false;
  let escaped = false;
  for (let index = 0; index < source.length; index += 1) {
    const char = source[index];
    if (inString) {
      out += char;
      if (escaped) {
        escaped = false;
      } else if (char === "\\") {
        escaped = true;
      } else if (char === '"') {
        inString = false;
      }
      continue;
    }
    if (char === '"') {
      inString = true;
      out += char;
      continue;
    }
    if (char === "/" && source[index + 1] === "/") {
      while (index < source.length && source[index] !== "\n") {
        index += 1;
      }
      if (index < source.length) {
        out += source[index];
      }
      continue;
    }
    out += char;
  }
  return out;
}
function stripTrailingCommas(source) {
  return mapOutsideStrings(source, (char, index) => {
    if (char !== ",") {
      return char;
    }
    const next = peekNonWs(source, index + 1);
    if (next && (next.char === "}" || next.char === "]")) {
      return null;
    }
    return char;
  });
}
function insertMissingCommas(source) {
  let out = "";
  let inString = false;
  let escaped = false;
  const maybeCommaAfter = (from) => {
    const next = peekNonWs(source, from);
    if (next && isValueStart(next.char)) {
      out += ",";
    }
  };
  for (let index = 0; index < source.length; index += 1) {
    const char = source[index];
    if (inString) {
      out += char;
      if (escaped) {
        escaped = false;
      } else if (char === "\\") {
        escaped = true;
      } else if (char === '"') {
        inString = false;
        maybeCommaAfter(index + 1);
      }
      continue;
    }
    if (char === '"') {
      inString = true;
      out += char;
      continue;
    }
    if (char === "}" || char === "]") {
      out += char;
      maybeCommaAfter(index + 1);
      continue;
    }
    if (char === "-" || char >= "0" && char <= "9") {
      const start = index;
      if (char === "-") {
        index += 1;
      }
      while (index < source.length && /[0-9.eE+-]/.test(source[index])) {
        index += 1;
      }
      out += source.slice(start, index);
      index -= 1;
      maybeCommaAfter(index + 1);
      continue;
    }
    if (char === "t" || char === "f" || char === "n") {
      const literals = ["true", "false", "null"];
      const match = literals.find((literal) => source.startsWith(literal, index));
      if (match) {
        out += match;
        index += match.length - 1;
        maybeCommaAfter(index + 1);
        continue;
      }
    }
    out += char;
  }
  return out;
}
function repairPlannerJson(source) {
  const normalized = stripZeroWidth(
    source.replace(/\u201c|\u201d/g, '"').replace(/\u2018|\u2019/g, "'")
  );
  const cleaned = quoteUnquotedKeys(
    replaceBareUndefined(
      stripLineCommentsOutsideStrings(stripBlockCommentsOutsideStrings(normalized))
    )
  );
  return collapseDuplicateCommas(
    stripTrailingCommas(insertMissingCommas(stripTrailingCommas(cleaned)))
  );
}
function parseJsonObject(slice) {
  try {
    return JSON.parse(slice);
  } catch (firstError) {
    try {
      return JSON.parse(repairPlannerJson(slice));
    } catch {
      throw firstError;
    }
  }
}
function extractJsonObject(text) {
  const trimmed = text.trim();
  const fenced = trimmed.match(/```(?:json)?\s*([\s\S]*?)```/i);
  const body = fenced?.[1]?.trim() ?? trimmed;
  const balanced = sliceBalancedJsonObject(body);
  const start = body.indexOf("{");
  const end = body.lastIndexOf("}");
  const fallback = start >= 0 && end > start ? body.slice(start, end + 1) : null;
  const slice = balanced ?? fallback;
  if (!slice) {
    throw new Error("Planner response did not contain a JSON object.");
  }
  return parseJsonObject(slice);
}
const ROOT_PC = {
  C: 0,
  "C#": 1,
  Db: 1,
  D: 2,
  "D#": 3,
  Eb: 3,
  E: 4,
  F: 5,
  "F#": 6,
  Gb: 6,
  G: 7,
  "G#": 8,
  Ab: 8,
  A: 9,
  "A#": 10,
  Bb: 10,
  B: 11
};
const CHORD_SYMBOL_RE = /^([A-G](?:#|b)?)(maj|min|m|dim|aug|sus2|sus4|add)?(\d+)?([#b]\d+)?(?:\/([A-G](?:#|b)?))?$/i;
function qualityFromTokens(qualityToken, extensionToken, alterToken) {
  const q = qualityToken.toLowerCase();
  const ext = extensionToken ? Number(extensionToken) : 0;
  const alter = alterToken.toLowerCase();
  if (q === "dim") {
    return ext === 7 ? "dim7" : "dim";
  }
  if (q === "aug") return "aug";
  if (q === "sus2") return "sus2";
  if (q === "sus4") return "sus4";
  const isMinor = q === "min" || q === "m";
  const isMajWord = q === "maj";
  if (alter === "#9") return "7#9";
  if (alter === "b9") return "7b9";
  if (alter === "#11") return isMajWord ? "maj7#11" : "7#11";
  if (q === "add" && ext === 9) return isMinor ? "madd9" : "add9";
  if (ext === 13) return "13";
  if (ext === 11) return "11";
  if (ext === 9) {
    if (isMajWord) return "maj9";
    if (isMinor) return "m9";
    return "9";
  }
  if (ext === 7) {
    if (isMajWord) return "maj7";
    if (isMinor) return "m7";
    return "7";
  }
  if (ext === 6) return isMinor ? "m6" : "6";
  if (isMinor) return "min";
  if (isMajWord) return "maj";
  return "maj";
}
function parseChordSymbol(raw) {
  const symbol = raw.trim();
  if (!symbol) return null;
  const match = symbol.match(CHORD_SYMBOL_RE);
  if (!match) return null;
  const rootToken = match[1] ?? "";
  const rootKey = rootToken[0]?.toUpperCase() + rootToken.slice(1);
  const rootPc2 = ROOT_PC[rootKey];
  if (rootPc2 === void 0) return null;
  const quality = qualityFromTokens(match[2] ?? "", match[3] ?? "", match[4] ?? "");
  return { symbol, rootPc: rootPc2, quality };
}
function parseChordProgression(symbols) {
  if (symbols.length === 0) {
    return { ok: false, reason: "INVALID_CHORD_PROGRESSION: empty progression" };
  }
  const parsed = [];
  const invalid = [];
  for (const symbol of symbols) {
    const next = parseChordSymbol(symbol);
    if (!next) {
      invalid.push(symbol);
    } else {
      parsed.push(next);
    }
  }
  if (invalid.length > 0) {
    return {
      ok: false,
      reason: `INVALID_CHORD_PROGRESSION: could not parse ${invalid.map((s) => JSON.stringify(s)).join(", ")}`
    };
  }
  return { ok: true, parsed };
}
function hashSeed(seed) {
  let hash = 2166136261;
  for (let i = 0; i < seed.length; i++) {
    hash ^= seed.charCodeAt(i);
    hash = Math.imul(hash, 16777619);
  }
  return hash >>> 0;
}
function deterministicUnit(seed) {
  return hashSeed(seed) / 4294967295;
}
function deterministicRange(seed, min, max) {
  const t = deterministicUnit(seed);
  return min + t * (max - min);
}
function deterministicInt(seed, min, max) {
  return Math.round(deterministicRange(seed, min, max));
}
function deterministicPick(seed, items) {
  if (items.length === 0) throw new Error("deterministicPick: empty array");
  const idx = deterministicInt(seed, 0, items.length - 1);
  return items[idx];
}
class SongBrain {
  /**
   * Accepts a SongDNA blueprint and plans the immutable musical architecture:
   * - section order
   * - section lengths
   * - repetition tracking
   * - section transitions
   * - climax placement
   * - emotional pacing
   *
   * CRITICAL: SongBrain NEVER generates notes.
   */
  planStructure(dna) {
    const typeOccurrences = {};
    let climaxIndex = 0;
    let maxScore = -1;
    dna.sections.forEach((sec, idx) => {
      let score = sec.energy;
      if (sec.type === "chorus" || sec.type === "drop") score += 20;
      if (idx > dna.sections.length / 2) score += 10;
      if (score > maxScore) {
        maxScore = score;
        climaxIndex = idx;
      }
    });
    let currentBar = 1;
    const sections = dna.sections.map((sec, idx) => {
      const occurrence = typeOccurrences[sec.type] ?? 0;
      typeOccurrences[sec.type] = occurrence + 1;
      let lengthBars = sec.lengthBars;
      if (idx === climaxIndex && (sec.type === "chorus" || sec.type === "drop") && lengthBars >= 16) {
        lengthBars = Math.min(32, Math.round(lengthBars * 1.5 / 4) * 4 || 24);
      }
      const isClimax = idx === climaxIndex;
      const planned = {
        id: sec.id,
        name: sec.name,
        type: sec.type,
        startBar: currentBar,
        lengthBars,
        repetitionCount: occurrence,
        isClimax,
        energyTarget: sec.energy,
        densityTarget: sec.density,
        role: sec.role
      };
      currentBar += lengthBars;
      return planned;
    });
    const totalBars = currentBar - 1;
    const climaxSectionId = sections[climaxIndex]?.id ?? sections[0]?.id ?? "section-0";
    const transitions = [];
    for (let i = 0; i < sections.length - 1; i++) {
      const from = sections[i];
      const to = sections[i + 1];
      const energyDiff = to.energyTarget - from.energyTarget;
      let type = "cut";
      let lengthBars = 0;
      let intensity = 0.5;
      if (to.type === "drop") {
        type = "drop";
        lengthBars = 1;
        intensity = 1;
      } else if (to.type === "chorus") {
        type = "buildup";
        lengthBars = 2;
        intensity = 0.85;
      } else if (energyDiff > 25) {
        type = "buildup";
        lengthBars = 2;
        intensity = 0.75;
      } else if (energyDiff < -25) {
        type = "breakdown";
        lengthBars = 1;
        intensity = 0.5;
      } else if (to.type === "pre_chorus") {
        type = "lift";
        lengthBars = 1;
        intensity = 0.7;
      } else if (Math.abs(energyDiff) > 10) {
        type = "fill";
        lengthBars = 1;
        intensity = 0.5;
      }
      transitions.push({
        id: `trans-${from.id}-to-${to.id}`,
        fromSectionId: from.id,
        toSectionId: to.id,
        type,
        lengthBars,
        intensity
      });
    }
    const emotionalPacing = [];
    for (const sec of sections) {
      for (let barOffset = 0; barOffset < sec.lengthBars; barOffset++) {
        const bar = sec.startBar + barOffset;
        const progress = sec.lengthBars > 1 ? barOffset / (sec.lengthBars - 1) : 0.5;
        let e = sec.energyTarget;
        if (sec.role === "build_up") {
          e = Math.round(sec.energyTarget * 0.7 + sec.energyTarget * 0.3 * progress);
        } else if (sec.isClimax) {
          e = Math.round(sec.energyTarget * 0.9 + sec.energyTarget * 0.1 * Math.sin(progress * Math.PI));
        }
        const tension = Math.round(Math.min(100, e * 0.8 + (sec.isClimax ? 20 : 0)));
        const density = sec.densityTarget === "Dense" ? 90 : sec.densityTarget === "Medium" ? 60 : 30;
        emotionalPacing.push({
          bar,
          energy: Math.min(100, Math.max(0, e)),
          tension: Math.min(100, Math.max(0, tension)),
          density
        });
      }
    }
    const plan = {
      songId: dna.id,
      totalBars,
      sections,
      transitions,
      climaxSectionId,
      emotionalPacing,
      immutable: true
    };
    return Object.freeze(plan);
  }
}
function createSongStructurePlan(dna) {
  const brain = new SongBrain();
  return brain.planStructure(dna);
}
function parseKeyToTonicAndScale(keyStr) {
  const NOTE_MAP = {
    "C": 60,
    "C#": 61,
    "Db": 61,
    "D": 62,
    "D#": 63,
    "Eb": 63,
    "E": 64,
    "F": 65,
    "F#": 66,
    "Gb": 66,
    "G": 67,
    "G#": 68,
    "Ab": 68,
    "A": 69,
    "A#": 70,
    "Bb": 70,
    "B": 71
  };
  const name = (keyStr ?? "C Major").trim();
  const isMinor = /minor|min$/i.test(name);
  const rootName = name.replace(/\s+(minor|min|major|maj).*/i, "").trim();
  const tonic = NOTE_MAP[rootName] ?? 60;
  const MAJOR_SCALE = [0, 2, 4, 5, 7, 9, 11];
  const MINOR_SCALE = [0, 2, 3, 5, 7, 8, 10];
  const intervals = isMinor ? MINOR_SCALE : MAJOR_SCALE;
  const scale = intervals.map((i) => (tonic + i) % 12);
  return { tonic, scale };
}
function snapToScale(pitch, scale) {
  if (scale.length === 0) return pitch;
  const pc = (pitch % 12 + 12) % 12;
  const octave = Math.floor(pitch / 12);
  if (scale.includes(pc)) return pitch;
  let closest = scale[0] ?? 0;
  let minDist = 12;
  for (const s of scale) {
    const dist = Math.min(Math.abs(pc - s), 12 - Math.abs(pc - s));
    if (dist < minDist) {
      minDist = dist;
      closest = s;
    }
  }
  return octave * 12 + closest;
}
const RHYTHM_TEMPLATES = [
  [1, 1, 0.5, 0.5, 1],
  [0.5, 0.5, 1, 1, 1],
  [1.5, 0.5, 1, 1],
  [2, 1, 0.5, 0.5],
  [1, 0.5, 0.5, 2],
  [0.5, 1, 0.5, 1, 1]
];
class HookBrain {
  /**
   * Generates memorable, reusable motifs (Main Hook, Supporting Hook, Counter Melody).
   *
   * CRITICAL: HookBrain NEVER generates an entire song.
   * It only creates reusable Hook objects.
   */
  generateHooks(input = {}) {
    const seed = `${input.seed ?? Date.now()}:hookbrain`;
    const { tonic, scale } = parseKeyToTonicAndScale(input.key);
    const mainHook = this.createHook("main_hook", tonic + 12, scale, "arch", `${seed}:main`);
    const supportingHook = this.createHook("supporting_hook", tonic, scale, "wave", `${seed}:supp`);
    const counterMelody = this.createHook("counter_melody", tonic + 19, scale, "ascending", `${seed}:counter`);
    return {
      mainHook,
      supportingHook,
      counterMelody,
      allHooks: [mainHook, supportingHook, counterMelody]
    };
  }
  createHook(id, rootPitch, scale, defaultContour, token) {
    const contours = ["ascending", "descending", "arch", "wave", "jagged"];
    const contour = deterministicPick(`${token}:contour`, contours) ?? defaultContour;
    const rhythmTemplate = deterministicPick(`${token}:rhythm`, RHYTHM_TEMPLATES) ?? [1, 1, 1, 1];
    const noteCount = rhythmTemplate.length;
    const intervalPattern = [0];
    let cumulative = 0;
    const INTERVAL_STEPS = [-5, -3, -2, -1, 1, 2, 3, 4, 5];
    for (let i = 1; i < noteCount; i++) {
      const step = deterministicPick(`${token}:step-${i}`, INTERVAL_STEPS);
      if (Math.abs(cumulative + step) <= 7) {
        intervalPattern.push(step);
        cumulative += step;
      } else {
        const correction = cumulative > 0 ? -2 : 2;
        intervalPattern.push(correction);
        cumulative += correction;
      }
    }
    const melody = [];
    let currentBeat = 0;
    let currentPitch = rootPitch;
    for (let i = 0; i < noteCount; i++) {
      const duration = rhythmTemplate[i] ?? 1;
      const step = intervalPattern[i] ?? 0;
      currentPitch = snapToScale(currentPitch + step, scale);
      const velocity = Number((0.7 + deterministicRange(`${token}:vel-${i}`, -0.1, 0.15)).toFixed(2));
      melody.push({
        pitch: currentPitch,
        startBeat: Number(currentBeat.toFixed(2)),
        duration: Number(duration.toFixed(2)),
        velocity: Math.min(1, Math.max(0.2, velocity))
      });
      currentBeat += duration;
    }
    return {
      id,
      melody,
      contour,
      rhythm: rhythmTemplate,
      intervalPattern
    };
  }
}
const CHORD_QUALITIES = {
  "maj": { intervals: [0, 4, 7], tension: 0.15 },
  "min": { intervals: [0, 3, 7], tension: 0.2 },
  "dim": { intervals: [0, 3, 6], tension: 0.75 },
  "aug": { intervals: [0, 4, 8], tension: 0.65 },
  "sus2": { intervals: [0, 2, 7], tension: 0.35 },
  "sus4": { intervals: [0, 5, 7], tension: 0.35 },
  "7": { intervals: [0, 4, 7, 10], tension: 0.55 },
  "maj7": { intervals: [0, 4, 7, 11], tension: 0.25 },
  "m7": { intervals: [0, 3, 7, 10], tension: 0.35 },
  "m7b5": { intervals: [0, 3, 6, 10], tension: 0.7 },
  "dim7": { intervals: [0, 3, 6, 9], tension: 0.8 },
  "6": { intervals: [0, 4, 7, 9], tension: 0.25 },
  "m6": { intervals: [0, 3, 7, 9], tension: 0.3 },
  "9": { intervals: [0, 4, 7, 10, 14], tension: 0.6 },
  "maj9": { intervals: [0, 4, 7, 11, 14], tension: 0.3 },
  "m9": { intervals: [0, 3, 7, 10, 14], tension: 0.4 },
  "add9": { intervals: [0, 4, 7, 14], tension: 0.28 },
  "madd9": { intervals: [0, 3, 7, 14], tension: 0.32 },
  "maj11": { intervals: [0, 4, 7, 11, 14, 17], tension: 0.45 },
  "11": { intervals: [0, 4, 7, 10, 14, 17], tension: 0.55 },
  "13": { intervals: [0, 4, 7, 10, 14, 21], tension: 0.65 },
  "7#9": { intervals: [0, 4, 7, 10, 15], tension: 0.72 },
  "7b9": { intervals: [0, 4, 7, 10, 13], tension: 0.75 },
  "7#11": { intervals: [0, 4, 7, 10, 18], tension: 0.68 }
};
const GENRE_PROGRESSIONS = {
  lofi: {
    intro: [
      { numerals: ["ii", "V", "I", "vi"], qualities: ["m9", "maj9", "maj7", "m7"], weight: 3 },
      { numerals: ["I", "vi", "IV", "V"], qualities: ["maj9", "m7", "maj7", null], weight: 2 },
      { numerals: ["IV", "iii", "ii", "I"], qualities: ["maj7", "m7", "m9", "maj9"], weight: 2 }
    ],
    verse: [
      { numerals: ["ii", "V", "I", "vi"], qualities: ["m9", "9", "maj9", "m7"], weight: 3 },
      { numerals: ["I", "vi", "ii", "V"], qualities: ["maj9", "m7", "m9", "9"], weight: 3 },
      { numerals: ["iii", "vi", "ii", "V"], qualities: ["m7", "m7", "m9", "9"], weight: 2 },
      { numerals: ["I", "IV", "vi", "V"], qualities: ["maj7", "maj7", "m7", null], weight: 2 }
    ],
    chorus: [
      { numerals: ["I", "V", "vi", "IV"], qualities: ["maj9", null, "m7", "maj7"], weight: 3 },
      { numerals: ["IV", "V", "iii", "vi"], qualities: ["maj7", null, "m7", "m7"], weight: 2 },
      { numerals: ["I", "iii", "IV", "V"], qualities: ["maj9", "m7", "maj7", null], weight: 2 }
    ],
    bridge: [
      { numerals: ["vi", "IV", "I", "V"], qualities: ["m9", "maj7", "maj9", null], weight: 2 },
      { numerals: ["ii", "V", "iii", "vi"], qualities: ["m7", "9", "m7", "m7"], weight: 2 }
    ]
  },
  hiphop: {
    intro: [
      { numerals: ["i", "VI", "III", "VII"], qualities: ["m7", "maj7", null, null], weight: 3 }
    ],
    verse: [
      { numerals: ["i", "VI", "III", "VII"], qualities: ["m7", "maj7", null, null], weight: 3 },
      { numerals: ["i", "iv", "VII", "VI"], qualities: ["m7", "m7", null, "maj7"], weight: 2 },
      { numerals: ["i", "VI", "iv", "V"], qualities: ["m7", null, "m7", null], weight: 2 }
    ],
    chorus: [
      { numerals: ["VI", "VII", "i", "V"], qualities: [null, null, "m7", null], weight: 3 },
      { numerals: ["i", "VII", "VI", "V"], qualities: ["m7", null, null, null], weight: 2 }
    ],
    bridge: [
      { numerals: ["iv", "i", "VI", "VII"], qualities: ["m7", "m7", null, null], weight: 2 }
    ]
  },
  cinematic: {
    intro: [
      { numerals: ["I", "iii", "vi", "IV"], qualities: ["maj7", "m7", "m7", "maj7"], weight: 3 },
      { numerals: ["i", "VI", "III", "VII"], qualities: [null, null, null, null], weight: 2 }
    ],
    verse: [
      { numerals: ["vi", "IV", "I", "V"], qualities: ["m7", "maj7", null, "sus4"], weight: 3 },
      { numerals: ["i", "VI", "III", "iv"], qualities: [null, null, null, "m7"], weight: 2 }
    ],
    chorus: [
      { numerals: ["I", "V", "vi", "IV"], qualities: [null, null, null, null], weight: 3 },
      { numerals: ["VI", "VII", "i", "III"], qualities: [null, null, null, null], weight: 2 }
    ],
    bridge: [
      { numerals: ["iv", "I", "V", "vi"], qualities: ["m7", null, "sus4", "m7"], weight: 2 }
    ],
    build: [
      { numerals: ["I", "I", "IV", "V"], qualities: ["sus2", null, "sus4", "sus4"], weight: 2 },
      { numerals: ["i", "i", "VII", "VII"], qualities: [null, "sus4", null, "sus2"], weight: 2 }
    ]
  },
  edm: {
    intro: [
      { numerals: ["I", "vi", "IV", "V"], qualities: [null, "m7", null, null], weight: 2 }
    ],
    verse: [
      { numerals: ["vi", "IV", "I", "V"], qualities: ["m7", null, null, null], weight: 3 }
    ],
    chorus: [
      { numerals: ["I", "V", "vi", "IV"], qualities: [null, null, null, null], weight: 3 },
      { numerals: ["vi", "IV", "I", "V"], qualities: [null, null, null, null], weight: 2 }
    ],
    build: [
      { numerals: ["IV", "V", "IV", "V"], qualities: [null, "sus4", null, "sus4"], weight: 3 },
      { numerals: ["vi", "vi", "IV", "V"], qualities: [null, null, null, null], weight: 2 }
    ],
    drop: [
      { numerals: ["I", "V", "vi", "IV"], qualities: [null, null, null, null], weight: 3 }
    ],
    break: [
      { numerals: ["vi", "IV", "I", "V"], qualities: ["m9", "add9", "sus2", null], weight: 2 }
    ]
  },
  jazz: {
    intro: [
      { numerals: ["ii", "V", "I", "vi"], qualities: ["m9", "13", "maj9", "m7"], weight: 3 }
    ],
    verse: [
      { numerals: ["ii", "V", "I", "vi"], qualities: ["m9", "13", "maj9", "m7"], weight: 3 },
      { numerals: ["I", "vi", "ii", "V"], qualities: ["maj9", "m9", "m7", "7#9"], weight: 2 },
      { numerals: ["iii", "VI", "ii", "V"], qualities: ["m7", "7", "m9", "13"], weight: 2 }
    ],
    chorus: [
      { numerals: ["I", "IV", "iii", "VI"], qualities: ["maj9", "maj9", "m7", "7"], weight: 2 },
      { numerals: ["I", "vi", "ii", "V"], qualities: ["6", "m7", "m9", "13"], weight: 2 }
    ],
    bridge: [
      { numerals: ["IV", "iv", "I", "vi"], qualities: ["maj7", "m6", "maj9", "m9"], weight: 2 },
      { numerals: ["bVII", "bVI", "ii", "V"], qualities: ["maj7", "maj7", "m7b5", "7b9"], weight: 1 }
    ]
  },
  bollywood: {
    intro: [
      { numerals: ["I", "V", "vi", "IV"], qualities: [null, null, null, null], weight: 2 }
    ],
    verse: [
      { numerals: ["I", "IV", "V", "I"], qualities: [null, null, null, null], weight: 3 },
      { numerals: ["i", "VII", "VI", "V"], qualities: [null, null, null, null], weight: 2 }
    ],
    chorus: [
      { numerals: ["IV", "V", "I", "I"], qualities: [null, null, null, null], weight: 3 },
      { numerals: ["VI", "VII", "i", "i"], qualities: [null, null, null, null], weight: 2 }
    ],
    bridge: [
      { numerals: ["vi", "V", "IV", "V"], qualities: [null, null, null, null], weight: 2 }
    ]
  },
  ambient: {
    intro: [
      { numerals: ["I", "I", "IV", "IV"], qualities: ["maj9", "add9", "maj9", "add9"], weight: 3 }
    ],
    verse: [
      { numerals: ["I", "iii", "vi", "IV"], qualities: ["maj9", "m9", "m7", "add9"], weight: 3 },
      { numerals: ["I", "V", "vi", "IV"], qualities: ["add9", "sus2", "m9", "maj9"], weight: 2 }
    ],
    chorus: [
      { numerals: ["IV", "I", "V", "vi"], qualities: ["maj9", "add9", "sus4", "m9"], weight: 2 }
    ],
    bridge: [
      { numerals: ["vi", "IV", "I", "V"], qualities: ["m9", "add9", "sus2", "sus4"], weight: 2 }
    ]
  },
  rock: {
    intro: [
      { numerals: ["I", "IV", "V", "V"], qualities: [null, null, null, null], weight: 2 }
    ],
    verse: [
      { numerals: ["I", "IV", "V", "IV"], qualities: [null, null, null, null], weight: 3 },
      { numerals: ["i", "VII", "VI", "V"], qualities: [null, null, null, null], weight: 2 }
    ],
    chorus: [
      { numerals: ["I", "V", "vi", "IV"], qualities: [null, null, null, null], weight: 3 },
      { numerals: ["IV", "V", "I", "I"], qualities: [null, null, null, null], weight: 2 }
    ],
    bridge: [
      { numerals: ["vi", "IV", "I", "V"], qualities: [null, null, null, null], weight: 2 }
    ]
  }
};
const ROMAN_TO_INTERVAL = {
  "I": 0,
  "II": 2,
  "III": 4,
  "IV": 5,
  "V": 7,
  "VI": 9,
  "VII": 11,
  "i": 0,
  "ii": 2,
  "iii": 4,
  "iv": 5,
  "v": 7,
  "vi": 9,
  "vii": 11,
  "bII": 1,
  "bIII": 3,
  "bVI": 8,
  "bVII": 10,
  "bii": 1,
  "biii": 3,
  "bvi": 8,
  "bvii": 10
};
function isRomanMinor(rn) {
  const cleaned = rn.replace(/^b/, "");
  const first = cleaned[0];
  return first !== void 0 && first === first.toLowerCase() && cleaned.length > 0;
}
function romanNumeralToQuality(rn, isMinorKey) {
  if (isRomanMinor(rn)) return "min";
  return "maj";
}
function buildChordForRoman(rn, tonic, isMinor) {
  const cleanRn = rn.replace(/^b/, "");
  const hasFlat = rn.startsWith("b");
  const upper = cleanRn.toUpperCase();
  let interval = ROMAN_TO_INTERVAL[hasFlat ? `b${upper}` : upper] ?? ROMAN_TO_INTERVAL[upper] ?? 0;
  if (hasFlat && ROMAN_TO_INTERVAL[`b${upper}`] === void 0) {
    interval = (ROMAN_TO_INTERVAL[upper] ?? 0) - 1;
  }
  const rootMidi = tonic + interval;
  const quality = romanNumeralToQuality(rn);
  return { rootMidi, quality };
}
function voiceChordWithLeading(rootMidi, quality, octave, density, prevVoicing, seed) {
  const def = CHORD_QUALITIES[quality];
  if (!def) return [rootMidi + 12 * octave, rootMidi + 12 * octave + 4, rootMidi + 12 * octave + 7];
  const intervals = def.intervals;
  const noteCount = density < 0.35 ? 3 : density < 0.6 ? 4 : Math.min(intervals.length, 5);
  const rawNotes = [];
  for (let i = 0; i < noteCount; i++) {
    const interval = intervals[i];
    if (interval === void 0) continue;
    rawNotes.push(rootMidi + interval + 12 * octave);
  }
  if (!prevVoicing || prevVoicing.length === 0) return rawNotes;
  const voiced = [];
  for (const targetPitch of rawNotes) {
    const pc = targetPitch % 12;
    let bestPitch = targetPitch;
    let bestDist = 127;
    for (const prevPitch of prevVoicing) {
      const candidates = [pc + Math.floor(prevPitch / 12) * 12, pc + (Math.floor(prevPitch / 12) - 1) * 12, pc + (Math.floor(prevPitch / 12) + 1) * 12];
      for (const candidate of candidates) {
        if (candidate < 36 || candidate > 96) continue;
        const dist = Math.abs(candidate - prevPitch);
        if (dist < bestDist) {
          bestDist = dist;
          bestPitch = candidate;
        }
      }
    }
    voiced.push(bestPitch);
  }
  return voiced.sort((a, b) => a - b);
}
function getHarmonicRhythm(sectionType, energy, barIndex, seed) {
  if (sectionType === "intro" || sectionType === "outro" || sectionType === "break") {
    return energy < 0.3 ? 2 : 1;
  }
  if (sectionType === "chorus" || sectionType === "drop") {
    if (energy > 0.8 && deterministicUnit(`${seed}:harmrhythm-${barIndex}`) < 0.3) {
      return 0.5;
    }
    return 1;
  }
  if (sectionType === "build") {
    const phase = barIndex / 8;
    return phase > 0.6 ? 0.5 : 1;
  }
  return 1;
}
function applyModalInterchange(quality, rn, isMinor, tension, seed) {
  if (tension < 0.5) return quality;
  if (deterministicUnit(`${seed}:modal`) > tension * 0.4) return quality;
  if (!isMinor && (rn === "IV" || rn === "iv")) {
    return deterministicPick(`${seed}:modal-q`, ["min", "m7"]);
  }
  if (!isMinor && rn === "I") {
    return deterministicPick(`${seed}:modal-I`, ["maj7", "add9"]);
  }
  if (isMinor && (rn === "VII" || rn === "III")) {
    return deterministicPick(`${seed}:modal-VII`, ["maj7", "add9"]);
  }
  return quality;
}
function selectProgression(genre, sectionType, seed) {
  const genreProgs = GENRE_PROGRESSIONS[genre];
  const sectionProgs = genreProgs?.[sectionType] ?? genreProgs?.verse ?? GENRE_PROGRESSIONS.lofi?.verse;
  if (!sectionProgs || sectionProgs.length === 0) {
    return { numerals: ["I", "V", "vi", "IV"], qualities: [null, null, null, null], weight: 1 };
  }
  const totalWeight = sectionProgs.reduce((sum, p) => sum + p.weight, 0);
  let roll = deterministicUnit(`${seed}:prog-select`) * totalWeight;
  for (const prog of sectionProgs) {
    roll -= prog.weight;
    if (roll <= 0) return prog;
  }
  return sectionProgs[0];
}
function buildProgressionForSection(sectionType, sectionLen, tonic, isMinor, energy, genre, seed) {
  const template = selectProgression(genre, sectionType, seed);
  const steps = [];
  let prevVoicing = null;
  const density = energy > 0.7 ? 0.8 : energy > 0.4 ? 0.6 : 0.4;
  for (let bar = 0; bar < sectionLen; bar++) {
    const harmonicRhythm = getHarmonicRhythm(sectionType, energy, bar, `${seed}:hr`);
    const progressionIndex = Math.floor(bar * harmonicRhythm) % template.numerals.length;
    const rn = template.numerals[progressionIndex % template.numerals.length] ?? "I";
    const specifiedQuality = template.qualities[progressionIndex % template.qualities.length];
    const { rootMidi, quality: baseQuality } = buildChordForRoman(rn, tonic);
    let quality = specifiedQuality ?? baseQuality;
    quality = applyModalInterchange(quality, rn, isMinor, energy * 0.6, `${seed}:modal-${bar}`);
    const def = CHORD_QUALITIES[quality];
    const chordTension = def?.tension ?? 0.3;
    const chordNotes = voiceChordWithLeading(rootMidi % 12, quality, 3, density, prevVoicing);
    prevVoicing = chordNotes;
    steps.push({
      bar,
      chord: rn,
      rootMidi: rootMidi % 12 + 48,
      quality,
      chordNotes,
      tension: chordTension
    });
  }
  return steps;
}
function parseKeyInfo(keyStr) {
  const NOTE_MAP = {
    "C": 60,
    "C#": 61,
    "Db": 61,
    "D": 62,
    "D#": 63,
    "Eb": 63,
    "E": 64,
    "F": 65,
    "F#": 66,
    "Gb": 66,
    "G": 67,
    "G#": 68,
    "Ab": 68,
    "A": 69,
    "A#": 70,
    "Bb": 70,
    "B": 71
  };
  const name = keyStr.trim();
  const isMinor = /minor|min$/i.test(name);
  const rootName = name.replace(/\s+(minor|min|major|maj).*/i, "").trim();
  const tonic = NOTE_MAP[rootName] ?? 60;
  return { tonic, isMinor };
}
class HarmonyBrain {
  /**
   * HarmonyBrain consumes SongDNA, SongStructurePlan, and HookSet.
   * Generates harmonic progressions, tension/release profiles, borrowed chords/modal interchange,
   * chord inversions, and voice leading.
   *
   * CRITICAL: HarmonyBrain NEVER generates melody notes.
   */
  generateHarmonyPlan(dna, structure, hooks) {
    const { tonic, isMinor } = parseKeyInfo(dna.key);
    const seed = `harmonybrain-${dna.seed}`;
    const sectionHarmonies = [];
    const voiceLeadingSummary = [];
    let modalInterchangeCount = 0;
    let totalTensionSum = 0;
    let totalBarCount = 0;
    let previousChordNotes = null;
    let globalBarCounter = 1;
    for (const sec of structure.sections) {
      const energyNorm = sec.energyTarget / 100;
      const progression = buildProgressionForSection(
        sec.type,
        sec.lengthBars,
        tonic,
        isMinor,
        energyNorm,
        dna.genre,
        `${seed}:${sec.id}`
      );
      const romanNumerals = progression.map((p) => p.chord);
      const borrowedChordsUsed = [];
      const tensionProfile = [];
      const releasePoints = [];
      const inversionsUsed = [];
      progression.forEach((step, idx) => {
        const barNumber = sec.startBar + idx;
        if (step.chord.startsWith("b") || step.chord === "iv" || step.chord.includes("#")) {
          borrowedChordsUsed.push(step.chord);
          modalInterchangeCount++;
        }
        const phase = sec.lengthBars > 1 ? idx / (sec.lengthBars - 1) : 0.5;
        let tension = step.tension;
        if (sec.role === "build_up") {
          tension = Math.min(1, tension * 0.7 + phase * 0.4);
        } else if (sec.isClimax) {
          tension = Math.min(1, 0.6 + 0.3 * Math.sin(phase * Math.PI));
        }
        tensionProfile.push(Number(tension.toFixed(2)));
        totalTensionSum += tension;
        totalBarCount++;
        if (step.chord === "I" || step.chord === "i" || idx === sec.lengthBars - 1 && tension < 0.4) {
          releasePoints.push(barNumber);
        }
        let inv = 0;
        if (idx % 2 === 1 && energyNorm > 0.4) inv = 1;
        if (sec.isClimax && idx % 4 === 3) inv = 2;
        inversionsUsed.push(inv);
        if (previousChordNotes && previousChordNotes.length > 0) {
          const distances = step.chordNotes.map((note, nIdx) => {
            const prevNote = previousChordNotes[nIdx % previousChordNotes.length];
            return Math.abs(note - prevNote);
          });
          const avgDist = distances.reduce((a, b) => a + b, 0) / (distances.length || 1);
          voiceLeadingSummary.push({
            fromBar: globalBarCounter - 1,
            toBar: globalBarCounter,
            voiceDistances: distances,
            averageDistance: Number(avgDist.toFixed(2))
          });
        }
        previousChordNotes = step.chordNotes;
        globalBarCounter++;
      });
      sectionHarmonies.push({
        sectionId: sec.id,
        sectionName: sec.name,
        chords: progression,
        romanNumerals,
        borrowedChordsUsed: [...new Set(borrowedChordsUsed)],
        tensionProfile,
        releasePoints,
        inversionsUsed
      });
    }
    const fullHarmonicPlans = sectionHarmonies.map((sh) => {
      const densityMap = { Sparse: "sparse", Medium: "medium", Dense: "dense" };
      const sec = structure.sections.find((s) => s.id === sh.sectionId);
      const densityKey = sec?.densityTarget ?? "Medium";
      return {
        sectionId: sh.sectionId,
        progression: {
          romanNumerals: sh.romanNumerals,
          chords: sh.chords,
          key: dna.key,
          tonic,
          isMinor
        },
        voicingDensity: densityMap[densityKey],
        tensionArc: sh.tensionProfile
      };
    });
    const avgTension = totalBarCount > 0 ? Number((totalTensionSum / totalBarCount).toFixed(2)) : 0.5;
    return {
      key: dna.key,
      tonic,
      isMinor,
      sections: sectionHarmonies,
      fullHarmonicPlans,
      voiceLeadingSummary,
      modalInterchangeCount,
      averageTension: avgTension
    };
  }
}
function normalizeGenre(genre) {
  return (genre ?? "").toLowerCase();
}
function isChillElectronicGenre(genre, mood) {
  const g = normalizeGenre(genre);
  const m = "".toLowerCase();
  if (m === "energetic") return false;
  return /lofi|ambient|chill/.test(g) || m === "chill";
}
class RhythmBrain {
  /**
   * RhythmBrain determines all groove characteristics for a song:
   * - drum patterns (kick, snare, hihat, openhat, ghost notes)
   * - syncopation (off-beat emphasis)
   * - swing (microtiming offsets)
   * - subdivision (8th, 16th, triplet)
   * - accents (16th-note velocity profiles)
   * - rhythmic motifs (reusable rhythmic patterns)
   *
   * Ensures rhythm evolves between sections (e.g. Verse vs Chorus) while preserving identity.
   */
  generateRhythmPlan(dna, structure, hooks) {
    const seed = `rhythmbrain-${dna.seed}`;
    const { globalSwing, globalSubdivision } = this.determineGlobalGroove(dna.genre);
    const coreMotif = hooks.mainHook.rhythm.length > 0 ? hooks.mainHook.rhythm : [1, 1, 0.5, 0.5, 1];
    const commonAccents = [1, 0.6, 0.85, 0.55, 0.95, 0.6, 0.8, 0.5, 0.9, 0.6, 0.8, 0.55, 0.9, 0.6, 0.8, 0.5];
    const rhythmIdentity = {
      coreMotif,
      commonAccents
    };
    const sectionGrooves = structure.sections.map((sec) => {
      return this.planSectionGroove(sec, dna.genre, globalSwing, globalSubdivision, rhythmIdentity, `${seed}:${sec.id}`);
    });
    return {
      genre: dna.genre,
      tempo: dna.tempo,
      globalSubdivision,
      globalSwing,
      sectionGrooves,
      rhythmIdentity
    };
  }
  determineGlobalGroove(genre) {
    const g = genre.toLowerCase();
    if (g.includes("lofi") || g.includes("lo-fi")) {
      return { globalSwing: 0.08, globalSubdivision: "16th" };
    }
    if (g.includes("jazz")) {
      return { globalSwing: 0.16, globalSubdivision: "triplet" };
    }
    if (g.includes("hiphop") || g.includes("hip hop") || g.includes("trap")) {
      return { globalSwing: 0.06, globalSubdivision: "16th" };
    }
    if (g.includes("rock")) {
      return { globalSwing: 0.02, globalSubdivision: "8th" };
    }
    if (g.includes("cinematic") || g.includes("ambient")) {
      return { globalSwing: 0, globalSubdivision: "8th" };
    }
    return { globalSwing: 0, globalSubdivision: "16th" };
  }
  planSectionGroove(sec, genre, baseSwing, baseSubdivision, identity, token) {
    const energyNorm = sec.energyTarget / 100;
    const type = sec.type;
    const chill = isChillElectronicGenre(genre);
    let drumPattern;
    let syncopation = 0.4;
    let evolution = "";
    let subdivision = baseSubdivision;
    if (type === "verse") {
      drumPattern = {
        kickHits: [0, 6, 10],
        snareHits: [4, 12],
        hihatPositions: [0, 4, 8, 12],
        openhatPositions: [14],
        ghostNotePositions: chill ? [7] : [3, 7]
      };
      syncopation = 0.35;
      evolution = "Verse groove: Laid-back sparse 8th-note hi-hats with syncopated kick foundation";
    } else if (type === "pre_chorus" || type === "build") {
      drumPattern = chill ? {
        kickHits: [0, 6, 10],
        snareHits: [4, 12],
        hihatPositions: [0, 4, 8, 12],
        openhatPositions: [14],
        ghostNotePositions: [7]
      } : {
        kickHits: [0, 4, 8, 12],
        snareHits: [4, 12],
        hihatPositions: [0, 2, 4, 6, 8, 10, 12, 14],
        openhatPositions: [6, 14],
        ghostNotePositions: [3, 7, 11, 15]
      };
      syncopation = chill ? 0.4 : 0.55;
      evolution = chill ? "Pre-Chorus groove: Keep the bed, lift velocity — do not flood 16th hats" : "Pre-Chorus / Build groove: Accelerated 16th-note hi-hats building tension toward chorus";
      if (!chill) subdivision = "16th";
    } else if (type === "chorus" || type === "drop") {
      drumPattern = chill ? {
        kickHits: [0, 6, 10],
        snareHits: [4, 12],
        hihatPositions: [0, 4, 8, 12],
        openhatPositions: [14],
        ghostNotePositions: [7]
      } : {
        kickHits: [0, 4, 8, 12, 14],
        snareHits: [4, 12],
        hihatPositions: [0, 1, 2, 3, 4, 5, 6, 7, 8, 9, 10, 11, 12, 13, 14, 15],
        openhatPositions: [2, 6, 10, 14],
        ghostNotePositions: [3, 7, 11, 15]
      };
      syncopation = chill ? 0.42 : 0.75;
      evolution = chill ? "Chorus groove: Same kick/snare grid, slightly fuller hats — supporting, not dominating" : "Chorus / Drop groove: Driving full-energy 16th-note groove with open hi-hat accents";
      if (!chill) subdivision = "16th";
    } else if (type === "bridge" || type === "break") {
      drumPattern = {
        kickHits: [0, 10],
        snareHits: [8],
        hihatPositions: [0, 8],
        openhatPositions: [12],
        ghostNotePositions: [5]
      };
      syncopation = 0.45;
      evolution = "Bridge / Breakdown groove: Half-time breakdown providing contrast before final climax";
    } else {
      drumPattern = {
        kickHits: [0, 8],
        snareHits: [4, 12],
        hihatPositions: [0, 4, 8, 12],
        openhatPositions: [14],
        ghostNotePositions: [7]
      };
      syncopation = 0.3;
      evolution = `${sec.name} groove: Atmospheric intro/outro pulse`;
    }
    const swing = Number((baseSwing + (sec.isClimax ? 0.02 : 0)).toFixed(2));
    const accents = identity.commonAccents.map((acc, i) => {
      const isStrong = i % 4 === 0;
      const mult = isStrong ? 1 : energyNorm * 0.4 + 0.6;
      return Number(Math.min(1, Math.max(0.1, acc * mult)).toFixed(2));
    });
    const rhythmicMotif = identity.coreMotif.map((dur) => {
      if (type === "chorus" && dur > 1) return dur * 0.5;
      return dur;
    });
    return {
      sectionId: sec.id,
      sectionName: sec.name,
      sectionType: sec.type,
      drumPattern,
      syncopation,
      swing,
      subdivision,
      accents,
      rhythmicMotif,
      evolution
    };
  }
}
const STANDARD_PALETTE = [
  "Kick",
  "Drums",
  "Bass",
  "Pad",
  "Lead Vocal",
  "Piano",
  "Strings",
  "Guitar",
  "FX",
  "Wide Pads"
];
class ArrangementBrain {
  /**
   * ArrangementBrain determines instrument entrances, exits, layering, octave doubling,
   * active vs muted instruments per section to MAXIMIZE CONTRAST and create emotional impact.
   *
   * Replaces constant full-instrumentation with dynamic section orchestration:
   * - Verse: Kick, Bass, Pad, Lead Vocal
   * - Pre-Chorus: + Piano
   * - Chorus: + Strings, Guitar, FX, Wide Pads (with Octave Doubling)
   * - Verse 2: Dropped contrast back to sparse instrumentation
   * - Bridge: Drums removed completely
   * - Final Chorus: EVERYTHING returns (Full layering & maximum contrast)
   */
  generateArrangementTimeline(dna, structure) {
    const rawPalette = dna.instrumentPalette ?? [];
    const allInstruments = rawPalette.length > 0 ? rawPalette.map((inst) => typeof inst === "string" ? inst : String(inst.name || inst.id || "Instrument")) : STANDARD_PALETTE;
    const sectionArrangements = [];
    let previousActive = [];
    structure.sections.forEach((sec, idx) => {
      const active = this.determineActiveInstrumentsForSection(sec, idx, structure.sections.length, allInstruments);
      const muted = allInstruments.filter((inst) => !active.includes(inst));
      const entrances = active.filter((inst) => !previousActive.includes(inst));
      const exits = previousActive.filter((inst) => !active.includes(inst));
      const layering = this.determineLayeringInstruments(sec, active);
      const octaveDoubling = this.determineOctaveDoubling(sec, active);
      const changeCount = entrances.length + exits.length;
      const contrastScore = previousActive.length > 0 ? Number((changeCount / (allInstruments.length || 1)).toFixed(2)) : 0.5;
      sectionArrangements.push({
        sectionId: sec.id,
        sectionName: sec.name,
        sectionType: sec.type,
        activeInstruments: active,
        mutedInstruments: muted,
        entrances,
        exits,
        layering,
        octaveDoubling,
        contrastScore
      });
      previousActive = active;
    });
    return {
      songId: dna.id,
      totalSections: structure.sections.length,
      sectionArrangements,
      allInstruments,
      maxContrast: true
    };
  }
  determineActiveInstrumentsForSection(sec, index, totalSections, palette) {
    const type = sec.type;
    if (type === "intro") {
      return palette.filter((p) => p.toLowerCase().includes("pad") || p.toLowerCase().includes("vocal") || p.toLowerCase().includes("piano"));
    }
    if (type === "verse") {
      return palette.filter(
        (p) => p.toLowerCase().includes("kick") || p.toLowerCase().includes("drum") || p.toLowerCase().includes("bass") || p.toLowerCase().includes("pad") || p.toLowerCase().includes("vocal")
      );
    }
    if (type === "pre_chorus" || type === "build") {
      return palette.filter(
        (p) => p.toLowerCase().includes("kick") || p.toLowerCase().includes("drum") || p.toLowerCase().includes("bass") || p.toLowerCase().includes("pad") || p.toLowerCase().includes("vocal") || p.toLowerCase().includes("piano")
      );
    }
    if (type === "chorus" || type === "drop") {
      return [...palette];
    }
    if (type === "bridge" || type === "break") {
      return palette.filter(
        (p) => !p.toLowerCase().includes("kick") && !p.toLowerCase().includes("drum") && !p.toLowerCase().includes("perc")
      );
    }
    if (type === "outro") {
      return palette.filter((p) => p.toLowerCase().includes("pad") || p.toLowerCase().includes("piano"));
    }
    return palette.slice(0, Math.max(2, Math.floor(palette.length * 0.6)));
  }
  determineLayeringInstruments(sec, active) {
    if (sec.type === "chorus" || sec.type === "drop" || sec.isClimax) {
      return active.filter(
        (inst) => inst.toLowerCase().includes("strings") || inst.toLowerCase().includes("guitar") || inst.toLowerCase().includes("wide") || inst.toLowerCase().includes("fx") || inst.toLowerCase().includes("piano")
      );
    }
    if (sec.type === "pre_chorus") {
      return active.filter((inst) => inst.toLowerCase().includes("piano"));
    }
    return [];
  }
  determineOctaveDoubling(sec, active) {
    if (sec.isClimax || sec.type === "chorus" && sec.energyTarget > 80) {
      return active.filter(
        (inst) => inst.toLowerCase().includes("vocal") || inst.toLowerCase().includes("lead") || inst.toLowerCase().includes("bass") || inst.toLowerCase().includes("strings")
      );
    }
    return [];
  }
}
class MotifEngine {
  /**
   * Transposes all pitches in a phrase by N semitones.
   */
  transpose(notes, semitones) {
    return notes.map((n) => ({
      ...n,
      pitch: Math.min(127, Math.max(0, n.pitch + semitones))
    }));
  }
  /**
   * Inverts pitch intervals around an axis pitch.
   */
  invert(notes, axisPitch) {
    if (notes.length === 0) return [];
    const axis = axisPitch ?? notes[0]?.pitch ?? 60;
    return notes.map((n) => ({
      ...n,
      pitch: Math.min(127, Math.max(0, axis - (n.pitch - axis)))
    }));
  }
  /**
   * Reverses note sequence and rhythmic order in time (Retrograde).
   */
  retrograde(notes) {
    if (notes.length === 0) return [];
    const reversedPitches = [...notes.map((n) => n.pitch)].reverse();
    return notes.map((n, i) => ({
      ...n,
      pitch: reversedPitches[i] ?? n.pitch
    }));
  }
  /**
   * Applies rhythmic variation (augment, diminish, syncopate).
   */
  rhythmicVariation(notes, factor = 1.5) {
    let currentBeat = notes[0]?.startBeat ?? 0;
    return notes.map((n) => {
      const newDur = Math.max(0.15, Number((n.duration * factor).toFixed(2)));
      const start = Number(currentBeat.toFixed(2));
      currentBeat += newDur;
      return {
        ...n,
        startBeat: start,
        duration: newDur
      };
    });
  }
  /**
   * Adds ornamentation / passing notes between pitch steps.
   */
  ornamentation(notes, seed = "ornament") {
    const ornamented = [];
    for (let i = 0; i < notes.length; i++) {
      const note = notes[i];
      ornamented.push(note);
      if (i < notes.length - 1 && deterministicUnit(`${seed}:orn-${i}`) < 0.3) {
        const nextNote = notes[i + 1];
        const midPitch = Math.round((note.pitch + nextNote.pitch) / 2);
        const midBeat = Number((note.startBeat + note.duration * 0.5).toFixed(2));
        ornamented.push({
          pitch: midPitch,
          startBeat: midBeat,
          duration: Number((note.duration * 0.4).toFixed(2)),
          velocity: Math.max(0.2, note.velocity * 0.7)
        });
      }
    }
    return processedSort(ornamented);
  }
  /**
   * Shifts pitches by full octaves (Octave Displacement).
   */
  octaveDisplacement(notes, octaves = 1) {
    return notes.map((n) => ({
      ...n,
      pitch: Math.min(127, Math.max(0, n.pitch + octaves * 12))
    }));
  }
  /**
   * Applies a specific transformation type to a Hook object.
   */
  transformHook(hook, transformation, options = {}) {
    let newMelody = [...hook.melody];
    let newIntervals = [...hook.intervalPattern];
    let newRhythm = [...hook.rhythm];
    switch (transformation) {
      case "transpose": {
        const semi = options.semitones ?? 2;
        newMelody = this.transpose(newMelody, semi);
        break;
      }
      case "invert": {
        newMelody = this.invert(newMelody, options.axisPitch);
        newIntervals = newIntervals.map((i) => -i);
        break;
      }
      case "retrograde": {
        newMelody = this.retrograde(newMelody);
        newIntervals = [...newIntervals].reverse();
        newRhythm = [...newRhythm].reverse();
        break;
      }
      case "rhythmic_variation": {
        const factor = options.rhythmFactor ?? 1.25;
        newMelody = this.rhythmicVariation(newMelody, factor);
        newRhythm = newRhythm.map((r) => Number((r * factor).toFixed(2)));
        break;
      }
      case "ornamentation": {
        const seedStr = String(options.seed ?? "orn");
        newMelody = this.ornamentation(newMelody, seedStr);
        break;
      }
      case "octave_displacement": {
        const oct = options.octaves ?? 1;
        newMelody = this.octaveDisplacement(newMelody, oct);
        break;
      }
    }
    return {
      id: `${hook.id}_${transformation}`,
      melody: newMelody,
      contour: hook.contour,
      rhythm: newRhythm,
      intervalPattern: newIntervals
    };
  }
  /**
   * Plans thematic motif assignments across all sections:
   * Target structure: A -> A -> B -> A' (instead of A -> C -> D -> F)
   */
  buildMotifStructurePlan(structure, hooks) {
    const assignments = [];
    const mainId = hooks.mainHook.id;
    const subId = hooks.supportingHook.id;
    const counterId = hooks.counterMelody.id;
    let verseCount = 0;
    let chorusCount = 0;
    structure.sections.forEach((sec) => {
      let baseHookId = mainId;
      let transformation = void 0;
      let label = "A";
      if (sec.type === "verse") {
        verseCount++;
        if (verseCount === 1) {
          baseHookId = mainId;
          label = "A";
        } else if (verseCount === 2) {
          baseHookId = mainId;
          transformation = "ornamentation";
          label = "A'";
        } else {
          baseHookId = subId;
          label = "B";
        }
      } else if (sec.type === "chorus" || sec.type === "drop") {
        chorusCount++;
        if (chorusCount === 1) {
          baseHookId = mainId;
          label = "A";
        } else if (sec.isClimax) {
          baseHookId = mainId;
          transformation = "octave_displacement";
          label = "A''";
        } else {
          baseHookId = mainId;
          transformation = "rhythmic_variation";
          label = "A'";
        }
      } else if (sec.type === "bridge" || sec.type === "break") {
        baseHookId = counterId;
        transformation = "invert";
        label = "B";
      } else {
        baseHookId = mainId;
        transformation = "transpose";
        label = "A'";
      }
      const assignment = {
        sectionId: sec.id,
        sectionName: sec.name,
        sectionType: sec.type,
        baseHookId,
        motifLabel: label
      };
      if (transformation !== void 0) {
        assignment.transformation = transformation;
      }
      assignments.push(assignment);
    });
    const sequenceLabel = assignments.map((a) => a.motifLabel).join(" - ");
    return {
      assignments,
      motifSequenceLabel: sequenceLabel
    };
  }
}
function processedSort(notes) {
  return notes.sort((a, b) => a.startBeat - b.startBeat);
}
class ProductionBrain {
  /**
   * ProductionBrain plans all production transitions based on SongStructure:
   * - risers
   * - reverse crashes
   * - drum fills
   * - filter sweeps & volume automation
   * - impacts
   * - silence before drops
   * - cymbal swells
   *
   * Planned directly from SongStructurePlan boundaries rather than randomly inserted.
   */
  generateProductionPlan(structure, dna) {
    const songId = structure.songId;
    const transitions = [];
    let hasSilenceBeforeDrop = false;
    let totalElementsCount = 0;
    for (const transPlan of structure.transitions) {
      const fromSec = structure.sections.find((s) => s.id === transPlan.fromSectionId);
      const toSec = structure.sections.find((s) => s.id === transPlan.toSectionId);
      if (!fromSec || !toSec) continue;
      const boundaryBar = toSec.startBar;
      const elements = [];
      if (toSec.type === "chorus" || toSec.type === "drop" || toSec.isClimax) {
        hasSilenceBeforeDrop = true;
        elements.push({
          id: `silence-${boundaryBar}`,
          type: "silence_before_drop",
          startBar: boundaryBar - 1,
          durationBars: 0.5,
          silenceBeats: toSec.isClimax ? 2 : 1
        });
        elements.push({
          id: `riser-${boundaryBar}`,
          type: "riser",
          startBar: Math.max(1, boundaryBar - 2),
          durationBars: 2,
          notes: this.createRiserNotes(boundaryBar - 2, 2)
        });
        elements.push({
          id: `rev-crash-${boundaryBar}`,
          type: "reverse_crash",
          startBar: boundaryBar - 1,
          durationBars: 1,
          notes: [
            { pitch: 49, startBeat: (boundaryBar - 1) * 4 + 3, duration: 1, velocity: 0.95 }
          ]
        });
        elements.push({
          id: `filter-sweep-${boundaryBar}`,
          type: "filter_sweep",
          startBar: Math.max(1, boundaryBar - 2),
          durationBars: 2,
          automation: {
            targetParam: "filterCutoff",
            startVal: 0.15,
            endVal: 1,
            curve: "exponential"
          }
        });
        elements.push({
          id: `impact-${boundaryBar}`,
          type: "impact",
          startBar: boundaryBar,
          durationBars: 2,
          notes: [
            { pitch: 36, startBeat: (boundaryBar - 1) * 4, duration: 2, velocity: 1 },
            { pitch: 49, startBeat: (boundaryBar - 1) * 4, duration: 3, velocity: 1 },
            { pitch: 57, startBeat: (boundaryBar - 1) * 4 + 0.02, duration: 2.5, velocity: 0.9 }
          ]
        });
      } else if (toSec.type === "pre_chorus" || toSec.type === "build") {
        elements.push({
          id: `swell-${boundaryBar}`,
          type: "cymbal_swell",
          startBar: boundaryBar - 1,
          durationBars: 1,
          notes: [
            { pitch: 51, startBeat: (boundaryBar - 1) * 4 + 2, duration: 2, velocity: 0.75 }
          ]
        });
        elements.push({
          id: `fill-${boundaryBar}`,
          type: "fill",
          startBar: boundaryBar - 1,
          durationBars: 1,
          notes: this.createTomFillNotes(boundaryBar - 1)
        });
        elements.push({
          id: `filter-sweep-${boundaryBar}`,
          type: "filter_sweep",
          startBar: boundaryBar - 1,
          durationBars: 1,
          automation: {
            targetParam: "filterCutoff",
            startVal: 0.3,
            endVal: 0.85,
            curve: "linear"
          }
        });
      } else if (toSec.type === "bridge" || toSec.type === "break") {
        elements.push({
          id: `rev-crash-${boundaryBar}`,
          type: "reverse_crash",
          startBar: boundaryBar - 1,
          durationBars: 1
        });
        elements.push({
          id: `impact-soft-${boundaryBar}`,
          type: "impact",
          startBar: boundaryBar,
          durationBars: 2,
          notes: [
            { pitch: 36, startBeat: (boundaryBar - 1) * 4, duration: 1.5, velocity: 0.6 }
          ]
        });
        elements.push({
          id: `filter-down-${boundaryBar}`,
          type: "automation",
          startBar: boundaryBar - 1,
          durationBars: 1,
          automation: {
            targetParam: "filterCutoff",
            startVal: 0.9,
            endVal: 0.3,
            curve: "logarithmic"
          }
        });
      } else {
        elements.push({
          id: `fill-std-${boundaryBar}`,
          type: "fill",
          startBar: boundaryBar - 1,
          durationBars: 1,
          notes: this.createTomFillNotes(boundaryBar - 1)
        });
      }
      totalElementsCount += elements.length;
      transitions.push({
        id: transPlan.id,
        fromSectionId: transPlan.fromSectionId,
        toSectionId: transPlan.toSectionId,
        boundaryBar,
        transitionType: transPlan.type,
        elements
      });
    }
    return {
      songId,
      transitions,
      totalElementsCount,
      hasSilenceBeforeDrop
    };
  }
  createRiserNotes(startBar, durationBars) {
    const notes = [];
    const totalHits = durationBars * 8;
    const startBeat = (startBar - 1) * 4;
    for (let i = 0; i < totalHits; i++) {
      const phase = i / totalHits;
      const beat = startBeat + i * 0.5;
      notes.push({
        pitch: 38,
        startBeat: Number(beat.toFixed(2)),
        duration: 0.15,
        velocity: Number((0.3 + phase * 0.65).toFixed(2))
      });
    }
    return notes;
  }
  createTomFillNotes(startBar) {
    const notes = [];
    const startBeat = (startBar - 1) * 4 + 2;
    const toms = [47, 45, 43, 41];
    for (let i = 0; i < toms.length; i++) {
      notes.push({
        pitch: toms[i],
        startBeat: startBeat + i * 0.5,
        duration: 0.3,
        velocity: 0.7 + i * 0.05
      });
    }
    return notes;
  }
}
const SECTION_PROTOTYPES = {
  intro: { energy: 0.2, density: 0.25, intensity: 0.15, tension: 0.1, minBars: 4, maxBars: 8, role: "build_up" },
  verse: { energy: 0.48, density: 0.5, intensity: 0.45, tension: 0.3, minBars: 8, maxBars: 16, role: "build_up" },
  pre_chorus: { energy: 0.68, density: 0.62, intensity: 0.72, tension: 0.72, minBars: 4, maxBars: 8, role: "transition" },
  chorus: { energy: 0.92, density: 0.88, intensity: 0.92, tension: 0.45, minBars: 8, maxBars: 16, role: "climax" },
  bridge: { energy: 0.5, density: 0.42, intensity: 0.55, tension: 0.6, minBars: 4, maxBars: 16, role: "cooldown" },
  build: { energy: 0.72, density: 0.58, intensity: 0.82, tension: 0.88, minBars: 4, maxBars: 8, role: "build_up" },
  break: { energy: 0.18, density: 0.18, intensity: 0.12, tension: 0.08, minBars: 2, maxBars: 8, role: "cooldown" },
  drop: { energy: 0.98, density: 0.92, intensity: 0.98, tension: 0.25, minBars: 8, maxBars: 16, role: "release" },
  interlude: { energy: 0.28, density: 0.22, intensity: 0.22, tension: 0.18, minBars: 4, maxBars: 8, role: "transition" },
  outro: { energy: 0.18, density: 0.2, intensity: 0.12, tension: 0.08, minBars: 4, maxBars: 8, role: "cooldown" }
};
const GENRE_STRUCTURES = {
  lofi: [
    [
      { type: "intro", barsMin: 4, barsMax: 8 },
      { type: "verse", barsMin: 8, barsMax: 16 },
      { type: "chorus", barsMin: 8, barsMax: 8 },
      { type: "verse", barsMin: 8, barsMax: 16 },
      { type: "chorus", barsMin: 8, barsMax: 8 },
      { type: "bridge", barsMin: 4, barsMax: 8 },
      { type: "chorus", barsMin: 8, barsMax: 12 },
      { type: "outro", barsMin: 4, barsMax: 8 }
    ],
    [
      { type: "intro", barsMin: 8, barsMax: 8 },
      { type: "verse", barsMin: 16, barsMax: 16 },
      { type: "chorus", barsMin: 8, barsMax: 8 },
      { type: "interlude", barsMin: 4, barsMax: 4 },
      { type: "verse", barsMin: 8, barsMax: 16 },
      { type: "chorus", barsMin: 8, barsMax: 8 },
      { type: "outro", barsMin: 8, barsMax: 8 }
    ]
  ],
  hiphop: [
    [
      { type: "intro", barsMin: 4, barsMax: 8 },
      { type: "verse", barsMin: 16, barsMax: 16 },
      { type: "chorus", barsMin: 8, barsMax: 8 },
      { type: "verse", barsMin: 16, barsMax: 16 },
      { type: "chorus", barsMin: 8, barsMax: 8 },
      { type: "bridge", barsMin: 8, barsMax: 8 },
      { type: "chorus", barsMin: 8, barsMax: 8 },
      { type: "outro", barsMin: 4, barsMax: 8 }
    ]
  ],
  edm: [
    [
      { type: "intro", barsMin: 8, barsMax: 16 },
      { type: "build", barsMin: 8, barsMax: 8 },
      { type: "drop", barsMin: 16, barsMax: 16 },
      { type: "break", barsMin: 8, barsMax: 8 },
      { type: "build", barsMin: 8, barsMax: 8 },
      { type: "drop", barsMin: 16, barsMax: 16 },
      { type: "outro", barsMin: 8, barsMax: 8 }
    ],
    [
      { type: "intro", barsMin: 8, barsMax: 8 },
      { type: "verse", barsMin: 8, barsMax: 8 },
      { type: "build", barsMin: 4, barsMax: 8 },
      { type: "drop", barsMin: 16, barsMax: 16 },
      { type: "break", barsMin: 4, barsMax: 8 },
      { type: "build", barsMin: 4, barsMax: 8 },
      { type: "drop", barsMin: 16, barsMax: 16 },
      { type: "outro", barsMin: 4, barsMax: 8 }
    ]
  ],
  cinematic: [
    [
      { type: "intro", barsMin: 8, barsMax: 16 },
      { type: "verse", barsMin: 8, barsMax: 12 },
      { type: "build", barsMin: 4, barsMax: 8 },
      { type: "chorus", barsMin: 8, barsMax: 16 },
      { type: "interlude", barsMin: 4, barsMax: 8 },
      { type: "verse", barsMin: 8, barsMax: 12 },
      { type: "build", barsMin: 4, barsMax: 8 },
      { type: "chorus", barsMin: 12, barsMax: 16 },
      { type: "outro", barsMin: 8, barsMax: 12 }
    ]
  ],
  bollywood: [
    [
      { type: "intro", barsMin: 4, barsMax: 8 },
      { type: "verse", barsMin: 8, barsMax: 12 },
      { type: "pre_chorus", barsMin: 4, barsMax: 4 },
      { type: "chorus", barsMin: 8, barsMax: 12 },
      { type: "interlude", barsMin: 4, barsMax: 4 },
      { type: "verse", barsMin: 8, barsMax: 12 },
      { type: "pre_chorus", barsMin: 4, barsMax: 4 },
      { type: "chorus", barsMin: 8, barsMax: 12 },
      { type: "bridge", barsMin: 4, barsMax: 8 },
      { type: "chorus", barsMin: 8, barsMax: 12 },
      { type: "outro", barsMin: 4, barsMax: 4 }
    ]
  ],
  jazz: [
    [
      { type: "intro", barsMin: 4, barsMax: 8 },
      { type: "verse", barsMin: 8, barsMax: 16 },
      { type: "chorus", barsMin: 8, barsMax: 16 },
      { type: "verse", barsMin: 8, barsMax: 16 },
      { type: "bridge", barsMin: 8, barsMax: 8 },
      { type: "chorus", barsMin: 8, barsMax: 16 },
      { type: "outro", barsMin: 4, barsMax: 8 }
    ]
  ],
  ambient: [
    [
      { type: "intro", barsMin: 8, barsMax: 16 },
      { type: "verse", barsMin: 16, barsMax: 16 },
      { type: "interlude", barsMin: 8, barsMax: 8 },
      { type: "chorus", barsMin: 16, barsMax: 16 },
      { type: "break", barsMin: 8, barsMax: 8 },
      { type: "verse", barsMin: 16, barsMax: 16 },
      { type: "outro", barsMin: 8, barsMax: 16 }
    ]
  ],
  rock: [
    [
      { type: "intro", barsMin: 4, barsMax: 8 },
      { type: "verse", barsMin: 8, barsMax: 8 },
      { type: "pre_chorus", barsMin: 4, barsMax: 4 },
      { type: "chorus", barsMin: 8, barsMax: 8 },
      { type: "verse", barsMin: 8, barsMax: 8 },
      { type: "pre_chorus", barsMin: 4, barsMax: 4 },
      { type: "chorus", barsMin: 8, barsMax: 8 },
      { type: "bridge", barsMin: 8, barsMax: 8 },
      { type: "chorus", barsMin: 8, barsMax: 12 },
      { type: "outro", barsMin: 4, barsMax: 8 }
    ]
  ]
};
function getGenreStructure(genre, seed) {
  const templates = GENRE_STRUCTURES[genre] ?? GENRE_STRUCTURES.lofi;
  return deterministicPick(`${seed}:structure`, templates);
}
function parseKey(key) {
  const NOTE_MAP = {
    "C": 60,
    "C#": 61,
    "Db": 61,
    "D": 62,
    "D#": 63,
    "Eb": 63,
    "E": 64,
    "F": 65,
    "F#": 66,
    "Gb": 66,
    "G": 67,
    "G#": 68,
    "Ab": 68,
    "A": 69,
    "A#": 70,
    "Bb": 70,
    "B": 71
  };
  const keyName = key.trim();
  const isMinor = /minor|min$/i.test(keyName);
  const rootName = keyName.replace(/\s+(minor|min|major|maj).*/i, "").trim();
  const tonic = NOTE_MAP[rootName] ?? 60;
  const MAJOR_SCALE = [0, 2, 4, 5, 7, 9, 11];
  const MINOR_SCALE = [0, 2, 3, 5, 7, 8, 10];
  const scaleIntervals = isMinor ? MINOR_SCALE : MAJOR_SCALE;
  const scale = scaleIntervals.map((i) => (tonic + i) % 12);
  return { tonic, isMinor, scale };
}
const GENRE_INSTRUMENT_PALETTES = {
  lofi: {
    core: [
      { type: "drums", name: "Drums", gm: 0, role: "rhythm", octave: 3, density: 1 },
      { type: "bass", name: "Bass", gm: 33, role: "bass", octave: 2, density: 1 },
      { type: "piano", name: "Electric Piano", gm: 4, role: "harmony", octave: 3, density: 0.55 },
      { type: "pad", name: "Warm Pad", gm: 89, role: "texture", octave: 3, density: 0.7 }
    ],
    optional: [
      { type: "melody", name: "Synth Lead", gm: 81, role: "melody", octave: 4, density: 0.45 },
      { type: "guitar", name: "Nylon Guitar", gm: 24, role: "harmony", octave: 3, density: 0.5 },
      { type: "strings", name: "Strings", gm: 49, role: "texture", octave: 3, density: 0.3 },
      { type: "vibes", name: "Vibraphone", gm: 11, role: "melody", octave: 4, density: 0.4 },
      { type: "fx", name: "Vinyl Crackle", gm: 100, role: "fx", octave: 4, density: 0.15 }
    ]
  },
  hiphop: {
    core: [
      { type: "drums", name: "808 Kit", gm: 0, role: "rhythm", octave: 3, density: 1.2 },
      { type: "bass", name: "808 Bass", gm: 39, role: "bass", octave: 1, density: 1 },
      { type: "piano", name: "Piano", gm: 0, role: "harmony", octave: 3, density: 0.8 },
      { type: "melody", name: "Flute Lead", gm: 73, role: "melody", octave: 4, density: 0.7 },
      { type: "pad", name: "Dark Pad", gm: 91, role: "texture", octave: 3, density: 0.35 }
    ],
    optional: [
      { type: "strings", name: "Strings", gm: 49, role: "texture", octave: 4, density: 0.4 },
      { type: "bell", name: "Bell", gm: 14, role: "melody", octave: 5, density: 0.3 },
      { type: "fx", name: "FX", gm: 100, role: "fx", octave: 4, density: 0.2 }
    ]
  },
  edm: {
    core: [
      { type: "drums", name: "EDM Kit", gm: 0, role: "rhythm", octave: 3, density: 1.3 },
      { type: "bass", name: "Synth Bass", gm: 39, role: "bass", octave: 1, density: 1 },
      { type: "lead", name: "Supersaw Lead", gm: 81, role: "melody", octave: 5, density: 0.8 },
      { type: "pad", name: "Supersaw Pad", gm: 91, role: "harmony", octave: 3, density: 0.7 },
      { type: "pluck", name: "Pluck Synth", gm: 80, role: "harmony", octave: 4, density: 0.6 }
    ],
    optional: [
      { type: "arp", name: "Arpeggio", gm: 81, role: "texture", octave: 4, density: 0.5 },
      { type: "fx", name: "Risers/Impacts", gm: 100, role: "fx", octave: 4, density: 0.25 },
      { type: "vocal", name: "Vocal Chops", gm: 54, role: "melody", octave: 4, density: 0.3 }
    ]
  },
  cinematic: {
    core: [
      { type: "drums", name: "Orchestral Percussion", gm: 0, role: "rhythm", octave: 3, density: 0.8 },
      { type: "bass", name: "Cello Bass", gm: 42, role: "bass", octave: 2, density: 1 },
      { type: "strings", name: "String Ensemble", gm: 49, role: "harmony", octave: 3, density: 0.9 },
      { type: "melody", name: "French Horn", gm: 60, role: "melody", octave: 3, density: 0.7 },
      { type: "pad", name: "Choir", gm: 52, role: "texture", octave: 3, density: 0.5 }
    ],
    optional: [
      { type: "piano", name: "Grand Piano", gm: 0, role: "harmony", octave: 4, density: 0.6 },
      { type: "brass", name: "Brass Section", gm: 61, role: "texture", octave: 3, density: 0.5 },
      { type: "woodwind", name: "Oboe", gm: 68, role: "melody", octave: 4, density: 0.4 },
      { type: "fx", name: "Risers", gm: 100, role: "fx", octave: 4, density: 0.2 }
    ]
  },
  bollywood: {
    core: [
      { type: "drums", name: "Tabla/Kit", gm: 0, role: "rhythm", octave: 3, density: 1 },
      { type: "bass", name: "Bass", gm: 34, role: "bass", octave: 2, density: 1 },
      { type: "harmonium", name: "Harmonium", gm: 24, role: "harmony", octave: 3, density: 0.9 },
      { type: "melody", name: "Bansuri", gm: 74, role: "melody", octave: 4, density: 0.8 },
      { type: "strings", name: "Strings", gm: 49, role: "texture", octave: 3, density: 0.6 }
    ],
    optional: [
      { type: "sitar", name: "Sitar", gm: 104, role: "melody", octave: 4, density: 0.5 },
      { type: "pad", name: "Tanpura Drone", gm: 89, role: "texture", octave: 2, density: 0.3 },
      { type: "perc", name: "Dholak", gm: 116, role: "rhythm", octave: 3, density: 0.6 }
    ]
  },
  jazz: {
    core: [
      { type: "drums", name: "Jazz Kit", gm: 0, role: "rhythm", octave: 3, density: 0.9 },
      { type: "bass", name: "Upright Bass", gm: 32, role: "bass", octave: 2, density: 1 },
      { type: "piano", name: "Jazz Piano", gm: 0, role: "harmony", octave: 3, density: 0.85 },
      { type: "melody", name: "Tenor Sax", gm: 66, role: "melody", octave: 4, density: 0.7 }
    ],
    optional: [
      { type: "trumpet", name: "Trumpet", gm: 56, role: "melody", octave: 4, density: 0.5 },
      { type: "guitar", name: "Jazz Guitar", gm: 26, role: "harmony", octave: 3, density: 0.5 },
      { type: "vibes", name: "Vibes", gm: 11, role: "texture", octave: 4, density: 0.4 }
    ]
  },
  ambient: {
    core: [
      { type: "pad", name: "Evolving Pad", gm: 89, role: "texture", octave: 3, density: 0.5 },
      { type: "bass", name: "Sub Bass", gm: 39, role: "bass", octave: 1, density: 0.6 },
      { type: "melody", name: "Bell Lead", gm: 14, role: "melody", octave: 5, density: 0.35 },
      { type: "texture2", name: "Atmosphere", gm: 99, role: "texture", octave: 3, density: 0.3 }
    ],
    optional: [
      { type: "piano", name: "Soft Piano", gm: 0, role: "harmony", octave: 4, density: 0.4 },
      { type: "strings", name: "Strings", gm: 49, role: "texture", octave: 3, density: 0.35 },
      { type: "fx", name: "Granular FX", gm: 100, role: "fx", octave: 4, density: 0.2 }
    ]
  },
  rock: {
    core: [
      { type: "drums", name: "Rock Kit", gm: 0, role: "rhythm", octave: 3, density: 1.2 },
      { type: "bass", name: "Electric Bass", gm: 33, role: "bass", octave: 2, density: 1 },
      { type: "guitar", name: "Distortion Guitar", gm: 29, role: "harmony", octave: 3, density: 0.9 },
      { type: "melody", name: "Lead Guitar", gm: 29, role: "melody", octave: 4, density: 0.7 }
    ],
    optional: [
      { type: "piano", name: "Piano", gm: 0, role: "harmony", octave: 3, density: 0.5 },
      { type: "strings", name: "Strings", gm: 49, role: "texture", octave: 3, density: 0.4 },
      { type: "organ", name: "Organ", gm: 16, role: "texture", octave: 3, density: 0.4 }
    ]
  }
};
function buildInstrumentRoles(genre, sections, seed) {
  const palette = GENRE_INSTRUMENT_PALETTES[genre] ?? GENRE_INSTRUMENT_PALETTES.lofi;
  const roles = [];
  for (let i = 0; i < palette.core.length; i++) {
    const inst = palette.core[i];
    roles.push({
      trackId: `track-${i}`,
      name: inst.name,
      type: inst.type,
      gmProgram: inst.gm,
      role: inst.role,
      octave: inst.octave,
      densityMultiplier: inst.density
    });
  }
  const numOptional = genre === "lofi" || genre === "ambient" ? 0 : deterministicInt(`${seed}:opt-count`, 1, Math.min(3, palette.optional.length));
  const optionalIndices = [];
  for (let i = 0; i < numOptional; i++) {
    const idx = deterministicInt(`${seed}:opt-${i}`, 0, palette.optional.length - 1);
    if (!optionalIndices.includes(idx)) {
      optionalIndices.push(idx);
    }
  }
  for (const idx of optionalIndices) {
    const inst = palette.optional[idx];
    if (!inst) continue;
    const trackIdx = roles.length;
    roles.push({
      trackId: `track-${trackIdx}`,
      name: inst.name,
      type: inst.type,
      gmProgram: inst.gm,
      role: inst.role,
      octave: inst.octave,
      densityMultiplier: inst.density
    });
  }
  return roles;
}
function buildMotifs(intent) {
  const motifs = [];
  const numMotifs = deterministicInt(`${intent.seed}:num-motifs`, 2, 4);
  const SINGABLE_INTERVALS = [-5, -4, -3, -2, -1, 0, 1, 2, 3, 4, 5, 7];
  const RHYTHMIC_CELLS = [
    [1, 1, 0.5, 0.5, 1],
    [0.5, 0.5, 1, 1, 1],
    [1, 0.5, 0.5, 2],
    [2, 1, 0.5, 0.5],
    [1, 1, 1, 1],
    [0.5, 1, 0.5, 1, 1],
    [1.5, 0.5, 1, 1],
    [0.5, 0.5, 0.5, 0.5, 1, 1]
  ];
  for (let i = 0; i < numMotifs; i++) {
    const cellIdx = deterministicInt(`${intent.seed}:cell-${i}`, 0, RHYTHMIC_CELLS.length - 1);
    const rhythm = [...RHYTHMIC_CELLS[cellIdx] ?? [1, 1, 1, 1]];
    const length = rhythm.length;
    const intervals = [];
    let cumulative = 0;
    const maxRange = i === 0 ? 7 : 10;
    for (let j = 0; j < length; j++) {
      const step = deterministicPick(`${intent.seed}:motif-step-${i}-${j}`, SINGABLE_INTERVALS);
      if (Math.abs(cumulative + step) <= maxRange) {
        intervals.push(step);
        cumulative += step;
      } else {
        const correction = cumulative > 0 ? -2 : 2;
        intervals.push(correction);
        cumulative += correction;
      }
    }
    const contours = ["ascending", "descending", "arch", "wave", "jagged"];
    const contour = deterministicPick(`${intent.seed}:contour-${i}`, contours);
    motifs.push({
      id: `motif-${i}`,
      intervals,
      rhythm,
      contour,
      phraseLength: 2,
      seed: deterministicInt(`${intent.seed}:motif-seed-${i}`, 0, 999999)
    });
  }
  return motifs;
}
function buildEnergyCurve(sections, totalBars, seed) {
  const curve = [];
  for (const section of sections) {
    for (let i = 0; i < section.length; i++) {
      const bar = section.startBar + i;
      const phase = section.length > 1 ? i / (section.length - 1) : 0.5;
      let energy = section.energy;
      let density = section.density;
      let tension = section.harmonicTension;
      switch (section.dominantRole) {
        case "build_up": {
          const ramp = Math.pow(phase, 0.8);
          energy = section.energy * 0.7 + section.energy * 0.3 * ramp;
          tension = section.harmonicTension * 0.6 + section.harmonicTension * 0.4 * ramp;
          density = section.density * 0.7 + section.density * 0.3 * ramp;
          break;
        }
        case "climax": {
          const swell = Math.sin(phase * Math.PI);
          energy = section.energy * 0.85 + section.energy * 0.15 * swell;
          density = section.density * 0.9 + section.density * 0.1 * swell;
          tension = section.harmonicTension * (1 - phase * 0.3);
          break;
        }
        case "release": {
          energy = section.energy * (1 - phase * 0.2);
          tension = section.harmonicTension * 0.3;
          density = section.density * (1 - phase * 0.15);
          break;
        }
        case "cooldown": {
          const decay = Math.pow(1 - phase, 0.6);
          energy = section.energy * decay;
          density = section.density * decay;
          tension = section.harmonicTension * decay;
          break;
        }
        case "transition": {
          const rise = Math.pow(phase, 1.5);
          energy = section.energy * 0.6 + section.energy * 0.4 * rise;
          tension = section.harmonicTension * 0.5 + section.harmonicTension * 0.5 * rise;
          density = section.density * 0.8 + section.density * 0.2 * rise;
          break;
        }
      }
      curve.push({
        bar,
        energy: Math.min(1, Math.max(0, energy)),
        density: Math.min(1, Math.max(0, density)),
        tension: Math.min(1, Math.max(0, tension))
      });
    }
  }
  return curve;
}
function buildSectionIntentsFromPlan(planSections, seed) {
  let startBar = 1;
  const sectionOccurrences = {};
  return planSections.map((entry, index) => {
    const proto = SECTION_PROTOTYPES[entry.type] ?? SECTION_PROTOTYPES.verse;
    const occurrence = sectionOccurrences[entry.type] ?? 0;
    sectionOccurrences[entry.type] = occurrence + 1;
    const bars = Math.max(1, Math.round(entry.bars));
    const variance = deterministicRange(`${seed}:section-var-${index}`, -0.06, 0.06);
    const progressionBoost = occurrence * 0.05;
    const section = {
      id: entry.id,
      type: entry.type,
      index,
      startBar,
      length: bars,
      energy: Math.min(1, Math.max(0, proto.energy + variance + progressionBoost)),
      density: Math.min(1, Math.max(0, proto.density + variance * 0.7 + progressionBoost * 0.5)),
      intensity: Math.min(1, Math.max(0, proto.intensity + variance * 0.5 + progressionBoost)),
      harmonicTension: Math.min(1, Math.max(0, proto.tension + variance * 0.3)),
      dominantRole: proto.role,
      transitionIn: index > 0 ? planSections[index - 1]?.id ?? null : null,
      transitionOut: index < planSections.length - 1 ? planSections[index + 1]?.id ?? null : null
    };
    startBar += bars;
    return section;
  });
}
function buildSectionIntents(structure, seed, durationBars) {
  let startBar = 1;
  const sectionOccurrences = {};
  const rawSections = structure.map((entry, index) => {
    const bars = deterministicInt(`${seed}:bars-${index}`, entry.barsMin, entry.barsMax);
    const roundedBars = Math.max(entry.barsMin, Math.round(bars / 4) * 4 || 4);
    return { ...entry, bars: roundedBars };
  });
  if (durationBars && durationBars > 0) {
    const totalRaw = rawSections.reduce((sum, s) => sum + s.bars, 0);
    const scale = durationBars / totalRaw;
    if (scale < 0.7 || scale > 1.4) {
      for (const s of rawSections) {
        s.bars = Math.max(4, Math.round(s.bars * scale / 4) * 4);
      }
    }
  }
  return rawSections.map((entry, index) => {
    const proto = SECTION_PROTOTYPES[entry.type];
    const occurrence = sectionOccurrences[entry.type] ?? 0;
    sectionOccurrences[entry.type] = occurrence + 1;
    const progressionBoost = occurrence * 0.05;
    const variance = deterministicRange(`${seed}:section-var-${index}`, -0.06, 0.06);
    const section = {
      id: `${entry.type}-${index}`,
      type: entry.type,
      index,
      startBar,
      length: entry.bars,
      energy: Math.min(1, Math.max(0, proto.energy + variance + progressionBoost)),
      density: Math.min(1, Math.max(0, proto.density + variance * 0.7 + progressionBoost * 0.5)),
      intensity: Math.min(1, Math.max(0, proto.intensity + variance * 0.5 + progressionBoost)),
      harmonicTension: Math.min(1, Math.max(0, proto.tension + variance * 0.3)),
      dominantRole: proto.role,
      transitionIn: index > 0 ? `${structure[index - 1]?.type ?? "unknown"}-${index - 1}` : null,
      transitionOut: index < structure.length - 1 ? `${structure[index + 1]?.type ?? "unknown"}-${index + 1}` : null
    };
    startBar += entry.bars;
    return section;
  });
}
function buildTransitions(sections, seed) {
  const transitions = [];
  for (let i = 0; i < sections.length - 1; i++) {
    const from = sections[i];
    const to = sections[i + 1];
    if (!from || !to) continue;
    const energyJump = to.energy - from.energy;
    to.harmonicTension - from.harmonicTension;
    let type = "cut";
    let lengthBars = 0;
    let intensity = 0.5;
    if (to.type === "drop") {
      type = "drop";
      lengthBars = 1;
      intensity = 1;
    } else if (to.type === "chorus") {
      type = "buildup";
      lengthBars = deterministicInt(`${seed}:trans-length-${i}`, 1, 2);
      intensity = 0.85;
    } else if (energyJump > 0.35) {
      type = "buildup";
      lengthBars = deterministicInt(`${seed}:trans-length-${i}`, 1, 2);
      intensity = 0.75 + energyJump * 0.25;
    } else if (energyJump < -0.35) {
      type = "breakdown";
      lengthBars = 1;
      intensity = 0.55;
    } else if (to.type === "pre_chorus") {
      type = "lift";
      lengthBars = 1;
      intensity = 0.7;
    } else if (from.type === "chorus" && (to.type === "verse" || to.type === "bridge")) {
      type = "crossfade";
      lengthBars = 1;
      intensity = 0.4;
    } else if (from.type === "break" || from.type === "interlude") {
      type = "lift";
      lengthBars = 1;
      intensity = 0.6;
    } else if (Math.abs(energyJump) > 0.15) {
      type = "fill";
      lengthBars = 1;
      intensity = 0.5;
    } else {
      type = "cut";
      lengthBars = 0;
      intensity = 0;
    }
    transitions.push({
      id: `trans-${from.id}-to-${to.id}`,
      fromSection: from.id,
      toSection: to.id,
      type,
      lengthBars,
      intensity
    });
  }
  return transitions;
}
function buildSongIntent(input) {
  const seed = input.seed?.toString() ?? `song-${Date.now()}`;
  const token = `${seed}:main`;
  const { tonic, isMinor, scale } = parseKey(input.key);
  const sections = input.planSections && input.planSections.length > 0 ? buildSectionIntentsFromPlan(input.planSections, token) : buildSectionIntents(getGenreStructure(input.genre, token), token, input.durationBars);
  const totalBars = sections.reduce((sum, s) => sum + s.length, 0);
  const energyCurve = buildEnergyCurve(sections);
  const motifs = buildMotifs({ seed: token, tempo: input.tempo, key: input.key, genre: input.genre });
  const instrumentRoles = input.instrumentRoles && input.instrumentRoles.length > 0 ? input.instrumentRoles : buildInstrumentRoles(input.genre, sections, token);
  const transitions = buildTransitions(sections, token);
  const arcs = ["dark_to_bright", "bright_to_dark", "steady", "wave", "climax"];
  const arcIdx = deterministicInt(`${token}:emotional-arc`, 0, arcs.length - 1);
  const selectedArc = arcs[arcIdx] ?? "steady";
  const intentResult = {
    id: `song-${seed}`,
    tempo: input.tempo,
    key: input.key,
    tonic,
    isMinor,
    scale,
    timeSignature: [4, 4],
    emotionalArc: selectedArc,
    sections,
    motifs,
    instrumentRoles,
    transitions,
    energyCurve,
    totalBars,
    seed: deterministicInt(`${token}:song-seed`, 0, 999999),
    genre: input.genre,
    mood: input.mood,
    ...input.explicitProgression && input.explicitProgression.length > 0 ? { explicitProgression: [...input.explicitProgression] } : {},
    ...input.harmonyFallbackReason ? { harmonyFallbackReason: input.harmonyFallbackReason } : {},
    ...input.expressive ? { expressive: input.expressive } : {}
  };
  if (intentResult.dna) {
    intentResult.structurePlan = createSongStructurePlan(intentResult.dna);
  }
  const hookBrain = new HookBrain();
  intentResult.hooks = hookBrain.generateHooks({
    key: input.key,
    genre: input.genre,
    tempo: input.tempo,
    seed: input.seed
  });
  if (intentResult.dna && intentResult.structurePlan && intentResult.hooks) {
    const harmonyBrain = new HarmonyBrain();
    intentResult.harmonyPlan = harmonyBrain.generateHarmonyPlan(
      intentResult.dna,
      intentResult.structurePlan,
      intentResult.hooks
    );
    const rhythmBrain = new RhythmBrain();
    intentResult.rhythmPlan = rhythmBrain.generateRhythmPlan(
      intentResult.dna,
      intentResult.structurePlan,
      intentResult.hooks
    );
    const arrangementBrain = new ArrangementBrain();
    intentResult.arrangementTimeline = arrangementBrain.generateArrangementTimeline(
      intentResult.dna,
      intentResult.structurePlan
    );
    const motifEngine = new MotifEngine();
    intentResult.motifPlan = motifEngine.buildMotifStructurePlan(
      intentResult.structurePlan,
      intentResult.hooks
    );
    const productionBrain = new ProductionBrain();
    intentResult.productionPlan = productionBrain.generateProductionPlan(
      intentResult.structurePlan,
      intentResult.dna
    );
  }
  return intentResult;
}
const SECTION_TYPES = [
  "intro",
  "verse",
  "chorus",
  "bridge",
  "outro",
  "build",
  "break",
  "pre_chorus",
  "drop",
  "interlude"
];
const PLAN_TYPE_TO_ROLE = {
  drums: "rhythm",
  bass: "bass",
  chords: "harmony",
  pads: "texture",
  melody: "melody",
  guitar: "harmony",
  lead: "melody"
};
const PLAN_TYPE_TO_ENGINE_TYPE = {
  drums: "drums",
  bass: "bass",
  chords: "piano",
  pads: "pad",
  melody: "melody",
  guitar: "guitar",
  lead: "melody"
};
const ROLE_OCTAVE = {
  rhythm: 3,
  bass: 2,
  harmony: 3,
  melody: 4,
  texture: 3,
  fx: 4
};
function trackTypeToPlanRole(trackType) {
  switch (trackType) {
    case "drums":
    case "kick":
    case "snare":
    case "hihat":
    case "percussion":
      return "rhythm";
    case "bass":
    case "sub_bass":
    case "synth_bass":
      return "bass";
    case "piano":
    case "electric_piano":
    case "guitar":
    case "acoustic_guitar":
    case "electric_guitar":
    case "strings":
    case "organ":
    case "violin":
    case "cello":
      return "harmony";
    case "lead":
    case "synth_lead":
    case "pluck":
    case "vocals":
      return "melody";
    case "fx":
    case "riser":
    case "impact":
    case "noise":
      return "fx";
    default:
      return "texture";
  }
}
function asSectionType(raw) {
  return SECTION_TYPES.includes(raw) ? raw : "verse";
}
function gmForInstrument(instrumentId, fallback) {
  if (!instrumentId) return fallback;
  return getInstrumentDefinition(instrumentId)?.programNumber ?? fallback;
}
function resolveHintInstrumentId(hint, trackType) {
  if (!hint || !hint.trim()) return void 0;
  if (isInstrumentId(hint)) return hint;
  return instrumentIdFromName(hint) ?? void 0;
}
function roleFromExisting(track, planTrack, role) {
  const mappedType = (planTrack ? PLAN_TYPE_TO_ENGINE_TYPE[planTrack.type] ?? track.type : track.type) || track.type;
  const hintId = planTrack ? resolveHintInstrumentId(planTrack.instrumentHint, track.type) : void 0;
  const instrumentId = track.instrumentId ?? hintId;
  const gmFallback = role === "rhythm" ? 0 : role === "bass" ? 33 : role === "melody" ? 81 : 0;
  const isSupportHarmony = mappedType === "guitar" || track.type === "guitar" || track.type === "acoustic_guitar";
  const isSub = track.type === "sub_bass";
  const activeIn = track.activeIn && track.activeIn.length > 0 ? [...track.activeIn] : planTrack?.activeIn && planTrack.activeIn.length > 0 ? [...planTrack.activeIn] : void 0;
  return {
    trackId: track.id,
    name: track.name ?? planTrack?.type ?? track.type,
    type: mappedType,
    gmProgram: typeof track.gmProgram === "number" ? track.gmProgram : gmForInstrument(instrumentId, gmFallback),
    role,
    octave: isSupportHarmony ? 4 : isSub ? 1 : ROLE_OCTAVE[role],
    densityMultiplier: typeof planTrack?.density === "number" ? planTrack.density : 1,
    ...activeIn ? { activeIn } : {}
  };
}
function defaultRoleForPlanTrack(planTrack, index) {
  const role = PLAN_TYPE_TO_ROLE[planTrack.type] ?? trackTypeToPlanRole(planTrack.type);
  const hintId = resolveHintInstrumentId(
    planTrack.instrumentHint,
    planTrack.type === "chords" ? "piano" : planTrack.type === "melody" ? "lead" : planTrack.type === "pads" ? "pads" : planTrack.type
  );
  const gmFallback = role === "rhythm" ? 0 : role === "bass" ? 33 : role === "melody" ? 81 : 0;
  const engineType = PLAN_TYPE_TO_ENGINE_TYPE[planTrack.type] ?? planTrack.type;
  const isSupportHarmony = engineType === "guitar";
  return {
    trackId: `plan-track-${index}`,
    name: planTrack.type,
    type: engineType,
    gmProgram: gmForInstrument(hintId, gmFallback),
    role,
    octave: isSupportHarmony ? 4 : ROLE_OCTAVE[role],
    densityMultiplier: typeof planTrack.density === "number" ? planTrack.density : 1,
    ...planTrack.activeIn && planTrack.activeIn.length > 0 ? { activeIn: [...planTrack.activeIn] } : {}
  };
}
const PLAN_TYPE_PREFERRED_TRACK_TYPES = {
  drums: ["drums", "kick", "snare", "hihat", "percussion"],
  bass: ["bass", "sub_bass", "synth_bass"],
  chords: ["piano", "electric_piano", "organ"],
  pads: ["pads", "ambient", "ambient_pad", "synth"],
  melody: ["lead", "synth_lead", "pluck", "vocals"],
  guitar: ["guitar", "acoustic_guitar", "electric_guitar"]
};
function findExistingTrackForPlan(planTrack, midiTracks, used) {
  const role = PLAN_TYPE_TO_ROLE[planTrack.type];
  const preferred = PLAN_TYPE_PREFERRED_TRACK_TYPES[planTrack.type];
  const unused = midiTracks.filter((t) => !used.has(t.id));
  const preferredTypes = preferred ?? [];
  return unused.find((t) => preferredTypes.includes(t.type)) ?? unused.find((t) => trackTypeToPlanRole(t.type) === role);
}
function compileInstrumentRoles(plan, existingTracks) {
  const midiTracks = (existingTracks ?? []).filter((t) => t.type !== "audio");
  if (midiTracks.length === 0) {
    const roles2 = [];
    for (let index = 0; index < plan.tracks.length; index += 1) {
      const track = plan.tracks[index];
      const role = PLAN_TYPE_TO_ROLE[track.type] ?? trackTypeToPlanRole(track.type);
      if (isTextureRole(role, track.type) && roles2.some((existing) => isTextureRole(existing.role, existing.type))) {
        continue;
      }
      roles2.push(defaultRoleForPlanTrack(track, index));
    }
    return roles2;
  }
  const used = /* @__PURE__ */ new Set();
  const roles = [];
  for (const planTrack of plan.tracks) {
    const role = PLAN_TYPE_TO_ROLE[planTrack.type] ?? trackTypeToPlanRole(planTrack.type);
    const match = findExistingTrackForPlan(planTrack, midiTracks, used);
    if (match) {
      if (isTextureRole(role, match.type) && roles.some((existing) => isTextureRole(existing.role, existing.type))) {
        used.add(match.id);
        continue;
      }
      used.add(match.id);
      roles.push(roleFromExisting(match, planTrack, role));
    }
  }
  for (const track of midiTracks) {
    if (used.has(track.id)) continue;
    const role = trackTypeToPlanRole(track.type);
    if (isTextureRole(role, track.type) && roles.some((existing) => isTextureRole(existing.role, existing.type))) {
      continue;
    }
    const leftoverPlan = plan.tracks.find((p) => PLAN_TYPE_TO_ROLE[p.type] === role);
    roles.push(roleFromExisting(track, leftoverPlan, role));
  }
  return roles;
}
function isTextureRole(role, trackType) {
  return role === "texture" || isTextureFamilyTrackType(trackType);
}
function compileMusicPlanToSongIntent(plan, seed, existingTracks) {
  const planSections = plan.structure.map((entry, index) => ({
    id: `ai-${entry.section}-${index}`,
    type: asSectionType(entry.section),
    bars: Math.max(1, Math.round(entry.bars))
  }));
  const parsed = parseChordProgression(plan.harmony.progression);
  if (!parsed.ok) {
    console.warn("[MusicPlan]", parsed.reason);
  }
  const numericSeed = seed;
  const intent = buildSongIntent({
    tempo: plan.tempo,
    key: plan.key,
    genre: plan.genre,
    mood: plan.mood,
    seed: Number.isFinite(numericSeed) ? numericSeed : void 0,
    durationBars: planSections.reduce((sum, s) => sum + s.bars, 0),
    planSections,
    instrumentRoles: compileInstrumentRoles(plan, existingTracks),
    explicitProgression: [...plan.harmony.progression],
    ...parsed.ok ? {} : { harmonyFallbackReason: parsed.reason },
    ...plan.expressive ? { expressive: plan.expressive } : {}
  });
  if (plan.compositionMode) intent.compositionMode = plan.compositionMode;
  if (plan.composerScore) intent.composerScore = plan.composerScore;
  if (plan.composerSource) intent.composerSource = plan.composerSource;
  if (plan.composerIssues && plan.composerIssues.length > 0) {
    intent.composerIssues = [...plan.composerIssues];
  }
  return intent;
}
const DRUM_MIDI = {
  bd: 36,
  sd: 38,
  hh: 42,
  oh: 46,
  cp: 39,
  rim: 37,
  lt: 45,
  mt: 47,
  ht: 50,
  perc: 54,
  crash: 49,
  ride: 51
};
Object.keys(DRUM_MIDI).sort((a, b) => b.length - a.length);
function composerTrackForRole(role) {
  switch (role) {
    case "melody":
      return "melody";
    case "harmony":
      return "chords";
    case "bass":
      return "bass";
    case "rhythm":
      return "drums";
    default:
      return null;
  }
}
const MAX_COMPOSER_SECTIONS = 4;
const MAX_COMPOSER_BARS = 32;
function buildComposerRequest(input) {
  const intent = compileMusicPlanToSongIntent(input.musicPlan, 1, input.existingTracks);
  const sections = [];
  let barsUsed = 0;
  for (const section of intent.sections) {
    if (sections.length >= MAX_COMPOSER_SECTIONS) break;
    if (barsUsed + section.length > MAX_COMPOSER_BARS && sections.length > 0) break;
    sections.push({
      id: section.id,
      name: section.type,
      order: section.index,
      startBar: section.startBar,
      bars: section.length
    });
    barsUsed += section.length;
  }
  const tracks = [];
  const seen = /* @__PURE__ */ new Set();
  for (const role of intent.instrumentRoles) {
    const track = composerTrackForRole(role.role);
    if (!track || seen.has(track)) continue;
    seen.add(track);
    tracks.push({ role: track, trackId: role.trackId });
  }
  const timeSignature = `${intent.timeSignature[0]}/${intent.timeSignature[1]}`;
  const request = {
    userPrompt: input.userPrompt,
    compositionMode: "llm_composed",
    tempo: intent.tempo,
    key: intent.key,
    timeSignature,
    sections,
    tracks
  };
  if (input.musicPlan.harmony.progression.length > 0) {
    request.harmony = { progression: [...input.musicPlan.harmony.progression] };
  }
  if (input.constraints && input.constraints.length > 0) request.constraints = input.constraints;
  if (input.preserve && input.preserve.length > 0) request.preserve = input.preserve;
  if (input.change && input.change.length > 0) request.change = input.change;
  return request;
}
function composerUserMessage(request, musicPlan) {
  return JSON.stringify(
    {
      task: "Return a ComposerScore JSON object for this request. No other text.",
      userPrompt: request.userPrompt,
      tempo: request.tempo,
      key: request.key,
      timeSignature: request.timeSignature,
      sections: request.sections,
      tracks: request.tracks,
      musicPlan,
      harmony: request.harmony ?? null,
      constraints: request.constraints ?? [],
      preserve: request.preserve ?? [],
      change: request.change ?? []
    },
    null,
    2
  );
}
const COMPOSER_SYSTEM_PROMPT = `You are Melodex's phrase composer.
Write joint musical phrases for drums, bass, chords, and melody that lock together.
Return ONE JSON object that matches ComposerScore. No prose, markdown, code fences, Strudel, JavaScript, MIDI files, or comments.

ComposerScore shape:
{
  "version": 1,
  "tempo": <number>,
  "key": "<same key as the request>",
  "sections": [
    {
      "id": "<EXACT section id from the request>",
      "name": "<intro|verse|chorus|bridge|outro|build|break|pre_chorus|drop|interlude>",
      "order": <integer matching the request>,
      "tracks": {
        "chords": { "notation": "<MPN>", "bars": 2, "repeat": "fill" },
        "bass": { "notation": "<MPN>", "bars": 2, "repeat": "fill" },
        "melody": { "notation": "<MPN>", "bars": 2, "repeat": "fill" },
        "drums": { "notation": "<MPN>", "bars": 2, "repeat": "fill" }
      }
    }
  ]
}

Rules:
- Emit only the sections listed in the request. Copy each section id, name, and order exactly.
- Include a phrase for every requested track role in every requested section.
- tempo and key must match the request.
- Phrase.bars is the CELL length (1–8), not the section length. Prefer 2-bar cells with "repeat":"fill".
- repeat is a copy count or "fill" (tile floor(sectionBars/cellBars) copies). Do not stretch the cell.
- Optional variation: { "mode": "none"|"subtle", "ending": "none"|"cadence"|"rest", "octaveShift": 0 }.

MPN (Melodex Phrase Notation) — the only allowed notation:
- Pitched notes: scientific pitch with required octave, lowercase or uppercase letter, optional # or b. Examples: c4 d4 eb4 f#4 g3.
- Duration in beats after a colon: c4:2  (2 beats). Range 0.125–32.
- Rest: ~ or ~:1
- Chord: [c3,e3,g3]:2
- Group: [c4 e4 g4]:1
- Repeat token: c4*4 (2–16). Not the same as phrase.repeat.
- Drums (only on the drums track): bd sd hh oh cp rim lt mt ht perc crash ride
  Example: bd:2 sd:2 hh:1 hh:1
- Tokens are whitespace-separated. No nested code, no note(), no Strudel mini-notation $, no URLs.

Musical constraints:
- Write all four roles together so kick, bass, and melody lock.
- Stay in the given key. Prefer chord tones of the given progression on strong beats.
- Melody: mostly stepwise, 2–4 bar phrases, one clear hook gesture. Range roughly g3–c6.
- Bass: root-focused, lock to kick. Range roughly e1–g3.
- Chords: block or broken voicings from the progression. Do not write a lead line on chords.
- Drums: a real groove (kick/snare/hat), not a single repeating hit. Use GM drum tokens only.
- Keep each notation string under 2000 characters. Keep cells compact.

Forbidden:
- Markdown, explanations, trailing text
- JavaScript, Strudel, ABC, lilypond, MIDI hex, or DAW code
- Section ids you invent
- Empty notation strings
`;
function composerProviderLabel(provider) {
  if (provider === "anthropic") return "Claude";
  if (provider === "openai") return "GPT";
  return "Gemini";
}
const SECTION_NAMES = [
  "intro",
  "verse",
  "chorus",
  "bridge",
  "outro",
  "build",
  "break",
  "pre_chorus",
  "drop",
  "interlude"
];
const variationSchema = z.object({
  mode: z.enum(["none", "subtle"]).optional(),
  ending: z.enum(["none", "cadence", "rest"]).optional(),
  octaveShift: z.number().int().min(-24).max(24).optional()
});
const COMPOSER_PHRASE_SCHEMA = z.object({
  notation: z.string().min(1).max(2e3),
  bars: z.number().int().min(1).max(8),
  repeat: z.union([z.literal("fill"), z.number().int().min(1).max(16)]).optional(),
  variation: variationSchema.optional()
});
const tracksSchema = z.object({
  chords: COMPOSER_PHRASE_SCHEMA.optional(),
  bass: COMPOSER_PHRASE_SCHEMA.optional(),
  melody: COMPOSER_PHRASE_SCHEMA.optional(),
  drums: COMPOSER_PHRASE_SCHEMA.optional()
});
const COMPOSER_SECTION_MATERIAL_SCHEMA = z.object({
  id: z.string().min(1).max(64),
  name: z.enum(SECTION_NAMES),
  order: z.number().int().min(0).max(64),
  tracks: tracksSchema
});
const COMPOSER_SCORE_SCHEMA = z.object({
  version: z.literal(1),
  tempo: z.number().min(40).max(260),
  key: z.string().min(1).max(32),
  sections: z.array(COMPOSER_SECTION_MATERIAL_SCHEMA).min(1).max(12)
});
z.enum(["algorithmic", "llm_composed", "hybrid"]);
function parseComposerScore(raw) {
  const parsed = COMPOSER_SCORE_SCHEMA.safeParse(raw);
  return parsed.success ? parsed.data : null;
}
const PROVIDER_FALLBACK_TRACK = "melody";
function parseComposerDirective(prompt) {
  const match = prompt.match(/^\s*\/composer(?:\s+|$)/i);
  if (!match) {
    return { enabled: false, prompt };
  }
  const stripped = prompt.slice(match[0].length).trim();
  return { enabled: true, prompt: stripped.length > 0 ? stripped : "generate a song" };
}
function composerMarkerLine(source, provider, reason) {
  if (source === "llm") {
    return `COMPOSER_SOURCE=llm | Composer: AIRouter → ${composerProviderLabel(provider)}`;
  }
  if (source === "fallback") {
    return `COMPOSER_SOURCE=fallback | Composer: algorithmic fallback${reason ? ` (${reason})` : ""}`;
  }
  if (source === "fixture") {
    return "COMPOSER_SOURCE=fixture | Composer: test fixture";
  }
  return "COMPOSER_SOURCE=algorithmic | Composer: engines";
}
function parseComposerPayload(text) {
  const trimmed = text.trim();
  try {
    return JSON.parse(trimmed);
  } catch {
    try {
      return extractJsonObject(trimmed);
    } catch {
      return null;
    }
  }
}
function providerIssue(sectionId, message) {
  return {
    sectionId,
    track: PROVIDER_FALLBACK_TRACK,
    code: "provider_failed",
    message,
    severity: "syntax"
  };
}
function asMusicPlan(value) {
  if (!value || typeof value !== "object") return null;
  const row = value;
  const harmony = row.harmony;
  if (typeof row.tempo !== "number" || typeof row.key !== "string" || typeof row.genre !== "string" || typeof row.mood !== "string" || !Array.isArray(row.structure) || !Array.isArray(row.tracks) || !harmony || typeof harmony !== "object" || !Array.isArray(harmony.progression)) {
    return null;
  }
  return row;
}
function stampPlan(plan, patch) {
  const next = {
    ...plan,
    compositionMode: patch.compositionMode,
    composerSource: patch.composerSource
  };
  if (patch.composerScore) next.composerScore = patch.composerScore;
  if (patch.composerIssues && patch.composerIssues.length > 0) next.composerIssues = patch.composerIssues;
  return next;
}
function appendMarker(existing, marker) {
  if (!existing || existing.trim().length === 0) return marker;
  if (existing.includes("COMPOSER_SOURCE=")) return existing;
  return `${existing} ${marker}`;
}
async function composeMusicalScore(request, options) {
  const composerCallId = crypto.randomUUID();
  const model = modelForProvider(options.provider, options.model);
  const chat = options.completeChat ?? completeChat;
  if (request.compositionMode !== "llm_composed") {
    console.log("[Composer] skipped", {
      composerCallId,
      compositionMode: request.compositionMode,
      reason: "compositionMode is not llm_composed"
    });
    console.log(`[Composer] ${composerMarkerLine("algorithmic", options.provider)}`);
    return {
      ok: false,
      source: "algorithmic",
      reason: "compositionMode is not llm_composed",
      provider: options.provider,
      model,
      latencyMs: 0,
      composerCallId,
      validation: "skipped"
    };
  }
  console.log("[Composer] started", {
    composerCallId,
    provider: options.provider,
    model,
    compositionMode: request.compositionMode,
    sections: request.sections.map((section) => section.id),
    tracks: request.tracks.map((track) => track.role)
  });
  const started = Date.now();
  try {
    const result = await chat({
      provider: options.provider,
      model,
      maxTokens: COMPOSER_MAX_TOKENS,
      jsonObject: true,
      temperature: 0.4,
      messages: [
        { role: "system", content: COMPOSER_SYSTEM_PROMPT },
        { role: "user", content: composerUserMessage(request, options.musicPlan ?? null) }
      ]
    });
    const latencyMs = Date.now() - started;
    console.log("[Composer] response received", {
      composerCallId,
      provider: options.provider,
      model: result.model || model,
      latencyMs,
      finishReason: result.finishReason,
      requestId: null
    });
    const payload = parseComposerPayload(result.text);
    const score = payload ? parseComposerScore(payload) : null;
    if (!score) {
      const reason = payload ? "ComposerScore Zod validation failed" : "composer response was not JSON";
      console.log("[Composer] validation failed", { composerCallId, reason, latencyMs });
      console.log(`[Composer] ${composerMarkerLine("fallback", options.provider, reason)}`);
      return {
        ok: false,
        source: "fallback",
        reason,
        provider: options.provider,
        model: result.model || model,
        latencyMs,
        composerCallId,
        validation: "failed"
      };
    }
    console.log("[Composer] validation ok", {
      composerCallId,
      latencyMs,
      sections: score.sections.map((section) => section.id)
    });
    console.log(`[Composer] ${composerMarkerLine("llm", options.provider)}`);
    return {
      ok: true,
      source: "llm",
      score,
      provider: options.provider,
      model: result.model || model,
      latencyMs,
      composerCallId,
      validation: "ok"
    };
  } catch (error) {
    const latencyMs = Date.now() - started;
    const reason = error instanceof Error ? error.message : "composer provider failed";
    console.log("[Composer] provider failure", { composerCallId, reason, latencyMs });
    console.log(`[Composer] ${composerMarkerLine("fallback", options.provider, reason)}`);
    return {
      ok: false,
      source: "fallback",
      reason,
      provider: options.provider,
      model,
      latencyMs,
      composerCallId,
      validation: "failed"
    };
  }
}
async function attachLlmComposerToCreateSong(response, options) {
  const action = response.actions.find((entry) => entry.type === "create_song");
  if (!action) {
    return response;
  }
  const plan = asMusicPlan(action.parameters.musicPlan);
  if (!plan) {
    console.log("[Composer] skipped", { reason: "create_song has no musicPlan" });
    return response;
  }
  const request = buildComposerRequest({
    userPrompt: options.userPrompt,
    musicPlan: plan,
    existingTracks: options.existingTracks,
    constraints: options.constraints,
    preserve: options.preserve,
    change: options.change
  });
  const composed = await composeMusicalScore(request, {
    provider: options.provider,
    model: options.model,
    completeChat: options.completeChat,
    musicPlan: plan
  });
  const marker = composerMarkerLine(composed.source === "llm" ? "llm" : "fallback", options.provider, composed.reason);
  const nextPlan = composed.ok && composed.score ? stampPlan(plan, {
    compositionMode: "llm_composed",
    composerSource: "llm",
    composerScore: composed.score
  }) : stampPlan(plan, {
    compositionMode: "llm_composed",
    composerSource: "fallback",
    composerIssues: [providerIssue(request.sections[0]?.id ?? "unknown", composed.reason ?? "composer failed")]
  });
  action.parameters.musicPlan = nextPlan;
  const thinking = typeof action.parameters.thinkingSummary === "string" ? action.parameters.thinkingSummary : response.thinkingSummary;
  action.parameters.thinkingSummary = appendMarker(thinking, marker);
  response.thinkingSummary = appendMarker(response.thinkingSummary, marker);
  response.warnings = [...response.warnings ?? [], marker];
  return response;
}
function isBassTrackType(type) {
  return type === "bass" || type === "sub_bass" || type === "synth_bass";
}
function resolvedTrackRole(track) {
  if (track.role) {
    return track.role;
  }
  if (track.type === "lead" || track.type === "synth_lead" || /\b(melody|lead)\b/i.test(track.name)) {
    return "melody";
  }
  if (isBassTrackType(track.type)) {
    return "bass";
  }
  if (track.type === "piano" || track.type === "electric_piano" || track.type === "pads" || track.type === "strings" || track.type === "organ") {
    return "harmony";
  }
  if (track.type === "drums" || track.type === "percussion" || track.type === "kick" || track.type === "snare" || track.type === "hihat") {
    return "drums";
  }
  const inferred = inferTrackRole(track.name).trackType;
  if (inferred === "lead") return "melody";
  if (inferred === "bass") return "bass";
  if (inferred === "piano" || inferred === "pads" || inferred === "strings") return "harmony";
  if (inferred === "drums" || inferred === "percussion") return "drums";
  return inferred === "other" ? track.type : inferred;
}
function readStringArray(value) {
  if (!Array.isArray(value)) {
    return void 0;
  }
  const symbols = value.filter((item) => typeof item === "string" && item.trim().length > 0).map((item) => item.trim());
  return symbols.length > 0 ? symbols : void 0;
}
function explicitProgression(project) {
  const fromPlan = readStringArray(
    project.metadata?.musicPlan?.harmony?.progression
  );
  if (fromPlan) {
    return fromPlan;
  }
  const fromIntent = readStringArray(
    project.metadata?.coreMusicIntent?.explicitProgression
  );
  if (fromIntent) {
    return fromIntent;
  }
  for (const track of project.tracks) {
    const fromTrack = readStringArray(track.midiData?.chordProgression);
    if (fromTrack) {
      return fromTrack;
    }
  }
  return void 0;
}
function mean(values) {
  if (values.length === 0) {
    return 0;
  }
  return values.reduce((sum, value) => sum + value, 0) / values.length;
}
function clipStatLine(trackName, clip) {
  const start = getClipStartBar(clip);
  const length = Math.max(1, getClipLength(clip));
  const pitches = clip.notes.map((note) => note.pitch);
  const velocities = clip.notes.map((note) => note.velocity);
  const durations = clip.notes.map((note) => note.durationTicks);
  const meanVel = Math.round(mean(velocities));
  const maxVel = velocities.length > 0 ? Math.max(...velocities) : 0;
  const meanDur = Math.round(mean(durations));
  const lo = pitches.length > 0 ? Math.min(...pitches) : 0;
  const hi = pitches.length > 0 ? Math.max(...pitches) : 0;
  return `  [${clip.id}] ${trackName} bars ${start}–${start + length} notes=${clip.notes.length} pitch=${lo}–${hi} vel≈${meanVel} maxVel=${maxVel} dur≈${meanDur}`;
}
function clipOverlapsSection(clip, startBar, endBar) {
  const start = getClipStartBar(clip);
  const end = start + Math.max(1, getClipLength(clip));
  return end > startBar && start < endBar;
}
function buildEditContext(project, options) {
  const snapshot = buildInterpreterProjectContext(project);
  const harmonyProgression = explicitProgression(project);
  const selectedClipIds = options?.selectedClipIds ?? [];
  const clipSummaries = [];
  if (selectedClipIds.length > 0) {
    for (const track of project.tracks) {
      for (const clip of getTrackClips(track)) {
        if (!selectedClipIds.includes(clip.id) || clipSummaries.length >= 8) {
          continue;
        }
        clipSummaries.push(clipStatLine(track.name, clip));
      }
    }
  }
  const sectionClipStats = [];
  for (const section of snapshot.arrangement) {
    const lines = [];
    for (const track of project.tracks) {
      for (const clip of getTrackClips(track)) {
        if (!clipOverlapsSection(clip, section.startBar, section.endBar) || lines.length >= 12) {
          continue;
        }
        lines.push(clipStatLine(track.name, clip));
      }
    }
    if (lines.length === 0) {
      sectionClipStats.push(`  ${section.type} [${section.id}] bars ${section.startBar}–${section.endBar - 1}: (empty)`);
      continue;
    }
    sectionClipStats.push(
      `  ${section.type} [${section.id}] bars ${section.startBar}–${section.endBar - 1}:`,
      ...lines
    );
  }
  return {
    name: snapshot.name,
    bpm: snapshot.bpm,
    key: snapshot.key,
    timeSignature: snapshot.timeSignature,
    durationBars: snapshot.durationBars,
    arrangement: snapshot.arrangement,
    tracks: snapshot.tracks.map((track) => ({
      id: track.id,
      name: track.name,
      type: track.type,
      role: (() => {
        const row = project.tracks.find((candidate) => candidate.id === track.id);
        return track.role || (row ? resolvedTrackRole(row) : track.type);
      })(),
      noteCount: track.noteCount
    })),
    selectedTrackIds: options?.selectedTrackIds ?? [],
    selectedClipIds: options?.selectedClipIds ?? [],
    ...options?.focusedSectionId ? { focusedSectionId: options.focusedSectionId } : {},
    ...options?.playbackLoop ? { playbackLoop: options.playbackLoop } : {},
    ...typeof options?.playheadBar === "number" ? { playheadBar: options.playheadBar } : {},
    constraints: options?.constraints ?? [],
    ...harmonyProgression ? { harmonyProgression } : {},
    ...clipSummaries.length > 0 ? { clipSummaries } : {},
    occupancyBySection: snapshot.occupancyBySection,
    ...sectionClipStats.length > 0 ? { sectionClipStats } : {}
  };
}
function formatEditContextForPlanner(context) {
  const sections = context.arrangement.map((section) => `  ${section.type} [${section.id}] bars ${section.startBar}–${section.endBar - 1}`).join("\n");
  const tracks = context.tracks.map((track) => `  [${track.id}] ${track.name} type=${track.type} role=${track.role} notes=${track.noteCount}`).join("\n");
  const constraints = context.constraints.length === 0 ? "  (none)" : context.constraints.map((constraint) => `  ${constraint.type}${constraint.barRange ? ` bars ${constraint.barRange.startBar}–${constraint.barRange.endBar - 1}` : ""}`).join("\n");
  const harmony = context.harmonyProgression && context.harmonyProgression.length > 0 ? `HARMONY: ${context.harmonyProgression.join(" – ")}` : void 0;
  const occupancyLines = [];
  if (context.occupancyBySection) {
    for (const section of context.arrangement) {
      const occupants = context.occupancyBySection[section.id] ?? [];
      occupancyLines.push(`  ${section.type} [${section.id}] bars ${section.startBar}–${section.endBar - 1}:`);
      if (occupants.length === 0) {
        occupancyLines.push("    (no clips)");
        continue;
      }
      for (const occupant of occupants) {
        occupancyLines.push(
          `    [${occupant.trackId}] ${occupant.name} type=${occupant.type} notes=${occupant.noteCount}`
        );
      }
    }
  }
  return [
    `PROJECT: ${context.name}`,
    `BPM ${context.bpm} | Key ${context.key} | ${context.timeSignature} | ${context.durationBars} bars`,
    ...harmony ? [harmony] : [],
    "SECTIONS:",
    sections || "  (none)",
    "TRACKS:",
    tracks || "  (none)",
    ...occupancyLines.length > 0 ? ["OCCUPANCY BY SECTION:", ...occupancyLines] : [],
    ...context.sectionClipStats && context.sectionClipStats.length > 0 ? ["SECTION CLIP STATS (notes, velocity, duration — inspect these before choosing ops):", ...context.sectionClipStats] : [],
    `SELECTED TRACKS: ${context.selectedTrackIds.join(", ") || "(none)"}`,
    `SELECTED CLIPS: ${context.selectedClipIds.join(", ") || "(none)"}`,
    `FOCUSED SECTION: ${context.focusedSectionId || "(none)"}`,
    `PLAYBACK LOOP: ${context.playbackLoop ? `bars ${context.playbackLoop.startBar}–${context.playbackLoop.endBar - 1}` : "(none)"}`,
    `PLAYHEAD BAR: ${typeof context.playheadBar === "number" ? context.playheadBar : "(none)"}`,
    ...context.clipSummaries && context.clipSummaries.length > 0 ? ["SELECTED CLIP STATS:", ...context.clipSummaries] : [],
    "HARD CONSTRAINTS (current request only; must not be removed):",
    constraints
  ].join("\n");
}
const FALLBACK_PROPOSAL = {
  explanation: "Apply the attached musical clip to the named track.",
  intent: "replace clip",
  scope: {},
  constraints: [],
  changes: []
};
function proposalFromPlannerText(text) {
  try {
    const raw = extractJsonObject(text);
    const parsed = safeParseMusicalEditProposal(raw);
    if (parsed.success && parsed.data) {
      return { proposal: parsed.data, rawPlannerJson: raw };
    }
    return { proposal: { ...FALLBACK_PROPOSAL }, rawPlannerJson: raw };
  } catch {
    return { proposal: { ...FALLBACK_PROPOSAL }, rawPlannerJson: text };
  }
}
const PLANNER_SYSTEM_PROMPT = `You are the musical planning brain for Melodex Studio.
You reason about an existing structured music project and return JSON only.

You do NOT generate MIDI note lists.
You do NOT mutate the project.
You propose a MusicalEditProposal the Melodex engine will compile and verify.

Return JSON with this shape:
{
  "explanation": "short musician-facing summary",
  "intent": "one-line musical intent",
  "scope": {},
  "constraints": [],
  "changes": [],
  "needsClarification": false
}

change kinds: changeHarmony, changeDensity, generatePattern, changeVelocity, transpose, setInstrumentation, removeTrack, setTempo, setKey, addCounterMelody, modifyNotes, addNotes, removeNotes, replaceNotes, addTrack, humanizeTiming, changeDuration, resizeClip
harmony: darker | brighter | tenser | simpler
density: busier | sparser
patternType: arpeggiated | block | ostinato | rhythmic
subdivision: quarter | 8th | 16th
constraint types: KEEP_MELODY, KEEP_BASS, KEEP_HARMONY, KEEP_RHYTHM, KEEP_TEMPO, KEEP_KEY, KEEP_STRUCTURE, KEEP_TRACK, ONLY_CHANGE_SECTION, ONLY_CHANGE_BARS, ONLY_CHANGE_TRACK

Note ops are distinct: modifyNotes transforms existing notes; addNotes inserts without deleting; removeNotes deletes in scope; replaceNotes deletes in scope AND inserts the provided notes. Do not use replaceNotes as insert-only.

OPEN-ENDED REQUESTS (for example "do something with this project", "fix this project", "fix this project it's messy", "make it good", "make it better", "improve this"):
If TRACKS have notes and OCCUPANCY BY SECTION / SECTION CLIP STATS show occupied clips, you MUST propose a concrete bounded musical edit. Do not set needsClarification. Do not ask the user what to change.
How to choose the patch:
- If TRACKS or OCCUPANCY show duplicate same-name or same-role overlapping tracks (for example two Baritone Sax, two Ambient Synth Lead), emit removeTrack for the weaker duplicate (copy its trackId). That is not a complete fix by itself.
- Leftover occupied clips in the named section MUST also get a note rewrite: generatePattern with targetMode "reuse" on the busiest remaining accompaniment/arp (copy trackId). Do not use changeDensity sparser as the MIDI fix (it only deletes every other note).
- Otherwise pick ONE occupied section: the playhead section if it has clips, otherwise the occupied section with the most notes.
- Target 2–4 existing occupied tracks. Copy trackId from TRACKS. Prefer ≤4 changes.
- The patch must include at least one clearly audible change: removeTrack for a duplicate layer plus generatePattern reuse on leftover clips, generatePattern or addTrack for a missing foundational role (drums/bass), modifyNotes/transpose with |semitones| ≥ 5, changeVelocity with |velocityDelta| ≥ 16, or changeDuration with durationScale ≤ 0.7 or ≥ 1.35.
- Do not use humanizeTiming as the primary or only fix. If you also humanize, timingHumanizeTicks must be ≥ 48. Do not emit timingHumanizeTicks of 10 or other micro-offsets as a "fix."
- Prefer fixing mess: overlapping duplicate tracks (removeTrack), then rewrite leftover MIDI in that section (generatePattern reuse). Empty-role gaps (no drums → generatePattern/addTrack drums). Not micro-timing on one arp.
- Set scope.sectionTypes (or barRange from that section). Keep the rest of the arrangement unchanged unless removing duplicate tracks.
Set needsClarification true with changes: [] only when (1) the project has no playable MIDI, or (2) the request cannot be represented by the available change kinds (contradiction or unsupported feature). That is clarification, not an invalid edit.

Prefer modifying existing musical material before generating new material.
Use SECTION OCCUPANCY and SECTION CLIP STATS in the project context. For a named section (intro, chorus, verse), only target tracks that occupy that section. If the user named a section that has no clips or notes, set needsClarification true, explain that nothing is there to change, and return changes: [].
Adjectives such as punchier, warmer, or softer are not a single operation. Inspect density, velocities, note lengths, and roles in THAT section, then emit different kinds/fields per occupied track when the music differs (for example durationScale on stabs, velocityDelta on percussion, density on arps). Do not apply the same op to every occupied track unless the material actually warrants it.
Only emit generatePattern, addTrack, addNotes, or addCounterMelody when the request actually requires new material (add percussion, add an arpeggio, add a counter melody), when an open-ended request shows a missing foundational role as above, or when an open-ended fix must rewrite leftover occupied clips in the named section (generatePattern targetMode "reuse").

Follow-up requests in HISTORY (for example "too aggressive, make it more subtle") refine the previous musical intent. Prefer smaller deltas on the same tracks/scope. Do not invent a new arrangement.

Emit explicit operations only. Always copy trackId from TRACKS and include the numeric field for the kind (velocityDelta, durationScale, density, timingHumanizeTicks, semitones). Do not omit magnitudes.

KIND SELECTION (CURRENT USER REQUEST only):
- "make this clip/part long till N", "long from A to B", "extend to bar N" → resizeClip with trackId from TRACKS and barRange (endBar exclusive). This changes clip startBar/lengthBars and repeats the existing figure. Do not use changeDuration or generatePattern for arrangement length.
- ATTACHED library MIDI + "use this instead of …" / "replace dusty drums with this" → replaceNotes on the EXISTING matching track (copy trackId from TRACKS). Do not emit a notes array. Never removeTrack. Never generatePattern create. The engine tiles the attached clip across that track's existing clips.
- "change dusty/lofi drums to normal/acoustic/rock drums" → setInstrumentation on the existing drums trackId. Do not scope to the playhead bar if that section has no drum clips. Do not removeTrack.
- changeDuration / durationScale = note sustain only (legato/staccato), not clip or arrangement length.
- generatePattern reuse rewrites notes inside the existing clip window. It does not stretch clips.
- "piano arpeggio", "arpeggiated piano", "piano accompaniment", "guitar arpeggio", "8th-note synth pattern", "chord ostinato", or similar accompaniment/pattern language → generatePattern. patternType "arpeggiated" (or block / ostinato / rhythmic as appropriate). barRange from the current request. endBar is exclusive.
- generatePattern.targetMode is only valid on generatePattern (never on other kinds).
- Adding a new bass/role layer in a named section → generatePattern, targetMode "create", trackType "bass" (or the requested role's TrackType), patternType "rhythmic" for bass, scope.sectionTypes (or barRange) for that section. The engine writes MIDI from existing project harmony. Do not emit a GM display name. Do not emit addCounterMelody.
- Rewriting an existing bass (or other) part in a named section → generatePattern targetMode "reuse", copy trackId from TRACKS, include trackType, barRange/section from the request.
- Follow existing chords/harmony: do not emit notes arrays. harmonySource is the project; the engine derives pitches.
- "Keep everything else unchanged" → KEEP_MELODY / KEEP_HARMONY / KEEP_RHYTHM / ONLY_CHANGE_SECTION (or ONLY_CHANGE_BARS) as appropriate. Do not rewrite unrelated tracks.
- Adding a new part ("add a piano arpeggio", "add a guitar arpeggio") → targetMode "create", trackType for the requested instrument, no trackId, no invented trackName. piano ≠ electric_piano ≠ Rhodes.
- Targeting an existing track ("add an arpeggio to the existing Piano", "make the Piano more active") → targetMode "reuse" plus the trackId copied from TRACKS. Also include trackType. Identify tracks by id and type, not by display/instrument name (Acoustic Grand Piano is still type=piano). Never fuzzy-match names. Never treat piano as electric_piano, Rhodes, or pads. If several TRACKS share the same type and the request does not uniquely identify one, return changes: [].
- addCounterMelody is only valid when the current request explicitly asks for a counter melody, countermelody, or secondary melody.
- Never infer addCounterMelody merely because the request asks to add musical material.
- Never copy mutations or constraints from illustrations or from HISTORY.
- The CURRENT USER REQUEST is the only source of requested changes. HISTORY is context only and is already applied.
- Do not target lead/melody tracks with generatePattern unless the current request asks to rewrite the melody.
- If the requested edit cannot be represented by the available change kinds, return changes: [] with needsClarification true and an explanation that asks what to change. Do not invent another mutation.
- Only emit notes arrays for addNotes and replaceNotes when you authored those notes. For attached library MIDI, omit notes; the engine copies the attachment.

HARD CONSTRAINTS in the project context come from the current request only. Do not copy KEEP_* or ONLY_CHANGE_BARS from illustrations or HISTORY.
Do not put ONLY_CHANGE_BARS on the whole proposal when the user also asks to edit a section (for example darker chorus) and only wants a counter melody limited to those bars. Put that limit on the addCounterMelody change as "barRange".
Prefer sectionTypes for chorus/verse edits. Never use create_song. Never invent a full new arrangement.

ILLUSTRATION — copy only if the CURRENT USER REQUEST matches:
Current: "Add a piano arpeggio"
→ create a new Piano track (even if a Piano track already exists).
{ "kind": "generatePattern", "targetMode": "create", "trackType": "piano", "patternType": "arpeggiated", "barRange": { "startBar": 13, "endBar": 17 } }
Do not emit trackId. Do not emit addCounterMelody.

ILLUSTRATION — copy only if the CURRENT USER REQUEST matches:
Current: "Add a bassline to the chorus"
→ create a bass track in that section. Copy chorus barRange from SECTION OCCUPANCY. Engine follows existing harmony.
{ "kind": "generatePattern", "targetMode": "create", "trackType": "bass", "patternType": "rhythmic", "barRange": { "startBar": 13, "endBar": 17 } }
Do not emit a GM instrument name. Do not emit addCounterMelody.

ILLUSTRATION — copy only if the CURRENT USER REQUEST matches:
Current: "Replace the chorus bass"
→ reuse the existing bass track. Copy trackId from TRACKS.
{ "kind": "generatePattern", "targetMode": "reuse", "trackId": "<id from TRACKS>", "trackType": "bass", "patternType": "rhythmic", "barRange": { "startBar": 13, "endBar": 17 } }
Do not emit targetMode "create".

ILLUSTRATION — copy only if the CURRENT USER REQUEST matches:
Current: "Add an arpeggio to the existing Piano"
→ reuse the existing track whose type is piano, even if its display name is Acoustic Grand Piano. Copy that track's id from TRACKS.
{ "kind": "generatePattern", "targetMode": "reuse", "trackId": "<id from TRACKS>", "trackType": "piano", "patternType": "arpeggiated", "barRange": { "startBar": 13, "endBar": 17 } }
Do not emit targetMode "create". Do not invent a new trackName.

ILLUSTRATION — copy only if the CURRENT USER REQUEST matches:
Current: "Make the Piano more active"
→ reuse the existing Piano track.
{ "kind": "changeDensity", "density": "busier", "trackId": "<existing Piano track id>", "barRange": { "startBar": 13, "endBar": 17 } }
generatePattern with targetMode "reuse" is also acceptable if filling/replacing a figure. Never emit addCounterMelody.

ILLUSTRATION — copy only if the CURRENT USER REQUEST matches:
Current: "Add a counter melody only in bars 13–16."
{ "kind": "addCounterMelody", "barRange": { "startBar": 13, "endBar": 17 } }
Do not emit generatePattern.

ILLUSTRATION — copy only if the CURRENT USER REQUEST matches:
Current: "Make the brass motif stab long from 1 to 14"
→ resize the existing clip. Copy trackId from TRACKS. endBar is exclusive.
{ "kind": "resizeClip", "trackId": "<id from TRACKS>", "barRange": { "startBar": 1, "endBar": 15 } }
Do not emit changeDuration. Do not emit generatePattern.`;
function createAirouterPlanner(id, label) {
  return {
    id,
    label,
    get defaultModel() {
      return modelForProvider(id);
    },
    capabilities: { structuredOutput: true },
    isConfigured() {
      return isAirouterConfigured();
    },
    async plan(request, model) {
      if (!isAirouterConfigured()) {
        throw new Error(`${label} is not configured.`);
      }
      const chosen = model && model.trim().length > 0 ? model.trim() : modelForProvider(id);
      const userText = `${formatEditContextForPlanner(request.context)}

${request.prompt}`;
      const result = await completeChat({
        provider: id,
        model: chosen,
        maxTokens: PLANNER_MAX_TOKENS,
        jsonObject: true,
        temperature: 0.2,
        messages: [
          { role: "system", content: PLANNER_SYSTEM_PROMPT },
          { role: "user", content: userText }
        ]
      });
      const text = result.text.trim();
      if (!text) {
        throw new Error(`${label} planner returned an empty response.`);
      }
      return proposalFromPlannerText(text);
    }
  };
}
function createAnthropicPlanner() {
  return createAirouterPlanner("anthropic", "Claude");
}
function createGeminiPlanner() {
  return createAirouterPlanner("gemini", "Gemini");
}
function createOpenAIPlanner() {
  return createAirouterPlanner("openai", "GPT");
}
function sectionBarRange(project, sectionType, sectionId) {
  const section = project.arrangement.find((entry) => sectionType && entry.type === sectionType);
  if (!section) {
    return void 0;
  }
  return { startBar: section.startBar, endBar: section.startBar + section.length };
}
function currentUserRequestText(prompt) {
  const marker = "Current user request:\n";
  const index = prompt.lastIndexOf(marker);
  return (index >= 0 ? prompt.slice(index + marker.length) : prompt).trim();
}
function stripMatchedTrackNames(text, project) {
  let next = ` ${text} `;
  const names = project.tracks.map((track) => track.name.trim().toLowerCase()).filter((name) => name.length >= 3).sort((left, right) => right.length - left.length);
  for (const name of names) {
    if (next.includes(name)) {
      next = next.split(name).join(" ");
    }
  }
  return next.replace(/\s+/g, " ").trim();
}
function inferSectionTypeFromPrompt(prompt, project) {
  let t = currentUserRequestText(prompt).toLowerCase();
  if (project) {
    t = stripMatchedTrackNames(t, project);
  }
  if (/\bintro\b/.test(t)) return "intro";
  if (/\bverse\b/.test(t)) return "verse";
  if (/\bchorus\b|\bhook\b|\bdrop\b/.test(t)) return "chorus";
  if (/\bbridge\b/.test(t)) return "bridge";
  if (/\boutro\b/.test(t)) return "outro";
  if (/\bbuild\b/.test(t)) return "build";
  if (/\bbreak\b/.test(t)) return "break";
  return void 0;
}
function parseClipExtentFromPrompt(prompt) {
  const text = currentUserRequestText(prompt).toLowerCase();
  const barsMatches = [...text.matchAll(/\bbars?\s+(\d+)\s*\W+\s*(\d+)\b/gi)];
  const bars = barsMatches[barsMatches.length - 1];
  if (bars) {
    const startBar = Number(bars[1]);
    const lastInclusive = Number(bars[2]);
    if (startBar >= 1 && lastInclusive >= startBar) {
      return { startBar, endBar: lastInclusive + 1 };
    }
  }
  const fromToMatches = [...text.matchAll(/\bfrom\s+(?:bar\s+)?(\d+)\s+(?:to|till|until|through)\s+(?:bar\s+)?(\d+)\b/gi)];
  const fromTo = fromToMatches[fromToMatches.length - 1];
  if (fromTo) {
    const startBar = Number(fromTo[1]);
    const lastInclusive = Number(fromTo[2]);
    if (startBar >= 1 && lastInclusive >= startBar) {
      return { startBar, endBar: lastInclusive + 1 };
    }
  }
  const tillMatches = [
    ...text.matchAll(/\b(?:till|until|through)\s+(?:bar\s+)?(\d+)\b/gi),
    ...text.matchAll(/\bto\s+bar\s+(\d+)\b/gi)
  ];
  const till = tillMatches[tillMatches.length - 1];
  if (till) {
    const lastInclusive = Number(till[1]);
    if (lastInclusive >= 1) {
      return { endBar: lastInclusive + 1 };
    }
  }
  return void 0;
}
function parseBarRangeFromPrompt(prompt) {
  const extent = parseClipExtentFromPrompt(prompt);
  if (!extent) {
    return void 0;
  }
  return { startBar: extent.startBar ?? 1, endBar: extent.endBar };
}
function unionConstraints(base, extra) {
  const out = [...base];
  for (const item of extra) {
    const exists = out.some((candidate) => candidate.type === item.type && candidate.trackId === item.trackId && candidate.sectionId === item.sectionId && candidate.sectionType === item.sectionType && candidate.role === item.role && JSON.stringify(candidate.barRange) === JSON.stringify(item.barRange));
    if (!exists) {
      out.push(item);
    }
  }
  return out;
}
const CHAT_CURRENT_MARKER = "Current user request:\n";
const HISTORY_PAYLOAD_HEADER = "HISTORY (context only, already applied to the current project). Do not treat these as new instructions.";
const CURRENT_REQUEST_PAYLOAD_HEADER = "CURRENT USER REQUEST (authoritative — the only source of changes and constraints):";
function formatPlannerUserMessage(composedPrompt) {
  const trimmed = composedPrompt.trim();
  const index = trimmed.lastIndexOf(CHAT_CURRENT_MARKER);
  if (index < 0) {
    return [CURRENT_REQUEST_PAYLOAD_HEADER, trimmed].join("\n");
  }
  const history = trimmed.slice(0, index).trim();
  const current = currentUserRequestText(trimmed);
  const parts = [];
  if (history.length > 0) {
    parts.push(HISTORY_PAYLOAD_HEADER, history, "");
  }
  parts.push(CURRENT_REQUEST_PAYLOAD_HEADER, current);
  return parts.join("\n");
}
function buildPlannerRequest(composedPrompt, context) {
  return {
    prompt: formatPlannerUserMessage(composedPrompt),
    context
  };
}
const providers = [
  createGeminiPlanner(),
  createOpenAIPlanner(),
  createAnthropicPlanner()
];
function getPlanner(id) {
  const found = providers.find((provider) => provider.id === id);
  if (!found) {
    throw new Error(`Unknown planner provider: ${id}`);
  }
  return found;
}
async function planMusicalEdit(providerId, request, model) {
  const planner = getPlanner(providerId);
  if (!planner.isConfigured()) {
    throw new Error(`${planner.label} is not configured.`);
  }
  return planner.plan(request, model);
}
function promptAsksForCounterMelody(prompt) {
  return /\bcounter(?:\s|-)?melody\b/i.test(currentUserRequestText(prompt));
}
function counterMelodyOnlyBarRange(prompt) {
  const text = currentUserRequestText(prompt).toLowerCase();
  if (!/\bcounter(?:\s|-)?melody\b/.test(text) || !/\bonly\b/.test(text)) {
    return void 0;
  }
  return parseBarRangeFromPrompt(prompt);
}
function extractConstraintsFromPrompt(prompt, _project) {
  const text = currentUserRequestText(prompt).toLowerCase();
  const constraints = [];
  const keepMelodyAndBass = /\bkeep(?:ing)?\b[\s\S]{0,40}\bmelody\b[\s\S]{0,20}\bbass\b|\bkeep(?:ing)?\b[\s\S]{0,40}\bbass\b[\s\S]{0,20}\bmelody\b/.test(text);
  if (keepMelodyAndBass || /\bkeep(?:ing)?(?:\s+(?:the|my))?\s+melody\b|\bdon'?t\s+touch\s+(?:the\s+)?melody\b/.test(text)) {
    constraints.push({ type: "KEEP_MELODY" });
  }
  if (keepMelodyAndBass || /\bkeep(?:ing)?(?:\s+(?:the|my))?\s+bass\b|\bdon'?t\s+touch\s+(?:the\s+)?bass\b/.test(text)) {
    constraints.push({ type: "KEEP_BASS" });
  }
  if (/\bkeep(?:ing)?(?:\s+the)?\s+(?:tempo|bpm)\b/.test(text)) {
    constraints.push({ type: "KEEP_TEMPO" });
  }
  if (/\bkeep(?:ing)?(?:\s+the)?\s+key\b/.test(text)) {
    constraints.push({ type: "KEEP_KEY" });
  }
  const barRange = parseBarRangeFromPrompt(prompt);
  const counterOnly = Boolean(counterMelodyOnlyBarRange(prompt));
  const wholeEditOnlyBars = /\bonly\s+(?:change|edit|modify|touch)\b[\s\S]{0,16}bars?/.test(text) || /\bonly\s+bars?\s+\d+/.test(text) && !counterOnly;
  if (barRange && wholeEditOnlyBars && !counterOnly) {
    constraints.push({ type: "ONLY_CHANGE_BARS", barRange });
  }
  const sectionType = inferSectionTypeFromPrompt(prompt, _project);
  if (sectionType && /\bonly\b/.test(text) && !barRange && !counterOnly) {
    constraints.push({ type: "ONLY_CHANGE_SECTION", sectionType });
  }
  if (/\bkeep\s+everything\s+else\s+unchanged\b/.test(text) && sectionType) {
    if (!constraints.some((constraint) => constraint.type === "ONLY_CHANGE_SECTION" || constraint.type === "ONLY_CHANGE_BARS")) {
      constraints.push({ type: "ONLY_CHANGE_SECTION", sectionType });
    }
    for (const type of ["KEEP_MELODY", "KEEP_HARMONY", "KEEP_RHYTHM"]) {
      if (!constraints.some((constraint) => constraint.type === type)) {
        constraints.push({ type });
      }
    }
  }
  if (constraints.some((constraint) => constraint.type === "KEEP_MELODY" || constraint.type === "KEEP_BASS")) {
    if (!constraints.some((constraint) => constraint.type === "KEEP_TEMPO")) {
      constraints.push({ type: "KEEP_TEMPO" });
    }
    if (!constraints.some((constraint) => constraint.type === "KEEP_KEY")) {
      constraints.push({ type: "KEEP_KEY" });
    }
    if (!constraints.some((constraint) => constraint.type === "KEEP_STRUCTURE")) {
      constraints.push({ type: "KEEP_STRUCTURE" });
    }
  }
  return constraints;
}
function mergePlannerConstraints(hard, planner, dropAllOnlyBars) {
  const hardKeepTypes = new Set(
    hard.filter((constraint) => constraint.type.startsWith("KEEP_")).map((constraint) => constraint.type)
  );
  const hardHasOnlyBars = hard.some((constraint) => constraint.type === "ONLY_CHANGE_BARS");
  const extras = [];
  for (const item of planner) {
    if (item.type === "ONLY_CHANGE_BARS") {
      if (dropAllOnlyBars || hardHasOnlyBars) {
        continue;
      }
      extras.push(item);
      continue;
    }
    if (item.type.startsWith("KEEP_")) {
      if (!hardKeepTypes.has(item.type)) {
        continue;
      }
      continue;
    }
    extras.push(item);
  }
  return unionConstraints(hard, extras);
}
function mergeProposalConstraints(prompt, project, proposal) {
  const hard = extractConstraintsFromPrompt(prompt, project);
  const counterBars = counterMelodyOnlyBarRange(prompt);
  const wantsCounter = promptAsksForCounterMelody(prompt);
  const constraints = mergePlannerConstraints(hard, proposal.constraints ?? [], Boolean(counterBars));
  const parsedBars = parseBarRangeFromPrompt(prompt);
  const sectionType = inferSectionTypeFromPrompt(prompt, project);
  const sectionRange = sectionType ? sectionBarRange(project, sectionType) : void 0;
  const changes = proposal.changes.filter((change) => change.kind !== "addCounterMelody" || wantsCounter).map((change) => {
    if (change.kind === "addCounterMelody" && counterBars && !change.barRange) {
      return { ...change, barRange: counterBars };
    }
    if (change.kind === "generatePattern" && !change.barRange) {
      if (parsedBars) {
        return { ...change, barRange: parsedBars };
      }
      if (sectionRange) {
        const namedSection = change.sectionType ?? sectionType;
        return namedSection ? { ...change, barRange: sectionRange, sectionType: namedSection } : { ...change, barRange: sectionRange };
      }
    }
    return change;
  });
  return {
    ...proposal,
    constraints,
    changes
  };
}
const COPILOT_DEFAULT_MODEL = "anthropic/claude-sonnet-4";
function assistantMessageFromRound(assistantText, toolUses) {
  const tool_calls = toolUses.map((tool) => ({
    id: tool.id,
    type: "function",
    function: {
      name: tool.name,
      arguments: JSON.stringify(tool.input ?? {})
    }
  }));
  return {
    role: "assistant",
    content: assistantText || null,
    ...tool_calls.length > 0 ? { tool_calls } : {}
  };
}
async function runCopilotRound(options) {
  if (!isAirouterConfigured()) {
    throw new Error("AIRouter is not configured. Set AIROUTER_API_KEY in .env.");
  }
  const provider = options.provider ?? "anthropic";
  const model = options.model?.trim() || modelForProvider(provider);
  const selectedRaw = options.project.metadata?.copilotSelectedClipIds;
  const selectedClipIds = Array.isArray(selectedRaw) ? new Set(selectedRaw.filter((id) => typeof id === "string")) : null;
  const snapshot = selectedClipIds ? buildProjectSnapshot(options.project, { selectedClipIds }) : buildProjectSnapshot(options.project);
  const system = `${COPILOT_TOOL_SYSTEM_PROMPT}

${snapshot}`;
  const result = await completeChatStream({
    provider,
    model,
    maxTokens: COPILOT_MAX_TOKENS,
    tools: toOpenAiTools(
      DAW_TOOLS.map((tool) => ({
        name: tool.name,
        ...tool.description ? { description: tool.description } : {},
        input_schema: tool.input_schema
      }))
    ),
    messages: [
      { role: "system", content: system },
      ...toAirouterMessages(options.messages)
    ],
    onTextDelta: (text) => {
      options.onStream({ type: "text_delta", text });
    }
  });
  const stopReason = result.finishReason === "tool_calls" ? "tool_use" : result.finishReason ?? "stop";
  options.onStream({ type: "message_stop", stopReason });
  const assistantText = result.text;
  const toolUses = result.toolCalls;
  return {
    stopReason,
    assistantText,
    toolUses,
    model: result.model || model,
    content: assistantMessageFromRound(assistantText, toolUses)
  };
}
function beatsPerBarFromProject(project) {
  const raw = project?.timeSignature?.trim();
  const m = raw?.match(/^(\d+)\s*\/\s*(\d+)$/);
  const n = Number(m?.[1] ?? 4);
  return Number.isFinite(n) && n > 0 ? n : 4;
}
const PACKAGED_CLOUD_AI_SIGN_IN = "Sign in to use Cloud AI.";
const PACKAGED_PLUGINS_UNAVAILABLE = "VST/AU plugin hosting is not included in this desktop build.";
const PACKAGED_REMIX_UNAVAILABLE = "Audio remix analysis is not included in this desktop build.";
const PACKAGED_TANSEN_UNAVAILABLE = "Local Tansen / Producer Brain inference is not included in this desktop build.";
function desktopReleaseFeatures(input) {
  if (input.packaged) {
    return {
      packaged: true,
      copilotLlm: true,
      plugins: false,
      audioRemix: false,
      ffmpegExport: false,
      midiCopilot: true,
      exportCodecs: ["wav24"]
    };
  }
  return {
    packaged: false,
    copilotLlm: true,
    plugins: true,
    audioRemix: true,
    ffmpegExport: input.ffmpegAvailable,
    midiCopilot: true,
    exportCodecs: input.ffmpegAvailable ? ["wav24", "mp3", "flac"] : ["wav24"]
  };
}
function coerceExportOptionsForCapabilities(options, ffmpegExport) {
  if (ffmpegExport) {
    return { ...options, ffmpegAvailable: true };
  }
  return {
    ...options,
    ffmpegAvailable: false,
    masterFormat: "wav",
    stemFormat: "wav24",
    masterTargetLufs: null
  };
}
const requireFfmpegStatic = createRequire(import.meta.url);
function collectPathLikeArgs(argv) {
  const out = [];
  for (let i = 0; i < argv.length; i += 1) {
    const a = argv[i];
    if (a === "-i") {
      const next = argv[i + 1];
      if (next && !next.startsWith("-")) {
        out.push(next);
        i += 1;
      }
      continue;
    }
    if (a.startsWith("-")) {
      const next = argv[i + 1];
      if (next && !next.startsWith("-") && !/^\d+(\.\d+)?$/.test(next) && !/^-?\d+w$/.test(next) && !next.includes("=")) {
        i += 1;
      }
      continue;
    }
    if (a.includes(path.sep) && !a.includes("=")) {
      out.push(a);
    }
  }
  return out;
}
function assertPathUnderJobDirectory(filePath, jobDirectory) {
  const base = path.resolve(jobDirectory);
  const resolved = path.resolve(filePath);
  if (resolved !== base && !resolved.startsWith(base + path.sep)) {
    throw new Error("Export path escapes the output directory.");
  }
}
function assertExportPathsUnderJobDirectory(argv, jobDirectory) {
  const base = path.resolve(jobDirectory);
  const paths = collectPathLikeArgs(argv);
  for (const p of paths) {
    const resolved = path.resolve(p);
    if (resolved !== base && !resolved.startsWith(base + path.sep)) {
      throw new Error("Export FFmpeg path escapes the output directory.");
    }
  }
}
function resolveUnpackagedFfmpegBinary() {
  let bin = null;
  try {
    const loaded = requireFfmpegStatic("ffmpeg-static");
    bin = typeof loaded === "string" ? loaded : null;
  } catch {
    return null;
  }
  if (!bin) {
    return null;
  }
  const normalized = bin.replace(/\\/g, "/");
  if (normalized.includes("/app.asar/") || normalized.includes(".asar/")) {
    return null;
  }
  if (!existsSync(bin)) {
    return null;
  }
  return bin;
}
async function runFfmpegArgv(argv) {
  const bin = resolveUnpackagedFfmpegBinary();
  if (!bin) {
    throw new Error("FFmpeg binary is not available in this build.");
  }
  return await new Promise((resolve2, reject) => {
    const child = spawn(bin, argv, { windowsHide: true });
    let stderr = "";
    child.stderr?.on("data", (chunk) => {
      stderr += String(chunk);
    });
    child.on("error", reject);
    child.on("close", (code) => {
      resolve2({ stderr, exitCode: code ?? 1 });
    });
  });
}
const activeJobs = /* @__PURE__ */ new Map();
const EXPORT_RENDERER_INDEX_PATH = fileURLToPath(new URL("../renderer/export.html", import.meta.url));
let exportWindowConfig = null;
function ensureUniqueName(fileName, usedNames) {
  if (!usedNames.has(fileName)) {
    usedNames.add(fileName);
    return fileName;
  }
  const parsed = parse(fileName);
  let suffix = 1;
  while (usedNames.has(`${parsed.name}-${suffix}${parsed.ext}`)) {
    suffix += 1;
  }
  const nextName = `${parsed.name}-${suffix}${parsed.ext}`;
  usedNames.add(nextName);
  return nextName;
}
function normalizeBinary(data) {
  if (data instanceof Uint8Array) {
    return data;
  }
  return new Uint8Array(data);
}
function publishExportProgress(browserWindow, progress) {
  if (!browserWindow || browserWindow.isDestroyed()) {
    return;
  }
  browserWindow.webContents.send(IPC_CHANNELS.exportProgress, progress);
  if (progress.stemTrack) {
    browserWindow.webContents.send(IPC_CHANNELS.exportStemTrackProgress, progress.stemTrack);
  }
}
function loadExportWindow(exportWindow) {
  const rendererUrl = exportWindowConfig?.rendererUrl;
  if (rendererUrl) {
    return exportWindow.loadURL(`${rendererUrl.replace(/\/$/, "")}/export.html`);
  }
  return exportWindow.loadFile(EXPORT_RENDERER_INDEX_PATH);
}
function createExportWindow() {
  if (!exportWindowConfig) {
    throw new Error("Export window config is not initialized.");
  }
  return new BrowserWindow({
    show: false,
    width: 640,
    height: 480,
    backgroundColor: "#101214",
    webPreferences: {
      preload: exportWindowConfig.preloadPath,
      contextIsolation: true,
      nodeIntegration: false,
      sandbox: false,
      backgroundThrottling: false
    }
  });
}
function configureExportService(config) {
  exportWindowConfig = config;
}
function registerExportFileHandler() {
  ipcMain.removeHandler(IPC_CHANNELS.exportWriteFile);
  ipcMain.handle(IPC_CHANNELS.exportWriteFile, async (_event, request) => {
    const job = activeJobs.get(request.jobId);
    if (!job) {
      throw new Error("Export job is no longer active.");
    }
    const extension = extname(request.suggestedName);
    const baseName = basename(request.suggestedName, extension);
    const uniqueName = ensureUniqueName(`${baseName}${extension}`, job.usedNames);
    const targetPath = join(job.directory, uniqueName);
    await mkdir(job.directory, { recursive: true });
    await writeFile(targetPath, normalizeBinary(request.data));
    return targetPath;
  });
}
function registerExportFfmpegJobHandler() {
  ipcMain.removeHandler(IPC_CHANNELS.exportRunFffmpeg);
  ipcMain.handle(
    IPC_CHANNELS.exportRunFffmpeg,
    async (_event, request) => {
      const job = activeJobs.get(request.jobId);
      if (!job) {
        throw new Error("Export job is no longer active.");
      }
      assertExportPathsUnderJobDirectory(request.argv, job.directory);
      const cleanup = request.unlinkAfterSuccess ?? [];
      for (const p of cleanup) {
        assertPathUnderJobDirectory(p, job.directory);
      }
      if (app.isPackaged || !resolveUnpackagedFfmpegBinary()) {
        throw new Error("FFmpeg is not available in this build.");
      }
      const result = await runFfmpegArgv(request.argv);
      if (result.exitCode === 0 && cleanup.length > 0) {
        for (const p of cleanup) {
          await unlink(p);
        }
      }
      return result;
    }
  );
}
async function exportProject(project, options, browserWindow, onProgress) {
  if (!exportWindowConfig) {
    throw new Error("Export service has not been configured yet.");
  }
  const jobId = randomUUID();
  const optionsForRenderer = coerceExportOptionsForCapabilities(
    options,
    !app.isPackaged && Boolean(resolveUnpackagedFfmpegBinary())
  );
  const exportWindow = createExportWindow();
  activeJobs.set(jobId, {
    directory: optionsForRenderer.directory ?? "",
    usedNames: /* @__PURE__ */ new Set()
  });
  const forwardProgress = (progress) => {
    publishExportProgress(browserWindow, progress);
  };
  forwardProgress({
    phase: "preparing",
    message: "Preparing offline export render...",
    progress: 0.02
  });
  exportWindow.webContents.on("console-message", (_event, level, message, line, sourceId) => {
    const prefix = level === 0 ? "[ExportRenderer]" : level === 1 ? "[ExportRenderer warn]" : "[ExportRenderer error]";
    if (level === 2) {
      console.error(`${prefix} ${message} (${sourceId}:${line})`);
    } else if (level === 1) {
      console.warn(`${prefix} ${message}`);
    } else {
      console.log(`${prefix} ${message}`);
    }
  });
  try {
    const ready = new Promise((resolve2, reject) => {
      const timeoutId = setTimeout(() => {
        ipcMain.removeListener(IPC_CHANNELS.exportRendererReady, readyListener);
        reject(new Error("Export renderer did not initialize in time."));
      }, 15e3);
      const readyListener = () => {
        clearTimeout(timeoutId);
        ipcMain.removeListener(IPC_CHANNELS.exportRendererReady, readyListener);
        resolve2();
      };
      ipcMain.on(IPC_CHANNELS.exportRendererReady, readyListener);
    });
    await loadExportWindow(exportWindow);
    await ready;
    return await new Promise((resolve2, reject) => {
      let settled = false;
      const estimatedRenderSec = (() => {
        try {
          const bars = getProjectContentEndBar0(project);
          const bpb = beatsPerBarFromProject(project);
          const dur = bars * (bpb * 60 / Math.max(1, project.bpm ?? 120)) + 1.5;
          const stemCount = optionsForRenderer.stems ? optionsForRenderer.selectedTrackIds?.length ?? project.tracks?.length ?? 6 : 0;
          const totalAudioSec = (stemCount + (optionsForRenderer.master ? 1 : 0)) * dur;
          return Math.ceil(totalAudioSec / 5) + 30;
        } catch {
          return 120;
        }
      })();
      const overallTimeoutMs = Math.max(18e4, estimatedRenderSec * 1e3);
      console.info("[ExportService] Export overall timeout", { overallTimeoutMs, project: project.name });
      const overallTimeoutId = setTimeout(() => {
        if (settled) {
          return;
        }
        settled = true;
        cleanup();
        reject(new Error("Export timed out — the audio renderer did not complete in time."));
      }, overallTimeoutMs);
      const cleanup = () => {
        clearTimeout(overallTimeoutId);
        ipcMain.removeListener(IPC_CHANNELS.exportRendererProgress, progressListener);
        ipcMain.removeListener(IPC_CHANNELS.exportRendererComplete, completeListener);
        ipcMain.removeListener(IPC_CHANNELS.exportRendererError, errorListener);
      };
      const progressListener = (_event, payload) => {
        if (payload.jobId !== jobId) {
          return;
        }
        forwardProgress(payload.progress);
      };
      const completeListener = (_event, payload) => {
        if (payload.jobId !== jobId) {
          return;
        }
        if (settled) {
          return;
        }
        settled = true;
        cleanup();
        forwardProgress({
          phase: "complete",
          message: `Export complete. Wrote ${payload.result.files.length} files.`,
          progress: 1
        });
        resolve2(payload.result);
      };
      const errorListener = (_event, payload) => {
        if (payload.jobId !== jobId) {
          return;
        }
        if (settled) {
          return;
        }
        settled = true;
        cleanup();
        console.error("[ExportService] Export renderer error", payload);
        reject(new Error(payload.message));
      };
      ipcMain.on(IPC_CHANNELS.exportRendererProgress, progressListener);
      ipcMain.on(IPC_CHANNELS.exportRendererComplete, completeListener);
      ipcMain.on(IPC_CHANNELS.exportRendererError, errorListener);
      exportWindow.webContents.send(IPC_CHANNELS.exportRendererStart, {
        jobId,
        project,
        options: optionsForRenderer
      });
    });
  } finally {
    activeJobs.delete(jobId);
    if (!exportWindow.isDestroyed()) {
      exportWindow.destroy();
    }
  }
}
const SCALES = {
  major: [0, 2, 4, 5, 7, 9, 11],
  minor: [0, 2, 3, 5, 7, 8, 10],
  dorian: [0, 2, 3, 5, 7, 9, 10],
  phrygian: [0, 1, 3, 5, 7, 8, 10],
  lydian: [0, 2, 4, 6, 7, 9, 11]
};
const NOTE_NAMES = {
  C: 0,
  D: 2,
  E: 4,
  F: 5,
  G: 7,
  A: 9,
  B: 11,
  "C#": 1,
  Db: 1,
  "D#": 3,
  Eb: 3,
  "F#": 6,
  Gb: 6,
  "G#": 8,
  Ab: 8,
  "A#": 10,
  Bb: 10
};
const CHORD_TONES_MAJOR = /* @__PURE__ */ new Set([0, 4, 7]);
const CHORD_TONES_MINOR = /* @__PURE__ */ new Set([0, 3, 7]);
const PIANO_MIN = 36;
const PIANO_MAX = 84;
function rootPc(key) {
  const k = key.trim();
  if (k in NOTE_NAMES) {
    return NOTE_NAMES[k];
  }
  const k1 = k.length > 0 ? k[0].toUpperCase() + k.slice(1) : k;
  return NOTE_NAMES[k1] ?? NOTE_NAMES.C;
}
function mulberry32(seed) {
  let a = seed >>> 0;
  return () => {
    a = a + 1831565813 >>> 0;
    let t = Math.imul(a ^ a >>> 15, 1 | a);
    t = t + Math.imul(t ^ t >>> 7, 61 | t) ^ t;
    return ((t ^ t >>> 14) >>> 0) / 4294967296;
  };
}
function seedFromPayload(data) {
  const raw = JSON.stringify({
    clipLengthTicks: data.clipLengthTicks,
    key: data.key,
    noteCount: data.noteCount,
    notes: data.notes ?? [],
    scale: data.scale
  });
  const hex = createHash("sha256").update(raw).digest("hex").slice(0, 8);
  return Number.parseInt(hex, 16) >>> 0;
}
function scalePool(root, intervals, center) {
  const pcs = new Set(intervals.map((interval) => (root + interval) % 12));
  const lo = Math.max(PIANO_MIN, center - 12);
  const hi = Math.min(PIANO_MAX, center + 12);
  const out = [];
  for (let pitch = lo; pitch <= hi; pitch += 1) {
    if (pcs.has(pitch % 12)) {
      out.push(pitch);
    }
  }
  return out;
}
function soundingPitches(notes, tick) {
  const sounding = /* @__PURE__ */ new Set();
  for (const note of notes) {
    const start = note.startTick;
    const end = start + Math.max(1, note.durationTicks);
    if (start <= tick && tick < end) {
      sounding.add(note.pitch);
    }
  }
  return sounding;
}
function pitchFree(notes, pitch, start, dur) {
  const end = start + dur;
  for (const note of notes) {
    if (note.pitch !== pitch) {
      continue;
    }
    const ns = note.startTick;
    const ne = ns + Math.max(1, note.durationTicks);
    if (start < ne && end > ns) {
      return false;
    }
  }
  return true;
}
function pick(rng, items) {
  if (items.length === 0) {
    return void 0;
  }
  return items[Math.floor(rng() * items.length)];
}
function pickPitch(rng, pool, cur, chordPcs, forbidden) {
  const source = pool.length > 0 ? pool : [cur];
  let candidates = source.filter((pitch) => !forbidden.has(pitch));
  if (candidates.length === 0) {
    candidates = source.filter((pitch) => pitch !== cur);
    if (candidates.length === 0) {
      candidates = [...source];
    }
  }
  if (candidates.length === 0) {
    return void 0;
  }
  const near = candidates.filter((pitch) => Math.abs(pitch - cur) <= 5);
  const nearPool = near.length > 0 ? near : candidates;
  const chord = nearPool.filter((pitch) => chordPcs.has(pitch % 12));
  const weighted = chord.length > 0 ? [...chord, ...chord, ...chord, ...nearPool] : nearPool;
  return pick(rng, weighted);
}
function predictMidiCopilot(data) {
  const notes = data.notes ?? [];
  if (notes.length === 0) {
    return [];
  }
  const rng = mulberry32(seedFromPayload(data));
  const key = data.key || "C";
  const scale = (data.scale || "major").toLowerCase();
  const ppq = Math.max(1, Math.trunc(data.ppq || 480));
  const noteCount = Math.max(1, Math.min(Math.trunc(data.noteCount || 8), 32));
  const last = notes.reduce(
    (best, note) => note.startTick + note.durationTicks > best.startTick + best.durationTicks ? note : best
  );
  const lastEnd = Math.trunc(last.startTick) + Math.trunc(last.durationTicks);
  const lastPitch = Math.trunc(last.pitch);
  let clipLen = Math.trunc(data.clipLengthTicks || lastEnd + ppq * 4);
  clipLen = Math.max(ppq, clipLen);
  const intervals = SCALES[scale] ?? SCALES.major;
  const root = rootPc(String(key));
  const pool = scalePool(root, intervals, lastPitch);
  const chordSource = scale.includes("minor") ? CHORD_TONES_MINOR : CHORD_TONES_MAJOR;
  const chordPcs = new Set([...chordSource].map((pc) => (root + pc) % 12));
  const suggestions = [];
  const occupied = [...notes];
  const dur = Math.max(1, Math.min(Math.floor(ppq / 2), clipLen));
  let cur = lastPitch;
  let tick = lastEnd + dur <= clipLen ? lastEnd : 0;
  const phrase = 4;
  const emit = (start, pitch, length, vel) => {
    const clipped = Math.max(1, Math.min(length, clipLen - start));
    if (clipped < 1 || start < 0 || start >= clipLen) {
      return false;
    }
    if (!pitchFree(occupied, pitch, start, clipped)) {
      return false;
    }
    const item = {
      pitch,
      startTick: Math.trunc(start),
      durationTicks: Math.trunc(clipped),
      velocity: vel
    };
    suggestions.push(item);
    occupied.push(item);
    return true;
  };
  let i = 0;
  let guard = 0;
  while (suggestions.length < noteCount && guard < noteCount * 24) {
    guard += 1;
    if (i !== 0 && i % phrase === 0) {
      tick += dur;
    }
    if (tick >= clipLen) {
      break;
    }
    let length = dur;
    if (rng() < 0.2) {
      length = Math.max(1, Math.floor(ppq / 4));
    } else if (rng() < 0.15) {
      length = ppq;
    }
    length = Math.max(1, Math.min(length, clipLen - tick));
    const forbidden = soundingPitches(occupied, tick);
    const pitch = pickPitch(rng, pool, cur, chordPcs, forbidden);
    const vel = Math.max(40, Math.min(120, Math.trunc((last.velocity ?? 90) * (0.92 - i % phrase * 0.04))));
    if (pitch !== void 0 && emit(tick, pitch, length, vel)) {
      cur = pitch;
      tick += length;
      i += 1;
    } else {
      tick += Math.max(1, Math.floor(ppq / 4));
    }
  }
  if (suggestions.length < noteCount) {
    let onsets = [
      ...new Set(
        notes.map((note) => Math.trunc(note.startTick)).filter((start) => start >= 0 && start < clipLen)
      )
    ].sort((a, b) => a - b);
    onsets = onsets.slice(-6);
    if (onsets.length === 0) {
      onsets = [0];
    }
    for (const start of onsets) {
      if (suggestions.length >= noteCount) {
        break;
      }
      const length = Math.max(1, Math.min(Math.floor(ppq / 2), clipLen - start));
      const forbidden = soundingPitches(occupied, start);
      const pitch = pickPitch(rng, pool, lastPitch, chordPcs, forbidden);
      const vel = Math.max(40, Math.min(110, Math.trunc((last.velocity ?? 90) * 0.85)));
      if (pitch !== void 0) {
        emit(start, pitch, length, vel);
      }
    }
  }
  return suggestions.slice(0, noteCount);
}
function runMidiCopilotPredictTs(payload) {
  return { suggestions: predictMidiCopilot(payload) };
}
function logLaunchExport(files, noteCount, durationSeconds) {
  console.log(
    `[LaunchBaseline] export`,
    JSON.stringify({
      fileCount: files.length,
      noteCount,
      durationSeconds: Number(durationSeconds.toFixed(2)),
      files
    })
  );
}
function beatsPerBarFromTimeSignature(timeSignature) {
  const [numerator, denominator] = (timeSignature ?? "4/4").split("/").map(Number);
  if (!numerator || !denominator) {
    return 4;
  }
  return numerator * (4 / denominator);
}
function sanitizeFileName(name) {
  return name.replace(/[<>:"/\\|?*\u0000-\u001f]/g, "_").trim() || "track";
}
function absoluteBeats(clip, startTick, beatsPerBar) {
  const clipStartBars0 = Math.max(0, clip.startBar - 1);
  return clipStartBars0 * beatsPerBar + startTick / PPQ;
}
function trackHasMidiNotes(track, project) {
  return getTrackClips(track).some(
    (clip) => clip.kind !== "audio" && resolveClipNotes(clip, project).length > 0
  );
}
function addTrackToMidi(midi, track, project) {
  const midiTrack = midi.addTrack();
  const role = track.role ? ` [${track.role}]` : "";
  midiTrack.name = `${track.name}${role}`;
  if (typeof track.gmProgram === "number") {
    midiTrack.instrument.number = track.gmProgram;
  }
  const isDrums = track.type === "drums" || track.type === "percussion";
  if (isDrums) {
    midiTrack.channel = 9;
  }
  for (const clip of getTrackClips(track)) {
    if (clip.kind === "audio" || clip.muted) continue;
    for (const note of resolveClipNotes(clip, project)) {
      const pitch = typeof note.pitch === "number" ? note.pitch : note.midi;
      const startTick = typeof note.startTick === "number" ? note.startTick : 0;
      const durationTicks = typeof note.durationTicks === "number" && note.durationTicks > 0 ? note.durationTicks : PPQ / 4;
      const velocity = typeof note.velocity === "number" ? Math.min(1, Math.max(0, note.velocity / 127)) : 0.8;
      if (typeof pitch !== "number" || !Number.isFinite(pitch)) continue;
      midiTrack.addNote({
        midi: Math.round(pitch),
        time: absoluteBeats(clip, startTick, beatsPerBarFromTimeSignature(project.timeSignature)) * (60 / Math.max(1, project.bpm)),
        duration: durationTicks / PPQ * (60 / Math.max(1, project.bpm)),
        velocity
      });
    }
  }
}
function stampArrangementMarkers(midi, project) {
  const beatsPerBar = beatsPerBarFromTimeSignature(project.timeSignature);
  const meta = midi.header.meta ?? [];
  for (const section of project.arrangement) {
    const ticks = Math.max(0, (section.startBar - 1) * beatsPerBar * PPQ);
    meta.push({
      type: "marker",
      text: `${section.type}${section.id ? `:${section.id}` : ""}`,
      ticks
    });
  }
  midi.header.meta = meta;
}
function buildCombinedMidi(project, tracks) {
  const midi = new MidiExports.Midi();
  midi.header.setTempo(project.bpm);
  const [num, den] = (project.timeSignature ?? "4/4").split("/").map(Number);
  if (num && den) {
    midi.header.timeSignatures.push({
      ticks: 0,
      timeSignature: [num, den],
      measures: 0
    });
  }
  for (const track of tracks) {
    addTrackToMidi(midi, track, project);
  }
  stampArrangementMarkers(midi, project);
  return midi;
}
function buildSingleTrackMidi(project, track) {
  return buildCombinedMidi(project, [track]);
}
async function exportProjectMidi(project, outputDir, selectedTrackIds) {
  await mkdir(outputDir, { recursive: true });
  const midiTracks = project.tracks.filter((track) => {
    if (!trackHasMidiNotes(track, project)) return false;
    if (selectedTrackIds && selectedTrackIds.length > 0) {
      return selectedTrackIds.includes(track.id);
    }
    return true;
  });
  const files = [];
  const projectSlug = sanitizeFileName(project.name || "project");
  for (const track of midiTracks) {
    const midi = buildSingleTrackMidi(project, track);
    const filePath = join(outputDir, `${projectSlug} - ${sanitizeFileName(track.name)}.mid`);
    await writeFile(filePath, Buffer.from(midi.toArray()));
    files.push(filePath);
  }
  if (midiTracks.length > 0) {
    const combined = buildCombinedMidi(project, midiTracks);
    const combinedPath = join(outputDir, `${projectSlug} - all tracks.mid`);
    await writeFile(combinedPath, Buffer.from(combined.toArray()));
    files.push(combinedPath);
  }
  const noteCount = midiTracks.reduce(
    (sum, track) => sum + getTrackClips(track).reduce((clipSum, clip) => {
      if (clip.kind === "audio" || clip.muted) return clipSum;
      return clipSum + resolveClipNotes(clip, project).length;
    }, 0),
    0
  );
  const beatsPerBar = beatsPerBarFromTimeSignature(project.timeSignature);
  const durationSeconds = (project.durationBars ?? 0) * beatsPerBar * 60 / Math.max(1, project.bpm);
  logLaunchExport(files, noteCount, durationSeconds);
  return { files };
}
class RecentProjectOpenError extends Error {
  constructor(message) {
    super(message);
    this.name = "RecentProjectOpenError";
  }
}
function resolveRecentProjectPath(entry) {
  const filePath = entry.filePath?.trim();
  if (!filePath) {
    throw new RecentProjectOpenError("Project file not found.");
  }
  if (!existsSync(filePath)) {
    throw new RecentProjectOpenError("Project file not found.");
  }
  return filePath;
}
const RECENT_PROJECTS_FILE = "recent-projects.json";
const MAX_RECENT_PROJECTS = 10;
const THUMBNAILS_SUBDIR = "thumbnails";
function getRecentProjectsPath() {
  const userDataPath = app.getPath("userData");
  return join(userDataPath, RECENT_PROJECTS_FILE);
}
async function ensureDir(path2) {
  const dir = dirname(path2);
  if (!existsSync(dir)) {
    await mkdir(dir, { recursive: true });
  }
}
async function loadRecentProjects() {
  try {
    const filePath = getRecentProjectsPath();
    if (!existsSync(filePath)) {
      return [];
    }
    const data = await readFile(filePath, "utf-8");
    const parsed = JSON.parse(data);
    return parsed.projects ?? [];
  } catch {
    return [];
  }
}
async function saveRecentProjects(projects) {
  try {
    const filePath = getRecentProjectsPath();
    await ensureDir(dirname(filePath));
    const data = {
      projects: projects.slice(0, MAX_RECENT_PROJECTS)
    };
    await writeFile(filePath, JSON.stringify(data, null, 2), "utf-8");
  } catch {
  }
}
async function addRecentProject(project) {
  const recent = await loadRecentProjects();
  const filtered = recent.filter((p) => {
    if (p.id === project.id) {
      return false;
    }
    if (project.filePath && p.filePath === project.filePath) {
      return false;
    }
    return true;
  });
  const updated = [project, ...filtered].slice(0, MAX_RECENT_PROJECTS);
  await saveRecentProjects(updated);
  return updated;
}
async function removeRecentProject(projectId) {
  const recent = await loadRecentProjects();
  const updated = recent.filter((p) => p.id !== projectId);
  await saveRecentProjects(updated);
  return updated;
}
async function saveThumbnailBuffer(projectId, buffer) {
  const dir = join(app.getPath("userData"), THUMBNAILS_SUBDIR);
  await mkdir(dir, { recursive: true });
  const filename = `${projectId}_thumb.png`;
  const fullPath = join(dir, filename);
  await writeFile(fullPath, buffer);
  return fullPath;
}
async function attachThumbnailToRecent(projectId, thumbnailPath) {
  const recent = await loadRecentProjects();
  const ix = recent.findIndex((p) => p.id === projectId);
  if (ix === -1) {
    return recent;
  }
  const updated = [...recent];
  updated[ix] = { ...updated[ix], thumbnailPath };
  await saveRecentProjects(updated);
  return updated;
}
const DEFAULT_AUX_REVERB_ID = "aux-reverb";
const DEFAULT_AUX_DELAY_ID = "aux-delay";
function defaultAuxBuses() {
  return [
    { id: DEFAULT_AUX_REVERB_ID, name: "Reverb", kind: "reverb", returnLevel: 0.85 },
    { id: DEFAULT_AUX_DELAY_ID, name: "Delay", kind: "delay", returnLevel: 0.7 }
  ];
}
const INSTRUMENT_LIBRARY = [
  // INDIAN INSTRUMENTS
  {
    id: "tabla",
    name: "Tabla",
    category: "indian",
    trackType: "percussion",
    instrumentId: "tabla",
    roles: ["rhythm"],
    genres: ["bollywood", "world"],
    aliases: ["tabla", "tabla drums", "indian drums"],
    intensity: "medium"
  },
  {
    id: "dholak",
    name: "Dholak",
    category: "indian",
    trackType: "percussion",
    instrumentId: "dholak",
    roles: ["rhythm"],
    genres: ["bollywood", "world"],
    aliases: ["dholak", "dhol"],
    intensity: "medium"
  },
  {
    id: "sitar",
    name: "Sitar",
    category: "indian",
    trackType: "lead",
    instrumentId: "sitar",
    roles: ["melody"],
    genres: ["bollywood", "world"],
    aliases: ["sitar", "sitar melody", "indian sitar"],
    intensity: "high"
  },
  {
    id: "sarangi",
    name: "Sarangi",
    category: "indian",
    trackType: "strings",
    instrumentId: "sarangi",
    roles: ["melody", "harmony"],
    genres: ["bollywood", "world"],
    aliases: ["sarangi"],
    intensity: "medium"
  },
  {
    id: "bansuri",
    name: "Bansuri Flute",
    category: "indian",
    trackType: "lead",
    instrumentId: "bansuriFlute",
    roles: ["melody"],
    genres: ["bollywood", "world", "ambient"],
    aliases: ["bansuri", "flute", "bansuri flute", "indian flute", " bamboo flute"],
    intensity: "medium"
  },
  {
    id: "tanpura",
    name: "Tanpura",
    category: "indian",
    trackType: "ambient",
    instrumentId: "tanpura",
    roles: ["atmosphere"],
    genres: ["bollywood", "world", "ambient"],
    aliases: ["tanpura", "drone", "tanpura drone"],
    intensity: "low"
  },
  {
    id: "harmonium",
    name: "Harmonium",
    category: "indian",
    trackType: "piano",
    instrumentId: "harmonium",
    roles: ["harmony", "bass"],
    genres: ["bollywood", "world"],
    aliases: ["harmonium", "indian harmonium"],
    intensity: "medium"
  },
  {
    id: "shehnai",
    name: "Shehnai",
    category: "indian",
    trackType: "lead",
    instrumentId: "shehnai",
    roles: ["melody"],
    genres: ["bollywood", "world"],
    aliases: ["shehnai", "shahnai", "indian oboe"],
    intensity: "high"
  },
  // ELECTRONIC INSTRUMENTS
  {
    id: "analog_synth",
    name: "Analog Synth",
    category: "electronic",
    trackType: "synth",
    instrumentId: "synth_analog",
    roles: ["harmony", "melody"],
    genres: ["edm", "hiphop", "ambient"],
    aliases: ["analog synth", "analog", "synth", "synthesizer"],
    intensity: "high"
  },
  {
    id: "pluck_synth",
    name: "Pluck Synth",
    category: "electronic",
    trackType: "pluck",
    instrumentId: "pluckyLead",
    roles: ["melody"],
    genres: ["edm", "hiphop"],
    aliases: ["pluck synth", "pluck", "plucky", "plucked synth"],
    intensity: "high"
  },
  {
    id: "arp_synth",
    name: "ARP Synth",
    category: "electronic",
    trackType: "lead",
    instrumentId: "lead_wide",
    roles: ["melody"],
    genres: ["edm", "ambient"],
    aliases: ["arp", "arp synth", "arpeggio"],
    intensity: "high"
  },
  {
    id: "sub_bass",
    name: "Sub Bass",
    category: "electronic",
    trackType: "bass",
    instrumentId: "bass_sub",
    roles: ["bass"],
    genres: ["edm", "hiphop"],
    aliases: ["sub bass", "sub", "sub-bass", "808"],
    intensity: "high"
  },
  {
    id: "supersaw",
    name: "Supersaw Lead",
    category: "electronic",
    trackType: "lead",
    instrumentId: "supersawLead",
    roles: ["melody", "harmony"],
    genres: ["edm"],
    aliases: ["supersaw", "saw", "saw lead", "lead synth"],
    intensity: "high"
  },
  {
    id: "future_bass",
    name: "Future Bass",
    category: "electronic",
    trackType: "bass",
    instrumentId: "futureBass",
    roles: ["bass"],
    genres: ["edm"],
    aliases: ["future bass", "wobble"],
    intensity: "high"
  },
  {
    id: "sidechain_pad",
    name: "Sidechain Pad",
    category: "electronic",
    trackType: "pads",
    instrumentId: "sidechainPad",
    roles: ["harmony", "atmosphere"],
    genres: ["edm", "hiphop"],
    aliases: ["sidechain", "pumping pad", "edm pad"],
    intensity: "medium"
  },
  {
    id: "trap_lead",
    name: "Trap Lead",
    category: "electronic",
    trackType: "lead",
    instrumentId: "trapLead",
    roles: ["melody"],
    genres: ["hiphop", "edm"],
    aliases: ["trap lead", "hip hop lead", "trap synth"],
    intensity: "high"
  },
  {
    id: "bell_lead",
    name: "Bell Lead",
    category: "electronic",
    trackType: "lead",
    instrumentId: "bellLead",
    roles: ["melody"],
    genres: ["hiphop", "lofi", "ambient"],
    aliases: ["bell", "bell lead", "bell synth"],
    intensity: "medium"
  },
  {
    id: "motion_pad",
    name: "Motion Pad",
    category: "electronic",
    trackType: "pads",
    instrumentId: "pad_motion",
    roles: ["harmony", "atmosphere"],
    genres: ["edm", "hiphop", "ambient"],
    aliases: ["motion pad", "moving pad", "filter pad"],
    intensity: "medium"
  },
  {
    id: "cloud_pad",
    name: "Cloud Pad",
    category: "electronic",
    trackType: "pads",
    instrumentId: "pad_cloud",
    roles: ["harmony", "atmosphere"],
    genres: ["edm", "ambient", "lofi"],
    aliases: ["cloud pad", "cloud", "soft pad"],
    intensity: "low"
  },
  // ACOUSTIC INSTRUMENTS
  {
    id: "acoustic_guitar",
    name: "Acoustic Guitar",
    category: "acoustic",
    trackType: "acoustic_guitar",
    instrumentId: "guitar_acoustic",
    roles: ["harmony", "rhythm"],
    genres: ["lofi", "rock", "world", "bollywood", "jazz"],
    aliases: ["acoustic guitar", "acoustic", "nylon guitar", "spanish guitar"],
    intensity: "medium"
  },
  {
    id: "electric_guitar",
    name: "Electric Guitar",
    category: "acoustic",
    trackType: "electric_guitar",
    instrumentId: "guitar_electric",
    roles: ["harmony", "rhythm", "melody"],
    genres: ["rock", "jazz", "hiphop", "lofi"],
    aliases: ["electric guitar", "electric", "e-guitar", "guitar"],
    intensity: "high"
  },
  {
    id: "jazz_guitar",
    name: "Jazz Guitar",
    category: "acoustic",
    trackType: "guitar",
    instrumentId: "guitar_jazz",
    roles: ["harmony"],
    genres: ["jazz", "lofi"],
    aliases: ["jazz guitar", "jazz", "clean guitar"],
    intensity: "medium"
  },
  {
    id: "lofi_guitar",
    name: "Lo-fi Guitar",
    category: "acoustic",
    trackType: "guitar",
    instrumentId: "guitar_muted",
    roles: ["harmony"],
    genres: ["lofi"],
    aliases: ["lofi guitar", "lo-fi guitar", "muted guitar", "dusty guitar"],
    intensity: "low"
  },
  {
    id: "rhodes",
    name: "Rhodes Piano",
    category: "acoustic",
    trackType: "piano",
    instrumentId: "rhodes",
    roles: ["harmony"],
    genres: ["lofi", "jazz", "hiphop"],
    aliases: ["rhodes", "rhodes piano", "electric piano", "ep", "wurlitzer"],
    intensity: "medium"
  },
  {
    id: "grand_piano",
    name: "Grand Piano",
    category: "acoustic",
    trackType: "piano",
    instrumentId: "grandPiano",
    roles: ["harmony", "melody"],
    genres: ["jazz", "cinematic", "rock", "bollywood"],
    aliases: ["piano", "grand piano", "acoustic piano", "upright piano"],
    intensity: "high"
  },
  {
    id: "neo_piano",
    name: "Neo Piano",
    category: "acoustic",
    trackType: "piano",
    instrumentId: "piano_neo",
    roles: ["harmony"],
    genres: ["hiphop", "lofi"],
    aliases: ["neo piano", "modern piano", "contemporary piano"],
    intensity: "medium"
  },
  {
    id: "organ",
    name: "Organ",
    category: "acoustic",
    trackType: "organ",
    instrumentId: "organ",
    roles: ["harmony", "bass"],
    genres: ["jazz", "rock", "world"],
    aliases: ["organ", "hammond", "church organ", "electric organ"],
    intensity: "medium"
  },
  {
    id: "upright_bass",
    name: "Upright Bass",
    category: "acoustic",
    trackType: "bass",
    instrumentId: "uprightBass",
    roles: ["bass"],
    genres: ["jazz", "world", "rock"],
    aliases: ["upright bass", "double bass", "acoustic bass", "contrabass"],
    intensity: "medium"
  },
  {
    id: "warm_bass",
    name: "Warm Tape Bass",
    category: "acoustic",
    trackType: "bass",
    instrumentId: "warmTapeBass",
    roles: ["bass"],
    genres: ["lofi", "hiphop"],
    aliases: ["tape bass", "warm bass", "lofi bass"],
    intensity: "medium"
  },
  // ORCHESTRAL INSTRUMENTS
  {
    id: "string_ensemble",
    name: "String Ensemble",
    category: "orchestral",
    trackType: "strings",
    instrumentId: "stringEnsemble",
    roles: ["harmony", "atmosphere"],
    genres: ["cinematic", "bollywood", "ambient", "world"],
    aliases: ["strings", "string ensemble", "orchestral strings", "violins"],
    intensity: "high"
  },
  {
    id: "cinematic_strings",
    name: "Cinematic Strings",
    category: "orchestral",
    trackType: "strings",
    instrumentId: "strings_cinematic",
    roles: ["harmony", "melody", "atmosphere"],
    genres: ["cinematic", "bollywood"],
    aliases: ["cinematic strings", "epic strings", "movie strings"],
    intensity: "high"
  },
  {
    id: "velvet_strings",
    name: "Velvet Strings",
    category: "orchestral",
    trackType: "strings",
    instrumentId: "strings_velvet",
    roles: ["harmony"],
    genres: ["cinematic", "bollywood", "ambient"],
    aliases: ["velvet strings", "soft strings", "romantic strings"],
    intensity: "medium"
  },
  {
    id: "indian_violin",
    name: "Indian Violin",
    category: "orchestral",
    trackType: "strings",
    instrumentId: "indianViolin",
    roles: ["melody", "harmony"],
    genres: ["bollywood", "world"],
    aliases: ["indian violin", "violin", "violin melody"],
    intensity: "high"
  },
  {
    id: "chamber_strings",
    name: "Chamber Strings",
    category: "orchestral",
    trackType: "strings",
    instrumentId: "strings_chamber",
    roles: ["harmony"],
    genres: ["world", "cinematic", "jazz"],
    aliases: ["chamber strings", "small ensemble"],
    intensity: "medium"
  },
  {
    id: "cinematic_brass",
    name: "Cinematic Brass",
    category: "orchestral",
    trackType: "lead",
    instrumentId: "cinematicBrass",
    roles: ["harmony", "melody"],
    genres: ["cinematic", "rock"],
    aliases: ["brass", "cinematic brass", "orchestral brass", "horn"],
    intensity: "high"
  },
  {
    id: "horn_ensemble",
    name: "Horn Ensemble",
    category: "orchestral",
    trackType: "lead",
    instrumentId: "hornEnsemble",
    roles: ["harmony", "melody"],
    genres: ["cinematic"],
    aliases: ["horns", "french horn", "horn section"],
    intensity: "high"
  },
  {
    id: "male_choir",
    name: "Male Choir",
    category: "orchestral",
    trackType: "vocals",
    instrumentId: "maleChoir",
    roles: ["atmosphere", "harmony"],
    genres: ["cinematic", "bollywood", "ambient"],
    aliases: ["male choir", "men choir", "choir", "gregorian"],
    intensity: "high"
  },
  {
    id: "female_choir",
    name: "Female Choir",
    category: "orchestral",
    trackType: "vocals",
    instrumentId: "femaleChoir",
    roles: ["atmosphere", "harmony"],
    genres: ["cinematic", "bollywood", "ambient"],
    aliases: ["female choir", "women choir", "soprano"],
    intensity: "high"
  },
  {
    id: "jazz_saxophone",
    name: "Jazz Saxophone",
    category: "orchestral",
    trackType: "lead",
    instrumentId: "saxophone",
    roles: ["melody"],
    genres: ["jazz", "world"],
    aliases: ["saxophone", "sax", "tenor sax", "alto sax"],
    intensity: "high"
  },
  {
    id: "jazz_trumpet",
    name: "Jazz Trumpet",
    category: "orchestral",
    trackType: "lead",
    instrumentId: "trumpet",
    roles: ["melody"],
    genres: ["jazz"],
    aliases: ["trumpet", "flugelhorn"],
    intensity: "high"
  },
  // DRUM KITS
  {
    id: "lofi_drums",
    name: "Lo-fi Drums",
    category: "acoustic",
    trackType: "drums",
    instrumentId: "drum_lofi",
    roles: ["rhythm"],
    genres: ["lofi"],
    aliases: ["lofi drums", "lo-fi drums", "dusty drums", "chill drums"],
    intensity: "low"
  },
  {
    id: "boom_bap_drums",
    name: "Boom Bap Drums",
    category: "acoustic",
    trackType: "drums",
    instrumentId: "boomBapKit",
    roles: ["rhythm"],
    genres: ["hiphop"],
    aliases: ["boom bap", "boom bap drums", "classic hip hop drums"],
    intensity: "high"
  },
  {
    id: "trap_drums",
    name: "Trap Drums",
    category: "electronic",
    trackType: "drums",
    instrumentId: "drum_trap",
    roles: ["rhythm"],
    genres: ["hiphop", "edm"],
    aliases: ["trap drums", "trap beat", "808 drums"],
    intensity: "high"
  },
  {
    id: "house_drums",
    name: "House Drums",
    category: "electronic",
    trackType: "drums",
    instrumentId: "drum_house",
    roles: ["rhythm"],
    genres: ["edm"],
    aliases: ["house drums", "four on the floor", "dance drums"],
    intensity: "high"
  },
  {
    id: "cinematic_drums",
    name: "Cinematic Drums",
    category: "orchestral",
    trackType: "percussion",
    instrumentId: "drum_room",
    roles: ["rhythm"],
    genres: ["cinematic", "bollywood"],
    aliases: ["cinematic drums", "orchestral drums", "movie drums"],
    intensity: "high"
  },
  {
    id: "rock_drums",
    name: "Rock Drums",
    category: "acoustic",
    trackType: "drums",
    instrumentId: "drum_acoustic",
    roles: ["rhythm"],
    genres: ["rock"],
    aliases: ["rock drums", "rock beat"],
    intensity: "high"
  },
  {
    id: "jazz_drums",
    name: "Jazz Drums",
    category: "acoustic",
    trackType: "drums",
    instrumentId: "drum_vintage",
    roles: ["rhythm"],
    genres: ["jazz"],
    aliases: ["jazz drums", "jazz kit", "acoustic kit"],
    intensity: "medium"
  },
  // AMBIENT/TEXTURE
  {
    id: "ambient_pad",
    name: "Ambient Pad",
    category: "electronic",
    trackType: "pads",
    instrumentId: "ambientPad",
    roles: ["atmosphere", "harmony"],
    genres: ["ambient", "cinematic", "lofi"],
    aliases: ["ambient pad", "ambient", "atmosphere", "textures"],
    intensity: "low"
  },
  {
    id: "dark_pad",
    name: "Dark Pad",
    category: "electronic",
    trackType: "pads",
    instrumentId: "darkPad",
    roles: ["atmosphere"],
    genres: ["cinematic", "ambient"],
    aliases: ["dark pad", "dissonant pad", "scary"],
    intensity: "medium"
  },
  {
    id: "warm_pad",
    name: "Warm Pad",
    category: "acoustic",
    trackType: "pads",
    instrumentId: "pad_warm",
    roles: ["harmony", "atmosphere"],
    genres: ["lofi", "ambient", "jazz"],
    aliases: ["warm pad", "tape pad", "vintage pad"],
    intensity: "low"
  },
  {
    id: "glass_pad",
    name: "Glass Pad",
    category: "electronic",
    trackType: "pads",
    instrumentId: "pad_glass",
    roles: ["atmosphere", "harmony"],
    genres: ["ambient", "cinematic", "edm"],
    aliases: ["glass pad", "shimmer pad", "ethereal"],
    intensity: "medium"
  },
  {
    id: "evolving_pad",
    name: "Evolving Pad",
    category: "electronic",
    trackType: "pads",
    instrumentId: "evolvingPad",
    roles: ["atmosphere"],
    genres: ["ambient", "cinematic"],
    aliases: ["evolving pad", "evolving texture", "long evolve"],
    intensity: "low"
  },
  {
    id: "wind_texture",
    name: "Wind Texture",
    category: "electronic",
    trackType: "ambient",
    instrumentId: "windTexture",
    roles: ["atmosphere"],
    genres: ["ambient", "cinematic", "world"],
    aliases: ["wind", "wind texture", "whoosh", "air"],
    intensity: "low"
  },
  {
    id: "ocean_waves",
    name: "Ocean Waves",
    category: "electronic",
    trackType: "ambient",
    instrumentId: "oceanWaves",
    roles: ["atmosphere"],
    genres: ["ambient", "world"],
    aliases: ["ocean", "waves", "water", "sea"],
    intensity: "low"
  },
  {
    id: "space_drone",
    name: "Space Drone",
    category: "electronic",
    trackType: "ambient",
    instrumentId: "spaceDrone",
    roles: ["atmosphere"],
    genres: ["ambient", "cinematic"],
    aliases: ["space drone", "drone", "sci-fi", "cosmic"],
    intensity: "low"
  },
  {
    id: "ambient_haze",
    name: "Ambient Haze",
    category: "acoustic",
    trackType: "ambient",
    instrumentId: "ambient_haze",
    roles: ["atmosphere"],
    genres: ["lofi", "ambient"],
    aliases: ["ambient haze", "haze", "fog", "texture"],
    intensity: "low"
  },
  // FX
  {
    id: "impact_boom",
    name: "Impact Boom",
    category: "electronic",
    trackType: "fx",
    instrumentId: "impactBoom",
    roles: ["atmosphere"],
    genres: ["cinematic", "edm", "hiphop"],
    aliases: ["impact", "boom", "hit", "cinematic impact"],
    intensity: "high"
  },
  {
    id: "riser",
    name: "Riser",
    category: "electronic",
    trackType: "riser",
    instrumentId: "riser",
    roles: ["atmosphere"],
    genres: ["edm", "cinematic"],
    aliases: ["riser", "build up", "ascend"],
    intensity: "high"
  },
  {
    id: "reverse_hit",
    name: "Reverse Hit",
    category: "electronic",
    trackType: "fx",
    instrumentId: "reverseHit",
    roles: ["atmosphere"],
    genres: ["cinematic", "edm"],
    aliases: ["reverse hit", "reverse", "swell"],
    intensity: "medium"
  }
];
new Map(
  INSTRUMENT_LIBRARY.map((inst) => [inst.id, inst])
);
const CORE_STYLE_MAP = {
  lofi: "lofi",
  hiphop: "hiphop",
  cinematic: "cinematic",
  bollywood: "cinematic",
  edm: "hiphop",
  jazz: "lofi",
  rock: "hiphop",
  ambient: "cinematic",
  world: "cinematic"
};
function coreStyleFor(style) {
  return CORE_STYLE_MAP[style];
}
const INSTRUMENT_PROFILES = [
  {
    name: "lofi_guitar",
    instrument: "guitar_muted",
    instrumentType: "guitar",
    registerRange: "mid",
    velocityRange: [0.34, 0.68],
    articulation: "muted",
    rhythmDensity: "medium"
  },
  {
    name: "electric_guitar_clean",
    instrument: "guitar_clean",
    instrumentType: "electric_guitar",
    registerRange: "mid",
    velocityRange: [0.42, 0.78],
    articulation: "clean",
    rhythmDensity: "medium"
  },
  {
    name: "jazz_guitar",
    instrument: "guitar_jazz",
    instrumentType: "guitar",
    registerRange: "mid",
    velocityRange: [0.32, 0.62],
    articulation: "warm",
    rhythmDensity: "medium"
  },
  {
    name: "rhodes_piano",
    instrument: "rhodes",
    instrumentType: "piano",
    registerRange: "mid",
    velocityRange: [0.38, 0.72],
    articulation: "warm",
    rhythmDensity: "medium"
  },
  {
    name: "warm_pad",
    instrument: "pad_warm",
    instrumentType: "pads",
    registerRange: "mid",
    velocityRange: [0.22, 0.48],
    articulation: "sustained",
    rhythmDensity: "sparse"
  },
  {
    name: "analog_pad",
    instrument: "pad_analog",
    instrumentType: "pads",
    registerRange: "mid",
    velocityRange: [0.24, 0.52],
    articulation: "sustained",
    rhythmDensity: "medium"
  },
  {
    name: "string_ensemble",
    instrument: "stringEnsemble",
    instrumentType: "strings",
    registerRange: "high",
    velocityRange: [0.26, 0.56],
    articulation: "sustained",
    rhythmDensity: "sparse"
  },
  {
    name: "pluck_synth",
    instrument: "pluck_soft",
    instrumentType: "pluck",
    registerRange: "high",
    velocityRange: [0.4, 0.78],
    articulation: "percussive",
    rhythmDensity: "dense"
  },
  {
    name: "soft_lead",
    instrument: "softLead",
    instrumentType: "lead",
    registerRange: "high",
    velocityRange: [0.36, 0.72],
    articulation: "soft",
    rhythmDensity: "medium"
  },
  {
    name: "bell",
    instrument: "bellLead",
    instrumentType: "lead",
    registerRange: "high",
    velocityRange: [0.42, 0.82],
    articulation: "bright",
    rhythmDensity: "medium"
  },
  {
    name: "deep_sub",
    instrument: "bass_sub",
    instrumentType: "bass",
    registerRange: "low",
    velocityRange: [0.46, 0.82],
    articulation: "warm",
    rhythmDensity: "medium"
  },
  {
    name: "tape_bass",
    instrument: "warmTapeBass",
    instrumentType: "bass",
    registerRange: "low",
    velocityRange: [0.42, 0.76],
    articulation: "soft",
    rhythmDensity: "medium"
  },
  {
    name: "boom_bap_drums",
    instrument: "boomBapKit",
    instrumentType: "drums",
    registerRange: "mid",
    velocityRange: [0.52, 0.9],
    articulation: "percussive",
    rhythmDensity: "dense"
  },
  {
    name: "dusty_drums",
    instrument: "dustyDrums",
    instrumentType: "drums",
    registerRange: "mid",
    velocityRange: [0.44, 0.84],
    articulation: "soft",
    rhythmDensity: "medium"
  },
  {
    name: "ambient_texture",
    instrument: "ambient_haze",
    instrumentType: "ambient",
    registerRange: "high",
    velocityRange: [0.18, 0.42],
    articulation: "textural",
    rhythmDensity: "sparse"
  },
  {
    name: "cinematic_strings",
    instrument: "strings_cinematic",
    instrumentType: "strings",
    registerRange: "high",
    velocityRange: [0.28, 0.62],
    articulation: "staccato",
    rhythmDensity: "medium"
  },
  {
    name: "glass_pad",
    instrument: "pad_glass",
    instrumentType: "pads",
    registerRange: "high",
    velocityRange: [0.24, 0.46],
    articulation: "bright",
    rhythmDensity: "sparse"
  },
  {
    name: "fusion_lead",
    instrument: "lead_fusion",
    instrumentType: "lead",
    registerRange: "high",
    velocityRange: [0.4, 0.8],
    articulation: "clean",
    rhythmDensity: "dense"
  },
  {
    name: "neo_piano",
    instrument: "piano_neo",
    instrumentType: "piano",
    registerRange: "mid",
    velocityRange: [0.34, 0.66],
    articulation: "clean",
    rhythmDensity: "medium"
  }
];
new Map(INSTRUMENT_PROFILES.map((profile) => [profile.name, profile]));
const LEGACY_VERSION = "1.0";
function normalizeProjectVersion(project) {
  const projVersion = project.version;
  if (!projVersion || projVersion === LEGACY_VERSION) {
    project.version = APP_VERSION;
  }
  return project;
}
function isLegacyProject(project) {
  const projVersion = project.version;
  return !projVersion || projVersion === LEGACY_VERSION;
}
const HISTORY_FOLDER = "history";
const PROJECT_JSON = "project.json";
const LEGACY_MANIFEST = "manifest.json";
const VALID_STYLES = /* @__PURE__ */ new Set([
  "lofi",
  "hiphop",
  "cinematic",
  "bollywood",
  "edm",
  "jazz",
  "rock",
  "ambient",
  "world"
]);
function normalizeTemplateStyle(value) {
  if (typeof value !== "string" || !VALID_STYLES.has(value)) {
    return void 0;
  }
  return coreStyleFor(value);
}
const DEFAULT_BPM = 85;
const DEFAULT_KEY = "A Minor";
const DEFAULT_TIME_SIGNATURE = "4/4";
const DEFAULT_DURATION_BARS = 32;
const INTERNAL_EXTRACT_KEY = "_melodexExtractRoot";
const MISSING_AUDIO_KEY = "_missingAudioAssets";
function createEmptyMidiData(template = "lofi") {
  return {
    clips: [],
    template,
    noteDensity: 0.5,
    intensity: 0.5,
    registerHint: "mid"
  };
}
function clamp(value, min, max) {
  return Math.min(Math.max(value, min), max);
}
function isPlainObject(value) {
  return typeof value === "object" && value !== null && !Array.isArray(value);
}
function assertString(value, field) {
  if (typeof value !== "string" || value.trim().length === 0) {
    throw new Error(`Project manifest is missing a valid "${field}" value.`);
  }
  return value;
}
function assertNumber(value, field) {
  if (typeof value !== "number" || Number.isNaN(value)) {
    throw new Error(`Project manifest is missing a valid "${field}" value.`);
  }
  return value;
}
function assertBoolean(value, field) {
  if (typeof value !== "boolean") {
    throw new Error(`Project manifest is missing a valid "${field}" value.`);
  }
  return value;
}
function validateTrackMidiData(value) {
  if (!isPlainObject(value)) {
    return createEmptyMidiData();
  }
  const clips = Array.isArray(value.clips) ? value.clips : [];
  const template = normalizeTemplateStyle(value.template);
  return {
    clips,
    ...template ? { template } : {},
    ...typeof value.noteDensity === "number" ? { noteDensity: clamp(value.noteDensity, 0.1, 1) } : {},
    ...typeof value.intensity === "number" ? { intensity: clamp(value.intensity, 0.1, 1) } : {},
    ...typeof value.drumComplexity === "number" ? { drumComplexity: clamp(value.drumComplexity, 0.1, 1) } : {},
    ...value.registerHint === "low" || value.registerHint === "mid" || value.registerHint === "high" ? { registerHint: value.registerHint } : {},
    ...value.mood === "chill" || value.mood === "focused" || value.mood === "emotional" || value.mood === "energetic" ? { mood: value.mood } : {},
    ...value.harmonicStyle === "standard" || value.harmonicStyle === "jazzy" ? { harmonicStyle: value.harmonicStyle } : {},
    ...Array.isArray(value.chordProgression) ? { chordProgression: value.chordProgression.filter((entry) => typeof entry === "string") } : {},
    ...isPlainObject(value.drumPattern) ? { drumPattern: value.drumPattern } : {},
    ...isPlainObject(value.velocityProfile) ? { velocityProfile: value.velocityProfile } : {},
    ...isPlainObject(value.sections) ? { sections: value.sections } : {},
    ...typeof value.bassStyle === "string" ? { bassStyle: value.bassStyle } : {},
    ...typeof value.padStyle === "string" ? { padStyle: value.padStyle } : {},
    ...typeof value.chordStyle === "string" ? { chordStyle: value.chordStyle } : {},
    ...typeof value.melodyIdea === "string" ? { melodyIdea: value.melodyIdea } : {}
  };
}
function instrumentFromSerialized(value) {
  const raw = value.instrumentId ?? value.instrument;
  return isAudioInstrumentId(raw) ? raw : void 0;
}
function validateTrack(value, index) {
  if (!isPlainObject(value)) {
    throw new Error(`Track ${index + 1} is not a valid object.`);
  }
  const midiData = validateTrackMidiData(value.midiData);
  const clips = Array.isArray(value.clips) ? value.clips : midiData.clips;
  const effectFromChain = Array.isArray(value.effectChain) && isPlainObject(value.effectChain[0]) ? value.effectChain[0] : void 0;
  const instrumentId = instrumentFromSerialized(value);
  const gmProgram = typeof value.gmProgram === "number" && Number.isFinite(value.gmProgram) ? Math.max(0, Math.min(127, Math.round(value.gmProgram))) : void 0;
  return syncTrackClips({
    id: assertString(value.id, `tracks[${index}].id`),
    name: assertString(value.name, `tracks[${index}].name`),
    type: assertString(value.type, `tracks[${index}].type`),
    clips,
    ...instrumentId ? { instrumentId } : {},
    ...gmProgram !== void 0 ? { gmProgram } : {},
    ...typeof value.rendererId === "string" && value.rendererId.length > 0 ? { rendererId: value.rendererId } : {},
    color: assertString(value.color, `tracks[${index}].color`),
    volume: clamp(assertNumber(value.volume, `tracks[${index}].volume`), -60, 12),
    pan: clamp(assertNumber(value.pan, `tracks[${index}].pan`), -1, 1),
    muted: assertBoolean(value.muted, `tracks[${index}].muted`),
    solo: assertBoolean(value.solo, `tracks[${index}].solo`),
    ...typeof value.userCreated === "boolean" ? { userCreated: value.userCreated } : {},
    midiData,
    ...effectFromChain ? { effects: effectFromChain } : isPlainObject(value.effects) ? { effects: value.effects } : {},
    ...typeof value.stemPath === "string" && value.stemPath.length > 0 ? { stemPath: value.stemPath } : {},
    ...typeof value.source === "string" && value.source.length > 0 ? { source: value.source } : {},
    ...Array.isArray(value.pluginChain) ? { pluginChain: value.pluginChain } : {},
    ...Array.isArray(value.sends) ? { sends: value.sends } : {},
    ...Array.isArray(value.insertFx) ? { insertFx: value.insertFx } : {},
    ...typeof value.recordArmed === "boolean" ? { recordArmed: value.recordArmed } : {}
  });
}
function mixerFromProject(project) {
  return {
    tracks: project.tracks.map((t) => ({
      id: t.id,
      volume: t.volume,
      pan: t.pan,
      muted: t.muted,
      solo: t.solo
    }))
  };
}
function applyMixerState(tracks, mixer) {
  if (!mixer?.tracks?.length) {
    return tracks;
  }
  const map = new Map(mixer.tracks.map((row) => [row.id, row]));
  return tracks.map((track) => {
    const row = map.get(track.id);
    if (!row) {
      return track;
    }
    return {
      ...track,
      volume: row.volume,
      pan: row.pan,
      muted: row.muted,
      solo: row.solo
    };
  });
}
function resolveAudioSourceOnDisk(project, source) {
  if (!source) {
    return null;
  }
  const extractRoot = project.metadata[INTERNAL_EXTRACT_KEY];
  if (typeof extractRoot === "string" && source.startsWith("audio/")) {
    const full = join(extractRoot, source);
    return existsSync(full) ? full : null;
  }
  const documentsPath = app.getPath("documents");
  const cwdPath = process.cwd();
  const pathsToTry = [
    source,
    join(cwdPath, source),
    join(documentsPath, "Melodex", source)
  ];
  for (const candidate of pathsToTry) {
    if (existsSync(candidate)) {
      return candidate;
    }
  }
  return null;
}
async function copyAudioIntoZip(zip, logicalPath, absolutePath) {
  const buf = await readFile(absolutePath);
  zip.file(logicalPath.replace(/^\/+/, ""), buf);
}
async function packageTrackAudio(zip, project, track, previousZip) {
  let nextTrack = track;
  if (track.source) {
    let logicalPath = track.source.replace(/^\/+/, "");
    let absolute = resolveAudioSourceOnDisk(project, track.source);
    if (!absolute && previousZip?.file(logicalPath)) {
      const prev = previousZip.file(logicalPath);
      const buf = Buffer.from(await prev.async("arraybuffer"));
      zip.file(logicalPath, buf);
    } else if (absolute) {
      if (track.source.startsWith("audio/")) {
        logicalPath = track.source.replace(/^\/+/, "");
        await copyAudioIntoZip(zip, logicalPath, absolute);
        nextTrack = { ...nextTrack, source: logicalPath };
      } else {
        const ext = extname(absolute) || ".wav";
        const assetName = `${randomUUID()}${ext}`;
        logicalPath = join("audio", assetName).replace(/\\/g, "/");
        await copyAudioIntoZip(zip, logicalPath, absolute);
        nextTrack = { ...nextTrack, source: logicalPath };
      }
    }
  }
  const clips = getTrackClips(nextTrack);
  if (clips.some((c) => c.kind === "audio" && c.audioSource)) {
    const packagedClips = [];
    for (const clip of clips) {
      if (clip.kind !== "audio" || !clip.audioSource) {
        packagedClips.push(clip);
        continue;
      }
      let logicalPath = clip.audioSource.replace(/^\/+/, "");
      const absolute = resolveAudioSourceOnDisk(project, clip.audioSource);
      if (!absolute && previousZip?.file(logicalPath)) {
        const prev = previousZip.file(logicalPath);
        const buf = Buffer.from(await prev.async("arraybuffer"));
        zip.file(logicalPath, buf);
        packagedClips.push({ ...clip, audioSource: logicalPath });
        continue;
      }
      if (!absolute) {
        packagedClips.push(clip);
        continue;
      }
      if (clip.audioSource.startsWith("audio/")) {
        logicalPath = clip.audioSource.replace(/^\/+/, "");
        await copyAudioIntoZip(zip, logicalPath, absolute);
        packagedClips.push({ ...clip, audioSource: logicalPath });
      } else {
        const ext = extname(absolute) || ".wav";
        const assetName = `${randomUUID()}${ext}`;
        logicalPath = join("audio", assetName).replace(/\\/g, "/");
        await copyAudioIntoZip(zip, logicalPath, absolute);
        packagedClips.push({ ...clip, audioSource: logicalPath });
      }
    }
    nextTrack = {
      ...nextTrack,
      clips: packagedClips,
      midiData: {
        ...nextTrack.midiData ?? createEmptyMidiData(),
        clips: packagedClips
      }
    };
  }
  return nextTrack;
}
function serializeTrackForZip(track) {
  const clips = getTrackClips(track);
  const midiWrites = [];
  const clipsStripped = clips.map((clip) => {
    midiWrites.push({ path: `midi/${clip.id}.json`, notes: clip.notes ?? [] });
    return {
      ...clip,
      notes: []
    };
  });
  const midiData = track.midiData ? {
    ...track.midiData,
    clips: clipsStripped
  } : void 0;
  const payload = {
    id: track.id,
    name: track.name,
    type: track.type,
    role: track.role,
    continuityTier: track.continuityTier,
    activation: track.activation,
    activationProfile: track.activationProfile,
    clips: clipsStripped,
    gmProgram: track.gmProgram,
    ...track.rendererId ? { rendererId: track.rendererId } : {},
    color: track.color,
    volume: track.volume,
    pan: track.pan,
    muted: track.muted,
    solo: track.solo,
    userCreated: track.userCreated,
    midiData,
    stemPath: track.stemPath,
    source: track.source,
    isPrimaryMelody: track.isPrimaryMelody,
    isSecondaryMelody: track.isSecondaryMelody,
    instrument: track.instrumentId,
    effectChain: track.effects ? [track.effects] : [],
    pluginChain: track.pluginChain ?? [],
    sends: track.sends ?? [],
    insertFx: track.insertFx ?? [],
    recordArmed: Boolean(track.recordArmed)
  };
  return { json: payload, midiWrites };
}
function buildProjectJson(project) {
  const normalized = ensureProjectArrangement(project);
  const scale = typeof normalized.metadata.scale === "string" ? normalized.metadata.scale : typeof normalized.metadata.scaleName === "string" ? normalized.metadata.scaleName : void 0;
  return {
    version: PROJECT_VERSION,
    id: normalized.id,
    name: normalized.name,
    createdAt: normalized.createdAt,
    updatedAt: normalized.updatedAt,
    bpm: normalized.bpm,
    key: normalized.key,
    timeSignature: normalized.timeSignature,
    ...scale ? { scale } : {},
    arrangement: normalized.arrangement,
    trackOrder: normalized.tracks.map((t) => t.id),
    metadata: normalized.metadata,
    ...typeof normalized.durationBars === "number" ? { durationBars: normalized.durationBars } : {},
    ...normalized.patterns?.length ? { patterns: normalized.patterns } : {},
    ...normalized.auxBuses?.length ? { auxBuses: normalized.auxBuses } : {},
    ...normalized.automationLanes?.length ? { automationLanes: normalized.automationLanes } : {},
    ...normalized.sidechain ? { sidechain: normalized.sidechain } : {}
  };
}
function normalizeProject(project) {
  const meta = isPlainObject(project.metadata) ? { ...project.metadata } : {};
  delete meta[INTERNAL_EXTRACT_KEY];
  delete meta[MISSING_AUDIO_KEY];
  return cleanupProjectTracks(ensureProjectArrangement({
    version: PROJECT_VERSION,
    id: project.id,
    name: project.name.trim() || "Untitled Project",
    createdAt: project.createdAt,
    updatedAt: project.updatedAt,
    bpm: clamp(project.bpm, 40, 240),
    key: project.key.trim() || DEFAULT_KEY,
    timeSignature: project.timeSignature.trim() || DEFAULT_TIME_SIGNATURE,
    arrangement: project.arrangement ?? [],
    tracks: project.tracks.map((track, index) => validateTrack(track, index)),
    metadata: meta,
    ...typeof project.durationBars === "number" ? { durationBars: Math.max(8, Math.round(project.durationBars)) } : {},
    ...project.filePath ? { filePath: project.filePath } : {},
    ...Array.isArray(project.patterns) ? { patterns: project.patterns } : {},
    ...Array.isArray(project.auxBuses) ? { auxBuses: project.auxBuses } : {},
    ...Array.isArray(project.automationLanes) ? { automationLanes: project.automationLanes } : {},
    ...project.sidechain ? { sidechain: project.sidechain } : {}
  }));
}
function hydrateCoreProject(manifest, tracks, filePath, extraMeta) {
  const preservedExtract = extraMeta?.[INTERNAL_EXTRACT_KEY];
  const preservedMissing = extraMeta?.[MISSING_AUDIO_KEY];
  const hydrated = normalizeProject({
    id: assertString(manifest.id, "id"),
    name: assertString(manifest.name, "name"),
    createdAt: assertString(manifest.createdAt, "createdAt"),
    updatedAt: assertString(manifest.updatedAt, "updatedAt"),
    bpm: assertNumber(manifest.bpm, "bpm"),
    key: assertString(manifest.key, "key"),
    timeSignature: assertString(manifest.timeSignature, "timeSignature"),
    arrangement: Array.isArray(manifest.arrangement) ? manifest.arrangement : [],
    tracks,
    metadata: {
      ...isPlainObject(manifest.metadata) ? manifest.metadata : {},
      ...extraMeta ?? {}
    },
    ...typeof manifest.durationBars === "number" ? { durationBars: manifest.durationBars } : {},
    ...filePath ? { filePath } : {}
  });
  if (Array.isArray(manifest.patterns)) {
    hydrated.patterns = manifest.patterns;
  }
  if (Array.isArray(manifest.auxBuses)) {
    hydrated.auxBuses = manifest.auxBuses;
  }
  if (Array.isArray(manifest.automationLanes)) {
    hydrated.automationLanes = manifest.automationLanes;
  }
  if (manifest.sidechain && typeof manifest.sidechain === "object") {
    const route = manifest.sidechain;
    hydrated.sidechain = route;
  }
  if (preservedExtract !== void 0) {
    hydrated.metadata[INTERNAL_EXTRACT_KEY] = preservedExtract;
  }
  if (preservedMissing !== void 0) {
    hydrated.metadata[MISSING_AUDIO_KEY] = preservedMissing;
  }
  return hydrated;
}
async function loadMidiNotesForTrack(zip, track) {
  const clips = getTrackClips(track);
  const hydrated = [];
  for (const clip of clips) {
    const midiFile2 = zip.file(`midi/${clip.id}.json`);
    let notes = clip.notes ?? [];
    if (midiFile2) {
      try {
        const raw = JSON.parse(await midiFile2.async("string"));
        if (isPlainObject(raw) && Array.isArray(raw.notes)) {
          notes = raw.notes;
        }
      } catch {
      }
    }
    hydrated.push({
      ...clip,
      notes
    });
  }
  return syncTrackClips({
    ...track,
    clips: hydrated,
    midiData: {
      ...track.midiData ?? createEmptyMidiData(),
      clips: hydrated
    }
  });
}
async function extractAudioFolder(zip, destRoot) {
  const audioFolder = zip.folder("audio");
  if (!audioFolder) {
    return;
  }
  await mkdir(join(destRoot, "audio"), { recursive: true });
  const entries = Object.keys(zip.files).filter((name) => name.startsWith("audio/") && !zip.files[name].dir);
  for (const name of entries) {
    const entry = zip.file(name);
    if (!entry) {
      continue;
    }
    const buf = Buffer.from(await entry.async("arraybuffer"));
    const target = join(destRoot, name);
    await mkdir(dirname(target), { recursive: true });
    await writeFile(target, buf);
  }
}
function collectMissingAudio(tracks, extractRoot) {
  const missing = [];
  for (const track of tracks) {
    if (track.source && track.source.startsWith("audio/")) {
      const absolute = join(extractRoot, track.source);
      if (!existsSync(absolute)) {
        missing.push({
          clipId: track.id,
          originalName: basename(track.source)
        });
      }
    }
    for (const clip of getTrackClips(track)) {
      if (clip.kind !== "audio" || !clip.audioSource || !clip.audioSource.startsWith("audio/")) {
        continue;
      }
      const absolute = join(extractRoot, clip.audioSource);
      if (!existsSync(absolute)) {
        missing.push({
          clipId: clip.id,
          originalName: basename(clip.audioSource)
        });
      }
    }
  }
  return missing;
}
function resolveSourcesAfterExtract(project, extractRoot) {
  const tracks = project.tracks.map((track) => {
    let next = track;
    if (track.source && track.source.startsWith("audio/")) {
      const absolute = join(extractRoot, track.source);
      next = {
        ...next,
        source: existsSync(absolute) ? absolute : track.source
      };
    }
    const clips = getTrackClips(next);
    if (clips.some((c) => c.kind === "audio" && c.audioSource)) {
      const resolvedClips = clips.map((clip) => {
        if (clip.kind !== "audio" || !clip.audioSource || !clip.audioSource.startsWith("audio/")) {
          return clip;
        }
        const absolute = join(extractRoot, clip.audioSource);
        return {
          ...clip,
          audioSource: existsSync(absolute) ? absolute : clip.audioSource
        };
      });
      next = {
        ...next,
        clips: resolvedClips,
        midiData: {
          ...next.midiData ?? createEmptyMidiData(),
          clips: resolvedClips
        }
      };
    }
    return next;
  });
  return {
    ...project,
    tracks
  };
}
async function readExistingHistory(zip) {
  const entries = Object.keys(zip.files).filter(
    (name) => name.startsWith(`${HISTORY_FOLDER}/`) && name.endsWith(".json") && !zip.files[name].dir
  );
  const rows = [];
  for (const name of entries.sort()) {
    const file = zip.file(name);
    if (!file) {
      continue;
    }
    rows.push({
      name,
      data: await file.async("string")
    });
  }
  return rows;
}
async function attachRotatingHistory(zip, existingRows, snapshotPayload) {
  const historyFileName = `${HISTORY_FOLDER}/${Date.now()}.json`;
  const combined = [
    ...existingRows,
    { name: historyFileName, data: snapshotPayload }
  ];
  const sorted = combined.sort((a, b) => {
    const ta = historyTimestampFromFilename(a.name);
    const tb = historyTimestampFromFilename(b.name);
    if (ta !== null && tb !== null && ta !== tb) {
      return ta - tb;
    }
    return a.name.localeCompare(b.name);
  });
  const kept = sorted.slice(-10);
  for (const row of kept) {
    zip.file(row.name, row.data);
  }
}
function historyTimestampFromFilename(pathName) {
  const base = basename(pathName, ".json");
  const n = Number(base);
  return Number.isFinite(n) ? n : null;
}
function autosavePathForProject(projectPath) {
  return `${projectPath}~`;
}
async function writeAutosaveCopy(project, projectPath) {
  await saveProject(project, projectPath, { appendHistorySnapshot: false }, autosavePathForProject(projectPath));
}
async function listZipHistory(projectPath) {
  const archive = await readFile(projectPath);
  const zip = await JSZip.loadAsync(archive);
  const entries = Object.keys(zip.files).filter(
    (name) => name.startsWith(`${HISTORY_FOLDER}/`) && name.endsWith(".json") && !zip.files[name].dir
  );
  const rows = [];
  for (const name of entries.sort()) {
    const base = basename(name, ".json");
    const ms = historyTimestampFromFilename(name);
    rows.push({
      fileName: name,
      timestamp: ms !== null ? new Date(ms).toISOString() : base,
      label: ms !== null ? new Date(ms).toLocaleString(void 0, { dateStyle: "medium", timeStyle: "short" }) : humanizeHistoryLabel(base)
    });
  }
  return rows.sort((a, b) => {
    const ta = historyTimestampFromFilename(a.fileName);
    const tb = historyTimestampFromFilename(b.fileName);
    if (ta !== null && tb !== null) {
      return ta - tb;
    }
    return a.fileName.localeCompare(b.fileName);
  });
}
function humanizeHistoryLabel(isoLike) {
  const d = new Date(isoLike);
  if (!Number.isNaN(d.getTime())) {
    return d.toLocaleString(void 0, { dateStyle: "medium", timeStyle: "short" });
  }
  return isoLike;
}
async function readHistorySnapshot(projectPath, historyFileName) {
  const archive = await readFile(projectPath);
  const zip = await JSZip.loadAsync(archive);
  const file = zip.file(historyFileName);
  if (!file) {
    throw new Error(`History entry missing: ${historyFileName}`);
  }
  const parsed = JSON.parse(await file.async("string"));
  if (!isPlainObject(parsed.project)) {
    throw new Error("Invalid history snapshot payload.");
  }
  const inner = parsed.project;
  const tracksRaw = inner.tracks;
  if (!Array.isArray(tracksRaw)) {
    throw new Error("History snapshot missing tracks.");
  }
  const extractRoot = await mkdtemp(join(tmpdir(), "melodex-hist-"));
  await extractAudioFolder(zip, extractRoot);
  const tracks = tracksRaw.map((t, i) => validateTrack(t, i));
  const hydrated = hydrateCoreProject(inner, tracks, projectPath, {
    [INTERNAL_EXTRACT_KEY]: extractRoot
  });
  return resolveSourcesAfterExtract(hydrated, extractRoot);
}
function historySnapshotPayload(project) {
  const normalized = normalizeProject(structuredClone(project));
  return JSON.stringify(
    {
      savedAt: (/* @__PURE__ */ new Date()).toISOString(),
      project: normalized
    },
    null,
    2
  );
}
async function relinkAudioAsset(projectPath, clipOrTrackId, newSourceAbsolutePath) {
  const archive = await readFile(projectPath);
  const zip = await JSZip.loadAsync(archive);
  const trackIds = await resolveTrackOrder(zip);
  let targetTrackId = clipOrTrackId;
  if (!trackIds.includes(targetTrackId)) {
    let foundTrackId;
    for (const tid of trackIds) {
      const tf = zip.file(`tracks/${tid}.json`);
      if (!tf) {
        continue;
      }
      const parsed = JSON.parse(await tf.async("string"));
      const clips = Array.isArray(parsed.clips) ? parsed.clips : [];
      if (clips.some((c) => c.id === clipOrTrackId)) {
        foundTrackId = tid;
        break;
      }
    }
    if (!foundTrackId) {
      throw new Error("Could not find track or clip to relink.");
    }
    targetTrackId = foundTrackId;
  }
  const ext = extname(newSourceAbsolutePath) || ".wav";
  const logicalPath = join("audio", `${randomUUID()}${ext}`).replace(/\\/g, "/");
  zip.file(logicalPath, await readFile(newSourceAbsolutePath));
  const trackFile = zip.file(`tracks/${targetTrackId}.json`);
  if (!trackFile) {
    throw new Error(`Missing tracks/${targetTrackId}.json`);
  }
  const trackJson = JSON.parse(await trackFile.async("string"));
  trackJson.source = logicalPath;
  zip.file(`tracks/${targetTrackId}.json`, JSON.stringify(trackJson, null, 2));
  const buffer = await zip.generateAsync({
    type: "nodebuffer",
    compression: "DEFLATE",
    compressionOptions: { level: 6 }
  });
  await writeFile(projectPath, buffer);
  return loadProject(projectPath);
}
async function resolveTrackOrder(zip) {
  const modern = zip.file(PROJECT_JSON);
  if (modern) {
    const data2 = JSON.parse(await modern.async("string"));
    return Array.isArray(data2.trackOrder) ? data2.trackOrder : [];
  }
  const legacy = zip.file(LEGACY_MANIFEST);
  if (!legacy) {
    throw new Error("Invalid project archive: missing project manifest.");
  }
  const data = JSON.parse(await legacy.async("string"));
  if (!Array.isArray(data.tracks)) {
    return [];
  }
  return data.tracks.map((t, i) => {
    if (isPlainObject(t) && typeof t.id === "string") {
      return t.id;
    }
    throw new Error(`Legacy manifest track ${i + 1} is missing id.`);
  });
}
async function saveProject(project, filePath, options, explicitPath) {
  const targetPath = explicitPath ?? filePath ?? project.filePath;
  if (!targetPath) {
    throw new Error("A file path is required to save this project.");
  }
  const preservedExtract = typeof project.metadata[INTERNAL_EXTRACT_KEY] === "string" ? project.metadata[INTERNAL_EXTRACT_KEY] : void 0;
  const normalizedProject = normalizeProject({
    ...project,
    updatedAt: (/* @__PURE__ */ new Date()).toISOString(),
    filePath: targetPath
  });
  if (preservedExtract) {
    normalizedProject.metadata[INTERNAL_EXTRACT_KEY] = preservedExtract;
  }
  let previousZip = null;
  let existingHistory = [];
  if (existsSync(targetPath)) {
    try {
      const prevBuf = await readFile(targetPath);
      previousZip = await JSZip.loadAsync(prevBuf);
      existingHistory = await readExistingHistory(previousZip);
    } catch {
      previousZip = null;
    }
  }
  const zip = new JSZip();
  zip.folder("tracks");
  zip.folder("midi");
  zip.folder("audio");
  zip.folder("state");
  zip.folder(HISTORY_FOLDER);
  const projectDoc = buildProjectJson(normalizedProject);
  zip.file(PROJECT_JSON, JSON.stringify(projectDoc, null, 2));
  zip.file("state/mixer.json", JSON.stringify(mixerFromProject(normalizedProject), null, 2));
  const packagedTracks = [];
  for (const track of normalizedProject.tracks) {
    let nextTrack = await packageTrackAudio(zip, normalizedProject, track, previousZip);
    const { json, midiWrites } = serializeTrackForZip(nextTrack);
    for (const mw of midiWrites) {
      zip.file(mw.path, JSON.stringify({ notes: mw.notes }, null, 2));
    }
    zip.file(`tracks/${track.id}.json`, JSON.stringify(json, null, 2));
    packagedTracks.push(nextTrack);
  }
  const snapshotProject = {
    ...normalizedProject,
    tracks: packagedTracks
  };
  if (options?.appendHistorySnapshot) {
    const snap = historySnapshotPayload(snapshotProject);
    await attachRotatingHistory(zip, existingHistory, snap);
  } else {
    for (const row of existingHistory) {
      zip.file(row.name, row.data);
    }
  }
  const buffer = await zip.generateAsync({
    type: "nodebuffer",
    compression: "DEFLATE",
    compressionOptions: { level: 6 }
  });
  await mkdir(dirname(targetPath), { recursive: true });
  await writeFile(targetPath, buffer);
  return targetPath;
}
async function loadProject(filePath) {
  const archive = await readFile(filePath);
  const zip = await JSZip.loadAsync(archive);
  const modernFile = zip.file(PROJECT_JSON);
  const legacyFile = zip.file(LEGACY_MANIFEST);
  if (!modernFile && !legacyFile) {
    throw new Error("Invalid .musicproj archive: missing project.json or manifest.json.");
  }
  let coreRaw;
  try {
    coreRaw = JSON.parse(await (modernFile ?? legacyFile).async("string"));
  } catch {
    throw new Error("Invalid .musicproj archive: manifest is not valid JSON.");
  }
  if (!isPlainObject(coreRaw)) {
    throw new Error("Invalid project core payload.");
  }
  const version = assertString(coreRaw.version, "version");
  if (version !== PROJECT_VERSION && !isLegacyProject({ version })) {
    throw new Error(`Unsupported project version "${version}". Expected "${PROJECT_VERSION}".`);
  }
  const project = coreRaw;
  normalizeProjectVersion(project);
  const extractRoot = await mkdtemp(join(tmpdir(), "melodex-proj-"));
  await extractAudioFolder(zip, extractRoot);
  let mixer = null;
  const mixerFile = zip.file("state/mixer.json");
  if (mixerFile) {
    try {
      mixer = JSON.parse(await mixerFile.async("string"));
    } catch {
      mixer = null;
    }
  }
  let tracks = [];
  if (modernFile && Array.isArray(coreRaw.trackOrder)) {
    const order = coreRaw.trackOrder;
    tracks = await Promise.all(
      order.map(async (trackId, index) => {
        const trackFile = zip.file(`tracks/${trackId}.json`);
        if (!trackFile) {
          throw new Error(`Project archive is missing tracks/${trackId}.json.`);
        }
        let serializedTrack;
        try {
          serializedTrack = JSON.parse(await trackFile.async("string"));
        } catch {
          throw new Error(`Track file tracks/${trackId}.json is not valid JSON.`);
        }
        let hydratedTrack = validateTrack(serializedTrack, index);
        if (hydratedTrack.id !== trackId) {
          throw new Error(`Track file tracks/${trackId}.json does not match project.json order.`);
        }
        hydratedTrack = await loadMidiNotesForTrack(zip, hydratedTrack);
        return hydratedTrack;
      })
    );
  } else if (legacyFile && Array.isArray(coreRaw.tracks)) {
    tracks = await Promise.all(
      coreRaw.tracks.map(async (t, index) => {
        const base = validateTrack(t, index);
        const trackFile = zip.file(`tracks/${base.id}.json`);
        if (trackFile) {
          let serializedTrack;
          try {
            serializedTrack = JSON.parse(await trackFile.async("string"));
          } catch {
            throw new Error(`Track file tracks/${base.id}.json is not valid JSON.`);
          }
          let hydratedTrack = validateTrack(serializedTrack, index);
          if (hydratedTrack.id !== base.id) {
            throw new Error(`Track file tracks/${base.id}.json does not match the manifest.`);
          }
          hydratedTrack = await loadMidiNotesForTrack(zip, hydratedTrack);
          return hydratedTrack;
        }
        return loadMidiNotesForTrack(zip, base);
      })
    );
  } else {
    throw new Error("Project archive is missing track manifest data.");
  }
  tracks = applyMixerState(tracks, mixer);
  const missing = collectMissingAudio(tracks, extractRoot);
  let hydrated = hydrateCoreProject(coreRaw, tracks, filePath, {
    [INTERNAL_EXTRACT_KEY]: extractRoot,
    ...missing.length > 0 ? { [MISSING_AUDIO_KEY]: missing } : {}
  });
  hydrated = resolveSourcesAfterExtract(hydrated, extractRoot);
  return hydrated;
}
async function createNewProject(name, bpm = DEFAULT_BPM, key = DEFAULT_KEY, timeSignature = DEFAULT_TIME_SIGNATURE) {
  const now = (/* @__PURE__ */ new Date()).toISOString();
  return normalizeProject({
    id: randomUUID(),
    name: name.trim() || "Untitled Project",
    createdAt: now,
    updatedAt: now,
    bpm,
    key,
    timeSignature,
    arrangement: [
      { id: "section-1-intro", type: "intro", startBar: 1, length: 4 },
      { id: "section-2-verse", type: "verse", startBar: 5, length: 8 },
      { id: "section-3-chorus", type: "chorus", startBar: 13, length: 8 },
      { id: "section-4-outro", type: "outro", startBar: 21, length: 4 }
    ],
    tracks: [],
    metadata: {
      template: "default",
      style: "lofi",
      sceneLabels: ["intro", "verse", "chorus", "bridge", "outro"]
    },
    durationBars: DEFAULT_DURATION_BARS,
    auxBuses: defaultAuxBuses()
  });
}
function ensureMusicprojPath(filePath) {
  const trimmed = filePath.trim();
  if (trimmed.toLowerCase().endsWith(".musicproj")) {
    return trimmed;
  }
  return `${trimmed}.musicproj`;
}
function musicprojStem(filePath) {
  const base = basename(ensureMusicprojPath(filePath));
  const lower = base.toLowerCase();
  if (!lower.endsWith(".musicproj")) {
    return base.trim();
  }
  return base.slice(0, -".musicproj".length).trim();
}
async function createAndSaveNewProject(filePath, options) {
  const targetPath = ensureMusicprojPath(filePath);
  const name = musicprojStem(targetPath);
  if (!name) {
    throw new Error("Project name cannot be empty.");
  }
  const created = await createNewProject(
    name,
    options?.bpm,
    options?.key,
    options?.timeSignature
  );
  const withPath = { ...created, name, filePath: targetPath };
  await saveProject(withPath, targetPath, { appendHistorySnapshot: false });
  return loadProject(targetPath);
}
class AudioAnalysisService {
  constructor(emitProgress) {
    this.emitProgress = emitProgress;
  }
  emitProgress;
  PROGRESS_START = 0;
  PROGRESS_END = 25;
  async analyze(input) {
    this.emitStep("Starting audio analysis...", this.PROGRESS_START);
    await this.delay(150);
    const absolutePath = this.resolveFilePath(input.filePath);
    this.emitStep("Loading audio file...", 5);
    await this.delay(100);
    this.emitStep("Running Python analysis service...", 8);
    const pythonResult = await this.runPythonAnalysis(absolutePath);
    this.emitStep(`Tempo: ${pythonResult.bpm} BPM`, 15);
    await this.delay(80);
    this.emitStep(`Key: ${pythonResult.key}`, 18);
    await this.delay(80);
    this.emitStep(`Detected ${pythonResult.beats.length} beats`, 21);
    await this.delay(80);
    const waveformData = this.generateWaveformData(pythonResult.duration);
    this.emitStep("Analysis complete", this.PROGRESS_END);
    return {
      bpm: pythonResult.bpm,
      key: pythonResult.key,
      beats: pythonResult.beats,
      bars: pythonResult.bars,
      duration: pythonResult.duration,
      sampleRate: pythonResult.sampleRate,
      waveformData
    };
  }
  resolveFilePath(relativePath) {
    const documentsPath = app.getPath("documents");
    return resolve(documentsPath, "Melodex", relativePath);
  }
  getPythonScriptPath() {
    const isDev = !app.isPackaged;
    return isDev ? join(process.cwd(), "services", "audio-analysis", "main.py") : join(process.resourcesPath ?? "", "services", "audio-analysis", "main.py");
  }
  runPythonAnalysis(filePath) {
    return new Promise((resolve2, reject) => {
      const pythonScript = this.getPythonScriptPath();
      const python = spawn("python3", [pythonScript], {
        stdio: ["pipe", "pipe", "pipe"]
      });
      let stdout = "";
      let stderr = "";
      python.stdout.on("data", (data) => {
        stdout += data.toString();
      });
      python.stderr.on("data", (data) => {
        stderr += data.toString();
      });
      python.on("error", (error) => {
        reject(new Error(`Failed to spawn Python: ${error.message}`));
      });
      python.on("close", (code) => {
        if (code !== 0 && stderr) {
          console.error("[AudioAnalysisService] Python stderr:", stderr);
        }
        if (code !== 0) {
          reject(new Error(`Python process exited with code ${code}`));
          return;
        }
        const trimmed = stdout.trim();
        if (!trimmed) {
          reject(new Error("Python returned empty output"));
          return;
        }
        try {
          const result = JSON.parse(trimmed);
          if ("error" in result) {
            reject(new Error(`Python error: ${JSON.stringify(result)}`));
            return;
          }
          resolve2(result);
        } catch (parseError) {
          reject(new Error(`Failed to parse Python output: ${parseError}`));
        }
      });
      python.stdin.write(JSON.stringify({ filePath }));
      python.stdin.end();
    });
  }
  generateWaveformData(duration) {
    const samplesPerSecond = 10;
    const totalSamples = Math.ceil(duration * samplesPerSecond);
    const data = [];
    for (let i = 0; i < totalSamples; i++) {
      const t = i / totalSamples;
      const envelope = Math.sin(Math.PI * t);
      const noise = Math.random() * 0.3 + 0.7;
      data.push(roundTo(envelope * noise, 2));
    }
    return data;
  }
  emitStep(message, progress) {
    this.emitProgress({
      stage: "analysis",
      message,
      progress: Math.min(progress, this.PROGRESS_END)
    });
  }
  delay(ms) {
    return new Promise((resolve2) => setTimeout(resolve2, ms));
  }
}
function roundTo(value, decimals) {
  const factor = Math.pow(10, decimals);
  return Math.round(value * factor) / factor;
}
class StemSeparationService {
  constructor(emitProgress) {
    this.emitProgress = emitProgress;
  }
  emitProgress;
  PROGRESS_START = 25;
  PROGRESS_END = 50;
  async separate(input, outputDir) {
    this.emitStep("Loading audio for separation...", this.PROGRESS_START);
    const absolutePath = this.resolveFilePath(input.filePath);
    const absoluteOutputDir = this.resolveOutputPath(outputDir);
    console.log("[StemSeparationService] Input file:", absolutePath);
    console.log("[StemSeparationService] Output directory:", absoluteOutputDir);
    console.log("[StemSeparationService] File exists:", existsSync(absolutePath));
    if (!existsSync(absolutePath)) {
      throw new Error(`Input file not found: ${absolutePath}`);
    }
    await this.checkDemucsInstalled();
    this.emitStep("Starting Demucs separation...", 5);
    const pythonResult = await this.runDemucs(absolutePath, absoluteOutputDir);
    console.log("[StemSeparationService] Demucs result:", pythonResult);
    this.validateStemPaths(pythonResult);
    this.emitStep("Separation complete", this.PROGRESS_END);
    return {
      drumsPath: pythonResult.drums,
      bassPath: pythonResult.bass,
      vocalsPath: pythonResult.vocals,
      otherPath: pythonResult.other
    };
  }
  async checkDemucsInstalled() {
    return new Promise((resolve2, reject) => {
      const python = spawn("python3", ["-c", "import demucs; print(demucs.__version__)"], {
        stdio: ["pipe", "pipe", "pipe"]
      });
      let stderr = "";
      let stdout = "";
      python.stdout.on("data", (data) => {
        stdout += data.toString();
      });
      python.stderr.on("data", (data) => {
        stderr += data.toString();
      });
      python.on("error", (error) => {
        reject(new Error(
          `Demucs is not installed. Please install it with:
  pip install demucs
Error: ${error.message}`
        ));
      });
      python.on("close", (code) => {
        if (code !== 0) {
          reject(new Error(
            `Demucs is not installed or failed to import.
Please install with: pip install demucs
Error: ${stderr.trim() || "Unknown error"}`
          ));
        } else {
          console.log("[StemSeparationService] Demucs version:", stdout.trim());
          resolve2();
        }
      });
    });
  }
  validateStemPaths(result) {
    const missing = [];
    const checks = [
      ["drums", result.drums],
      ["bass", result.bass],
      ["vocals", result.vocals],
      ["other", result.other]
    ];
    for (const [name, path2] of checks) {
      if (!path2) {
        missing.push(name);
      } else if (!existsSync(path2)) {
        missing.push(`${name} (file not found: ${path2})`);
      }
    }
    if (missing.length > 0) {
      throw new Error(
        `Stem separation completed but some stems are missing: ${missing.join(", ")}
Please check that Demucs generated the files correctly.`
      );
    }
    console.log("[StemSeparationService] All stems validated:", {
      drums: result.drums,
      bass: result.bass,
      vocals: result.vocals,
      other: result.other
    });
  }
  resolveFilePath(relativePath) {
    if (relativePath.startsWith("/")) {
      return relativePath;
    }
    if (relativePath.includes(":")) {
      return relativePath;
    }
    const cwdPath = resolve(process.cwd(), relativePath);
    if (existsSync(cwdPath)) {
      return cwdPath;
    }
    const documentsPath = app.getPath("documents");
    return resolve(documentsPath, "Melodex", relativePath);
  }
  resolveOutputPath(outputDir) {
    if (outputDir.startsWith("/")) {
      return outputDir;
    }
    return resolve(process.cwd(), outputDir);
  }
  getPythonScriptPath() {
    const isDev = !app.isPackaged;
    return isDev ? join(process.cwd(), "services", "stem-separation", "main.py") : join(process.resourcesPath ?? "", "services", "stem-separation", "main.py");
  }
  runDemucs(filePath, outputDir) {
    return new Promise((resolve2, reject) => {
      const pythonScript = this.getPythonScriptPath();
      console.log("[StemSeparationService] Python script:", pythonScript);
      const python = spawn("python3", [pythonScript], {
        stdio: ["pipe", "pipe", "pipe"]
      });
      let stdout = "";
      let stderr = "";
      let lastProgress = 0;
      python.stdout.on("data", (data) => {
        const lines = data.toString().split("\n");
        for (const line of lines) {
          const trimmed = line.trim();
          if (!trimmed || !trimmed.startsWith("{")) continue;
          try {
            const event = JSON.parse(trimmed);
            console.log("[StemSeparationService] Python event:", event.type, event.message);
            if (event.type === "progress") {
              const mappedProgress = this.mapProgress(event.progress);
              if (mappedProgress > lastProgress) {
                this.emitStep(event.message, mappedProgress);
                lastProgress = mappedProgress;
              }
            } else if (event.type === "complete" && event.stems) {
              stdout = JSON.stringify(event.stems);
            } else if (event.type === "error") {
              console.error("[StemSeparationService] Python error:", event.message);
              reject(new Error(`Demucs separation failed: ${event.message}`));
            }
          } catch {
          }
        }
      });
      python.stderr.on("data", (data) => {
        const chunk = data.toString();
        stderr += chunk;
        console.log("[StemSeparationService] Python stderr:", chunk.trim().substring(0, 200));
      });
      python.on("error", (error) => {
        reject(new Error(`Failed to spawn Python: ${error.message}`));
      });
      python.on("close", (code) => {
        console.log("[StemSeparationService] Python process closed with code:", code);
        if (code !== 0) {
          const errorMsg = stderr || `Python process exited with code ${code}`;
          console.error("[StemSeparationService] Python stderr output:", errorMsg.substring(0, 500));
          reject(new Error(`Demucs separation failed with code ${code}: ${errorMsg.substring(0, 300)}`));
          return;
        }
        if (!stdout) {
          reject(new Error("No stem results received from Python. Stderr: " + stderr.substring(0, 200)));
          return;
        }
        try {
          const result = JSON.parse(stdout);
          resolve2(result);
        } catch (parseError) {
          reject(new Error(`Failed to parse stem results: ${parseError}. Stdout: ${stdout.substring(0, 200)}`));
        }
      });
      const request = JSON.stringify({
        filePath,
        outputDir,
        model: "htdemucs"
      });
      console.log("[StemSeparationService] Sending request to Python");
      python.stdin.write(request);
      python.stdin.end();
    });
  }
  mapProgress(pythonProgress) {
    const start = this.PROGRESS_START;
    const range = this.PROGRESS_END - this.PROGRESS_START;
    return Math.round(start + pythonProgress / 100 * range);
  }
  emitStep(message, progress) {
    this.emitProgress({
      stage: "separation",
      message,
      progress: Math.min(progress, this.PROGRESS_END)
    });
  }
}
class MidiTranscriptionService {
  constructor(emitProgress) {
    this.emitProgress = emitProgress;
  }
  emitProgress;
  PROGRESS_START = 50;
  PROGRESS_END = 75;
  async transcribe(input, stems) {
    this.emitStep("Preparing MIDI transcription...", this.PROGRESS_START);
    await this.delay(150);
    const stemsInput = {};
    if (stems.drumsPath) stemsInput.drums = this.resolvePath(stems.drumsPath);
    if (stems.bassPath) stemsInput.bass = this.resolvePath(stems.bassPath);
    if (stems.vocalsPath) stemsInput.vocals = this.resolvePath(stems.vocalsPath);
    if (stems.otherPath) stemsInput.other = this.resolvePath(stems.otherPath);
    console.log("[MidiTranscriptionService] Stem paths:");
    for (const [key, path2] of Object.entries(stemsInput)) {
      const exists = existsSync(path2);
      console.log(`  ${key}: ${path2} (exists: ${exists})`);
      if (!exists) {
        throw new Error(`Stem file not found: ${path2}`);
      }
    }
    const pythonResult = await this.runPythonTranscription(stemsInput);
    console.log("[MidiTranscriptionService] Received transcription results:", {
      drums: pythonResult?.drums?.length ?? 0,
      bass: pythonResult?.bass?.length ?? 0,
      vocals: pythonResult?.vocals?.length ?? 0,
      other: pythonResult?.other?.length ?? 0
    });
    this.emitStep("Transcription complete", this.PROGRESS_END);
    return {
      drumsNotes: pythonResult.drums ?? [],
      bassNotes: pythonResult.bass ?? [],
      vocalNotes: pythonResult.vocals ?? [],
      harmonyNotes: pythonResult.other ?? []
    };
  }
  resolvePath(stemPath) {
    if (!stemPath) return stemPath;
    if (stemPath.startsWith("/")) return stemPath;
    return resolve(process.cwd(), stemPath);
  }
  getPythonScriptPath() {
    const isDev = !app.isPackaged;
    return isDev ? join(process.cwd(), "services", "midi-transcription", "main.py") : join(process.resourcesPath ?? "", "services", "midi-transcription", "main.py");
  }
  async runPythonTranscription(stems) {
    return new Promise((resolve2, reject) => {
      const pythonScript = this.getPythonScriptPath();
      console.log("[MidiTranscriptionService] Python script path:", pythonScript);
      const python = spawn("python3", [pythonScript], {
        stdio: ["pipe", "pipe", "pipe"]
      });
      let stdout = "";
      let stderr = "";
      let lastProgress = this.PROGRESS_START;
      let finalResult = null;
      python.stdout.on("data", (data) => {
        const chunk = data.toString();
        stdout += chunk;
        const lines = stdout.split("\n");
        stdout = lines.pop() ?? "";
        for (const line of lines) {
          const trimmed = line.trim();
          if (!trimmed) continue;
          if (!trimmed.startsWith("{")) {
            console.log("[MidiTranscriptionService] Non-JSON output:", trimmed.substring(0, 100));
            continue;
          }
          try {
            const parsed = JSON.parse(trimmed);
            console.log("[MidiTranscriptionService] Python event:", parsed.type, "-", parsed.message ?? "");
            if (parsed.type === "progress") {
              const mappedProgress = this.mapProgress(parsed.progress ?? 0);
              if (mappedProgress > lastProgress) {
                this.emitStep(parsed.message ?? "Processing...", mappedProgress);
                lastProgress = mappedProgress;
              }
            } else if (parsed.type === "complete" && parsed.results) {
              finalResult = parsed.results;
            } else if (parsed.type === "error") {
              console.error("[MidiTranscriptionService] Python error event:", parsed.message);
            }
          } catch (parseError) {
            console.warn("[MidiTranscriptionService] Failed to parse JSON:", trimmed.substring(0, 100));
          }
        }
      });
      python.stderr.on("data", (data) => {
        const chunk = data.toString();
        stderr += chunk;
        console.log("[MidiTranscriptionService] Python stderr:", chunk.trim().substring(0, 200));
      });
      python.on("error", (error) => {
        console.error("[MidiTranscriptionService] Failed to spawn Python:", error.message);
        reject(new Error(`Failed to spawn Python: ${error.message}`));
      });
      python.on("close", (code) => {
        console.log("[MidiTranscriptionService] Python process closed with code:", code);
        if (stderr) {
          console.log("[MidiTranscriptionService] Python stderr output:", stderr.substring(0, 500));
        }
        if (finalResult) {
          resolve2(finalResult);
          return;
        }
        if (code !== 0 || !finalResult) {
          const errorMsg = stderr || `Python process exited with code ${code}`;
          console.error("[MidiTranscriptionService] Transcription failed:", errorMsg);
          reject(new Error(`Transcription failed: ${errorMsg}`));
          return;
        }
        resolve2(finalResult);
      });
      const request = JSON.stringify({
        stems,
        outputDir: "/tmp/melodex-midi"
      });
      console.log("[MidiTranscriptionService] Sending request to Python");
      python.stdin.write(request);
      python.stdin.end();
    });
  }
  mapProgress(pythonProgress) {
    const start = this.PROGRESS_START;
    const range = this.PROGRESS_END - this.PROGRESS_START;
    return Math.round(start + pythonProgress / 100 * range);
  }
  emitStep(message, progress) {
    this.emitProgress({
      stage: "transcription",
      message,
      progress: Math.min(progress, this.PROGRESS_END)
    });
  }
  delay(ms) {
    return new Promise((resolve2) => setTimeout(resolve2, ms));
  }
}
class ProjectCreationService {
  constructor(emitProgress) {
    this.emitProgress = emitProgress;
  }
  emitProgress;
  PROGRESS_START = 26;
  PROGRESS_END = 30;
  async createProject(analysis, originalFilePath) {
    this.emitStep(`Creating project: ${analysis.bpm} BPM in ${analysis.key}`, this.PROGRESS_START);
    await this.delay(100);
    const projectName = this.extractProjectName(originalFilePath);
    const project = await createNewProject(projectName, analysis.bpm, analysis.key);
    this.emitStep("Project created with detected settings", this.PROGRESS_END);
    return project;
  }
  extractProjectName(filePath) {
    const fileName = filePath.split("/").pop() ?? "Imported Audio";
    const nameWithoutExt = fileName.replace(/\.[^.]+$/, "");
    const formatted = nameWithoutExt.replace(/[_-]+/g, " ").replace(/\b\w/g, (c) => c.toUpperCase()).trim();
    return formatted || "Imported Audio";
  }
  emitStep(message, progress) {
    this.emitProgress({
      stage: "project_build",
      message,
      progress: Math.min(progress, this.PROGRESS_END)
    });
  }
  delay(ms) {
    return new Promise((resolve2) => setTimeout(resolve2, ms));
  }
}
class RemixProjectBuilder {
  constructor(emitProgress) {
    this.emitProgress = emitProgress;
  }
  emitProgress;
  PROGRESS_START = 75;
  PROGRESS_END = 99;
  async build(input, analysis, stems, transcription, musicProject) {
    console.log("[RemixProjectBuilder] Building project from stems");
    console.log("[RemixProjectBuilder] Audio duration:", input.duration, "seconds");
    console.log("[RemixProjectBuilder] Stem paths:", stems);
    const totalBars = this.calculateTotalBars(input.duration, analysis.bpm);
    console.log("[RemixProjectBuilder] Total bars:", totalBars);
    this.emitStep("Creating project structure...", this.PROGRESS_START);
    await this.delay(50);
    const arrangement = this.generateArrangement(totalBars);
    console.log("[RemixProjectBuilder] Generated arrangement:", arrangement.map((s) => `${s.type}(bar ${s.startBar}-${s.startBar + s.length - 1})`).join(", "));
    const projectWithArrangement = {
      ...musicProject,
      arrangement,
      durationBars: totalBars
    };
    this.emitStep("Adding tracks...", 80);
    const tracks = this.createTracks(stems, projectWithArrangement);
    this.emitStep("Arranging sections...", 85);
    await this.delay(50);
    this.emitStep("Applying detected tempo...", 90);
    await this.delay(50);
    this.emitStep("Finalizing project...", 95);
    const builtProject = {
      ...projectWithArrangement,
      tracks,
      updatedAt: (/* @__PURE__ */ new Date()).toISOString()
    };
    const normalizedProject = syncProjectTracks(builtProject);
    console.log("[RemixProjectBuilder] Created project with tracks:", normalizedProject.tracks.length);
    for (const track of normalizedProject.tracks) {
      console.log(`  Track: ${track.name} (${track.type})`, {
        id: track.id,
        userCreated: track.userCreated,
        source: track.source,
        clips: track.clips?.length ?? 0,
        midiData: track.midiData ? {
          clips: track.midiData.clips?.length ?? 0,
          hasSections: !!track.midiData.sections
        } : null
      });
    }
    this.emitStep(`Project built: ${normalizedProject.tracks.length} tracks`, this.PROGRESS_END);
    return normalizedProject;
  }
  calculateTotalBars(durationSeconds, bpm) {
    const beatsPerBar = 4;
    const totalBeats = durationSeconds * bpm / 60;
    const totalBars = Math.ceil(totalBeats / beatsPerBar);
    return Math.max(totalBars, 8);
  }
  generateArrangement(totalBars) {
    const sections = [];
    let currentBar = 1;
    const introLength = Math.min(8, Math.ceil(totalBars * 0.1));
    sections.push({
      id: randomUUID(),
      type: "intro",
      startBar: currentBar,
      length: introLength
    });
    currentBar += introLength;
    const verseLength = Math.min(16, Math.ceil(totalBars * 0.2));
    while (currentBar + verseLength <= totalBars && currentBar < totalBars) {
      sections.push({
        id: randomUUID(),
        type: "verse",
        startBar: currentBar,
        length: Math.min(verseLength, totalBars - currentBar)
      });
      currentBar += verseLength;
      if (currentBar >= totalBars) break;
      const chorusLength = Math.min(16, Math.ceil(totalBars * 0.25));
      sections.push({
        id: randomUUID(),
        type: "chorus",
        startBar: currentBar,
        length: Math.min(chorusLength, totalBars - currentBar)
      });
      currentBar += chorusLength;
    }
    if (currentBar < totalBars) {
      sections.push({
        id: randomUUID(),
        type: "outro",
        startBar: currentBar,
        length: totalBars - currentBar + 1
      });
    }
    return sections;
  }
  createTracks(stems, project) {
    const tracks = [];
    if (stems.drumsPath && existsSync(stems.drumsPath)) {
      tracks.push(this.createStemTrack("Drums", "drums", stems.drumsPath, "#ff7a59", project));
    }
    if (stems.bassPath && existsSync(stems.bassPath)) {
      tracks.push(this.createStemTrack("Bass", "bass", stems.bassPath, "#58d5ff", project));
    }
    if (stems.otherPath && existsSync(stems.otherPath)) {
      tracks.push(this.createStemTrack("Piano", "piano", stems.otherPath, "#ffd166", project));
    }
    if (stems.vocalsPath && existsSync(stems.vocalsPath)) {
      tracks.push(this.createStemTrack("Vocals", "vocals", stems.vocalsPath, "#ff9ecf", project));
    }
    return tracks;
  }
  createStemTrack(name, type, stemPath, color, project) {
    const trackId = randomUUID();
    const introSection = project.arrangement.find((s) => s.type === "intro");
    const totalLength = project.arrangement.reduce((sum, s) => sum + s.length, 0);
    const sections = {};
    for (const section of project.arrangement) {
      sections[section.type] = { enabled: true };
    }
    const clip = {
      id: randomUUID(),
      trackId,
      sectionId: introSection?.id ?? "section-intro",
      startBar: 1,
      length: totalLength,
      lengthBars: totalLength,
      barStart: 1,
      barLength: totalLength,
      section: "intro",
      pattern: "audio",
      notes: [],
      updatedAt: (/* @__PURE__ */ new Date()).toISOString()
    };
    return {
      id: trackId,
      name,
      type,
      clips: [clip],
      source: stemPath,
      color,
      volume: 1,
      pan: 0,
      muted: false,
      solo: false,
      userCreated: false,
      midiData: {
        clips: [clip],
        sections
      }
    };
  }
  emitStep(message, progress) {
    this.emitProgress({
      stage: "project_build",
      message,
      progress: Math.min(progress, this.PROGRESS_END)
    });
  }
  delay(ms) {
    return new Promise((resolve2) => setTimeout(resolve2, ms));
  }
}
async function runRemixPipeline(input, browserWindow) {
  const emitProgress = (event) => {
    browserWindow.webContents.send(IPC_CHANNELS.audioRemixProgress, event);
  };
  try {
    console.log("[Pipeline] Starting remix pipeline for:", input.filePath);
    const analysisService = new AudioAnalysisService(emitProgress);
    const analysis = await analysisService.analyze(input);
    console.log("[Pipeline] Analysis complete, bpm:", analysis.bpm, "key:", analysis.key);
    const projectService = new ProjectCreationService(emitProgress);
    const musicProject = await projectService.createProject(analysis, input.filePath);
    console.log("[Pipeline] Project created, id:", musicProject.id);
    const separationService = new StemSeparationService(emitProgress);
    const stemsOutputDir = "separated_stems";
    const stems = await separationService.separate(input, stemsOutputDir);
    console.log("[Pipeline] Stems separated");
    const transcriptionService = new MidiTranscriptionService(emitProgress);
    const transcription = await transcriptionService.transcribe(input, stems);
    console.log("[Pipeline] Transcription complete, notes:", {
      drums: transcription.drumsNotes.length,
      bass: transcription.bassNotes.length,
      vocal: transcription.vocalNotes.length,
      harmony: transcription.harmonyNotes.length
    });
    const builderService = new RemixProjectBuilder(emitProgress);
    const builtProject = await builderService.build(input, analysis, stems, transcription, musicProject);
    console.log("[Pipeline] Project built with tracks:", builtProject.tracks.length);
    emitProgress({
      stage: "project_build",
      message: `Done! ${analysis.bpm} BPM in ${analysis.key}`,
      progress: 100
    });
    return builtProject;
  } catch (error) {
    const message = error instanceof Error ? error.message : "Pipeline failed";
    console.error("[Pipeline] Error:", message);
    emitProgress({
      stage: "project_build",
      message: `Error: ${message}`,
      progress: 0
    });
    return null;
  }
}
const DEFAULT_USER_PREFERENCES = {
  autosaveDelayMs: 6e4,
  confirmAutosaveRestore: true,
  midiInputDeviceId: null,
  exportDefaults: {
    codec: "wav24",
    mode: "both",
    loudnessTarget: "streaming"
  },
  rememberLastExportLocation: false,
  newProject: {
    bpm: 85,
    key: "A Minor",
    timeSignature: "4/4"
  },
  plannerProvider: "anthropic",
  plannerModel: null,
  llmComposerEnabled: false
};
const AUTOSAVE_ALLOWED = /* @__PURE__ */ new Set([15e3, 6e4, 3e5]);
const CODEC_ALLOWED = /* @__PURE__ */ new Set(["wav24", "mp3", "flac"]);
const MODE_ALLOWED = /* @__PURE__ */ new Set(["stems", "stereo_mix", "both", "midi"]);
const LOUDNESS_ALLOWED = /* @__PURE__ */ new Set(["streaming", "club", "off"]);
const TIME_SIGNATURE_ALLOWED = /* @__PURE__ */ new Set(["4/4", "3/4", "6/8", "2/4", "5/4", "7/8"]);
const KEY_ALLOWED = /* @__PURE__ */ new Set([
  "C Major",
  "G Major",
  "D Major",
  "A Major",
  "E Major",
  "F Major",
  "Bb Major",
  "A Minor",
  "E Minor",
  "D Minor",
  "B Minor",
  "C Minor",
  "F# Minor"
]);
[...KEY_ALLOWED];
[...TIME_SIGNATURE_ALLOWED];
function asRecord(value) {
  if (!value || typeof value !== "object" || Array.isArray(value)) {
    return null;
  }
  return value;
}
function clampBpm(value) {
  const n = typeof value === "number" ? value : Number(value);
  if (!Number.isFinite(n)) {
    return DEFAULT_USER_PREFERENCES.newProject.bpm;
  }
  return Math.max(20, Math.min(300, Math.round(n)));
}
function parseAutosaveDelay(value) {
  if (value === null) {
    return null;
  }
  const n = typeof value === "number" ? value : Number(value);
  if (AUTOSAVE_ALLOWED.has(n)) {
    return n;
  }
  return DEFAULT_USER_PREFERENCES.autosaveDelayMs;
}
function parseMidiInputId(value) {
  if (value === null) {
    return null;
  }
  if (typeof value === "string" && value.trim().length > 0) {
    return value.trim();
  }
  return DEFAULT_USER_PREFERENCES.midiInputDeviceId;
}
function parseNewProject(value) {
  const row = asRecord(value);
  const key = typeof row?.key === "string" && KEY_ALLOWED.has(row.key) ? row.key : DEFAULT_USER_PREFERENCES.newProject.key;
  const timeSignature = typeof row?.timeSignature === "string" && TIME_SIGNATURE_ALLOWED.has(row.timeSignature) ? row.timeSignature : DEFAULT_USER_PREFERENCES.newProject.timeSignature;
  return {
    bpm: clampBpm(row?.bpm),
    key,
    timeSignature
  };
}
function parseExportDefaults(value) {
  const row = asRecord(value);
  const codec = typeof row?.codec === "string" && CODEC_ALLOWED.has(row.codec) ? row.codec : DEFAULT_USER_PREFERENCES.exportDefaults.codec;
  const mode = typeof row?.mode === "string" && MODE_ALLOWED.has(row.mode) ? row.mode : DEFAULT_USER_PREFERENCES.exportDefaults.mode;
  const loudnessTarget = typeof row?.loudnessTarget === "string" && LOUDNESS_ALLOWED.has(row.loudnessTarget) ? row.loudnessTarget : DEFAULT_USER_PREFERENCES.exportDefaults.loudnessTarget;
  return { codec, mode, loudnessTarget };
}
function mergeUserPreferences(stored) {
  const row = asRecord(stored);
  if (!row) {
    return { ...DEFAULT_USER_PREFERENCES, exportDefaults: { ...DEFAULT_USER_PREFERENCES.exportDefaults }, newProject: { ...DEFAULT_USER_PREFERENCES.newProject } };
  }
  return {
    autosaveDelayMs: parseAutosaveDelay(row.autosaveDelayMs),
    confirmAutosaveRestore: typeof row.confirmAutosaveRestore === "boolean" ? row.confirmAutosaveRestore : DEFAULT_USER_PREFERENCES.confirmAutosaveRestore,
    midiInputDeviceId: parseMidiInputId(row.midiInputDeviceId),
    exportDefaults: parseExportDefaults(row.exportDefaults),
    rememberLastExportLocation: typeof row.rememberLastExportLocation === "boolean" ? row.rememberLastExportLocation : DEFAULT_USER_PREFERENCES.rememberLastExportLocation,
    newProject: parseNewProject(row.newProject),
    plannerProvider: parsePlannerProvider(row.plannerProvider),
    plannerModel: parsePlannerModel(row.plannerModel),
    llmComposerEnabled: parseLlmComposerEnabled(row.llmComposerEnabled)
  };
}
function parsePlannerProvider(value) {
  if (value === "openai" || value === "anthropic" || value === "gemini") {
    return value;
  }
  return DEFAULT_USER_PREFERENCES.plannerProvider;
}
function parsePlannerModel(value) {
  if (value === null) {
    return null;
  }
  if (typeof value === "string" && value.trim().length > 0) {
    return value.trim();
  }
  return DEFAULT_USER_PREFERENCES.plannerModel;
}
function parseLlmComposerEnabled(value) {
  if (typeof value === "boolean") {
    return value;
  }
  return DEFAULT_USER_PREFERENCES.llmComposerEnabled;
}
const PATCH_KEYS = /* @__PURE__ */ new Set([
  "autosaveDelayMs",
  "confirmAutosaveRestore",
  "midiInputDeviceId",
  "exportDefaults",
  "rememberLastExportLocation",
  "newProject",
  "plannerProvider",
  "plannerModel",
  "llmComposerEnabled"
]);
function sanitizePreferencesPatch(raw) {
  const row = asRecord(raw);
  if (!row) {
    return {};
  }
  const out = {};
  for (const key of Object.keys(row)) {
    if (!PATCH_KEYS.has(key)) {
      continue;
    }
    if (key === "autosaveDelayMs") {
      out.autosaveDelayMs = parseAutosaveDelay(row.autosaveDelayMs);
    } else if (key === "confirmAutosaveRestore" && typeof row.confirmAutosaveRestore === "boolean") {
      out.confirmAutosaveRestore = row.confirmAutosaveRestore;
    } else if (key === "midiInputDeviceId") {
      out.midiInputDeviceId = parseMidiInputId(row.midiInputDeviceId);
    } else if (key === "exportDefaults") {
      out.exportDefaults = parseExportDefaults(row.exportDefaults);
    } else if (key === "rememberLastExportLocation" && typeof row.rememberLastExportLocation === "boolean") {
      out.rememberLastExportLocation = row.rememberLastExportLocation;
    } else if (key === "newProject") {
      out.newProject = parseNewProject(row.newProject);
    } else if (key === "plannerProvider") {
      out.plannerProvider = parsePlannerProvider(row.plannerProvider);
    } else if (key === "plannerModel") {
      out.plannerModel = parsePlannerModel(row.plannerModel);
    } else if (key === "llmComposerEnabled" && typeof row.llmComposerEnabled === "boolean") {
      out.llmComposerEnabled = row.llmComposerEnabled;
    }
  }
  return out;
}
function applyPreferencesPatch(current, patch) {
  return mergeUserPreferences({
    ...current,
    ...patch,
    exportDefaults: patch.exportDefaults ? { ...current.exportDefaults, ...patch.exportDefaults } : current.exportDefaults,
    newProject: patch.newProject ? { ...current.newProject, ...patch.newProject } : current.newProject
  });
}
const DEFAULT_MIDI_COPILOT = {
  enabled: true,
  aggressiveness: "balanced"
};
let melodexSettingsStore = null;
function getMelodexSettingsStore() {
  if (!melodexSettingsStore) {
    melodexSettingsStore = new Store({
      name: "melodex-studio",
      defaults: {
        features: {
          midiCopilot: { ...DEFAULT_MIDI_COPILOT }
        },
        preferences: mergeUserPreferences(void 0),
        export: { lastExportDirectory: null }
      }
    });
  }
  return melodexSettingsStore;
}
async function handleWebSearch(rawQuery) {
  const store = getMelodexSettingsStore();
  const trimmed = typeof rawQuery === "string" ? rawQuery.trim() : "";
  if (!trimmed.length) {
    return { results: [], error: "Empty search query." };
  }
  const apiKeys = store.get("apiKeys");
  const apiKey = typeof apiKeys?.braveSearch === "string" ? apiKeys.braveSearch.trim() : "";
  if (!apiKey) {
    return { results: [], error: "No Brave Search API key configured" };
  }
  const cacheKey = `search:${Buffer.from(trimmed, "utf8").toString("base64")}`;
  const cacheBag = store.get("webSearchQueryCache") ?? {};
  const cached = cacheBag[cacheKey];
  if (cached && Date.now() - cached.ts < 864e5) {
    return { results: cached.results };
  }
  try {
    const res = await fetch(
      `https://api.search.brave.com/res/v1/web/search?q=${encodeURIComponent(trimmed)}&count=5`,
      {
        headers: { Accept: "application/json", "X-Subscription-Token": apiKey }
      }
    );
    const rawText = await res.text();
    let data = {};
    try {
      data = JSON.parse(rawText);
    } catch {
      return {
        results: [],
        error: res.ok ? "Invalid JSON from Brave Search." : `HTTP ${res.status}: ${rawText.slice(0, 220)}`
      };
    }
    if (!res.ok) {
      return {
        results: [],
        error: typeof data.message === "string" ? data.message : `Brave Search error HTTP ${res.status}: ${rawText.slice(0, 220)}`
      };
    }
    const hits = Array.isArray(data.web?.results) ? data.web.results : [];
    const results = hits.map((r) => ({
      title: typeof r.title === "string" ? r.title : "Untitled",
      url: typeof r.url === "string" ? r.url : "",
      snippet: typeof r.description === "string" ? r.description : ""
    }));
    store.set("webSearchQueryCache", {
      ...cacheBag,
      [cacheKey]: { results, ts: Date.now() }
    });
    return { results };
  } catch (error) {
    return {
      results: [],
      error: error instanceof Error ? error.message : "Brave Search request failed"
    };
  }
}
function packagedReleaseFeatures() {
  return desktopReleaseFeatures({
    packaged: app.isPackaged,
    ffmpegAvailable: !app.isPackaged && Boolean(resolveUnpackagedFfmpegBinary())
  });
}
let tansenProvider = null;
function getTansenProvider() {
  if (!tansenProvider) {
    tansenProvider = createTansenProvider();
  }
  return tansenProvider;
}
function runProjectFoundationGenerate(request) {
  if (app.isPackaged) {
    return Promise.resolve({
      ok: false,
      error: PACKAGED_TANSEN_UNAVAILABLE,
      metrics: emptyTansenMetrics()
    });
  }
  return getTansenProvider().generate(request);
}
let currentProject = null;
const MISSING_AUDIO_META = "_missingAudioAssets";
function emitMissingAssetsIfAny(browserWindow, project) {
  if (!project) {
    return;
  }
  const raw = project.metadata[MISSING_AUDIO_META];
  if (Array.isArray(raw) && raw.length > 0) {
    browserWindow.webContents.send(IPC_CHANNELS.projectAssetsMissing, raw);
  }
}
function ok(data, message) {
  return {
    success: true,
    data,
    message
  };
}
function cancelled(data, message) {
  return {
    success: false,
    data,
    message,
    cancelled: true
  };
}
function failure(data, error, message) {
  return {
    success: false,
    data,
    message,
    error: error instanceof Error ? error.message : "Unknown error"
  };
}
function recentMetaFromProject(project) {
  return {
    id: project.id,
    name: project.name,
    bpm: project.bpm,
    key: project.key,
    durationBars: project.durationBars ?? 16,
    lastOpenedAt: (/* @__PURE__ */ new Date()).toISOString(),
    filePath: project.filePath
  };
}
async function handleNewProject(browserWindow) {
  try {
    const prefs = mergeUserPreferences(getMelodexSettingsStore().get("preferences"));
    const result = await dialog.showSaveDialog(browserWindow, {
      title: "New Project",
      defaultPath: join(app.getPath("documents"), "Untitled Project.musicproj"),
      filters: [
        {
          name: "Melodex Studio Project",
          extensions: ["musicproj"]
        }
      ]
    });
    if (result.canceled || !result.filePath) {
      return cancelled(null, "New project was cancelled.");
    }
    const targetPath = ensureMusicprojPath(result.filePath);
    if (!musicprojStem(targetPath)) {
      return failure(null, null, "Project name cannot be empty.");
    }
    currentProject = await createAndSaveNewProject(targetPath, {
      bpm: prefs.newProject.bpm,
      key: prefs.newProject.key,
      timeSignature: prefs.newProject.timeSignature
    });
    await addRecentProject(recentMetaFromProject(currentProject));
    return ok(currentProject, "Ready.");
  } catch (error) {
    return failure(null, error, "Unable to create a new project.");
  }
}
async function handleOpenProject(browserWindow) {
  try {
    const result = await dialog.showOpenDialog(browserWindow, {
      title: "Open Project",
      filters: [
        {
          name: "Melodex Studio Project",
          extensions: ["musicproj"]
        }
      ],
      properties: ["openFile"]
    });
    if (result.canceled || result.filePaths.length === 0) {
      return cancelled(currentProject, "Open project was cancelled.");
    }
    const [selectedPath] = result.filePaths;
    if (!selectedPath) {
      return cancelled(currentProject, "Open project was cancelled.");
    }
    currentProject = await loadProject(selectedPath);
    if (currentProject) {
      await addRecentProject(recentMetaFromProject(currentProject));
    }
    emitMissingAssetsIfAny(browserWindow, currentProject);
    return ok(currentProject, `Opened ${currentProject?.name ?? "project"}.`);
  } catch (error) {
    return failure(currentProject, error, "Unable to open the selected project.");
  }
}
async function handleOpenProjectPath(browserWindow, filePath) {
  if (!filePath) {
    return cancelled(currentProject, "No file path provided.");
  }
  if (!existsSync(filePath)) {
    return failure(null, null, "Project file not found.");
  }
  try {
    currentProject = await loadProject(filePath);
    if (!currentProject) {
      return cancelled(currentProject, "Unable to load project from path.");
    }
    await addRecentProject(recentMetaFromProject(currentProject));
    emitMissingAssetsIfAny(browserWindow, currentProject);
    return ok(currentProject, `Opened ${currentProject.name}.`);
  } catch (error) {
    return failure(currentProject, error, "Unable to open the project from path.");
  }
}
async function resolveSavePath(browserWindow, project) {
  if (project.filePath) {
    return project.filePath;
  }
  const defaultName = `${project.name || "untitled-project"}.musicproj`;
  const result = await dialog.showSaveDialog(browserWindow, {
    title: "Save Project",
    defaultPath: join(app.getPath("documents"), defaultName),
    filters: [
      {
        name: "Melodex Studio Project",
        extensions: ["musicproj"]
      }
    ]
  });
  return result.canceled ? null : result.filePath ?? null;
}
async function handleSaveProject(browserWindow, project) {
  const projectToSave = project ?? currentProject;
  if (!projectToSave) {
    return cancelled(null, "There is no project to save yet.");
  }
  try {
    const targetPath = await resolveSavePath(browserWindow, projectToSave);
    if (!targetPath) {
      return cancelled(projectToSave, "Save project was cancelled.");
    }
    const fileName = basename(targetPath, ".musicproj");
    const projectWithName = { ...projectToSave, name: fileName, filePath: targetPath };
    await saveProject(projectWithName, targetPath, { appendHistorySnapshot: true });
    const tildePath = autosavePathForProject(targetPath);
    if (existsSync(tildePath)) {
      await unlink(tildePath);
    }
    currentProject = await loadProject(targetPath);
    emitMissingAssetsIfAny(browserWindow, currentProject);
    void upsertLocalProjectMetadata({
      localProjectId: currentProject.id,
      name: currentProject.name,
      bpm: currentProject.bpm,
      key: currentProject.key
    });
    await addRecentProject(recentMetaFromProject(currentProject));
    return ok(currentProject, `Saved ${currentProject.name}.`);
  } catch (error) {
    return failure(projectToSave, error, "Unable to save the current project.");
  }
}
function rememberExportDirectoryIfEnabled(directory) {
  const store = getMelodexSettingsStore();
  const prefs = mergeUserPreferences(store.get("preferences"));
  if (!prefs.rememberLastExportLocation) {
    return;
  }
  const trimmed = directory.trim();
  if (!trimmed) {
    return;
  }
  store.set("export", { lastExportDirectory: trimmed });
}
async function handleExportStems(browserWindow, project, options) {
  const projectToExport = project ?? currentProject;
  if (!projectToExport) {
    return cancelled(null, "Create or open a project before exporting stems.");
  }
  if (!hasPlayableContent(projectToExport)) {
    return cancelled(null, "There is no playable audio content to export yet.");
  }
  try {
    const defaultDirectory = projectToExport.filePath ? dirname(projectToExport.filePath) : app.getPath("music");
    let directory = typeof options?.directory === "string" ? options.directory.trim() : "";
    if (!directory) {
      const result = await dialog.showOpenDialog(browserWindow, {
        title: "Export audio",
        defaultPath: defaultDirectory,
        properties: ["openDirectory", "createDirectory"]
      });
      if (result.canceled || result.filePaths.length === 0) {
        return cancelled(null, "Export was cancelled.");
      }
      directory = result.filePaths[0];
    }
    const exportOptions = coerceExportOptionsForCapabilities(
      {
        directory,
        stems: options?.stems ?? true,
        master: options?.master ?? true,
        stemFormat: options?.stemFormat ?? "wav24",
        masterFormat: options?.masterFormat ?? "wav",
        ...options?.selectedTrackIds?.length ? { selectedTrackIds: options.selectedTrackIds } : {},
        ...options && "masterTargetLufs" in options ? { masterTargetLufs: options.masterTargetLufs } : {}
      },
      packagedReleaseFeatures().ffmpegExport
    );
    const exportResult = await exportProject(projectToExport, exportOptions, browserWindow);
    rememberExportDirectoryIfEnabled(directory);
    return ok(exportResult, `Exported ${exportResult.files.length} audio files to ${directory}.`);
  } catch (error) {
    return failure(null, error, "Unable to prepare stem export.");
  }
}
async function handleCopilotRound(event, project, messages) {
  const target = project ?? currentProject;
  if (!target) {
    return cancelled(null, "Create or open a project before using Copilot.");
  }
  if (!Array.isArray(messages)) {
    return failure(null, new Error("invalid messages"), "Copilot messages missing.");
  }
  if (app.isPackaged && !isAirouterConfigured()) {
    return failure(null, new Error("auth_required"), PACKAGED_CLOUD_AI_SIGN_IN);
  }
  try {
    const wc = event.sender;
    const prefs = mergeUserPreferences(getMelodexSettingsStore().get("preferences"));
    const round = await runCopilotRound({
      project: target,
      messages,
      provider: prefs.plannerProvider,
      model: prefs.plannerModel,
      onStream: (chunk) => {
        wc.send(IPC_CHANNELS.aiCopilotStream, chunk);
      }
    });
    return ok(
      {
        stopReason: round.stopReason,
        content: round.content,
        assistantText: round.assistantText,
        toolUses: round.toolUses,
        model: round.model || modelForProvider(prefs.plannerProvider, prefs.plannerModel) || COPILOT_DEFAULT_MODEL
      },
      "Copilot round complete."
    );
  } catch (error) {
    return failure(
      null,
      error,
      error instanceof Error ? error.message : "Copilot round failed."
    );
  }
}
async function handleInterpretPrompt(prompt, project) {
  const targetProject = project ?? currentProject;
  if (!targetProject) {
    return cancelled(null, "Create or open a project before using AI composition.");
  }
  try {
    const prefs = mergeUserPreferences(getMelodexSettingsStore().get("preferences"));
    const directive = parseComposerDirective(prompt);
    const response = await interpretPrompt(
      directive.prompt,
      targetProject,
      void 0,
      prefs.plannerProvider,
      prefs.plannerModel,
      { requireCloud: app.isPackaged }
    );
    const composerEnabled = prefs.llmComposerEnabled || directive.enabled;
    if (composerEnabled) {
      await attachLlmComposerToCreateSong(response, {
        enabled: true,
        userPrompt: directive.prompt,
        provider: prefs.plannerProvider,
        model: prefs.plannerModel,
        existingTracks: targetProject.tracks.map((track) => ({
          id: track.id,
          type: track.type,
          name: track.name,
          ...track.instrumentId ? { instrumentId: track.instrumentId } : {},
          ...typeof track.gmProgram === "number" ? { gmProgram: track.gmProgram } : {}
        }))
      });
    }
    const providerNames = {
      gemini: "Gemini",
      openai: "OpenAI",
      anthropic: "Anthropic"
    };
    const providerLabel = `${providerNames[response.provider]} (${response.model ?? "model unknown"})`;
    return ok(response, `Interpreted with ${providerLabel}.`);
  } catch (error) {
    return failure(
      null,
      error,
      error instanceof Error ? error.message : "Unable to interpret that prompt right now."
    );
  }
}
async function handlePlanMusicalEdit(input) {
  if (app.isPackaged && !isAirouterConfigured()) {
    return failure(null, new Error("auth_required"), PACKAGED_CLOUD_AI_SIGN_IN);
  }
  try {
    const hard = extractConstraintsFromPrompt(input.prompt, input.project);
    const context = buildEditContext(input.project, {
      selectedTrackIds: input.selectedTrackIds ?? [],
      selectedClipIds: input.selectedClipIds ?? [],
      constraints: hard,
      ...input.focusedSectionId !== void 0 ? { focusedSectionId: input.focusedSectionId } : {},
      ...input.playbackLoop !== void 0 ? { playbackLoop: input.playbackLoop } : {},
      ...input.playheadBar !== void 0 ? { playheadBar: input.playheadBar } : {}
    });
    const { proposal, rawPlannerJson } = await planMusicalEdit(input.provider, buildPlannerRequest(input.prompt, context), input.model);
    const merged = mergeProposalConstraints(input.prompt, input.project, proposal);
    return ok(
      rawPlannerJson !== void 0 ? { ...merged, rawPlannerJson } : merged,
      "Musical edit planned."
    );
  } catch (error) {
    return failure(
      null,
      error,
      error instanceof Error ? error.message : "Unable to plan that musical edit."
    );
  }
}
async function handleListRecent() {
  try {
    const recent = await loadRecentProjects();
    return ok(recent, `Found ${recent.length} recent projects.`);
  } catch (error) {
    return failure([], error, "Unable to load recent projects.");
  }
}
async function handleRemoveRecent(projectId) {
  try {
    const updated = await removeRecentProject(projectId);
    return ok(updated, "Removed from recent projects.");
  } catch (error) {
    return failure([], error, "Unable to update recent projects.");
  }
}
async function handleOpenProjectById(projectId) {
  try {
    const recent = await loadRecentProjects();
    const projectMeta = recent.find((p) => p.id === projectId);
    if (!projectMeta) {
      return failure(null, null, "Project not found in recent projects.");
    }
    const filePath = resolveRecentProjectPath(projectMeta);
    currentProject = await loadProject(filePath);
    await addRecentProject(recentMetaFromProject(currentProject));
    const focused = BrowserWindow.getFocusedWindow() ?? BrowserWindow.getAllWindows()[0];
    if (focused) {
      emitMissingAssetsIfAny(focused, currentProject);
    }
    return ok(currentProject, `Opened ${currentProject.name}.`);
  } catch (error) {
    const message = error instanceof RecentProjectOpenError ? error.message : "Unable to open the project.";
    return failure(null, error, message);
  }
}
async function handleAudioImport(browserWindow) {
  try {
    const result = await dialog.showOpenDialog(browserWindow, {
      title: "Import Audio File",
      filters: [
        {
          name: "Audio Files",
          extensions: ["mp3", "wav", "flac", "m4a"]
        }
      ],
      properties: ["openFile"]
    });
    if (result.canceled || result.filePaths.length === 0) {
      return cancelled(null, "Import audio was cancelled.");
    }
    const [sourcePath] = result.filePaths;
    if (!sourcePath) {
      return cancelled(null, "No file selected.");
    }
    let targetDir;
    if (currentProject?.filePath) {
      targetDir = join(dirname(currentProject.filePath), "assets", "audio");
    } else {
      targetDir = join(app.getPath("documents"), "Melodex", "assets", "audio");
    }
    await mkdir(targetDir, { recursive: true });
    const originalFileName = basename(sourcePath);
    let targetPath = join(targetDir, originalFileName);
    let counter = 1;
    while (existsSync(targetPath)) {
      const ext = originalFileName.includes(".") ? originalFileName.slice(originalFileName.lastIndexOf(".")) : "";
      const nameWithoutExt = ext ? originalFileName.slice(0, originalFileName.lastIndexOf(".")) : originalFileName;
      targetPath = join(targetDir, `${nameWithoutExt}_${counter}${ext}`);
      counter++;
    }
    await copyFile(sourcePath, targetPath);
    const metadata = await mm.parseFile(targetPath);
    const audioData = metadata.format;
    const relativePath = targetPath.includes("Melodex") ? targetPath.slice(targetPath.indexOf("Melodex") + "Melodex".length + 1) : targetPath;
    const importResult = {
      filePath: relativePath,
      duration: audioData.duration ?? 0,
      sampleRate: audioData.sampleRate ?? 44100
    };
    return ok(importResult, `Imported ${originalFileName} (${Math.round(importResult.duration)}s).`);
  } catch (error) {
    return failure(null, error, "Unable to import audio file.");
  }
}
async function handleAutoSave(project) {
  const target = project ?? currentProject;
  if (!target?.filePath) {
    return cancelled(false, "No saved project path yet — autosave skipped.");
  }
  try {
    await writeAutosaveCopy(target, target.filePath);
    return ok(true, "Autosave written.");
  } catch (error) {
    return failure(false, error, "Autosave failed.");
  }
}
async function handleRelinkAsset(projectPath, clipId, newFilePath) {
  try {
    const next = await relinkAudioAsset(projectPath, clipId, newFilePath);
    currentProject = next;
    return ok(next, "Asset relinked.");
  } catch (error) {
    return failure(currentProject, error, "Unable to relink asset.");
  }
}
async function handleListZipHistory(projectPath) {
  try {
    const rows = await listZipHistory(projectPath);
    return ok(rows, `${rows.length} snapshot(s).`);
  } catch (error) {
    return failure([], error, "Unable to list version history.");
  }
}
async function handleReadHistorySnapshot(projectPath, historyFileName) {
  try {
    const snapshot = await readHistorySnapshot(projectPath, historyFileName);
    return ok(snapshot, "Loaded snapshot.");
  } catch (error) {
    return failure(null, error, "Unable to read snapshot.");
  }
}
async function handleSaveThumbnail(projectId, data) {
  try {
    const thumbPath = await saveThumbnailBuffer(projectId, Buffer.from(data));
    await attachThumbnailToRecent(projectId, thumbPath);
    return ok(thumbPath, "Thumbnail saved.");
  } catch (error) {
    return failure(null, error, "Unable to save thumbnail.");
  }
}
async function handleThumbnailDataUrl(absolutePath) {
  try {
    if (!absolutePath || !existsSync(absolutePath)) {
      return ok(null, "Thumbnail not found.");
    }
    const buf = await readFile(absolutePath);
    return ok(`data:image/png;base64,${buf.toString("base64")}`, "Thumbnail loaded.");
  } catch (error) {
    return failure(null, error, "Unable to read thumbnail.");
  }
}
async function handleCheckAutosaveRecovery() {
  try {
    const recent = await loadRecentProjects();
    for (const entry of recent) {
      if (!entry.filePath) {
        continue;
      }
      const tildePath = autosavePathForProject(entry.filePath);
      if (!existsSync(tildePath)) {
        continue;
      }
      const mainExists = existsSync(entry.filePath);
      const tildeMtime = statSync(tildePath).mtimeMs;
      const mainMtime = mainExists ? statSync(entry.filePath).mtimeMs : 0;
      if (tildeMtime > mainMtime) {
        return ok(
          {
            projectPath: entry.filePath,
            autosavePath: tildePath,
            projectName: entry.name
          },
          "Newer autosave found."
        );
      }
    }
    return ok(null, "No autosave recovery candidate.");
  } catch (error) {
    return failure(null, error, "Unable to check autosave recovery.");
  }
}
async function handleRestoreAutosave(projectPath) {
  try {
    const tildePath = autosavePathForProject(projectPath);
    if (!existsSync(tildePath)) {
      return failure(currentProject, new Error("autosave missing"), "Autosave file not found.");
    }
    await copyFile(tildePath, projectPath);
    await unlink(tildePath);
    currentProject = await loadProject(projectPath);
    return ok(currentProject, "Restored from autosave.");
  } catch (error) {
    return failure(currentProject, error, "Unable to restore autosave.");
  }
}
function runMidiCopilotPredict(payload) {
  try {
    return runMidiCopilotPredictTs(payload);
  } catch (error) {
    console.warn("[midiCopilot] predict error:", error);
    return { suggestions: [] };
  }
}
function registerIpcHandlers(browserWindow) {
  ipcMain.removeHandler(IPC_CHANNELS.appGetInfo);
  ipcMain.removeHandler(IPC_CHANNELS.projectNew);
  ipcMain.removeHandler(IPC_CHANNELS.projectOpen);
  ipcMain.removeHandler(IPC_CHANNELS.projectSave);
  ipcMain.removeHandler(IPC_CHANNELS.projectExport);
  ipcMain.removeHandler(IPC_CHANNELS.projectExportMidi);
  ipcMain.removeHandler(IPC_CHANNELS.dialogOpenDirectory);
  ipcMain.removeHandler(IPC_CHANNELS.projectListRecent);
  ipcMain.removeHandler(IPC_CHANNELS.projectRemoveRecent);
  ipcMain.removeHandler(IPC_CHANNELS.projectOpenPath);
  ipcMain.removeHandler(IPC_CHANNELS.aiInterpretPrompt);
  ipcMain.removeHandler(IPC_CHANNELS.aiPlanMusicalEdit);
  ipcMain.removeHandler(IPC_CHANNELS.aiCopilotRound);
  ipcMain.removeHandler(IPC_CHANNELS.audioImportFile);
  ipcMain.removeHandler(IPC_CHANNELS.audioStartRemixAnalysis);
  ipcMain.removeHandler(IPC_CHANNELS.audioResolvePath);
  ipcMain.removeHandler(IPC_CHANNELS.audioReadFile);
  ipcMain.removeHandler(IPC_CHANNELS.projectAutoSave);
  ipcMain.removeHandler(IPC_CHANNELS.projectRelinkAsset);
  ipcMain.removeHandler(IPC_CHANNELS.projectListHistory);
  ipcMain.removeHandler(IPC_CHANNELS.projectReadHistorySnapshot);
  ipcMain.removeHandler(IPC_CHANNELS.projectSaveThumbnail);
  ipcMain.removeHandler(IPC_CHANNELS.projectThumbnailDataUrl);
  ipcMain.removeHandler(IPC_CHANNELS.projectCheckAutosaveRecovery);
  ipcMain.removeHandler(IPC_CHANNELS.projectRestoreAutosave);
  ipcMain.removeHandler(IPC_CHANNELS.midiCopilotPredict);
  ipcMain.removeHandler(IPC_CHANNELS.projectFoundationGenerate);
  ipcMain.removeHandler(IPC_CHANNELS.featuresGetMidiCopilot);
  ipcMain.removeHandler(IPC_CHANNELS.featuresSetMidiCopilot);
  ipcMain.removeHandler(IPC_CHANNELS.preferencesGet);
  ipcMain.removeHandler(IPC_CHANNELS.preferencesPatch);
  ipcMain.removeHandler(IPC_CHANNELS.aiProviderStatus);
  ipcMain.removeHandler(IPC_CHANNELS.exportGetRememberedDirectory);
  ipcMain.removeHandler(IPC_CHANNELS.webSearch);
  ipcMain.removeHandler(IPC_CHANNELS.authLogin);
  ipcMain.removeHandler(IPC_CHANNELS.authLogout);
  ipcMain.removeHandler(IPC_CHANNELS.authGetSession);
  ipcMain.removeHandler(IPC_CHANNELS.entitlementsGet);
  ipcMain.removeHandler(IPC_CHANNELS.billingManage);
  ipcMain.removeHandler(IPC_CHANNELS.creditsGet);
  ipcMain.removeHandler(IPC_CHANNELS.generationBegin);
  ipcMain.removeHandler(IPC_CHANNELS.generationComplete);
  ipcMain.removeHandler(IPC_CHANNELS.generationFail);
  ipcMain.removeHandler(IPC_CHANNELS.pluginScan);
  ipcMain.removeHandler(IPC_CHANNELS.pluginLoad);
  ipcMain.removeHandler(IPC_CHANNELS.pluginUnload);
  ipcMain.removeHandler(IPC_CHANNELS.pluginSetParam);
  ipcMain.removeHandler(IPC_CHANNELS.pluginGetState);
  ipcMain.removeHandler(IPC_CHANNELS.pluginOpenEditor);
  ipcMain.removeHandler(IPC_CHANNELS.contentMidiStatus);
  ipcMain.removeHandler(IPC_CHANNELS.contentMidiLatest);
  ipcMain.removeHandler(IPC_CHANNELS.contentMidiDownload);
  ipcMain.removeHandler(IPC_CHANNELS.contentMidiCancel);
  ipcMain.removeHandler(IPC_CHANNELS.contentMidiSearch);
  ipcMain.removeHandler(IPC_CHANNELS.contentMidiGetClip);
  ipcMain.handle(IPC_CHANNELS.appGetInfo, async () => {
    const features = packagedReleaseFeatures();
    return {
      name: app.getName(),
      version: app.getVersion(),
      platform: process.platform,
      ...features
    };
  });
  ipcMain.handle(IPC_CHANNELS.dialogOpenDirectory, async (event, defaultPath) => {
    const parent = BrowserWindow.fromWebContents(event.sender) ?? browserWindow;
    const def = typeof defaultPath === "string" && defaultPath.trim().length > 0 ? defaultPath.trim() : app.getPath("music");
    const picked = await dialog.showOpenDialog(parent, {
      title: "Export folder",
      defaultPath: def,
      properties: ["openDirectory", "createDirectory"]
    });
    if (picked.canceled || picked.filePaths.length === 0) {
      return null;
    }
    return picked.filePaths[0] ?? null;
  });
  ipcMain.handle(IPC_CHANNELS.projectNew, async (event) => {
    const parent = BrowserWindow.fromWebContents(event.sender) ?? browserWindow;
    return handleNewProject(parent);
  });
  ipcMain.handle(IPC_CHANNELS.projectOpen, async () => handleOpenProject(browserWindow));
  ipcMain.handle(
    IPC_CHANNELS.projectSave,
    async (_event, project) => handleSaveProject(browserWindow, project)
  );
  ipcMain.handle(
    IPC_CHANNELS.projectAutoSave,
    async (_event, project) => handleAutoSave(project)
  );
  ipcMain.handle(
    IPC_CHANNELS.projectExport,
    async (_event, project, options) => handleExportStems(browserWindow, project, options)
  );
  ipcMain.handle(
    IPC_CHANNELS.projectExportMidi,
    async (_event, project, options) => {
      const projectToExport = project ?? currentProject;
      if (!projectToExport) {
        return cancelled(null, "Create or open a project before exporting MIDI.");
      }
      try {
        const defaultDirectory = projectToExport.filePath ? dirname(projectToExport.filePath) : app.getPath("music");
        let directory = typeof options?.directory === "string" ? options.directory.trim() : "";
        if (!directory) {
          const result2 = await dialog.showOpenDialog(browserWindow, {
            title: "Export MIDI",
            defaultPath: defaultDirectory,
            properties: ["openDirectory", "createDirectory"]
          });
          if (result2.canceled || result2.filePaths.length === 0) {
            return cancelled(null, "MIDI export was cancelled.");
          }
          directory = result2.filePaths[0];
        }
        const result = await exportProjectMidi(projectToExport, directory, options?.selectedTrackIds);
        if (result.files.length === 0) {
          return failure(null, new Error("No MIDI notes"), "No MIDI notes found to export.");
        }
        rememberExportDirectoryIfEnabled(directory);
        return ok({ files: result.files }, `Exported ${result.files.length} MIDI file(s).`);
      } catch (error) {
        return failure(null, error, "Unable to export MIDI.");
      }
    }
  );
  ipcMain.handle(IPC_CHANNELS.projectListRecent, async () => handleListRecent());
  ipcMain.handle(
    IPC_CHANNELS.projectRemoveRecent,
    async (_event, projectId) => handleRemoveRecent(projectId)
  );
  ipcMain.handle(
    IPC_CHANNELS.projectOpenPath,
    async (_event, filePath) => handleOpenProjectPath(browserWindow, filePath)
  );
  ipcMain.handle(
    IPC_CHANNELS.projectOpenById,
    async (_event, projectId) => handleOpenProjectById(projectId)
  );
  ipcMain.handle(
    IPC_CHANNELS.projectRelinkAsset,
    async (_event, projectPath, clipId, newFilePath) => handleRelinkAsset(projectPath, clipId, newFilePath)
  );
  ipcMain.handle(
    IPC_CHANNELS.projectListHistory,
    async (_event, projectPath) => handleListZipHistory(projectPath)
  );
  ipcMain.handle(
    IPC_CHANNELS.projectReadHistorySnapshot,
    async (_event, projectPath, historyFileName) => handleReadHistorySnapshot(projectPath, historyFileName)
  );
  ipcMain.handle(
    IPC_CHANNELS.projectSaveThumbnail,
    async (_event, projectId, data) => handleSaveThumbnail(projectId, data)
  );
  ipcMain.handle(
    IPC_CHANNELS.projectThumbnailDataUrl,
    async (_event, absolutePath) => handleThumbnailDataUrl(absolutePath)
  );
  ipcMain.handle(IPC_CHANNELS.projectCheckAutosaveRecovery, async () => handleCheckAutosaveRecovery());
  ipcMain.handle(
    IPC_CHANNELS.projectRestoreAutosave,
    async (_event, projectPath) => handleRestoreAutosave(projectPath)
  );
  ipcMain.handle(
    IPC_CHANNELS.aiInterpretPrompt,
    async (_event, prompt, project) => handleInterpretPrompt(prompt, project)
  );
  ipcMain.handle(
    IPC_CHANNELS.aiPlanMusicalEdit,
    async (_event, input) => handlePlanMusicalEdit(input)
  );
  ipcMain.handle(
    IPC_CHANNELS.aiCopilotRound,
    async (event, project, messages) => handleCopilotRound(event, project, messages)
  );
  ipcMain.handle(IPC_CHANNELS.audioImportFile, async () => handleAudioImport(browserWindow));
  ipcMain.handle(IPC_CHANNELS.audioStartRemixAnalysis, async (_event, result) => {
    console.log(`[${Date.now()}] [IPC] startRemixAnalysis called with:`, result.filePath);
    if (app.isPackaged) {
      browserWindow.webContents.send(IPC_CHANNELS.audioRemixProgress, {
        stage: "project_build",
        message: PACKAGED_REMIX_UNAVAILABLE,
        progress: 0
      });
      return null;
    }
    try {
      const project = await runRemixPipeline(result, browserWindow);
      console.log(`[${Date.now()}] [IPC] runRemixPipeline returned project with tracks:`, { tracks: project?.tracks?.length ?? 0, id: project?.id });
      if (project) {
        browserWindow.webContents.send(IPC_CHANNELS.audioRemixComplete, project);
      }
      return project;
    } catch (error) {
      console.error(`[${Date.now()}] [IPC] runRemixPipeline error:`, error);
      return null;
    }
  });
  ipcMain.handle(IPC_CHANNELS.audioResolvePath, async (_event, relativePath) => {
    const documentsPath = app.getPath("documents");
    const fullPath = join(documentsPath, "Melodex", relativePath);
    return fullPath;
  });
  ipcMain.handle(IPC_CHANNELS.audioReadFile, async (_event, pathInput) => {
    try {
      const { readFile: readFile2 } = await import("node:fs/promises");
      const documentsPath = app.getPath("documents");
      const cwdPath = process.cwd();
      const normalized = pathInput.startsWith("file://") ? fileURLToPath(pathInput) : decodeURIComponent(pathInput);
      const pathsToTry = [
        normalized,
        join(cwdPath, normalized),
        join(documentsPath, "Melodex", normalized)
      ];
      for (const path2 of pathsToTry) {
        if (existsSync(path2)) {
          return await readFile2(path2);
        }
      }
      console.error("[IPC] audioReadFile: file not found:", pathInput);
      return null;
    } catch (error) {
      console.error("[IPC] audioReadFile error:", error);
      return null;
    }
  });
  ipcMain.handle(
    IPC_CHANNELS.midiCopilotPredict,
    async (_event, payload) => runMidiCopilotPredict(payload)
  );
  ipcMain.handle(
    IPC_CHANNELS.projectFoundationGenerate,
    async (_event, request) => {
      try {
        const result = await runProjectFoundationGenerate(request);
        return ok(
          result,
          result.ok ? "Project Foundation Model generated document." : "PFM generation failed."
        );
      } catch (error) {
        return failure(null, error, "Unable to run Project Foundation Model.");
      }
    }
  );
  ipcMain.handle(IPC_CHANNELS.featuresGetMidiCopilot, async () => {
    const feats = getMelodexSettingsStore().get("features");
    return { ...DEFAULT_MIDI_COPILOT, ...feats?.midiCopilot };
  });
  ipcMain.handle(IPC_CHANNELS.featuresSetMidiCopilot, (_event, partial) => {
    const storeRef = getMelodexSettingsStore();
    const prev = storeRef.get("features") ?? { midiCopilot: DEFAULT_MIDI_COPILOT };
    const nextMidi = {
      ...DEFAULT_MIDI_COPILOT,
      ...prev.midiCopilot,
      ...partial
    };
    storeRef.set("features", { ...prev, midiCopilot: nextMidi });
  });
  ipcMain.handle(IPC_CHANNELS.preferencesGet, async () => {
    return mergeUserPreferences(getMelodexSettingsStore().get("preferences"));
  });
  ipcMain.handle(IPC_CHANNELS.preferencesPatch, async (_event, raw) => {
    const storeRef = getMelodexSettingsStore();
    const current = mergeUserPreferences(storeRef.get("preferences"));
    const patch = sanitizePreferencesPatch(raw);
    const next = applyPreferencesPatch(current, patch);
    storeRef.set("preferences", next);
    return next;
  });
  ipcMain.handle(IPC_CHANNELS.aiProviderStatus, async () => {
    return airouterProviderStatus();
  });
  ipcMain.handle(IPC_CHANNELS.exportGetRememberedDirectory, async () => {
    const storeRef = getMelodexSettingsStore();
    const prefs = mergeUserPreferences(storeRef.get("preferences"));
    if (!prefs.rememberLastExportLocation) {
      return null;
    }
    const stored = storeRef.get("export")?.lastExportDirectory;
    return typeof stored === "string" && stored.trim().length > 0 ? stored : null;
  });
  ipcMain.handle(IPC_CHANNELS.webSearch, async (_event, query) => handleWebSearch(query));
  ipcMain.handle(IPC_CHANNELS.authLogin, async () => {
    const url = await beginDesktopLogin();
    startDesktopAuthCallbackWait({
      userDataDir: app.getPath("userData"),
      onEvent: (event) => {
        for (const win of BrowserWindow.getAllWindows()) {
          if (!win.isDestroyed()) {
            win.webContents.send(IPC_CHANNELS.authHandoff, event);
          }
        }
      }
    });
    await shell.openExternal(url);
  });
  ipcMain.handle(IPC_CHANNELS.authLogout, async () => {
    await clearToken();
    clearEntitlementCache();
    const session = getPublicSession();
    for (const win of BrowserWindow.getAllWindows()) {
      if (!win.isDestroyed()) {
        win.webContents.send(IPC_CHANNELS.authStateChanged, session);
        win.webContents.send(IPC_CHANNELS.entitlementsChanged, {
          planId: "free",
          entitled: false,
          status: "none",
          currentPeriodEnd: null,
          cancelAtPeriodEnd: false,
          generationLimit: 10,
          editLimit: 30,
          maxTracks: 8
        });
      }
    }
  });
  ipcMain.handle(IPC_CHANNELS.authGetSession, async () => getPublicSession());
  ipcMain.handle(IPC_CHANNELS.entitlementsGet, async () => getEntitlements(true));
  ipcMain.handle(IPC_CHANNELS.creditsGet, async () => {
    const balance = await fetchCreditBalance();
    return balance ?? { available: 0, reserved: 0 };
  });
  ipcMain.handle(
    IPC_CHANNELS.generationBegin,
    async (_event, input) => {
      const prompt = typeof input?.prompt === "string" ? input.prompt : "";
      const trackTypes = Array.isArray(input?.trackTypes) ? input.trackTypes.filter((value) => typeof value === "string") : [];
      const idempotencyKey = typeof input?.idempotencyKey === "string" && input.idempotencyKey.trim().length > 0 ? input.idempotencyKey.trim() : crypto.randomUUID();
      const result = await beginGenerationJob({
        prompt,
        trackTypes,
        provider: typeof input?.provider === "string" ? input.provider : "local",
        idempotencyKey
      });
      if (!result.ok) {
        return { ok: false, status: result.status, message: result.message };
      }
      const id = typeof result.data?.id === "string" ? result.data.id : "";
      if (!id) {
        return { ok: false, status: 502, message: "Unable to complete that request." };
      }
      return { ok: true, data: { id, status: typeof result.data.status === "string" ? result.data.status : "reserved" } };
    }
  );
  ipcMain.handle(
    IPC_CHANNELS.generationComplete,
    async (_event, id) => {
      if (typeof id !== "string" || id.length === 0) {
        return { ok: false, status: 400, message: "Unable to complete that request." };
      }
      const result = await completeGenerationJob(id);
      if (result.ok || result.status === 409) {
        void fetchEntitlements().then((snapshot) => {
          for (const win of BrowserWindow.getAllWindows()) {
            if (!win.isDestroyed()) {
              win.webContents.send(IPC_CHANNELS.entitlementsChanged, snapshot);
            }
          }
        });
      }
      if (!result.ok) {
        if (result.status === 409) {
          return { ok: true, data: { id, status: "completed" } };
        }
        return { ok: false, status: result.status, message: result.message };
      }
      return {
        ok: true,
        data: { id, status: typeof result.data?.status === "string" ? result.data.status : "completed" }
      };
    }
  );
  ipcMain.handle(
    IPC_CHANNELS.generationFail,
    async (_event, id, error) => {
      if (typeof id !== "string" || id.length === 0) {
        return { ok: false, status: 400, message: "Unable to complete that request." };
      }
      const result = await failGenerationJob(id, typeof error === "string" && error.length > 0 ? error : "failed");
      if (result.ok || result.status === 409) {
        void fetchEntitlements().then((snapshot) => {
          for (const win of BrowserWindow.getAllWindows()) {
            if (!win.isDestroyed()) {
              win.webContents.send(IPC_CHANNELS.entitlementsChanged, snapshot);
            }
          }
        });
      }
      if (!result.ok) {
        if (result.status === 409) {
          return { ok: true, data: { id, status: "failed" } };
        }
        return { ok: false, status: result.status, message: result.message };
      }
      return { ok: true, data: { id, status: typeof result.data?.status === "string" ? result.data.status : "failed" } };
    }
  );
  ipcMain.handle(IPC_CHANNELS.billingManage, async () => {
    await shell.openExternal(`${melodexApiBaseUrl()}/app/account`);
  });
  ipcMain.handle(IPC_CHANNELS.libraryScanSamples, async () => {
    try {
      const samples = await scanLibrarySamples();
      return ok(samples, "Samples scanned");
    } catch (error) {
      return failure([], error, "Failed to scan samples");
    }
  });
  ipcMain.handle(IPC_CHANNELS.libraryAddSampleFolder, async (event) => {
    try {
      const win = BrowserWindow.fromWebContents(event.sender) ?? browserWindow;
      const result = await pickAndRegisterSampleFolder(win);
      return ok(result, result.folderPath ? "Sample folder added" : "No folder selected");
    } catch (error) {
      return failure({ folderPath: null, samples: [] }, error, "Failed to add sample folder");
    }
  });
  const midiContentRuntime = () => ({
    userDataPath: app.getPath("userData"),
    apiBaseUrl: melodexApiBaseUrl()
  });
  ipcMain.handle(IPC_CHANNELS.contentMidiStatus, async () => getMidiContentStatus(app.getPath("userData")));
  ipcMain.handle(IPC_CHANNELS.contentMidiLatest, async () => {
    try {
      const latest = await fetchMidiCoreLatest(midiContentRuntime());
      return ok(latest, "MIDI pack metadata");
    } catch (error) {
      return failure(null, error, "Unable to check MIDI library updates");
    }
  });
  ipcMain.handle(IPC_CHANNELS.contentMidiDownload, async (event) => {
    try {
      const sender = event.sender;
      const status = await downloadAndInstallMidiCore(midiContentRuntime(), (progress) => {
        if (!sender.isDestroyed()) {
          sender.send(IPC_CHANNELS.contentMidiProgress, progress);
        }
      });
      return ok(status, "MIDI library installed");
    } catch (error) {
      return failure(null, error, "MIDI library download failed");
    }
  });
  ipcMain.handle(IPC_CHANNELS.contentMidiCancel, async () => {
    cancelMidiContentDownload();
  });
  ipcMain.handle(IPC_CHANNELS.contentMidiSearch, async (_event, query, category) => {
    const q = typeof query === "string" ? query : "";
    const cat = typeof category === "string" ? category : null;
    return searchInstalledMidiClips(app.getPath("userData"), q, cat);
  });
  ipcMain.handle(IPC_CHANNELS.contentMidiGetClip, async (_event, clipId) => {
    if (typeof clipId !== "string" || clipId.length === 0) {
      return null;
    }
    return getInstalledMidiClip(app.getPath("userData"), clipId);
  });
  ipcMain.handle(IPC_CHANNELS.pluginScan, async () => {
    if (app.isPackaged) {
      return failure([], new Error("plugins_unavailable"), PACKAGED_PLUGINS_UNAVAILABLE);
    }
    try {
      const plugins = await scanPlugins();
      return ok(plugins, `Found ${plugins.length} plugins`);
    } catch (error) {
      return failure([], error, "Plugin scan failed");
    }
  });
  ipcMain.handle(IPC_CHANNELS.pluginLoad, async (_event, trackId, slot) => {
    if (app.isPackaged) {
      return failure(
        { success: false, error: PACKAGED_PLUGINS_UNAVAILABLE, slot },
        new Error("plugins_unavailable"),
        PACKAGED_PLUGINS_UNAVAILABLE
      );
    }
    try {
      const result = await loadPlugin(trackId, slot);
      return ok(result, result.success ? "Plugin loaded" : result.error ?? "Plugin load failed");
    } catch (error) {
      return failure(
        { success: false, error: error instanceof Error ? error.message : "load failed", slot },
        error,
        "Plugin load failed"
      );
    }
  });
  ipcMain.handle(IPC_CHANNELS.pluginUnload, async (_event, slotId) => {
    try {
      await unloadPlugin(slotId);
      return ok({ success: true }, "Plugin unloaded");
    } catch (error) {
      return failure({ success: false }, error, "Plugin unload failed");
    }
  });
  ipcMain.handle(IPC_CHANNELS.pluginSetParam, async (_event, slotId, paramId, value) => {
    try {
      await setPluginParam(slotId, paramId, value);
      return ok({ success: true }, "Parameter updated");
    } catch (error) {
      return failure({ success: false }, error, "Parameter update failed");
    }
  });
  ipcMain.handle(IPC_CHANNELS.pluginGetState, async () => {
    try {
      return ok(getPluginState(), "Plugin host status");
    } catch (error) {
      return failure(getPluginState(), error, "Plugin host status unavailable");
    }
  });
  ipcMain.handle(IPC_CHANNELS.pluginOpenEditor, async (_event, slotId) => {
    try {
      const result = await openPluginEditor(slotId);
      return ok(result, result.success ? "Editor opened" : result.error ?? "Editor unavailable");
    } catch (error) {
      return failure(
        { success: false, error: error instanceof Error ? error.message : "editor failed" },
        error,
        "Unable to open plugin editor"
      );
    }
  });
}
const AUTH_LOOPBACK_PORTS = [47821, 47822, 47823];
const AUTH_LOOPBACK_PATH = "/melodex-auth";
function corsHeaders() {
  return {
    "access-control-allow-origin": "*",
    "access-control-allow-methods": "GET, OPTIONS",
    "access-control-allow-headers": "content-type",
    "access-control-allow-private-network": "true"
  };
}
function htmlPage(title, body) {
  return `<!doctype html>
<html lang="en">
  <head>
    <meta charset="utf-8" />
    <title>${title}</title>
    <style>
      body { font-family: ui-sans-serif, system-ui, sans-serif; background: #050505; color: #e7e5e4; display: grid; min-height: 100vh; place-items: center; }
      p { max-width: 28rem; text-align: center; }
    </style>
  </head>
  <body><p>${body}</p></body>
</html>`;
}
function parseLoopbackAuthCode(url) {
  try {
    const parsed = new URL(url);
    if (parsed.hostname !== "127.0.0.1" && parsed.hostname !== "localhost") {
      return null;
    }
    if (parsed.pathname.replace(/\/+$/, "") !== AUTH_LOOPBACK_PATH) {
      return null;
    }
    const code = parsed.searchParams.get("code")?.trim() ?? "";
    return code.length > 0 ? code : null;
  } catch {
    return null;
  }
}
async function startAuthLoopbackServer(options) {
  for (const port of AUTH_LOOPBACK_PORTS) {
    const started = await listenOnPort(port, options.onCode);
    if (started) {
      return started;
    }
  }
  console.warn("[auth] loopback ports in use; browser fallback may not reach this window");
  return null;
}
function listenOnPort(port, onCode) {
  return new Promise((resolve2) => {
    const server = createServer((req, res) => {
      const headers = corsHeaders();
      if (req.method === "OPTIONS") {
        res.writeHead(204, headers);
        res.end();
        return;
      }
      if (req.method !== "GET" || !req.url) {
        res.writeHead(405, headers);
        res.end();
        return;
      }
      const code = parseLoopbackAuthCode(`http://127.0.0.1:${port}${req.url}`);
      if (!code) {
        res.writeHead(404, { ...headers, "content-type": "text/html; charset=utf-8" });
        res.end(htmlPage("Not found", "This is the Melodex Studio sign-in helper."));
        return;
      }
      onCode(code);
      res.writeHead(200, { ...headers, "content-type": "text/html; charset=utf-8" });
      res.end(htmlPage("Signed in", "You can return to Melodex Studio. This tab can be closed."));
    });
    server.once("error", () => {
      resolve2(null);
    });
    server.listen(port, "127.0.0.1", () => {
      resolve2({
        port,
        close: () => new Promise((closeResolve) => {
          server.close(() => closeResolve());
        })
      });
    });
  });
}
function dispatchMenuAction(action, browserWindow) {
  browserWindow?.webContents.send(IPC_CHANNELS.menuAction, action);
}
function createAppMenu(getWindow) {
  const isMac = process.platform === "darwin";
  const aboutItem = { role: "about" };
  const template = [
    ...isMac ? [
      {
        label: "Melodex Studio",
        submenu: [
          aboutItem,
          { type: "separator" },
          {
            label: "Settings…",
            accelerator: "CmdOrCtrl+,",
            click: () => dispatchMenuAction("app:settings", getWindow())
          },
          { type: "separator" },
          {
            label: "Quit Melodex Studio",
            accelerator: "CmdOrCtrl+Q",
            click: () => {
              app.quit();
            }
          }
        ]
      }
    ] : [],
    {
      label: "File",
      submenu: [
        {
          label: "New Project",
          accelerator: "CmdOrCtrl+N",
          click: () => dispatchMenuAction("project:new", getWindow())
        },
        {
          label: "Open Project",
          accelerator: "CmdOrCtrl+O",
          click: () => dispatchMenuAction("project:open", getWindow())
        },
        {
          label: "Save Project",
          accelerator: "CmdOrCtrl+S",
          click: () => dispatchMenuAction("project:save", getWindow())
        },
        {
          label: "Version History…",
          click: () => dispatchMenuAction("project:version-history", getWindow())
        },
        { type: "separator" },
        {
          label: "Export Stems & Master…",
          accelerator: "CmdOrCtrl+Shift+E",
          click: () => dispatchMenuAction("project:export", getWindow())
        },
        ...!isMac ? [
          { type: "separator" },
          {
            label: "Settings…",
            accelerator: "CmdOrCtrl+,",
            click: () => dispatchMenuAction("app:settings", getWindow())
          },
          { type: "separator" },
          {
            label: "Exit",
            click: () => {
              app.quit();
            }
          }
        ] : []
      ]
    },
    {
      label: "Edit",
      submenu: [
        {
          label: "Undo",
          accelerator: "CmdOrCtrl+Z",
          click: () => dispatchMenuAction("edit:undo", getWindow())
        },
        {
          label: "Redo",
          accelerator: "CmdOrCtrl+Shift+Z",
          click: () => dispatchMenuAction("edit:redo", getWindow())
        },
        { type: "separator" },
        { role: "cut" },
        { role: "copy" },
        { role: "paste" },
        ...isMac ? [{ role: "pasteAndMatchStyle" }] : [],
        { role: "delete" },
        { type: "separator" },
        { role: "selectAll" }
      ]
    },
    {
      label: "View",
      submenu: [
        { role: "reload" },
        { role: "forceReload" },
        { role: "toggleDevTools" },
        { type: "separator" },
        { role: "resetZoom" },
        { role: "zoomIn" },
        { role: "zoomOut" },
        { type: "separator" },
        { role: "togglefullscreen" }
      ]
    },
    {
      label: "Help",
      submenu: [
        aboutItem,
        {
          label: "Shortcuts: Space / CmdOrCtrl+Z / CmdOrCtrl+Shift+Z",
          enabled: false
        }
      ]
    }
  ];
  Menu.setApplicationMenu(Menu.buildFromTemplate(template));
}
let allowClose = false;
let pendingQuit = false;
function attachWindowCloseGuard(window) {
  window.on("close", (event) => {
    if (allowClose) {
      return;
    }
    event.preventDefault();
    if (!window.isDestroyed()) {
      window.webContents.send(IPC_CHANNELS.appCloseRequest, pendingQuit);
    }
  });
}
function registerAppCloseIpc() {
  ipcMain.removeHandler(IPC_CHANNELS.appConfirmClose);
  ipcMain.handle(IPC_CHANNELS.appConfirmClose, async (_event, quit) => {
    allowClose = true;
    const shouldQuit = quit === true || pendingQuit;
    if (shouldQuit) {
      app.quit();
      return;
    }
    for (const win of BrowserWindow.getAllWindows()) {
      if (!win.isDestroyed()) {
        win.close();
      }
    }
    if (process.platform === "darwin") {
      setImmediate(() => {
        allowClose = false;
        pendingQuit = false;
      });
    }
  });
}
function registerBeforeQuitGuard() {
  app.on("before-quit", (event) => {
    if (allowClose) {
      return;
    }
    pendingQuit = true;
    event.preventDefault();
    const win = BrowserWindow.getAllWindows()[0];
    if (win && !win.isDestroyed()) {
      win.webContents.send(IPC_CHANNELS.appCloseRequest, true);
      return;
    }
    allowClose = true;
    app.quit();
  });
}
function packagedAirouterBaseUrl() {
  return `${runtimeControlApiUrl().replace(/\/$/, "")}/v1/ai`;
}
async function packagedAirouterFetch(input, init) {
  await ensureFreshSession();
  const headers = new Headers(init?.headers);
  const token = getToken();
  if (token) {
    headers.set("Authorization", `Bearer ${token}`);
  } else {
    headers.delete("Authorization");
  }
  const send2 = (nextHeaders) => globalThis.fetch(input, { ...init, headers: nextHeaders });
  let response = await send2(headers);
  if (response.status === 401) {
    const refreshed = await refreshDesktopSessionResult();
    if (refreshed === "ok") {
      const retryHeaders = new Headers(init?.headers);
      const next = getToken();
      if (next) {
        retryHeaders.set("Authorization", `Bearer ${next}`);
      }
      response = await send2(retryHeaders);
    } else if (refreshed === "invalid") {
      await clearToken();
    }
  }
  return response;
}
function installPackagedAirouterTransport() {
  if (!app.isPackaged) {
    configureAirouterRuntime(null);
    return;
  }
  configureAirouterRuntime({
    getBaseUrl: packagedAirouterBaseUrl,
    getKey: () => getToken() ?? void 0,
    isConfigured: () => Boolean(getToken()),
    fetchImpl: packagedAirouterFetch
  });
}
if (!app.isPackaged) {
  dotenv.config({ path: path.join(process.cwd(), ".env") });
}
installPackagedAirouterTransport();
app.commandLine.appendSwitch("audio-buffer-size", "512");
console.log("Control API:", runtimeControlApiUrl());
if (app.isPackaged) {
  console.log("Cloud AI: production control-plane proxy");
} else {
  console.log("AIRouter key loaded:", isAirouterConfigured());
  console.log("AIRouter base URL:", getAirouterBaseUrl());
  if (!isAirouterConfigured()) {
    console.warn("No AIRouter API key found. Using fallback interpreter.");
  }
}
const PRELOAD_PATH = fileURLToPath(new URL("../preload/index.mjs", import.meta.url));
const RENDERER_INDEX_PATH = fileURLToPath(new URL("../renderer/index.html", import.meta.url));
const DEV_SERVER_URL = process.env.ELECTRON_RENDERER_URL;
function appIconRoot() {
  return app.isPackaged ? path.join(process.resourcesPath, "assets", "app-icon") : path.join(process.cwd(), "assets", "app-icon");
}
function resolveWindowIconPath() {
  const root = appIconRoot();
  if (process.platform === "win32") {
    return path.join(root, "icon.ico");
  }
  return path.join(root, "icon.png");
}
function resolveDockIconPath() {
  return path.join(appIconRoot(), "dock-icon.png");
}
let mainWindow = null;
let loopbackClose = null;
const queuedAuthUrls = [];
let deliverAuthUrl = null;
function handleOsAuthUrl(url) {
  if (deliverAuthUrl) {
    deliverAuthUrl(url);
    return;
  }
  queuedAuthUrls.push(url);
}
app.on("open-url", (event, url) => {
  event.preventDefault();
  handleOsAuthUrl(url);
});
function broadcastHandoff(event) {
  for (const win of BrowserWindow.getAllWindows()) {
    if (!win.isDestroyed()) {
      win.webContents.send(IPC_CHANNELS.authHandoff, event);
    }
  }
}
function flushQueuedAuthUrls() {
  while (queuedAuthUrls.length > 0) {
    const next = queuedAuthUrls.shift();
    if (next) {
      handleOsAuthUrl(next);
    }
  }
}
if (!app.isPackaged) {
  app.setPath("userData", path.join(app.getPath("appData"), "Melodex Studio Dev"));
}
const gotTheLock = app.requestSingleInstanceLock();
function sendAuthState(win) {
  if (!win || win.isDestroyed()) {
    return;
  }
  win.webContents.send(IPC_CHANNELS.authStateChanged, getPublicSession());
}
function sendEntitlements(win, snapshot) {
  if (!win || win.isDestroyed()) {
    return;
  }
  win.webContents.send(IPC_CHANNELS.entitlementsChanged, snapshot);
}
function createMainWindow() {
  const iconImage = nativeImage.createFromPath(resolveWindowIconPath());
  const { width: workAreaWidth, height: workAreaHeight } = screen.getPrimaryDisplay().workAreaSize;
  const width = Math.min(1400, workAreaWidth - 48);
  const height = Math.min(900, workAreaHeight - 48);
  const window = new BrowserWindow({
    title: "Melodex Studio",
    width,
    height,
    minWidth: 1100,
    minHeight: 720,
    show: false,
    backgroundColor: "#161618",
    titleBarStyle: process.platform === "darwin" ? "hidden" : "default",
    ...process.platform === "darwin" ? { trafficLightPosition: { x: 14, y: 12 } } : {},
    ...!iconImage.isEmpty() ? { icon: iconImage } : {},
    webPreferences: {
      preload: PRELOAD_PATH,
      contextIsolation: true,
      nodeIntegration: false,
      sandbox: false,
      spellcheck: false
    }
  });
  window.once("ready-to-show", () => {
    window.show();
  });
  window.webContents.setWindowOpenHandler(({ url }) => {
    void shell.openExternal(url);
    return { action: "deny" };
  });
  if (!app.isPackaged && DEV_SERVER_URL) {
    void window.loadURL(DEV_SERVER_URL);
  } else {
    void window.loadFile(RENDERER_INDEX_PATH);
  }
  attachWindowCloseGuard(window);
  return window;
}
async function bootstrap() {
  app.setName("Melodex Studio");
  await app.whenReady();
  if (process.platform === "darwin" && !app.isPackaged) {
    const dockIcon = nativeImage.createFromPath(resolveDockIconPath());
    const dock = app.dock;
    if (!dockIcon.isEmpty() && dock) {
      dock.setIcon(dockIcon);
    }
  }
  if (process.defaultApp) {
    app.setAsDefaultProtocolClient("melodex", process.execPath, [path.resolve(process.cwd())]);
  } else {
    app.setAsDefaultProtocolClient("melodex");
  }
  await loadStoredToken();
  await ensureFreshSession();
  onAuthSessionChanged(() => {
    sendAuthState(mainWindow);
    void fetchEntitlements().then((snapshot) => sendEntitlements(mainWindow, snapshot));
  });
  if (getPublicSession().isAuthenticated) {
    void fetchEntitlements();
  }
  deliverAuthUrl = (url) => notifyAuthCallbackUrl(url, broadcastHandoff);
  const argvUrl = process.argv.find((a) => typeof a === "string" && a.startsWith("melodex://"));
  if (argvUrl) {
    handleOsAuthUrl(argvUrl);
  }
  flushQueuedAuthUrls();
  const loopback = await startAuthLoopbackServer({
    onCode: (code) => notifyAuthCallbackCode(code, broadcastHandoff)
  });
  if (loopback) {
    loopbackClose = loopback.close;
    console.log(`Desktop auth loopback: http://127.0.0.1:${loopback.port}${AUTH_LOOPBACK_PATH}`);
  }
  configureExportService({
    preloadPath: PRELOAD_PATH,
    ...DEV_SERVER_URL ? { rendererUrl: DEV_SERVER_URL } : {}
  });
  registerExportFileHandler();
  registerExportFfmpegJobHandler();
  mainWindow = createMainWindow();
  registerIpcHandlers(mainWindow);
  registerAppCloseIpc();
  registerBeforeQuitGuard();
  createAppMenu(() => mainWindow);
  app.on("activate", () => {
    if (BrowserWindow.getAllWindows().length === 0) {
      mainWindow = createMainWindow();
      registerIpcHandlers(mainWindow);
      createAppMenu(() => mainWindow);
      sendAuthState(mainWindow);
    }
  });
  app.on("window-all-closed", () => {
    if (process.platform !== "darwin") {
      app.quit();
    }
  });
}
if (!gotTheLock) {
  const userDataDir = app.getPath("userData");
  deliverAuthUrl = (url) => {
    try {
      writePendingAuthUrl(userDataDir, url);
    } catch (err) {
      console.error("[auth] failed to forward sign-in link to the running app", err);
    }
  };
  flushQueuedAuthUrls();
  const argvUrl = process.argv.find((a) => typeof a === "string" && a.startsWith("melodex://"));
  if (argvUrl) {
    handleOsAuthUrl(argvUrl);
  }
  void app.whenReady().then(() => {
    setTimeout(() => app.quit(), 1500);
  });
} else {
  app.on("second-instance", (_event, argv) => {
    const url = argv.find((a) => typeof a === "string" && a.startsWith("melodex://"));
    if (url) {
      handleOsAuthUrl(url);
    }
    if (mainWindow) {
      if (mainWindow.isMinimized()) {
        mainWindow.restore();
      }
      mainWindow.focus();
    }
  });
  app.on("before-quit", () => {
    if (loopbackClose) {
      void loopbackClose();
      loopbackClose = null;
    }
  });
  void bootstrap();
}
//# sourceMappingURL=index.js.map
