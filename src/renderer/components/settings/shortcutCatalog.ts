export interface ShortcutCatalogRow {
  action: string;
  keys: string;
  context: string;
}

export const SHORTCUT_CATALOG: ShortcutCatalogRow[] = [
  { action: 'Settings', keys: 'Cmd/Ctrl+,', context: 'Application' },
  { action: 'New project', keys: 'Cmd/Ctrl+N', context: 'File' },
  { action: 'Open project', keys: 'Cmd/Ctrl+O', context: 'File' },
  { action: 'Save project', keys: 'Cmd/Ctrl+S', context: 'File' },
  { action: 'Export', keys: 'Cmd/Ctrl+Shift+E', context: 'File' },
  { action: 'Undo', keys: 'Cmd/Ctrl+Z', context: 'Edit' },
  { action: 'Redo', keys: 'Cmd/Ctrl+Shift+Z', context: 'Edit' },
  { action: 'Play / pause', keys: 'Space', context: 'Transport' },
  { action: 'Toggle mixer', keys: 'M', context: 'Studio' },
  { action: 'Delete selected clips', keys: 'Delete / Backspace', context: 'Arrangement' },
  { action: 'Delete selected track', keys: 'Delete / Backspace', context: 'Arrangement' },
  { action: 'Split clips at playhead', keys: 'S', context: 'Arrangement' },
  { action: 'Duplicate clip', keys: 'D', context: 'Arrangement' },
  { action: 'Copy clips', keys: 'Cmd/Ctrl+C', context: 'Arrangement' },
  { action: 'Cut clips', keys: 'Cmd/Ctrl+X', context: 'Arrangement' },
  { action: 'Paste clips', keys: 'Cmd/Ctrl+V', context: 'Arrangement' },
  { action: 'Select all clips', keys: 'Cmd/Ctrl+A', context: 'Arrangement' }
];
