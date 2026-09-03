import { useEffect, useState } from 'react';

import { peekNativeAudioContext } from '../../../../audio/engine/audioContext';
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
    const base = typeof ctx.baseLatency === 'number' ? ctx.baseLatency : null;
    const output = typeof ctx.outputLatency === 'number' ? ctx.outputLatency : null;
    const ms = ((output ?? base ?? 0) * 1000).toFixed(1);
    setLatency(base !== null || output !== null ? `${ms} ms` : '—');
  }, [engineMode]);

  return (
    <SettingsSection
      overline="Audio"
      title="Engine status"
      description="Read-only. Device, buffer size, and sample-rate selection are not available in this build."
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
