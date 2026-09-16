import { desktopCloudLlmEnabled } from '@common/desktopRelease';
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
  const prefs = useAppStore((s) => s.userPreferences);
  const plannerStatus = useAppStore((s) => s.plannerStatus);
  const patchUserPreferences = useAppStore((s) => s.patchUserPreferences);
  const packagedDesktop = useAppStore((s) => s.appInfo?.packaged === true);
  const copilotLlm = useAppStore((s) => desktopCloudLlmEnabled(s.appInfo));
  const isAuthenticated = useAppStore((s) => s.isAuthenticated);

  return (
    <>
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
      <div className="mt-8">
        <SettingsSection
          overline="AI"
          title="Planner"
          description={
            packagedDesktop && !isAuthenticated
              ? 'Sign in to use Cloud AI planners. The selected model is used for Copilot prompts.'
              : 'The model used for Copilot prompts. Change this here instead of in the prompt bar.'
          }
        >
        {copilotLlm ? (
        <SettingsRow label="Provider" hint="Applies immediately">
          <select
            className={settingsControlClass}
            value={prefs.plannerProvider}
            onChange={(event) => {
              void patchUserPreferences({
                plannerProvider: event.target.value as 'gemini' | 'openai' | 'anthropic'
              });
            }}
          >
            <option value="anthropic" disabled={!plannerStatus.anthropic}>
              {plannerStatus.anthropic ? 'Claude' : 'Claude (no key)'}
            </option>
            <option value="openai" disabled={!plannerStatus.openai}>
              {plannerStatus.openai ? 'GPT' : 'GPT (no key)'}
            </option>
            <option value="gemini" disabled={!plannerStatus.gemini}>
              {plannerStatus.gemini ? 'Gemini' : 'Gemini (no key)'}
            </option>
          </select>
        </SettingsRow>
        ) : null}
        </SettingsSection>
      </div>
      <div className="mt-8">
        <SettingsSection
          overline="AI"
          title="LLM phrase composer"
          description="Development only. Off by default. When enabled, create_song asks the cloud model for MPN phrases after musicPlan. You can also prefix a prompt with /composer for a single generation. Failure falls back to the engines — it never uses the test fixture."
        >
          <SettingsRow label="Enable" hint="Dev opt-in. Default off">
            <label className="flex h-7 items-center gap-2 text-[12px] text-white/80">
              <input
                type="checkbox"
                className="size-3.5 accent-white/70"
                checked={prefs.llmComposerEnabled}
                onChange={(event) => {
                  void patchUserPreferences({ llmComposerEnabled: event.target.checked });
                }}
              />
              Real LLM composer (AIRouter)
            </label>
          </SettingsRow>
        </SettingsSection>
      </div>
    </>
  );
}
