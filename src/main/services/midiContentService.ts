import { createHash } from 'node:crypto';
import { existsSync } from 'node:fs';
import {
  mkdir,
  readFile,
  rename,
  rm,
  writeFile
} from 'node:fs/promises';
import { dirname, join, resolve, sep } from 'node:path';

import { app } from 'electron';
import JSZip from 'jszip';

import {
  MIDI_CORE_PACK_ID,
  parseMidiContentManifest,
  searchMidiContentClips,
  type MidiContentCurrentRecord,
  type MidiContentDownloadProgress,
  type MidiContentInstallStatus,
  type MidiContentManifest,
  type MidiContentPackLatest,
  type MidiLibraryClipDetail
} from '../../common/midiContentPack';
import { midiFileToNoteEvents } from '../../common/midiFileToNoteEvents';
import { melodexWebBaseUrl } from './melodexUrls';

export type MidiContentProgressListener = (progress: MidiContentDownloadProgress) => void;

export interface MidiContentRuntime {
  userDataPath: string;
  fetchImpl?: typeof fetch;
  apiBaseUrl?: string;
}

const emptyStatus = (): MidiContentInstallStatus => ({
  installed: false,
  packId: MIDI_CORE_PACK_ID,
  packVersion: null,
  clipCount: 0,
  sha256: null,
  installedAt: null
});

let cachedManifest: MidiContentManifest | null = null;
let cachedPackVersion: number | null = null;
let cachedClipNotes = new Map<string, MidiLibraryClipDetail['notes']>();
let cachedClipNotesPackVersion: number | null = null;
let activeAbort: AbortController | null = null;
let downloadInFlight: Promise<MidiContentInstallStatus> | null = null;

export function midiLibraryRoot(userDataPath: string): string {
  return join(userDataPath, 'midi-library');
}

export function midiCoreRoot(userDataPath: string): string {
  return join(midiLibraryRoot(userDataPath), MIDI_CORE_PACK_ID);
}

export function midiCoreVersionDir(userDataPath: string, packVersion: number): string {
  return join(midiCoreRoot(userDataPath), `v${packVersion}`);
}

export function midiCoreCurrentPath(userDataPath: string): string {
  return join(midiCoreRoot(userDataPath), 'current.json');
}

export function midiCoreTmpDir(userDataPath: string): string {
  return join(midiCoreRoot(userDataPath), 'tmp');
}

export function sha256Hex(bytes: Uint8Array | Buffer): string {
  return createHash('sha256').update(bytes).digest('hex');
}

function cloneMidiNotes(notes: MidiLibraryClipDetail['notes']): MidiLibraryClipDetail['notes'] {
  return notes.map((note) => ({ ...note }));
}

export function assertSafeArchivePath(entryName: string, rootDir: string): string {
  const normalized = entryName.replace(/\\/g, '/').replace(/^\/+/, '');
  if (!normalized || normalized.includes('..') || normalized.startsWith('/')) {
    throw new Error(`Rejected zip path: ${entryName}`);
  }
  const resolved = resolve(rootDir, ...normalized.split('/'));
  const root = resolve(rootDir);
  if (resolved !== root && !resolved.startsWith(root + sep)) {
    throw new Error(`Rejected zip path: ${entryName}`);
  }
  return resolved;
}

export function resolveExtractedPackRoot(stagingRoot: string): string {
  if (existsSync(join(stagingRoot, 'manifest.json'))) {
    return stagingRoot;
  }
  const nestedCandidates = [
    join(stagingRoot, MIDI_CORE_PACK_ID, 'v2'),
    join(stagingRoot, MIDI_CORE_PACK_ID, 'v1'),
    join(stagingRoot, 'v2'),
    join(stagingRoot, 'v1')
  ];
  for (const candidate of nestedCandidates) {
    if (existsSync(join(candidate, 'manifest.json'))) {
      return candidate;
    }
  }
  return stagingRoot;
}

export function assertAllowedPackUrl(url: string): URL {
  const parsed = new URL(url);
  const local = parsed.hostname === '127.0.0.1' || parsed.hostname === 'localhost';
  if (parsed.protocol === 'https:') {
    return parsed;
  }
  if (parsed.protocol === 'http:' && local) {
    return parsed;
  }
  throw new Error('Pack URL must be HTTPS (or localhost HTTP in development).');
}

