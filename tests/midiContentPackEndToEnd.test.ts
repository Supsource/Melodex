import { existsSync } from 'node:fs';
import { mkdtemp, readFile, rm, writeFile, mkdir } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import { join } from 'node:path';

import { describe, expect, it } from 'vitest';

import { parseMidiContentManifest, searchMidiContentClips } from '../src/common/midiContentPack';
import {
  getInstalledMidiClip,
  installMidiCoreFromZip,
  loadInstalledManifest,
  resolveExtractedPackRoot,
  searchInstalledMidiClips,
  sha256Hex
} from '../src/main/services/midiContentService';

const fixturePackZip = join(process.cwd(), 'tests/fixtures/midi-core/pack.zip');
const fullPackZip = join(process.cwd(), 'content/midi-core/v1/pack.zip');

async function installPackFromFile(userDataPath: string, zipPath: string) {
  const zip = await readFile(zipPath);
  const manifest = parseMidiContentManifest(JSON.parse(await readFile(join(zipPath, '..', 'manifest.json'), 'utf8')));
  return installMidiCoreFromZip({ userDataPath }, zip, {
    sha256: sha256Hex(zip),
    packVersion: manifest.packVersion
  });
}

describe('midi content pack end-to-end', () => {
  it('resolves nested v2 pack roots after extraction', async () => {
    const stagingRoot = await mkdtemp(join(tmpdir(), 'melodex-pack-root-'));
    try {
      const nested = join(stagingRoot, 'midi-core', 'v2');
      await mkdir(nested, { recursive: true });
      await writeFile(join(nested, 'manifest.json'), '{}');
      expect(resolveExtractedPackRoot(stagingRoot)).toBe(nested);
    } finally {
      await rm(stagingRoot, { recursive: true, force: true });
    }
  });

  it('installs the v2 fixture pack and indexes all clips', async () => {
    const dir = await mkdtemp(join(tmpdir(), 'melodex-midi-fixture-'));
    try {
      const status = await installPackFromFile(dir, fixturePackZip);
      expect(status.installed).toBe(true);
      expect(status.packVersion).toBe(2);

      const manifest = await loadInstalledManifest(dir);
      expect(manifest?.clipCount).toBe(12);
      expect(manifest?.clips.every((clip) => clip.sourceFamily && clip.musicalRole)).toBe(true);

      const all = await searchInstalledMidiClips(dir, '', null);
      expect(all).toHaveLength(12);

      const authored = await searchInstalledMidiClips(dir, 'authored-pattern', null);
      expect(authored.length).toBeGreaterThan(0);

      const clip = await getInstalledMidiClip(dir, manifest!.clips[0]!.id);
      expect(clip?.notes.length).toBeGreaterThan(0);
    } finally {
      await rm(dir, { recursive: true, force: true });
    }
  });

  it('installs the full v3 production pack when built locally', async () => {
    if (!existsSync(fullPackZip)) {
      return;
    }
    const dir = await mkdtemp(join(tmpdir(), 'melodex-midi-full-'));
    try {
      const status = await installPackFromFile(dir, fullPackZip);
      expect(status.installed).toBe(true);
      expect(status.packVersion).toBe(3);
      expect(status.clipCount).toBe(1600);

      const manifest = await loadInstalledManifest(dir);
      expect(manifest?.clips).toHaveLength(1600);
      expect(searchMidiContentClips(manifest!.clips, 'guitar-figure', 'Guitar').length).toBeGreaterThan(0);

      const sampleIds = ['drum-basic-beat', 'bass-808-pattern', 'chord-major-lofi'];
      for (const id of sampleIds) {
        const clip = await getInstalledMidiClip(dir, id);
        expect(clip?.notes.length).toBeGreaterThan(0);
      }
    } finally {
      await rm(dir, { recursive: true, force: true });
    }
  });
});
