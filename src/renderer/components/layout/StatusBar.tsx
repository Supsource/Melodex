import { useEffect, useMemo, useState } from 'react';

import { getAudioClockInfo, peekNativeAudioContext } from '../../../audio/engine/audioContext';
import { formatBbt } from '@common/timeCoordinates';
import { projectBeatsPerBar } from '@/components/timeline/timelineMath';
import { useAppStore } from '@/hooks/useAppStore';
import { audioEngine } from '@/services/audioEngine';

function readLatencyLabel(ctx: AudioContext): { text: string; title: string } {
  const info = getAudioClockInfo(ctx);
  if (!info) {
    return { text: '—', title: '' };
  }
  const engine = info.engineMs;
  const device = info.deviceMs;
  if (engine != null && device != null && device > 80 && device > engine + 30) {
    return {
      text: `${engine.toFixed(0)} ms`,
      title: `Engine buffer ${engine.toFixed(1)} ms. Output device is ${device.toFixed(0)} ms (Bluetooth/wireless). Use wired output for tight monitoring.`
    };
  }
  const ms = engine ?? device;
  return {
    text: ms != null ? `${ms.toFixed(1)} ms` : '—',
    title: 'Engine audio buffer (not piano-roll edit delay)'
  };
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
  const [latencyTitle, setLatencyTitle] = useState('Engine audio buffer');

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
        setLatencyTitle('');
        return;
      }
      setSampleRateLabel(`${(ctx.sampleRate / 1000).toFixed(1)} kHz`);
      const latency = readLatencyLabel(ctx);
      setLatencyLabel(latency.text);
      setLatencyTitle(latency.title);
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
        <span title={latencyTitle || undefined}>{latencyLabel}</span>
        <span className="text-white/45">MIDI In/Out</span>
        {appInfo?.version ? <span className="text-white/35">v{appInfo.version}</span> : null}
      </div>
    </footer>
  );
}
