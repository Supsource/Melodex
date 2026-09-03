import { useEffect, useState } from 'react';

import { useAppStore } from '@/hooks/useAppStore';
import { listMidiInputs, requestMidiAccess } from '@/services/midiInput';
import { SettingsRow, SettingsSection, settingsControlClass } from '../SettingsSection';

export function MidiSettingsPage() {
  const midiInputDeviceId = useAppStore((s) => s.userPreferences.midiInputDeviceId);
  const patchUserPreferences = useAppStore((s) => s.patchUserPreferences);
  const [devices, setDevices] = useState<Array<{ id: string; name: string }>>([]);
  const [error, setError] = useState<string | null>(null);

  useEffect(() => {
    let cancelled = false;
    void (async () => {
      try {
        const list = await requestMidiAccess();
        if (!cancelled) {
          setDevices(list);
          setError(null);
        }
      } catch (err) {
        if (!cancelled) {
          setDevices([]);
          setError(err instanceof Error ? err.message : 'Web MIDI is not available.');
        }
      }
    })();
    return () => {
      cancelled = true;
    };
  }, []);

  return (
    <SettingsSection overline="MIDI" title="Input" description="Notes are captured from the selected device when recording.">
      {error ? (
        <p className="mb-3 text-[11px] leading-5 text-white/45">{error}</p>
      ) : null}
      <SettingsRow label="Input device" hint="Applies immediately">
        <select
          className={settingsControlClass}
          value={midiInputDeviceId ?? ''}
          disabled={Boolean(error)}
          onChange={(event) => {
            const value = event.target.value;
            void patchUserPreferences({ midiInputDeviceId: value.length === 0 ? null : value });
          }}
        >
          <option value="">All inputs</option>
          {devices.map((device) => (
            <option key={device.id} value={device.id}>
              {device.name}
            </option>
          ))}
        </select>
      </SettingsRow>
    </SettingsSection>
  );
}
