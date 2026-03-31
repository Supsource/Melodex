import type { ReactNode } from 'react';
import { LaptopMinimal, Music4 } from 'lucide-react';

import type { AppInfo, MusicProject } from '@common/types';

interface AppHeaderProps {
  appInfo: AppInfo | null;
  canRedo: boolean;
  canUndo: boolean;
  historyCount: number;
  historyLabel: string;
  project: MusicProject | null;
  quickActions: ReactNode;
  statusLine: string;
}

export function AppHeader({
  appInfo,
  canRedo,
  canUndo,
  historyCount,
  historyLabel,
  project,
  quickActions,
  statusLine
}: AppHeaderProps) {
  return (
    <header className="relative z-10 flex items-center justify-between gap-3 border-b border-white/6 bg-[linear-gradient(180deg,#303338,#1c1e21)] px-4 py-2 shadow-[inset_0_1px_0_rgba(255,255,255,0.05),inset_0_-1px_0_rgba(0,0,0,0.45)]">
      <div className="flex min-w-0 items-center gap-3">
        <div className="flex size-9 shrink-0 items-center justify-center rounded-[8px] border border-white/10 bg-[linear-gradient(180deg,#3a3d42,#23262a)] shadow-[inset_0_1px_0_rgba(255,255,255,0.04)]">
          <Music4 className="size-4 text-foreground/85" />
        </div>

        <div className="min-w-0">
          <div className="flex min-w-0 items-center gap-2">
            <h1 className="truncate font-display text-[1.15rem] font-medium text-foreground">
              {project?.name ?? 'New Session'}
            </h1>
          </div>
        </div>
      </div>

      <div className="hidden min-w-0 flex-1 items-center justify-end gap-1 whitespace-nowrap xl:flex">
        <div className="rounded-[5px] border border-white/6 bg-black/10 px-2 py-[4px] text-[9px] uppercase tracking-[0.18em] text-muted-foreground/90">
          {project?.bpm ?? 120} BPM
        </div>
        <div className="rounded-[5px] border border-white/6 bg-black/10 px-2 py-[4px] text-[9px] uppercase tracking-[0.18em] text-muted-foreground/90">
          {project?.key ?? 'A Minor'}
        </div>
        <div className="rounded-[5px] border border-white/6 bg-black/10 px-2 py-[4px] text-[9px] uppercase tracking-[0.18em] text-muted-foreground/90">
          {project?.timeSignature ?? '4/4'}
        </div>
        <div className="mx-1 h-3.5 w-px bg-white/6" />
        <div className="max-w-[150px] truncate rounded-[5px] border border-white/6 bg-black/8 px-2 py-[4px] text-[8px] uppercase tracking-[0.16em] text-muted-foreground/78">
          {historyLabel}
        </div>
        <div className="rounded-[5px] border border-white/6 bg-black/8 px-2 py-[4px] text-[8px] uppercase tracking-[0.16em] text-muted-foreground/78">
          {historyCount} History · {canUndo ? 'Undo' : 'Undo Off'} · {canRedo ? 'Redo' : 'Redo Off'}
        </div>
        <div className="max-w-[220px] truncate rounded-[5px] border border-[#c6a96a]/12 bg-[#c6a96a]/8 px-2 py-[4px] text-[8px] uppercase tracking-[0.16em] text-[#baa778]">
          {statusLine}
        </div>
      </div>

      <div className="flex shrink-0 items-center gap-1.5 whitespace-nowrap">
        {quickActions}
        <div className="hidden items-center gap-1.5 rounded-[5px] border border-white/6 bg-black/10 px-2 py-[4px] text-[8px] uppercase tracking-[0.18em] text-muted-foreground/85 lg:flex">
          <LaptopMinimal className="size-3 text-foreground/55" />
          {appInfo?.platform ?? 'desktop'} · v{appInfo?.version ?? '...'}
        </div>
      </div>
    </header>
  );
}
