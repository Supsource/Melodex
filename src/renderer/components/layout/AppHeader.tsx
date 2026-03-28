import type { ReactNode } from 'react';
import { LaptopMinimal, Music4, Sparkles } from 'lucide-react';

import type { AppInfo, ProjectSummary } from '@common/types';

interface AppHeaderProps {
  appInfo: AppInfo | null;
  project: ProjectSummary | null;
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
    <header className="relative z-10 flex items-center justify-between gap-4 px-4 py-4">
      <div className="flex min-w-0 items-center gap-4">
        <div className="panel-surface panel-glow flex size-12 shrink-0 items-center justify-center rounded-2xl">
          <Music4 className="size-5 text-accent-secondary" />
        </div>

        <div className="min-w-0">
          <div className="flex items-center gap-2 text-[11px] uppercase tracking-[0.34em] text-muted-foreground">
            <Sparkles className="size-3.5 text-accent" />
            AI Music OS
          </div>
          <div className="mt-1 flex min-w-0 items-center gap-2">
            <h1 className="truncate font-display text-xl font-medium text-foreground">
              {project?.name ?? 'New Session'}
            </h1>
            <span className="status-dot size-2 rounded-full bg-[#44d17f]" />
          </div>
        </div>
      </div>

      <div className="hidden min-w-0 flex-1 items-center justify-center gap-2 xl:flex">
        <div className="glass-chip rounded-full px-3 py-1.5 text-[11px] uppercase tracking-[0.22em] text-muted-foreground">
          {project?.tempo ?? 120} BPM
        </div>
        <div className="glass-chip rounded-full px-3 py-1.5 text-[11px] uppercase tracking-[0.22em] text-muted-foreground">
          {project?.key ?? 'A Minor'}
        </div>
        <div className="glass-chip rounded-full px-3 py-1.5 text-[11px] uppercase tracking-[0.22em] text-muted-foreground">
          {project?.timeSignature ?? '4/4'}
        </div>
        <div className="glass-chip max-w-[380px] truncate rounded-full px-3 py-1.5 text-[11px] uppercase tracking-[0.18em] text-muted-foreground">
          {statusLine}
        </div>
      </div>

      <div className="flex items-center gap-3">
        {quickActions}
        <div className="glass-chip hidden items-center gap-2 rounded-full px-3 py-2 text-[11px] uppercase tracking-[0.22em] text-muted-foreground lg:flex">
          <LaptopMinimal className="size-3.5 text-accent-secondary" />
          {appInfo?.platform ?? 'desktop'} · v{appInfo?.version ?? '...'}
        </div>
      </div>
    </header>
  );
}
