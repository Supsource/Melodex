import type { MusicProject } from '../common/types';
import { compareSemver, parseSemver } from '../common/semver';
import { APP_VERSION } from '../lib/version';

const LEGACY_VERSION = '1.0';

/** Older Melodex project files stay readable after an app version bump. */
export function isReadableProjectVersion(version: string | undefined): boolean {
  if (!version || version === LEGACY_VERSION) {
    return true;
  }
  if (!parseSemver(version)) {
    return false;
  }
  return compareSemver(version, APP_VERSION) <= 0;
}

export function normalizeProjectVersion(project: MusicProject): MusicProject {
  const projVersion = project.version as string | undefined;
  if (isReadableProjectVersion(projVersion)) {
    project.version = APP_VERSION;
  }
  return project;
}

export function isLegacyProject(project: MusicProject): boolean {
  const projVersion = project.version as string | undefined;
  return !projVersion || projVersion === LEGACY_VERSION;
}