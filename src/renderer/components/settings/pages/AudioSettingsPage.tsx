import { useEffect, useState } from 'react';

import { getAudioClockInfo, peekNativeAudioContext } from '../../../../audio/engine/audioContext';
import { useAppStore } from '@/hooks/useAppStore';
import { SettingsRow, SettingsSection } from '../SettingsSection';

export function AudioSettingsPage() {
  const engineMode = useAppStore((s) => s.audioState.engineMode);
  const error = useAppStore((s) => s.audioState.error);
  const [sampleRate, setSampleRate] = useState<string>('—');
  const [latency, setLatency] = useState<string>('—');
  const [ctxState, setCtxState] = useState<string>('—');

  useEffect(() => {
    const ctx = peekNativeAudioContext();
    if (!ctx) {
      setCtxState('unavailable');
      return;
    }
    setCtxState(ctx.state);
    setSampleRate(`${ctx.sampleRate.toFixed(0)} Hz`);
    const info = getAudioClockInfo(ctx);
    if (!info) {
      setLatency('—');
    } else if (info.engineMs != null && info.deviceMs != null && info.deviceMs > 80) {
      setLatency(`${info.engineMs.toFixed(1)} ms engine · ${info.deviceMs.toFixed(0)} ms device`);
    } else {
      const ms = info.engineMs ?? info.deviceMs;
      setLatency(ms != null ? `${ms.toFixed(1)} ms` : '—');
    }
  }, [engineMode]);

  return (
    <SettingsSection
      overline="Audio"
      title="Engine status"
      description="Engine buffer vs output device. Wireless headphones add hundreds of milliseconds that the engine cannot remove."
    >
      <SettingsRow label="Context">
        <span className="font-mono text-[11px] tabular-nums text-white/70">{ctxState}</span>
      </SettingsRow>
      <SettingsRow label="Sample rate">
        <span className="font-mono text-[11px] tabular-nums text-white/70">{sampleRate}</span>
      </SettingsRow>
      <SettingsRow label="Latency">
        <span className="font-mono text-[11px] tabular-nums text-white/70">{latency}</span>
      </SettingsRow>
      <SettingsRow label="Engine mode">
        <span className="font-mono text-[11px] tabular-nums text-white/70">{engineMode}</span>
      </SettingsRow>
      {error ? (
        <SettingsRow label="Error">
          <span className="text-[11px] text-[var(--danger,#e25555)]">{error}</span>
        </SettingsRow>
      ) : null}
    </SettingsSection>
  );
}
