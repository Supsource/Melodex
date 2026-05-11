import type { MusicProject } from '../common/types';
import { APP_VERSION } from '../lib/version';

const LEGACY_VERSION = '1.0';

export function normalizeProjectVersion(project: MusicProject): MusicProject {
  const projVersion = project.version as string | undefined;
  if (!projVersion || projVersion === LEGACY_VERSION) {
    project.version = APP_VERSION;
  }
  return project;
}

export function isLegacyProject(project: MusicProject): boolean {
  const projVersion = project.version as string | undefined;
  return !projVersion || projVersion === LEGACY_VERSION;
}