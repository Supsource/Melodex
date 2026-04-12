import { Disc3, Music2, Piano, Radio, Share2, Volume2 } from 'lucide-react';

import { useLibraryStore } from '@/hooks/useLibraryStore';
import type { LibraryInstrument } from '@common/types';

const INSTRUMENT_ICONS: Record<string, typeof Disc3> = {
  drum: Disc3,
  bass: Volume2,
  piano: Piano,
  pads: Radio,
  lead: Share2,
  guitar: Music2,
  strings: Music2,
  ambient: Share2
};

interface InstrumentItemProps {
  instrument: LibraryInstrument;
  onSelect: (instrument: LibraryInstrument) => void;
  onDragStart?: ((data: { type: string; id: string }) => void) | undefined;
}

function InstrumentItem({ instrument, onSelect, onDragStart }: InstrumentItemProps) {
  const Icon = INSTRUMENT_ICONS[instrument.icon] ?? Disc3;

  const handleDragStart = (e: React.DragEvent) => {
    e.dataTransfer.setData('application/json', JSON.stringify({ type: 'instrument', id: instrument.id }));
    e.dataTransfer.effectAllowed = 'copy';
    onDragStart?.({ type: 'instrument', id: instrument.id });
  };

  return (
    <button
      draggable
      onDragStart={handleDragStart}
      onClick={() => onSelect(instrument)}
      className="group flex w-full items-center gap-2 rounded-[6px] px-2 py-1.5 text-left transition-colors hover:bg-white/[0.04]"
    >
      <div
        className="flex size-6 shrink-0 items-center justify-center rounded-[4px]"
        style={{ backgroundColor: `${instrument.color}20` }}
      >
        <Icon className="size-3" style={{ color: instrument.color }} />
      </div>
      <span className="truncate text-xs text-foreground/90">{instrument.name}</span>
    </button>
  );
}

interface InstrumentListProps {
  onSelect: (instrument: LibraryInstrument) => void;
  onDragStart?: (data: { type: string; id: string }) => void;
}

export function InstrumentList({ onSelect, onDragStart }: InstrumentListProps) {
  const instruments = useLibraryStore((s) => s.instruments);

  return (
    <div className="flex flex-col gap-1">
      {instruments.map((instrument) => (
        <InstrumentItem
          key={instrument.id}
          instrument={instrument}
          onSelect={onSelect}
          onDragStart={onDragStart}
        />
      ))}
    </div>
  );
}
