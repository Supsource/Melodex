import type { ReactNode } from 'react';
import { LaptopMinimal, Music4, Sparkles } from 'lucide-react';

import type { AppInfo, MusicProject } from '@common/types';

interface AppHeaderProps {
  appInfo: AppInfo | null;
  project: MusicProject | null;
  quickActions: ReactNode;
  statusLine: string;
}

export function AppHeader({
  appInfo,
  project,
  quickActions,
  statusLine
}: AppHeaderProps) {
  return (
    <header className="relative z-10 flex items-center justify-between gap-4 border-b border-white/6 bg-[linear-gradient(180deg,rgba(255,255,255,0.025),rgba(255,255,255,0.01))] px-4 py-3">
      <div className="flex min-w-0 items-center gap-4">
        <div className="panel-surface flex size-11 shrink-0 items-center justify-center rounded-xl border-white/10">
          <Music4 className="size-4.5 text-foreground/85" />
        </div>

        <div className="min-w-0">
          <div className="flex items-center gap-2 text-[10px] uppercase tracking-[0.34em] text-muted-foreground">
            <Sparkles className="size-3 text-foreground/55" />
            AI Music OS
          </div>
          <div className="mt-0.5 flex min-w-0 items-center gap-2">
            <h1 className="truncate font-display text-[1.6rem] font-medium text-foreground">
              {project?.name ?? 'New Session'}
            </h1>
            <span className="status-dot size-2 rounded-full bg-[#44d17f]" />
          </div>
        </div>
      </div>

      <div className="hidden min-w-0 flex-1 items-center justify-center gap-2 xl:flex">
        <div className="glass-chip rounded-xl px-3 py-1.5 text-[11px] uppercase tracking-[0.18em] text-muted-foreground">
          {project?.bpm ?? 120} BPM
        </div>
        <div className="glass-chip rounded-xl px-3 py-1.5 text-[11px] uppercase tracking-[0.18em] text-muted-foreground">
          {project?.key ?? 'A Minor'}
        </div>
        <div className="glass-chip rounded-xl px-3 py-1.5 text-[11px] uppercase tracking-[0.18em] text-muted-foreground">
          {project?.timeSignature ?? '4/4'}
        </div>
        <div className="glass-chip max-w-[380px] truncate rounded-xl px-3 py-1.5 text-[11px] uppercase tracking-[0.14em] text-muted-foreground">
          {statusLine}
        </div>
      </div>

      <div className="flex items-center gap-3">
        {quickActions}
        <div className="glass-chip hidden items-center gap-2 rounded-xl px-3 py-2 text-[11px] uppercase tracking-[0.18em] text-muted-foreground lg:flex">
          <LaptopMinimal className="size-3.5 text-foreground/55" />
          {appInfo?.platform ?? 'desktop'} · v{appInfo?.version ?? '...'}
        </div>
      </div>
    </header>
  );
}
