/**
 * Upload midi-core pack artifacts to object storage.
 *
 * Expects `content/midi-core/v1/pack.zip` and `manifest.json`.
 * Set MELODEX_CONTENT_UPLOAD_BASE_URL to an HTTPS prefix that accepts PUT
 * of `content/midi/midi-core/v1/pack.zip` and `.../manifest.json`.
 */
import { readFile } from 'node:fs/promises';
import { join } from 'node:path';

const version = process.env.MELODEX_MIDI_CORE_VERSION ?? '1';
const outDir = process.argv[2] ?? `content/midi-core/v${version}`;
const base = (process.env.MELODEX_CONTENT_UPLOAD_BASE_URL ?? '').replace(/\/+$/, '');

async function put(path: string, body: Buffer, contentType: string): Promise<void> {
  if (!base) {
    console.log(`Would upload ${path} (${body.byteLength} bytes, ${contentType})`);
    return;
  }
  const url = `${base}/${path.replace(/^\/+/, '')}`;
  const response = await fetch(url, {
    method: 'PUT',
    headers: {
      'content-type': contentType,
      ...(process.env.MELODEX_CONTENT_UPLOAD_TOKEN
        ? { authorization: `Bearer ${process.env.MELODEX_CONTENT_UPLOAD_TOKEN}` }
        : {})
    },
    body
  });
  if (!response.ok) {
    throw new Error(`Upload failed ${response.status} for ${url}`);
  }
  console.log(`Uploaded ${url}`);
}

const zip = await readFile(join(outDir, 'pack.zip'));
const manifest = await readFile(join(outDir, 'manifest.json'));
const prefix = `content/midi/midi-core/v${version}`;
await put(`${prefix}/pack.zip`, zip, 'application/zip');
await put(`${prefix}/manifest.json`, manifest, 'application/json');
if (!base) {
  console.log('Set MELODEX_CONTENT_UPLOAD_BASE_URL to PUT objects. Then set melodex-web MELODEX_CONTENT_BASE_URL and SHA256 env vars from pack.sha256.');
}
