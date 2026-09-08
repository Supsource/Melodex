import { useEffect, useMemo, useState } from 'react';

import { peekNativeAudioContext } from '../../../audio/engine/audioContext';
import { formatBbt } from '@common/timeCoordinates';
import { projectBeatsPerBar } from '@/components/timeline/timelineMath';
import { useAppStore } from '@/hooks/useAppStore';
import { audioEngine } from '@/services/audioEngine';

function readOutputLatencyMs(ctx: AudioContext): string | null {
  const base = typeof ctx.baseLatency === 'number' ? ctx.baseLatency : null;
  const output = typeof ctx.outputLatency === 'number' ? ctx.outputLatency : null;
  if (base === null && output === null) {
    return null;
  }
  return `${((output ?? base ?? 0) * 1000).toFixed(1)} ms`;
}

export function StatusBar() {
  const appInfo = useAppStore((s) => s.appInfo);
  const currentProject = useAppStore((s) => s.currentProject);
  const currentPlayhead = useAppStore((s) => s.audioState.currentPlayhead);
  const isPlaying = useAppStore((s) => s.audioState.isPlaying);
  const engineMode = useAppStore((s) => s.audioState.engineMode);
  const [livePlayhead, setLivePlayhead] = useState(currentPlayhead);
  const [sampleRateLabel, setSampleRateLabel] = useState('—');
  const [latencyLabel, setLatencyLabel] = useState('—');

  const beatsPerBar = useMemo(() => projectBeatsPerBar(currentProject), [currentProject]);

  useEffect(() => {
    setLivePlayhead(currentPlayhead);
  }, [currentPlayhead]);

  useEffect(() => {
    const sync = () => {
      const ctx = peekNativeAudioContext();
      if (!ctx) {
        setSampleRateLabel('—');
        setLatencyLabel('—');
        return;
      }
      setSampleRateLabel(`${(ctx.sampleRate / 1000).toFixed(1)} kHz`);
      setLatencyLabel(readOutputLatencyMs(ctx) ?? '—');
    };
    sync();
    const id = window.setInterval(sync, 2000);
    return () => window.clearInterval(id);
  }, [engineMode, isPlaying]);

  useEffect(() => {
    if (!isPlaying) {
      return;
    }
    let frame = 0;
    const tick = () => {
      setLivePlayhead(audioEngine.getPlayheadBars());
      frame = window.requestAnimationFrame(tick);
    };
    frame = window.requestAnimationFrame(tick);
    return () => window.cancelAnimationFrame(frame);
  }, [isPlaying]);

  const bbt = formatBbt(isPlaying ? livePlayhead : currentPlayhead, beatsPerBar);

  return (
    <footer className="flex h-7 shrink-0 items-center justify-between border-t border-white/[0.07] bg-[#101012] px-3 text-[10px] text-muted-foreground">
      <div
        className="flex min-w-0 items-baseline gap-1.5 font-mono tabular-nums"
        title="Bar.beat.tick (musical position)"
      >
        <span className="text-[8px] font-medium uppercase tracking-[0.16em] text-white/35">Bars</span>
        <span className="text-[11px] tracking-wide text-white/80">{bbt}</span>
      </div>
      <div className="flex shrink-0 items-center gap-3 font-mono tabular-nums">
        <span>{sampleRateLabel}</span>
        <span title="Audio output buffer (hardware), not piano-roll edit delay">{latencyLabel}</span>
        <span className="text-white/45">MIDI In/Out</span>
        {appInfo?.version ? <span className="text-white/35">v{appInfo.version}</span> : null}
      </div>
    </footer>
  );
}
