/**
 * Upload Melodex Studio desktop installers to object storage.
 *
 * Reads already-built artifacts from `release/` (gitignored). Does not commit binaries.
 * Prefers `MELODEX_CONTENT_UPLOAD_BASE_URL` (HTTPS PUT). If that is unset,
 * falls back to `aws s3 cp` using `MELODEX_CONTENT_S3_URI` (default
 * `s3://melodex-content`) and `MELODEX_CONTENT_S3_REGION` (default `eu-north-1`).
 *
 * Public GET is granted by the bucket policy on `desktop/*`, same model as MIDI packs.
 * Website downloads stay at `desktop/v{version}/`. electron-updater reads
 * `desktop/updates/latest-mac.yml` and `desktop/updates/latest.yml`.
 */
import { createHash } from 'node:crypto';
import { spawnSync } from 'node:child_process';
import { createReadStream, existsSync } from 'node:fs';
import { mkdir, readFile, stat, writeFile } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { pipeline } from 'node:stream/promises';

const version = process.env.MELODEX_DESKTOP_RELEASE_VERSION ?? '1.1.2';
const releaseDir = process.argv[2] ?? 'release';
const base = (process.env.MELODEX_CONTENT_UPLOAD_BASE_URL ?? '').replace(/\/+$/, '');
const s3Uri = (process.env.MELODEX_CONTENT_S3_URI ?? 's3://melodex-content').replace(/\/+$/, '');
const s3Region = process.env.MELODEX_CONTENT_S3_REGION ?? 'eu-north-1';
const prefix = `desktop/v${version}`;
const updatePrefix = 'desktop/updates';

type Artifact = {
  localName: string;
  objectKey: string;
  downloadFilename: string;
  contentType: string;
};

const artifacts: Artifact[] = [
  {
    localName: `Melodex Studio-${version}-arm64.dmg`,
    objectKey: `Melodex-Studio-${version}-arm64.dmg`,
    downloadFilename: `Melodex Studio-${version}-arm64.dmg`,
    contentType: 'application/x-apple-diskimage'
  },
  {
    localName: `Melodex Studio-${version}-arm64-mac.zip`,
    objectKey: `Melodex-Studio-${version}-arm64-mac.zip`,
    downloadFilename: `Melodex Studio-${version}-arm64-mac.zip`,
    contentType: 'application/zip'
  },
  {
    localName: `Melodex Studio Setup ${version}.exe`,
    objectKey: `Melodex-Studio-Setup-${version}.exe`,
    downloadFilename: `Melodex Studio Setup ${version}.exe`,
    contentType: 'application/x-msdownload'
  }
];

const CACHE_CONTROL = 'public, max-age=31536000, immutable';
const UPDATE_YML_CACHE = 'public, max-age=60';

type FeedFile = {
  localName: string;
  objectKey: string;
  contentType: string;
  cacheControl: string;
};

const updateFeedFiles: FeedFile[] = [
  {
    localName: `Melodex Studio-${version}-arm64-mac.zip`,
    objectKey: `Melodex Studio-${version}-arm64-mac.zip`,
    contentType: 'application/zip',
    cacheControl: CACHE_CONTROL
  },
  {
    localName: `Melodex Studio-${version}-arm64-mac.zip.blockmap`,
    objectKey: `Melodex Studio-${version}-arm64-mac.zip.blockmap`,
    contentType: 'application/octet-stream',
    cacheControl: CACHE_CONTROL
  },
  {
    localName: 'latest-mac.yml',
    objectKey: 'latest-mac.yml',
    contentType: 'text/yaml; charset=utf-8',
    cacheControl: UPDATE_YML_CACHE
  },
  {
    localName: `Melodex Studio Setup ${version}.exe`,
    objectKey: `Melodex Studio Setup ${version}.exe`,
    contentType: 'application/x-msdownload',
    cacheControl: CACHE_CONTROL
  },
  {
    localName: `Melodex Studio Setup ${version}.exe.blockmap`,
    objectKey: `Melodex Studio Setup ${version}.exe.blockmap`,
    contentType: 'application/octet-stream',
    cacheControl: CACHE_CONTROL
  },
  {
    localName: 'latest.yml',
    objectKey: 'latest.yml',
    contentType: 'text/yaml; charset=utf-8',
    cacheControl: UPDATE_YML_CACHE
  }
];

