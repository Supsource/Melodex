import { AudioLines } from 'lucide-react';

import { useLibraryStore } from '@/hooks/useLibraryStore';
import type { LibrarySample } from '@common/types';

function formatDuration(seconds: number): string {
  if (seconds < 1) {
    return `${Math.round(seconds * 1000)}ms`;
  }
  return `${seconds.toFixed(1)}s`;
}

interface SampleItemProps {
  sample: LibrarySample;
  onDragStart?: ((data: { type: string; id: string }) => void) | undefined;
}

function SampleItem({ sample, onDragStart }: SampleItemProps) {
  const handleDragStart = (e: React.DragEvent) => {
    e.dataTransfer.setData('application/json', JSON.stringify({ type: 'sample', id: sample.id }));
    e.dataTransfer.effectAllowed = 'copy';
    onDragStart?.({ type: 'sample', id: sample.id });
  };

  return (
    <button
      draggable
      onDragStart={handleDragStart}
      className="group flex w-full items-center gap-2 rounded-[6px] px-2 py-1.5 text-left transition-colors hover:bg-white/[0.04]"
    >
      <div className="flex size-6 shrink-0 items-center justify-center rounded-[4px] bg-white/[0.06]">
        <AudioLines className="size-3 text-muted-foreground/70" />
      </div>
      <div className="flex min-w-0 flex-1 items-center gap-2">
        <span className="truncate text-xs text-foreground/90">{sample.name}</span>
        <span className="shrink-0 text-[10px] text-muted-foreground/50">
          {formatDuration(sample.duration)}
        </span>
      </div>
      {sample.waveformData && (
        <div className="flex h-3 items-end gap-[1px]">
          {sample.waveformData.slice(0, 6).map((height, i) => (
            <div
              key={i}
              className="w-1 rounded-sm bg-accent/30 transition-colors group-hover:bg-accent/50"
              style={{ height: `${Math.max(3, height * 12)}px` }}
            />
          ))}
        </div>
      )}
    </button>
  );
}

interface SampleListProps {
  onDragStart?: (data: { type: string; id: string }) => void;
}

export function SampleList({ onDragStart }: SampleListProps) {
  const samples = useLibraryStore((s) => s.samples);

  const categories = [...new Set(samples.map((s) => s.category))];

  return (
    <div className="flex flex-col gap-3">
      {categories.map((category) => (
        <div key={category} className="flex flex-col gap-1">
          <h4 className="px-2 text-[9px] font-medium uppercase tracking-wider text-muted-foreground/50">
            {category}
          </h4>
          <div className="flex flex-col gap-0.5">
            {samples
              .filter((s) => s.category === category)
              .map((sample) => (
                <SampleItem
                  key={sample.id}
                  sample={sample}
                  onDragStart={onDragStart}
                />
              ))}
          </div>
        </div>
      ))}
    </div>
  );
}
