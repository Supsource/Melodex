import { existsSync, readFileSync, unlinkSync, writeFileSync } from 'node:fs';
import { join } from 'node:path';

const PENDING_FILE = 'pending-melodex-url';

export function pendingAuthUrlPath(userDataDir: string): string {
  return join(userDataDir, PENDING_FILE);
}

export function writePendingAuthUrl(userDataDir: string, url: string): void {
  writeFileSync(pendingAuthUrlPath(userDataDir), url, 'utf8');
}

export function consumePendingAuthUrl(userDataDir: string): string | null {
  const file = pendingAuthUrlPath(userDataDir);
  if (!existsSync(file)) {
    return null;
  }
  try {
    const raw = readFileSync(file, 'utf8').trim();
    unlinkSync(file);
    return raw.length > 0 ? raw : null;
  } catch {
    return null;
  }
}
