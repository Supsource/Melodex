import type { EntitlementSnapshot, MidiCopilotAggressiveness } from '@common/types';
import { CreditCard, LogOut, Settings2, UserRound, X } from 'lucide-react';
import { useState } from 'react';

import { Button } from '@/components/ui/button';
import { useAppStore } from '@/hooks/useAppStore';

interface SettingsPanelProps {
  open: boolean;
  onClose: () => void;
  userEmail?: string | null;
  isAuthenticated?: boolean;
  entitlement?: EntitlementSnapshot | null;
  onSignOut?: () => void;
  onManageBilling?: () => void;
}

const AGG_OPTIONS: { value: MidiCopilotAggressiveness; label: string }[] = [
  { value: 'conservative', label: 'Conservative (4 notes)' },
  { value: 'balanced', label: 'Balanced (8)' },
  { value: 'creative', label: 'Creative (16)' }
];

type SettingsTab = 'account' | 'billing' | 'preferences';

const TABS: Array<{ id: SettingsTab; label: string; icon: typeof UserRound }> = [
  { id: 'account', label: 'Account', icon: UserRound },
  { id: 'billing', label: 'Billing', icon: CreditCard },
  { id: 'preferences', label: 'Preferences', icon: Settings2 }
];

export function SettingsPanel({
  open,
  onClose,
  userEmail,
  isAuthenticated,
  entitlement,
  onSignOut,
  onManageBilling
}: SettingsPanelProps) {
  const midiCopilotSettings = useAppStore((s) => s.midiCopilotSettings);
  const setMidiCopilotSettings = useAppStore((s) => s.setMidiCopilotSettings);
  const [tab, setTab] = useState<SettingsTab>('account');

  if (!open) {
    return null;
  }

  return (
    <div
      className="fixed inset-0 z-[100] flex items-center justify-center bg-black/65 p-4 backdrop-blur-sm"
      role="dialog"
      aria-modal="true"
      aria-label="Settings"
    >
      <div className="w-full max-w-2xl rounded-xl border border-white/12 bg-[#121620] shadow-2xl">
        <div className="flex items-center justify-between border-b border-white/10 px-4 py-3">
          <h2 className="text-sm font-medium text-white/90">Workspace Settings</h2>
          <button
            type="button"
            className="rounded-md p-1 text-white/55 transition hover:bg-white/[0.08] hover:text-white"
            onClick={onClose}
            aria-label="Close settings"
          >
            <X className="size-5" />
          </button>
        </div>
        <div className="grid min-h-[420px] grid-cols-[180px,1fr]">
          <aside className="border-r border-white/8 p-3">
            <div className="mb-2 px-2 text-[10px] font-semibold uppercase tracking-[0.2em] text-white/40">
              Settings
            </div>
            <div className="space-y-1">
              {TABS.map((entry) => {
                const Icon = entry.icon;
                const active = tab === entry.id;
                return (
                  <button
                    key={entry.id}
                    type="button"
                    className={`flex w-full items-center gap-2 rounded-md px-2 py-2 text-left text-xs transition ${
                      active
                        ? 'border border-white/15 bg-white/[0.1] text-white'
                        : 'border border-transparent text-white/70 hover:bg-white/[0.06] hover:text-white/90'
                    }`}
                    onClick={() => setTab(entry.id)}
                  >
                    <Icon className="size-3.5" />
                    <span>{entry.label}</span>
                  </button>
                );
              })}
            </div>
          </aside>

          <section className="px-5 py-5 text-sm text-white/80">
            {tab === 'account' ? (
              <div className="space-y-4">
                <div>
                  <div className="text-[11px] font-semibold uppercase tracking-[0.16em] text-white/55">Account</div>
                  <h3 className="mt-1 text-base font-medium text-white/95">Melodex Identity</h3>
                </div>
                <div className="rounded-lg border border-white/10 bg-black/25 p-3">
                  <div className="text-xs text-white/55">Signed in as</div>
                  <div className="mt-1 truncate text-sm text-white/95">
                    {userEmail && userEmail.trim().length > 0 ? userEmail : 'No email available'}
                  </div>
                  <div className="mt-1 text-[11px] text-white/45">
                    Status: {isAuthenticated ? 'Authenticated' : 'Signed out'}
                  </div>
                </div>
                <div className="rounded-lg border border-white/10 bg-black/25 p-3">
                  <div className="text-xs text-white/55">Profile</div>
                  <div className="mt-1 text-sm text-white/85">
                    Profile details, team management, and security controls will be available here.
                  </div>
                </div>
                {typeof onSignOut === 'function' ? (
                  <Button type="button" variant="secondary" className="w-full" onClick={onSignOut}>
                    <LogOut className="size-4" />
                    Sign out
                  </Button>
                ) : null}
              </div>
            ) : null}

            {tab === 'billing' ? (
              <div className="space-y-4">
                <div>
                  <div className="text-[11px] font-semibold uppercase tracking-[0.16em] text-white/55">Billing</div>
                  <h3 className="mt-1 text-base font-medium text-white/95">Plan & subscription</h3>
                </div>
                <div className="rounded-lg border border-white/10 bg-black/25 p-3">
                  <div className="text-xs text-white/55">Current plan</div>
                  <div className="mt-1 text-sm capitalize text-white/90">{entitlement?.planId ?? 'free'}</div>
                  <p className="mt-2 text-[11px] leading-relaxed text-white/50">
                    Status: {entitlement?.status ?? 'none'}
                    <br />
                    Entitled: {entitlement?.entitled ? 'yes' : 'no'}
                    <br />
                    Period ends:{' '}
                    {entitlement?.currentPeriodEnd
                      ? new Date(entitlement.currentPeriodEnd).toLocaleDateString()
                      : '—'}
                  </p>
                </div>
                {typeof onManageBilling === 'function' ? (
                  <Button type="button" variant="secondary" className="w-full" onClick={onManageBilling}>
                    Manage billing
                  </Button>
                ) : null}
              </div>
            ) : null}

            {tab === 'preferences' ? (
              <div className="space-y-5">
                <div>
                  <div className="text-[11px] font-semibold uppercase tracking-[0.16em] text-white/55">
                    MIDI Copilot
                  </div>
                  <h3 className="mt-1 text-base font-medium text-white/95">Creative Preferences</h3>
                </div>
                <div>
                  <label className="flex cursor-pointer items-center gap-2">
                    <input
                      type="checkbox"
                      className="size-4 rounded border-white/20 bg-black/35 accent-sky-500"
                      checked={midiCopilotSettings.enabled}
                      onChange={(ev) =>
                        void setMidiCopilotSettings({ enabled: ev.target.checked })
                      }
                    />
                    <span>Enable MIDI Copilot (ghost suggestions in piano roll)</span>
                  </label>
                </div>
                <div>
                  <label className="mb-2 block text-xs text-white/55">Aggressiveness</label>
                  <select
                    className="w-full rounded-md border border-white/15 bg-black/35 px-3 py-2 text-sm text-white/95 outline-none focus:border-white/35"
                    value={midiCopilotSettings.aggressiveness}
                    onChange={(ev) =>
                      void setMidiCopilotSettings({
                        aggressiveness: ev.target.value as MidiCopilotAggressiveness
                      })
                    }
                    disabled={!midiCopilotSettings.enabled}
                  >
                    {AGG_OPTIONS.map((o) => (
                      <option key={o.value} value={o.value}>
                        {o.label}
                      </option>
                    ))}
                  </select>
                  <p className="mt-2 text-[11px] leading-relaxed text-white/45">
                    After four notes on a melodic clip, ghost notes appear (~400 ms debounce). Press Tab to insert them.
                  </p>
                </div>
              </div>
            ) : null}
          </section>
        </div>
        <div className="border-t border-white/10 px-4 py-3">
          <Button type="button" variant="secondary" className="w-full" onClick={onClose}>
            Done
          </Button>
        </div>
      </div>
    </div>
  );
}
