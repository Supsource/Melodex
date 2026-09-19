import { isAbsolute, relative, resolve, sep } from 'node:path';

function isWithin(candidate: string, root: string): boolean {
  const rel = relative(resolve(root), resolve(candidate));
  return rel === '' || (!rel.startsWith(`..${sep}`) && rel !== '..' && !isAbsolute(rel));
}

export function resolveRelativePathWithin(root: string, input: string): string | null {
  if (!input || isAbsolute(input)) {
    return null;
  }
  const candidate = resolve(root, input);
  return isWithin(candidate, root) ? candidate : null;
}

export function isAuthorizedAudioReadPath(
  canonicalPath: string,
  allowedRoots: readonly string[],
  temporaryRoot: string
): boolean {
  if (allowedRoots.some((root) => isWithin(canonicalPath, root))) {
    return true;
  }

  if (!isWithin(canonicalPath, temporaryRoot)) {
    return false;
  }
  const rel = relative(resolve(temporaryRoot), resolve(canonicalPath));
  const ownerDirectory = rel.split(sep)[0] ?? '';
  return ownerDirectory.startsWith('melodex-proj-') || ownerDirectory.startsWith('melodex-hist-');
}
