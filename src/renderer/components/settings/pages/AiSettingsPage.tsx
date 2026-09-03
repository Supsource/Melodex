import { useAppStore } from '@/hooks/useAppStore';
import type { MidiCopilotAggressiveness } from '@common/types';
import { SettingsRow, SettingsSection, settingsControlClass } from '../SettingsSection';

const AGG_OPTIONS: { value: MidiCopilotAggressiveness; label: string }[] = [
  { value: 'conservative', label: 'Conservative (4 notes)' },
  { value: 'balanced', label: 'Balanced (8)' },
  { value: 'creative', label: 'Creative (16)' }
];

export function AiSettingsPage() {
  const midiCopilotSettings = useAppStore((s) => s.midiCopilotSettings);
  const setMidiCopilotSettings = useAppStore((s) => s.setMidiCopilotSettings);

  return (
    <SettingsSection
      overline="AI"
      title="MIDI Copilot"
      description="Ghost suggestions in the piano roll after four notes on a melodic clip. Tab inserts them."
    >
      <SettingsRow label="Enable" hint="Applies immediately">
        <label className="flex h-7 items-center gap-2 text-[12px] text-white/80">
          <input
            type="checkbox"
            className="size-3.5 accent-white/70"
            checked={midiCopilotSettings.enabled}
            onChange={(event) => void setMidiCopilotSettings({ enabled: event.target.checked })}
          />
          Ghost notes
        </label>
      </SettingsRow>
      <SettingsRow label="Aggressiveness" hint="Applies immediately">
        <select
          className={settingsControlClass}
          value={midiCopilotSettings.aggressiveness}
          disabled={!midiCopilotSettings.enabled}
          onChange={(event) =>
            void setMidiCopilotSettings({
              aggressiveness: event.target.value as MidiCopilotAggressiveness
            })
          }
        >
          {AGG_OPTIONS.map((opt) => (
            <option key={opt.value} value={opt.value}>
              {opt.label}
            </option>
          ))}
        </select>
      </SettingsRow>
    </SettingsSection>
  );
}
