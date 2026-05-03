import { describe, expect, it } from 'vitest';

import { exportStemFileBase } from '../src/common/audioRender';

describe('exportStemFileBase', () => {
  it('builds sanitized project_track base', () => {
    expect(exportStemFileBase('My Song!', 'Kick #1')).toBe('my-song_kick-1');
  });
});
