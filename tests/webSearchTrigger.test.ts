import { describe, expect, it } from 'vitest';

import { buildPromptWithWebResults, parseAtWebDirective } from '@common/webSearchTrigger';

describe('parseAtWebDirective', () => {
  it('extracts query after @web', () => {
    expect(parseAtWebDirective('@web jazz chord progressions')).toBe('jazz chord progressions');
    expect(parseAtWebDirective('  @web   hello world  ')).toBe('hello world');
    expect(parseAtWebDirective('before @web tail query')).toBe('tail query');
  });

  it('returns null when missing or empty', () => {
    expect(parseAtWebDirective('no directive here')).toBeNull();
    expect(parseAtWebDirective('@web')).toBeNull();
    expect(parseAtWebDirective('@web   ')).toBeNull();
  });
});

describe('buildPromptWithWebResults', () => {
  it('formats numbered Brave-style hits and user line', () => {
    const out = buildPromptWithWebResults('original @web jazz', 'jazz', [
      { title: 'T1', url: 'https://a.test', snippet: 'S1' },
      { title: 'T2', url: 'https://b.test', snippet: '' }
    ]);
    expect(out).toContain('Web search results for "jazz":');
    expect(out).toContain('1. [T1](https://a.test): S1');
    expect(out).toContain('User: original @web jazz');
  });

  it('includes error preamble when fetch failed', () => {
    expect(buildPromptWithWebResults('help', 'q', [], 'boom')).toContain('boom');
    expect(buildPromptWithWebResults('help', 'q', [], 'boom')).toContain('User: help');
  });
});
