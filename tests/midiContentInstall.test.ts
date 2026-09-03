import { mkdtemp, rm, writeFile } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { existsSync } from 'node:fs';

import JSZip from 'jszip';
import { describe, expect, it } from 'vitest';

import { noteEventsToMidiBytes } from '../src/common/midiFileToNoteEvents';
import type { MidiContentManifest } from '../src/common/midiContentPack';
import type { MidiNoteEvent } from '../src/common/types';
import {
  assertSafeArchivePath,
  downloadAndInstallMidiCore,
  fetchMidiCoreLatest,
  getInstalledMidiClip,
  getMidiContentStatus,
  installMidiCoreFromZip,
  resolveExpectedPackSha256,
  midiCoreCurrentPath,
  searchInstalledMidiClips,
  sha256Hex
} from '../src/main/services/midiContentService';

const notes: MidiNoteEvent[] = [
  { id: 'n1', pitch: 60, startTick: 0, durationTicks: 480, velocity: 100, channel: 0 }
];

function clipMeta(id: string, name: string, path: string) {
  return {
    id,
    name,
    category: 'Chords' as const,
    tags: ['test'],
    bpm: 90,
    timeSignature: '4/4',
    bars: 2,
    path,
    provenance: 'melodex-authored' as const,
    instrumentId: 'rhodes',
    key: 'C minor'
  };
}

async function makePackZip(clipCount = 2, packVersion = 2): Promise<{ zip: Uint8Array; sha256: string; manifest: MidiContentManifest }> {
  const clips = Array.from({ length: clipCount }, (_, index) =>
    clipMeta(`fx-${index + 1}`, `Fixture ${index + 1}`, `clips/chords/fx-${index + 1}.mid`)
  );
  const manifest: MidiContentManifest = {
    schemaVersion: 1,
    packId: 'midi-core',
    packVersion,
    clipCount: clips.length,
    byteSize: 0,
    createdAt: '2026-09-03T00:00:00.000Z',
    changelog: 'Fixture pack',
    clips
  };
  const zip = new JSZip();
  zip.file('manifest.json', JSON.stringify({ ...manifest, sha256: 'pending' }));
  for (const clip of clips) {
    zip.file(clip.path, noteEventsToMidiBytes(notes, 90, clip.name));
  }
  const bytes = await zip.generateAsync({ type: 'uint8array', compression: 'DEFLATE' });
  const digest = sha256Hex(bytes);
  const withHash: MidiContentManifest = { ...manifest, sha256: digest, byteSize: bytes.byteLength };
  const zip2 = new JSZip();
  zip2.file('manifest.json', JSON.stringify(withHash));
  for (const clip of clips) {
    zip2.file(clip.path, noteEventsToMidiBytes(notes, 90, clip.name));
  }
  const finalBytes = await zip2.generateAsync({ type: 'uint8array', compression: 'DEFLATE' });
  const finalHash = sha256Hex(finalBytes);
  return {
    zip: finalBytes,
    sha256: finalHash,
    manifest: { ...withHash, sha256: finalHash, byteSize: finalBytes.byteLength }
  };
}

