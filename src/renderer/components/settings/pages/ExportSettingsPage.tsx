import type { ExportCodecPref, ExportModePref, LoudnessTargetPref } from '@common/userPreferences';
import { useAppStore } from '@/hooks/useAppStore';
import { SettingsRow, SettingsSection, settingsControlClass } from '../SettingsSection';

export function ExportSettingsPage() {
  const exportDefaults = useAppStore((s) => s.userPreferences.exportDefaults);
  const rememberLastExportLocation = useAppStore((s) => s.userPreferences.rememberLastExportLocation);
  const patchUserPreferences = useAppStore((s) => s.patchUserPreferences);

  return (
    <SettingsSection
      overline="Export"
      title="Defaults"
      description="Used the next time the export dialog opens. The last folder is stored by the app process, not in this list."
    >
      <SettingsRow label="Format" hint="Applies immediately">
        <select
          className={settingsControlClass}
          value={exportDefaults.codec}
          onChange={(event) => {
            void patchUserPreferences({
              exportDefaults: { ...exportDefaults, codec: event.target.value as ExportCodecPref }
            });
          }}
        >
          <option value="wav24">WAV 24-bit</option>
          <option value="mp3">MP3</option>
          <option value="flac">FLAC</option>
        </select>
      </SettingsRow>
      <SettingsRow label="Mode" hint="Applies immediately">
        <select
          className={settingsControlClass}
          value={exportDefaults.mode}
          onChange={(event) => {
            void patchUserPreferences({
              exportDefaults: { ...exportDefaults, mode: event.target.value as ExportModePref }
            });
          }}
        >
          <option value="both">Stems + mix</option>
          <option value="stems">Stems</option>
          <option value="stereo_mix">Stereo mix</option>
          <option value="midi">MIDI</option>
        </select>
      </SettingsRow>
      <SettingsRow label="Loudness" hint="Applies immediately">
        <select
          className={settingsControlClass}
          value={exportDefaults.loudnessTarget}
          onChange={(event) => {
            void patchUserPreferences({
              exportDefaults: {
                ...exportDefaults,
                loudnessTarget: event.target.value as LoudnessTargetPref
              }
            });
          }}
        >
          <option value="streaming">Streaming (−14 LUFS)</option>
          <option value="club">Club (−9 LUFS)</option>
          <option value="off">Off</option>
        </select>
      </SettingsRow>
      <SettingsRow label="Remember last folder" hint="Applies immediately">
        <label className="flex h-7 items-center gap-2 text-[12px] text-white/80">
          <input
            type="checkbox"
            className="size-3.5 accent-white/70"
            checked={rememberLastExportLocation}
            onChange={(event) => {
              void patchUserPreferences({ rememberLastExportLocation: event.target.checked });
            }}
          />
          Reuse last export folder
        </label>
      </SettingsRow>
    </SettingsSection>
  );
}
