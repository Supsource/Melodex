export type UpdateStatus =
  | { status: 'idle' }
  | { status: 'checking' }
  | { status: 'available'; version: string }
  | { status: 'downloading'; version: string; percent: number | null }
  | { status: 'downloaded'; version: string }
  | { status: 'error'; message: string };

export function updateNoticeVersion(status: UpdateStatus): string | null {
  if (status.status === 'available' || status.status === 'downloading' || status.status === 'downloaded') {
    return status.version;
  }
  return null;
}

export function shouldShowUpdateNotice(status: UpdateStatus, dismissedVersion: string | null): boolean {
  const version = updateNoticeVersion(status);
  if (!version) {
    return false;
  }
  return version !== dismissedVersion;
}
