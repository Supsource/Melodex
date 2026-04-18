import { useState, useRef, type ReactNode } from 'react';
import { LaptopMinimal } from 'lucide-react';

import type { AppInfo, MusicProject } from '@common/types';
import { useAppStore } from '../../hooks/useAppStore';

const MIN_BPM = 40;
const MAX_BPM = 240;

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
    <header className="relative z-10 flex h-[48px] items-center justify-between gap-3 border-b border-white/[0.06] bg-[rgba(14,16,20,0.9)] px-4"
      style={{ WebkitAppRegion: 'drag' } as React.CSSProperties}>
      <div className="flex min-w-0 flex-1 items-center gap-3">
        <h1 className="truncate font-display text-[13px] font-medium text-white/90">
          {project?.name ?? 'Untitled Project'}
        </h1>
      </div>

      <div className="hidden min-w-0 flex-1 items-center justify-end gap-1 whitespace-nowrap xl:flex" style={{ WebkitAppRegion: 'no-drag' } as React.CSSProperties}>
        <BpmEditor
          bpm={project?.bpm ?? 120}
          onChange={(newBpm) => {
            const clampedBpm = Math.max(MIN_BPM, Math.min(MAX_BPM, newBpm));
            useAppStore.getState().updateProject((p) => ({ ...p, bpm: clampedBpm }), {
              historyLabel: `Changed tempo to ${clampedBpm} BPM`,
              statusLine: `Tempo: ${clampedBpm} BPM`
            });
          }}
        />
        <div className="rounded-[5px] border border-white/6 bg-black/10 px-2 py-[4px] text-[9px] uppercase tracking-[0.18em] text-muted-foreground/90">
          {project?.key ?? 'A Minor'}
        </div>
        <div className="rounded-[5px] border border-white/6 bg-black/10 px-2 py-[4px] text-[9px] uppercase tracking-[0.18em] text-muted-foreground/90">
          {project?.timeSignature ?? '4/4'}
        </div>
        <div className="mx-1 h-3.5 w-px bg-white/6" />
        <div className="max-w-[220px] truncate rounded-[5px] border border-[#c6a96a]/12 bg-[#c6a96a]/8 px-2 py-[4px] text-[8px] uppercase tracking-[0.16em] text-[#baa778]">
          {statusLine}
        </div>
      </div>

      <div className="flex shrink-0 items-center gap-1.5 whitespace-nowrap" style={{ WebkitAppRegion: 'no-drag' } as React.CSSProperties}>
        {quickActions}
        <div className="hidden items-center gap-1.5 rounded-[5px] border border-white/6 bg-black/10 px-2 py-[4px] text-[8px] uppercase tracking-[0.18em] text-muted-foreground/85 lg:flex">
          <LaptopMinimal className="size-3 text-foreground/55" />
          {appInfo?.platform ?? 'desktop'} · v{appInfo?.version ?? '...'}
        </div>
      </div>
    </header>
  );
}

interface BpmEditorProps {
  bpm: number;
  onChange: (bpm: number) => void;
}

function BpmEditor({ bpm, onChange }: BpmEditorProps) {
  const [isEditing, setIsEditing] = useState(false);
  const [value, setValue] = useState(String(bpm));
  const [isHovered, setIsHovered] = useState(false);
  const inputRef = useRef<HTMLInputElement>(null);

  const handleClick = () => {
    setIsEditing(true);
    setValue(String(bpm));
    setTimeout(() => inputRef.current?.select(), 0);
  };

  const handleBlur = () => {
    setIsEditing(false);
    const num = parseInt(value, 10);
    if (!isNaN(num) && num >= MIN_BPM && num <= MAX_BPM && num !== bpm) {
      onChange(num);
    } else {
      setValue(String(bpm));
    }
  };

  const handleKeyDown = (e: React.KeyboardEvent) => {
    if (e.key === 'Enter') {
      handleBlur();
    } else if (e.key === 'Escape') {
      setIsEditing(false);
      setValue(String(bpm));
    }
  };

  const baseClass = "rounded-[5px] border border-white/6 bg-black/10 px-2 py-[4px] text-[9px] uppercase tracking-[0.18em] text-muted-foreground/90";

  const displayValue = isEditing ? value : `${bpm}`;

  if (isEditing) {
    return (
      <div className={baseClass}>
        <input
          ref={inputRef}
          type="number"
          min={MIN_BPM}
          max={MAX_BPM}
          value={displayValue}
          onChange={(e) => setValue(e.target.value)}
          onBlur={handleBlur}
          onKeyDown={handleKeyDown}
          className="w-8 bg-transparent text-[9px] font-medium text-white/90 outline-none [-moz-appearance:textfield] [&::-webkit-outer-spin-button]:appearance-none [&::-webkit-inner-spin-button]:appearance-none"
        />
      </div>
    );
  }

  return (
    <button
      type="button"
      onClick={handleClick}
      onMouseEnter={() => setIsHovered(true)}
      onMouseLeave={() => setIsHovered(false)}
      className={isHovered ? baseClass.replace('bg-black/10', 'bg-white/5').replace('border-white/6', 'border-white/20') : baseClass}
    >
      {bpm} BPM
    </button>
  );
}
