import { describe, expect, it } from 'vitest';

import {
  applyPreferencesPatch,
  decideAutosaveRestore,
  DEFAULT_USER_PREFERENCES,
  mergeUserPreferences,
  sanitizePreferencesPatch
} from '../src/common/userPreferences';
import { SETTINGS_CATEGORIES } from '../src/renderer/components/settings/settingsCategories';
import { SHORTCUT_CATALOG } from '../src/renderer/components/settings/shortcutCatalog';

describe('userPreferences', () => {
  it('defaults planner provider to Claude', () => {
    const merged = mergeUserPreferences(undefined);
    expect(merged.autosaveDelayMs).toBe(60_000);
    expect(merged.confirmAutosaveRestore).toBe(true);
    expect(merged.rememberLastExportLocation).toBe(false);
    expect(merged.plannerProvider).toBe('anthropic');
    expect(merged.llmComposerEnabled).toBe(false);
  });

  it('clamps bpm and ignores lastExportDirectory in patches', () => {
    const patch = sanitizePreferencesPatch({
      lastExportDirectory: '/tmp/secret',
      apiKeys: { braveSearch: 'x' },
      newProject: { bpm: 900, key: 'A Minor', timeSignature: '4/4' }
    });
    expect(patch).not.toHaveProperty('lastExportDirectory');
    expect(patch).not.toHaveProperty('apiKeys');
    expect(patch.newProject?.bpm).toBe(300);
  });

  it('merges nested export defaults', () => {
    const next = applyPreferencesPatch(DEFAULT_USER_PREFERENCES, {
      exportDefaults: { ...DEFAULT_USER_PREFERENCES.exportDefaults, codec: 'flac' }
    });
    expect(next.exportDefaults.codec).toBe('flac');
    expect(next.exportDefaults.mode).toBe('both');
  });

  it('decideAutosaveRestore skips the prompt when confirmation is off', () => {
    let asked = false;
    const restore = decideAutosaveRestore(false, () => {
      asked = true;
      return false;
    });
    expect(restore).toBe(true);
    expect(asked).toBe(false);
  });

  it('decideAutosaveRestore uses the prompt when confirmation is on', () => {
    expect(decideAutosaveRestore(true, () => false)).toBe(false);
    expect(decideAutosaveRestore(true, () => true)).toBe(true);
  });
});

describe('settings V1 surface', () => {
  it('exposes nine wired categories and a non-empty shortcut catalog', () => {
    expect(SETTINGS_CATEGORIES).toHaveLength(9);
    expect(SHORTCUT_CATALOG.length).toBeGreaterThan(5);
  });
});
