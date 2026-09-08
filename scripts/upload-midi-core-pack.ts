/**
 * Upload midi-core pack artifacts to object storage.
 *
 * Expects `content/midi-core/v1/pack.zip` and `manifest.json`.
 * Prefers `MELODEX_CONTENT_UPLOAD_BASE_URL` (HTTPS PUT). If that is unset,
 * falls back to `aws s3 cp` using `MELODEX_CONTENT_S3_URI` (default
 * `s3://melodex-content`) and `MELODEX_CONTENT_S3_REGION` (default `eu-north-1`).
 */
import { spawnSync } from 'node:child_process';
import { readFile } from 'node:fs/promises';
import { join } from 'node:path';

const version = process.env.MELODEX_MIDI_CORE_VERSION ?? '1';
const outDir = process.argv[2] ?? `content/midi-core/v${version}`;
const base = (process.env.MELODEX_CONTENT_UPLOAD_BASE_URL ?? '').replace(/\/+$/, '');
const s3Uri = (process.env.MELODEX_CONTENT_S3_URI ?? 's3://melodex-content').replace(/\/+$/, '');
const s3Region = process.env.MELODEX_CONTENT_S3_REGION ?? 'eu-north-1';
const prefix = `content/midi/midi-core/v${version}`;

async function putHttps(path: string, body: Buffer, contentType: string): Promise<void> {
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

function putS3(localPath: string, key: string, contentType: string): void {
  const dest = `${s3Uri}/${key}`;
  const result = spawnSync(
    'aws',
    ['s3', 'cp', localPath, dest, '--region', s3Region, '--content-type', contentType],
    { stdio: 'inherit' }
  );
  if (result.status !== 0) {
    throw new Error(`aws s3 cp failed for ${dest} (exit ${result.status ?? 'unknown'})`);
  }
}

const zipPath = join(outDir, 'pack.zip');
const manifestPath = join(outDir, 'manifest.json');
const zip = await readFile(zipPath);
const manifest = await readFile(manifestPath);

if (base) {
  await putHttps(`${prefix}/pack.zip`, zip, 'application/zip');
  await putHttps(`${prefix}/manifest.json`, manifest, 'application/json');
} else {
  console.log(`Uploading via aws s3 cp to ${s3Uri}/${prefix} (${s3Region})`);
  putS3(zipPath, `${prefix}/pack.zip`, 'application/zip');
  putS3(manifestPath, `${prefix}/manifest.json`, 'application/json');
}