describe('midi content install', () => {
  it('rejects zip path traversal', () => {
    expect(() => assertSafeArchivePath('../secret.mid', '/tmp/pack')).toThrow(/Rejected/);
  });

  it('installs atomically and serves search without network', async () => {
    const dir = await mkdtemp(join(tmpdir(), 'melodex-midi-'));
    try {
      const pack = await makePackZip(3);
      const status = await installMidiCoreFromZip({ userDataPath: dir }, pack.zip, { sha256: pack.sha256 });
      expect(status.installed).toBe(true);
      expect(status.clipCount).toBe(3);
      expect(existsSync(midiCoreCurrentPath(dir))).toBe(true);

      const hits = await searchInstalledMidiClips(dir, 'Fixture 2', 'Chords');
      expect(hits).toHaveLength(1);
      const detail = await getInstalledMidiClip(dir, 'fx-2');
      expect(detail?.notes.length).toBeGreaterThan(0);
      detail!.notes[0]!.pitch = 1;
      const again = await getInstalledMidiClip(dir, 'fx-2');
      expect(again?.notes[0]?.pitch).not.toBe(1);
    } finally {
      await rm(dir, { recursive: true, force: true });
    }
  });

  it('does not write current.json on a bad hash', async () => {
    const dir = await mkdtemp(join(tmpdir(), 'melodex-midi-bad-'));
    try {
      const pack = await makePackZip(1);
      await expect(
        installMidiCoreFromZip({ userDataPath: dir }, pack.zip, { sha256: '0'.repeat(64) })
      ).rejects.toThrow(/checksum/i);
      expect(existsSync(midiCoreCurrentPath(dir))).toBe(false);
      const status = await getMidiContentStatus(dir);
      expect(status.installed).toBe(false);
    } finally {
      await rm(dir, { recursive: true, force: true });
    }
  });

  it('treats corrupt installed manifest as not installed', async () => {
    const dir = await mkdtemp(join(tmpdir(), 'melodex-midi-corrupt-'));
    try {
      const pack = await makePackZip(1);
      await installMidiCoreFromZip({ userDataPath: dir }, pack.zip, { sha256: pack.sha256 });
      const versionDir = join(dir, 'midi-library', 'midi-core', 'v2');
      await writeFile(join(versionDir, 'manifest.json'), '{"packVersion":2,"clips":[]}', 'utf8');
      const status = await getMidiContentStatus(dir);
      expect(status.installed).toBe(false);
      expect(status.clipCount).toBe(0);
    } finally {
      await rm(dir, { recursive: true, force: true });
    }
  });

  it('prefers manifest sha256 when API metadata is stale', async () => {
    const dir = await mkdtemp(join(tmpdir(), 'melodex-midi-stale-api-'));
    try {
      const pack = await makePackZip(2);
      const staleSha = '0'.repeat(64);
      const fetchImpl: typeof fetch = async (input) => {
        const url = String(input);
        if (url.includes('/api/content/v1/packs/midi-core')) {
          return new Response(
            JSON.stringify({
              packId: 'midi-core',
              packVersion: 2,
              clipCount: 2,
              changelog: 'Fixture',
              manifestUrl: 'http://127.0.0.1/manifest.json',
              packUrl: 'http://127.0.0.1/pack.zip',
              sha256: staleSha,
              byteSize: pack.zip.byteLength,
              title: 'MIDI Core'
            }),
            { status: 200, headers: { 'content-type': 'application/json' } }
          );
        }
        if (url.endsWith('/manifest.json')) {
          return new Response(JSON.stringify({ sha256: pack.sha256 }), {
            status: 200,
            headers: { 'content-type': 'application/json' }
          });
        }
        if (url.endsWith('/pack.zip')) {
          return new Response(pack.zip, {
            status: 200,
            headers: { 'content-length': String(pack.zip.byteLength) }
          });
        }
        return new Response('missing', { status: 404 });
      };
      const runtime = { userDataPath: dir, fetchImpl, apiBaseUrl: 'http://127.0.0.1' };
      const latest = await fetchMidiCoreLatest(runtime);
      await expect(resolveExpectedPackSha256(runtime, latest)).resolves.toBe(pack.sha256);
      const status = await downloadAndInstallMidiCore(runtime);
      expect(status.installed).toBe(true);
      expect(status.clipCount).toBe(2);
    } finally {
      await rm(dir, { recursive: true, force: true });
    }
  });

  it('downloads via mocked fetch then installs', async () => {
    const dir = await mkdtemp(join(tmpdir(), 'melodex-midi-dl-'));
    try {
      const pack = await makePackZip(2);
      const fetchImpl: typeof fetch = async (input) => {
        const url = String(input);
        if (url.includes('/api/content/v1/packs/midi-core')) {
          return new Response(
            JSON.stringify({
              packId: 'midi-core',
              packVersion: 2,
              clipCount: 2,
              changelog: 'Fixture',
              manifestUrl: 'http://127.0.0.1/manifest.json',
              packUrl: 'http://127.0.0.1/pack.zip',
              sha256: pack.sha256,
              byteSize: pack.zip.byteLength,
              title: 'MIDI Core'
            }),
            { status: 200, headers: { 'content-type': 'application/json' } }
          );
        }
        if (url.endsWith('/pack.zip')) {
          return new Response(pack.zip, {
            status: 200,
            headers: { 'content-length': String(pack.zip.byteLength) }
          });
        }
        return new Response('missing', { status: 404 });
      };
      const status = await downloadAndInstallMidiCore({
        userDataPath: dir,
        fetchImpl,
        apiBaseUrl: 'http://127.0.0.1'
      });
      expect(status.installed).toBe(true);
      expect(status.clipCount).toBe(2);
    } finally {
      await rm(dir, { recursive: true, force: true });
    }
  });
});
