import { useEffect, useRef, useState } from 'react';
import { ChevronDown, Plus } from 'lucide-react';

import type { AddTrackRequest } from '@common/types';
import { catalogEntryLabel, catalogEntryToTrackType, type LibraryCatalogEntry } from '../../../audio/instruments/instrumentBrowser';
import type { InstrumentId } from '../../../audio/instruments/instrumentRegistry';
import { Button } from '@/components/ui/button';
import { InstrumentBrowserList } from '@/components/LibraryPanel/InstrumentBrowserList';

interface InstrumentPickerProps {
  className?: string;
  onSelect: (request: AddTrackRequest) => void;
  mode?: 'add' | 'replace';
  triggerLabel?: string;
}

export function InstrumentPicker({ className, onSelect, mode = 'add', triggerLabel }: InstrumentPickerProps) {
  const [isOpen, setIsOpen] = useState(false);
  const rootRef = useRef<HTMLDivElement | null>(null);

  useEffect(() => {
    const handlePointerDown = (event: PointerEvent) => {
      if (!rootRef.current?.contains(event.target as Node)) {
        setIsOpen(false);
      }
    };

    window.addEventListener('pointerdown', handlePointerDown);
    return () => window.removeEventListener('pointerdown', handlePointerDown);
  }, []);

  const handleCatalogSelect = (entry: LibraryCatalogEntry) => {
    onSelect({
      type: catalogEntryToTrackType(entry),
      instrumentId: entry.definition.id as InstrumentId,
      name: catalogEntryLabel(entry)
    });
    setIsOpen(false);
  };

  return (
    <div ref={rootRef} className={`relative ${className ?? ''}`}>
      <Button
        size="sm"
        variant={triggerLabel ? 'ghost' : 'secondary'}
        className={
          triggerLabel
            ? 'h-auto max-w-[7rem] justify-end rounded px-1 py-0 text-[9px] uppercase tracking-wide text-white/35 hover:bg-white/[0.06] hover:text-white/70'
            : 'w-full justify-between rounded-md px-3'
        }
        onClick={(event) => {
          event.stopPropagation();
          setIsOpen((current) => !current);
        }}
      >
        <span className="flex min-w-0 items-center gap-2">
          {mode === 'add' && !triggerLabel ? <Plus className="size-3.5" /> : null}
          <span className="truncate">
            {triggerLabel ?? (mode === 'add' ? 'Add Track' : 'Change Instrument')}
          </span>
        </span>
        {triggerLabel ? null : (
          <ChevronDown className={`size-4 shrink-0 transition-transform ${isOpen ? 'rotate-180' : ''}`} />
        )}
      </Button>

      {isOpen ? (
        <div
          className={`absolute z-40 w-[320px] max-w-[min(320px,calc(100vw-2rem))] overflow-hidden rounded-xl border border-white/10 bg-[#111418]/96 shadow-[0_18px_48px_rgba(0,0,0,0.45)] backdrop-blur ${
            mode === 'replace' ? 'left-auto right-0 top-full mt-1' : 'bottom-full left-0 mb-2'
          }`}
          onClick={(event) => event.stopPropagation()}
        >
          <div className="border-b border-white/8 px-4 py-3">
            <div className="text-[10px] uppercase tracking-[0.22em] text-muted-foreground">
              {mode === 'add' ? 'Instrument List' : 'Replace Instrument'}
            </div>
            <div className="mt-1 text-sm text-foreground/88">
              {mode === 'add'
                ? 'Choose an instrument to create a new timeline track.'
                : 'Choose an instrument for this track.'}
            </div>
          </div>

          <div className="max-h-[420px] overflow-auto p-2">
            <InstrumentBrowserList onSelect={handleCatalogSelect} />
          </div>
        </div>
      ) : null}
    </div>
  );
}
