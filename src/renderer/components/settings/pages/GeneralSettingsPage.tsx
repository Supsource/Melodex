import { useAppStore } from '@/hooks/useAppStore';
import { SettingsRow, SettingsSection, settingsControlClass } from '../SettingsSection';

const AUTOSAVE_OPTIONS: Array<{ value: string; label: string }> = [
  { value: '15000', label: '15 seconds' },
  { value: '60000', label: '60 seconds' },
  { value: '300000', label: '5 minutes' },
  { value: 'off', label: 'Off' }
];

export function GeneralSettingsPage() {
  const prefs = useAppStore((s) => s.userPreferences);
  const patchUserPreferences = useAppStore((s) => s.patchUserPreferences);

  return (
    <SettingsSection
      overline="General"
      title="Autosave"
      description="Autosave only runs after a project has been saved to disk."
    >
      <SettingsRow label="Interval" hint="Applies immediately">
        <select
          className={settingsControlClass}
          value={prefs.autosaveDelayMs === null ? 'off' : String(prefs.autosaveDelayMs)}
          onChange={(event) => {
            const raw = event.target.value;
            void patchUserPreferences({
              autosaveDelayMs: raw === 'off' ? null : (Number(raw) as 15_000 | 60_000 | 300_000)
            });
          }}
        >
          {AUTOSAVE_OPTIONS.map((opt) => (
            <option key={opt.value} value={opt.value}>
              {opt.label}
            </option>
          ))}
        </select>
      </SettingsRow>
      <SettingsRow
        label="Confirm restore"
        hint="Applies immediately. Replaces the recovery prompt when a newer autosave is found."
      >
        <label className="flex h-7 items-center gap-2 text-[12px] text-white/80">
          <input
            type="checkbox"
            className="size-3.5 accent-white/70"
            checked={prefs.confirmAutosaveRestore}
            onChange={(event) => {
              void patchUserPreferences({ confirmAutosaveRestore: event.target.checked });
            }}
          />
          Ask before restoring
        </label>
      </SettingsRow>
    </SettingsSection>
  );
}
