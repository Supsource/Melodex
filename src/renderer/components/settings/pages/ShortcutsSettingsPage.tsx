import { useMemo, useState } from 'react';

import { SHORTCUT_CATALOG } from '../shortcutCatalog';
import { SettingsSection, settingsControlClass } from '../SettingsSection';

export function ShortcutsSettingsPage() {
  const [query, setQuery] = useState('');
  const rows = useMemo(() => {
    const q = query.trim().toLowerCase();
    if (!q) {
      return SHORTCUT_CATALOG;
    }
    return SHORTCUT_CATALOG.filter(
      (row) =>
        row.action.toLowerCase().includes(q) ||
        row.keys.toLowerCase().includes(q) ||
        row.context.toLowerCase().includes(q)
    );
  }, [query]);

  return (
    <SettingsSection
      overline="Keyboard"
      title="Shortcuts"
      description="Read-only list of current bindings. Remapping is not available in this build."
    >
      <input
        className={`${settingsControlClass} mb-3`}
        placeholder="Search"
        value={query}
        onChange={(event) => setQuery(event.target.value)}
      />
      <div className="border-t border-white/[0.06]">
        {rows.map((row) => (
          <div
            key={`${row.context}-${row.action}`}
            className="flex min-h-[36px] items-center justify-between gap-6 border-b border-white/[0.06] py-2"
          >
            <div>
              <div className="text-[12px] text-white/88">{row.action}</div>
              <div className="text-[11px] text-white/40">{row.context}</div>
            </div>
            <div className="shrink-0 font-mono text-[11px] tabular-nums text-white/70">{row.keys}</div>
          </div>
        ))}
        {rows.length === 0 ? <p className="py-3 text-[11px] text-white/40">No matching shortcuts.</p> : null}
      </div>
    </SettingsSection>
  );
}
