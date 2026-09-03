import { useEffect, useMemo, useState } from 'react';

import { formatBbt } from '@common/timeCoordinates';
import { projectBeatsPerBar } from '@/components/timeline/timelineMath';
import { useAppStore } from '@/hooks/useAppStore';
import { audioEngine } from '@/services/audioEngine';

export function StatusBar() {
  const appInfo = useAppStore((s) => s.appInfo);
  const currentProject = useAppStore((s) => s.currentProject);
  const currentPlayhead = useAppStore((s) => s.audioState.currentPlayhead);
  const isPlaying = useAppStore((s) => s.audioState.isPlaying);
  const [cpuHint, setCpuHint] = useState(7);
  const [livePlayhead, setLivePlayhead] = useState(currentPlayhead);

  const beatsPerBar = useMemo(() => projectBeatsPerBar(currentProject), [currentProject]);

  useEffect(() => {
    setLivePlayhead(currentPlayhead);
  }, [currentPlayhead]);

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

  useEffect(() => {
    const id = window.setInterval(() => {
      setCpuHint((prev) => {
        const jitter = Math.round((Math.random() - 0.5) * 4);
        return Math.max(3, Math.min(28, prev + jitter));
      });
    }, 2000);
    return () => window.clearInterval(id);
  }, []);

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
        <span>48.0 kHz</span>
        <span>23.4 ms</span>
        <span className="text-white/45">MIDI In/Out</span>
        <span>CPU {cpuHint}%</span>
        {appInfo?.version ? <span className="text-white/35">v{appInfo.version}</span> : null}
      </div>
    </footer>
  );
}
