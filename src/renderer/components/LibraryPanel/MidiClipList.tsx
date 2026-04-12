import { FileMusic } from 'lucide-react';

import { getPatternsByCategory, type MidiPattern } from '../../../music/midiPatterns';
import { useLibraryStore } from '@/hooks/useLibraryStore';

interface MidiClipItemProps {
  clipId: string;
  name: string;
  category: string;
  tags: string[];
  onDragStart?: ((data: { type: string; id: string }) => void) | undefined;
}

function MidiClipItem({ clipId, name, category, tags, onDragStart }: MidiClipItemProps) {
  const handleDragStart = (e: React.DragEvent) => {
    e.dataTransfer.setData('application/json', JSON.stringify({ type: 'midiclip', id: clipId }));
    e.dataTransfer.effectAllowed = 'copy';
    onDragStart?.({ type: 'midiclip', id: clipId });
  };

  return (
    <button
      draggable
      onDragStart={handleDragStart}
      className="group flex w-full items-center gap-2 rounded-[6px] px-2 py-1.5 text-left transition-colors hover:bg-white/[0.04]"
    >
      <div className="flex size-6 shrink-0 items-center justify-center rounded-[4px] bg-white/[0.06]">
        <FileMusic className="size-3 text-muted-foreground/70" />
      </div>
      <div className="flex min-w-0 flex-1 items-center gap-2">
        <span className="truncate text-xs text-foreground/90">{name}</span>
        <div className="flex shrink-0 gap-1">
          {tags.slice(0, 2).map((tag) => (
            <span
              key={tag}
              className="rounded-[3px] bg-white/[0.04] px-1 py-0.5 text-[9px] text-muted-foreground/60"
            >
              {tag}
            </span>
          ))}
        </div>
      </div>
    </button>
  );
}

interface MidiClipListProps {
  onDragStart?: (data: { type: string; id: string }) => void;
}

export function MidiClipList({ onDragStart }: MidiClipListProps) {
  const categories = ['Drums', 'Bass', 'Chords', 'Lead'];
  
  return (
    <div className="flex flex-col gap-4">
      {categories.map((category) => {
        const patterns = getPatternsByCategory(category);
        if (patterns.length === 0) return null;
        
        return (
          <div key={category} className="flex flex-col gap-1">
            <h4 className="px-2 text-[9px] font-medium uppercase tracking-wider text-muted-foreground/50">
              {category}
            </h4>
            <div className="flex flex-col gap-0.5">
              {patterns.map((pattern) => (
                <MidiClipItem
                  key={pattern.id}
                  clipId={pattern.id}
                  name={pattern.name}
                  category={pattern.category}
                  tags={pattern.tags}
                  onDragStart={onDragStart}
                />
              ))}
            </div>
          </div>
        );
      })}
    </div>
  );
}
