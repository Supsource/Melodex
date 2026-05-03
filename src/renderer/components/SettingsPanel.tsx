import type { MidiCopilotAggressiveness } from '@common/types';
import { X } from 'lucide-react';

import { Button } from '@/components/ui/button';
import { useAppStore } from '@/hooks/useAppStore';

interface SettingsPanelProps {
  open: boolean;
  onClose: () => void;
}

const AGG_OPTIONS: { value: MidiCopilotAggressiveness; label: string }[] = [
  { value: 'conservative', label: 'Conservative (4 notes)' },
  { value: 'balanced', label: 'Balanced (8)' },
  { value: 'creative', label: 'Creative (16)' }
];

export function SettingsPanel({ open, onClose }: SettingsPanelProps) {
  const midiCopilotSettings = useAppStore((s) => s.midiCopilotSettings);
  const setMidiCopilotSettings = useAppStore((s) => s.setMidiCopilotSettings);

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
      <div className="w-full max-w-md rounded-xl border border-white/12 bg-[#121620] shadow-2xl">
        <div className="flex items-center justify-between border-b border-white/10 px-4 py-3">
          <h2 className="text-sm font-medium text-white/90">Settings</h2>
          <button
            type="button"
            className="rounded-md p-1 text-white/55 transition hover:bg-white/[0.08] hover:text-white"
            onClick={onClose}
            aria-label="Close settings"
          >
            <X className="size-5" />
          </button>
        </div>
        <div className="space-y-5 px-4 py-5 text-sm text-white/80">
          <div>
            <div className="mb-3 text-[11px] font-semibold uppercase tracking-[0.16em] text-white/55">
              MIDI Copilot
            </div>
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
          <Button type="button" variant="secondary" className="w-full" onClick={onClose}>
            Done
          </Button>
        </div>
      </div>
    </div>
  );
}
