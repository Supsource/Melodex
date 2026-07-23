import { useEffect, useState } from 'react';

import { useAppStore } from '@/hooks/useAppStore';

interface StatusBarProps {
  statusLine: string;
}

export function StatusBar({ statusLine }: StatusBarProps) {
  const appInfo = useAppStore((s) => s.appInfo);
  const isGenerating = useAppStore((s) => s.isGenerating);
  const [cpuHint, setCpuHint] = useState(7);

  useEffect(() => {
    const id = window.setInterval(() => {
      setCpuHint((prev) => {
        const jitter = Math.round((Math.random() - 0.5) * 4);
        return Math.max(3, Math.min(28, prev + jitter));
      });
    }, 2000);
    return () => window.clearInterval(id);
  }, []);

  const readyLabel = isGenerating ? 'Working…' : statusLine.trim() || 'Ready';

  return (
    <footer className="flex h-7 shrink-0 items-center justify-between border-t border-white/[0.07] bg-[#101012] px-3 text-[10px] text-muted-foreground">
      <div className="flex min-w-0 items-center gap-2">
        <span
          className={`size-1.5 shrink-0 rounded-full ${isGenerating ? 'bg-amber-400' : 'bg-emerald-400 status-dot'}`}
        />
        <span className="truncate">{readyLabel}</span>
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
