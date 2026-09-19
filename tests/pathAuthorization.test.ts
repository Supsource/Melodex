import { join } from 'node:path';

import { describe, expect, it } from 'vitest';

import {
  isAuthorizedAudioReadPath,
  resolveRelativePathWithin
} from '../src/main/pathAuthorization';

describe('privileged media path authorization', () => {
  const documentsRoot = '/Users/test/Documents/Melodex';
  const assetsRoot = '/Applications/Melodex.app/Contents/Resources/assets';
  const temporaryRoot = '/private/tmp';

  it('resolves only relative paths contained by the requested root', () => {
    expect(resolveRelativePathWithin(documentsRoot, 'Imports/kick.wav')).toBe(
      join(documentsRoot, 'Imports/kick.wav')
    );
    expect(resolveRelativePathWithin(documentsRoot, '../Secrets/token')).toBeNull();
    expect(resolveRelativePathWithin(documentsRoot, '/etc/passwd')).toBeNull();
  });

  it('allows application-owned documents and packaged assets', () => {
    expect(isAuthorizedAudioReadPath(
      join(documentsRoot, 'Imports/kick.wav'),
      [documentsRoot, assetsRoot],
      temporaryRoot
    )).toBe(true);
    expect(isAuthorizedAudioReadPath(
      join(assetsRoot, 'samples/kick.wav'),
      [documentsRoot, assetsRoot],
      temporaryRoot
    )).toBe(true);
  });

  it('allows only Melodex-owned extraction directories under temp', () => {
    expect(isAuthorizedAudioReadPath(
      '/private/tmp/melodex-proj-Ab12/audio/stem.wav',
      [documentsRoot, assetsRoot],
      temporaryRoot
    )).toBe(true);
    expect(isAuthorizedAudioReadPath(
      '/private/tmp/unrelated-app/secret.wav',
      [documentsRoot, assetsRoot],
      temporaryRoot
    )).toBe(false);
  });

  it('rejects arbitrary absolute paths', () => {
    expect(isAuthorizedAudioReadPath(
      '/Users/test/.ssh/id_ed25519',
      [documentsRoot, assetsRoot],
      temporaryRoot
    )).toBe(false);
  });
});
