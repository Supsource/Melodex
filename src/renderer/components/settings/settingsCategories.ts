export const SETTINGS_CATEGORIES = [
  'general',
  'appearance',
  'audio',
  'midi',
  'ai',
  'projects',
  'export',
  'shortcuts',
  'account'
] as const;

export type SettingsCategory = (typeof SETTINGS_CATEGORIES)[number];

export const SETTINGS_CATEGORY_LABELS: Record<SettingsCategory, string> = {
  general: 'General',
  appearance: 'Appearance',
  audio: 'Audio',
  midi: 'MIDI',
  ai: 'AI',
  projects: 'Projects',
  export: 'Export',
  shortcuts: 'Shortcuts',
  account: 'Account'
};

export const SETTINGS_CATEGORY_STORAGE_KEY = 'melodex-studio.settings.category.v1';

export function isSettingsCategory(value: string): value is SettingsCategory {
  return (SETTINGS_CATEGORIES as readonly string[]).includes(value);
}