function fetchImpl(runtime: MidiContentRuntime): typeof fetch {
  return runtime.fetchImpl ?? fetch;
}

function apiBase(runtime: MidiContentRuntime): string {
  return (runtime.apiBaseUrl ?? melodexWebBaseUrl(process.env, { packaged: app.isPackaged })).replace(
    /\/+$/,
    ''
  );
}

async function readJsonFile(path: string): Promise<unknown | null> {
  if (!existsSync(path)) {
    return null;
  }
  const raw = await readFile(path, 'utf8');
  return JSON.parse(raw) as unknown;
}

export async function readCurrentRecord(userDataPath: string): Promise<MidiContentCurrentRecord | null> {
  const raw = await readJsonFile(midiCoreCurrentPath(userDataPath));
  if (!raw || typeof raw !== 'object' || raw === null) {
    return null;
  }
  const record = raw as Record<string, unknown>;
  if (typeof record.packVersion !== 'number' || typeof record.sha256 !== 'string' || typeof record.installedAt !== 'string') {
    return null;
  }
  return {
    packVersion: record.packVersion,
    sha256: record.sha256.toLowerCase(),
    installedAt: record.installedAt
  };
}

export async function getMidiContentStatus(userDataPath: string): Promise<MidiContentInstallStatus> {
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

export async function loadInstalledManifest(
  userDataPath: string,
  options?: { bypassCache?: boolean }
): Promise<MidiContentManifest | null> {
  const current = await readCurrentRecord(userDataPath);
  if (!current) {
    cachedManifest = null;
    cachedPackVersion = null;
    return null;
  }
  if (!options?.bypassCache && cachedManifest && cachedPackVersion === current.packVersion) {
    return cachedManifest;
  }
  const manifestPath = join(midiCoreVersionDir(userDataPath, current.packVersion), 'manifest.json');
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

export async function searchInstalledMidiClips(
  userDataPath: string,
  query: string,
  category?: string | null
) {
  const manifest = await loadInstalledManifest(userDataPath);
  if (!manifest) {
    return [];
  }
  return searchMidiContentClips(manifest.clips, query, category);
}

export async function getInstalledMidiClip(
  userDataPath: string,
  clipId: string
): Promise<MidiLibraryClipDetail | null> {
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

export async function fetchMidiCoreLatest(runtime: MidiContentRuntime): Promise<MidiContentPackLatest> {
  const url = `${apiBase(runtime)}/api/content/v1/packs/${MIDI_CORE_PACK_ID}`;
  const response = await fetchImpl(runtime)(url);
  if (!response.ok) {
    throw new Error(`Unable to fetch MIDI pack metadata (${response.status}).`);
  }
  const json = (await response.json()) as MidiContentPackLatest;
  if (json.packId !== MIDI_CORE_PACK_ID || typeof json.packUrl !== 'string' || typeof json.sha256 !== 'string') {
    throw new Error('Invalid MIDI pack metadata.');
  }
  assertAllowedPackUrl(json.packUrl);
  if (json.manifestUrl) {
    assertAllowedPackUrl(json.manifestUrl);
  }
  return json;
}

/** CDN manifest sha256 is authoritative; API env metadata can lag behind redeployed packs. */
export async function resolveExpectedPackSha256(
  runtime: MidiContentRuntime,
  latest: MidiContentPackLatest
): Promise<string> {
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
    const raw = (await response.json()) as unknown;
    if (typeof raw === 'object' && raw !== null) {
      const digest = (raw as Record<string, unknown>).sha256;
      if (typeof digest === 'string' && digest.trim().length > 0) {
        return digest.toLowerCase();
      }
    }
  } catch {
    return apiDigest;
  }
  return apiDigest;
}

export async function extractZipBuffer(zipBytes: Uint8Array, destDir: string): Promise<void> {
  const zip = await JSZip.loadAsync(zipBytes);
  const entries = Object.keys(zip.files);
  if (entries.length === 0) {
    throw new Error('Pack zip is empty.');
  }
  for (const name of entries) {
    const entry = zip.files[name];
    if (!entry || entry.dir) {
      continue;
    }
    const dest = assertSafeArchivePath(name, destDir);
    await mkdir(dirname(dest), { recursive: true });
    const data = await entry.async('nodebuffer');
    await writeFile(dest, data);
  }
}

export async function validateExtractedPack(packDir: string): Promise<MidiContentManifest> {
  const raw = await readJsonFile(join(packDir, 'manifest.json'));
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

async function writeCurrentAtomic(userDataPath: string, record: MidiContentCurrentRecord): Promise<void> {
  const dest = midiCoreCurrentPath(userDataPath);
  const tmp = `${dest}.tmp`;
  await mkdir(dirname(dest), { recursive: true });
  await writeFile(tmp, JSON.stringify(record, null, 2), 'utf8');
  await rename(tmp, dest);
  cachedManifest = null;
  cachedPackVersion = null;
  cachedClipNotes.clear();
  cachedClipNotesPackVersion = null;
}

export async function installMidiCoreFromZip(
  runtime: MidiContentRuntime,
  zipBytes: Uint8Array,
  expected: { sha256: string; packVersion?: number },
  onProgress?: MidiContentProgressListener
): Promise<MidiContentInstallStatus> {
  const digest = sha256Hex(zipBytes);
  if (digest !== expected.sha256.toLowerCase()) {
    throw new Error('Pack checksum did not match.');
  }
  onProgress?.({
    packId: MIDI_CORE_PACK_ID,
    receivedBytes: zipBytes.byteLength,
    totalBytes: zipBytes.byteLength,
    phase: 'verify',
    message: 'Checksum verified'
  });

  const stagingRoot = join(midiCoreTmpDir(runtime.userDataPath), `extract-${Date.now()}`);
  await mkdir(stagingRoot, { recursive: true });
  try {
    onProgress?.({
      packId: MIDI_CORE_PACK_ID,
      receivedBytes: zipBytes.byteLength,
      totalBytes: zipBytes.byteLength,
      phase: 'install',
      message: 'Extracting pack'
    });
    await extractZipBuffer(zipBytes, stagingRoot);
    const nested = resolveExtractedPackRoot(stagingRoot);
    const manifest = await validateExtractedPack(nested);
    if (expected.packVersion && manifest.packVersion !== expected.packVersion) {
      throw new Error('Pack version did not match metadata.');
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
      installedAt: new Date().toISOString()
    });
    onProgress?.({
      packId: MIDI_CORE_PACK_ID,
      receivedBytes: zipBytes.byteLength,
      totalBytes: zipBytes.byteLength,
      phase: 'done',
      message: `Installed ${manifest.clipCount} clips`
    });
    return getMidiContentStatus(runtime.userDataPath);
  } finally {
    await rm(midiCoreTmpDir(runtime.userDataPath), { recursive: true, force: true }).catch(() => undefined);
  }
}

async function downloadZip(
  runtime: MidiContentRuntime,
  url: string,
  destFile: string,
  onProgress?: MidiContentProgressListener,
  signal?: AbortSignal
): Promise<Uint8Array> {
  assertAllowedPackUrl(url);
  const response = await fetchImpl(runtime)(url, signal ? { signal } : undefined);
  if (!response.ok) {
    throw new Error(`Download failed (${response.status}).`);
  }
  const total = Number(response.headers.get('content-length') ?? 0);
  const chunks: Uint8Array[] = [];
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
          phase: 'download',
          message: 'Downloading MIDI library'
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

export function cancelMidiContentDownload(): void {
  activeAbort?.abort();
}

export async function downloadAndInstallMidiCore(
  runtime: MidiContentRuntime,
  onProgress?: MidiContentProgressListener
): Promise<MidiContentInstallStatus> {
  if (downloadInFlight) {
    return downloadInFlight;
  }
  downloadInFlight = (async () => {
    activeAbort = new AbortController();
    try {
      const latest = await fetchMidiCoreLatest(runtime);
      const expectedSha256 = await resolveExpectedPackSha256(runtime, latest);
      const tmpFile = join(midiCoreTmpDir(runtime.userDataPath), 'pack.zip.partial');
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
        phase: 'error',
        message: error instanceof Error ? error.message : 'Download failed'
      });
      throw error;
    } finally {
      activeAbort = null;
      downloadInFlight = null;
    }
  })();
  return downloadInFlight;
}