function contentDisposition(filename: string): string {
  return `attachment; filename="${filename}"`;
}

async function sha256File(path: string): Promise<{ sha256: string; byteSize: number }> {
  const hash = createHash('sha256');
  await pipeline(createReadStream(path), hash);
  const byteSize = (await stat(path)).size;
  return { sha256: hash.digest('hex'), byteSize };
}

async function putHttps(
  path: string,
  body: Buffer,
  contentType: string,
  filename: string,
  cacheControl = CACHE_CONTROL
): Promise<void> {
  const url = `${base}/${path.replace(/^\/+/, '')}`;
  const response = await fetch(url, {
    method: 'PUT',
    headers: {
      'content-type': contentType,
      'cache-control': cacheControl,
      'content-disposition': contentDisposition(filename),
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

function putS3(
  localPath: string,
  key: string,
  contentType: string,
  filename: string,
  cacheControl = CACHE_CONTROL
): void {
  const dest = `${s3Uri}/${key}`;
  const result = spawnSync(
    'aws',
    [
      's3',
      'cp',
      localPath,
      dest,
      '--region',
      s3Region,
      '--content-type',
      contentType,
      '--cache-control',
      cacheControl,
      '--content-disposition',
      contentDisposition(filename),
      '--checksum-algorithm',
      'SHA256'
    ],
    { stdio: 'inherit' }
  );
  if (result.status !== 0) {
    throw new Error(`aws s3 cp failed for ${dest} (exit ${result.status ?? 'unknown'})`);
  }
}

async function uploadObject(
  localPath: string,
  objectPath: string,
  contentType: string,
  filename: string,
  cacheControl = CACHE_CONTROL
): Promise<void> {
  if (base) {
    const body = await readFile(localPath);
    await putHttps(objectPath, body, contentType, filename, cacheControl);
  } else {
    putS3(localPath, objectPath, contentType, filename, cacheControl);
  }
}

const sums: string[] = [];
for (const artifact of artifacts) {
  const localPath = join(releaseDir, artifact.localName);
  const { sha256, byteSize } = await sha256File(localPath);
  console.log(`${sha256}  ${byteSize}  ${artifact.localName}`);
  sums.push(`${sha256}  ${artifact.objectKey}`);
  await uploadObject(
    localPath,
    `${prefix}/${artifact.objectKey}`,
    artifact.contentType,
    artifact.downloadFilename
  );
}

const sumsDir = join(tmpdir(), 'melodex-desktop-release');
await mkdir(sumsDir, { recursive: true });
const sumsPath = join(sumsDir, 'SHA256SUMS');
const sumsBody = `${sums.join('\n')}\n`;
await writeFile(sumsPath, sumsBody, 'utf8');
const sumsKey = `${prefix}/SHA256SUMS`;
if (base) {
  await putHttps(sumsKey, Buffer.from(sumsBody), 'text/plain; charset=utf-8', 'SHA256SUMS');
} else {
  putS3(sumsPath, sumsKey, 'text/plain; charset=utf-8', 'SHA256SUMS');
}
console.log(`Uploaded ${s3Uri}/${sumsKey}`);

for (const file of updateFeedFiles) {
  const localPath = join(releaseDir, file.localName);
  if (!existsSync(localPath)) {
    console.log(`Skipping missing update feed file ${file.localName}`);
    continue;
  }
  await uploadObject(
    localPath,
    `${updatePrefix}/${file.objectKey}`,
    file.contentType,
    file.objectKey,
    file.cacheControl
  );
}
