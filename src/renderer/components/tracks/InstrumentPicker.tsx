import { useEffect, useMemo, useRef, useState } from 'react';
import { ChevronDown, Plus, Piano, Sparkles, Waves } from 'lucide-react';

import type { AddTrackRequest, TrackType } from '@common/types';
import { INSTRUMENT_CATEGORIES, getInstrumentsByCategory } from '../../../audio/instruments/instrumentRegistry';
import { Button } from '@/components/ui/button';

interface InstrumentPickerProps {
  className?: string;
  onSelect: (request: AddTrackRequest) => void;
}

const CATEGORY_TRACK_TYPE: Record<string, TrackType> = {
  piano: 'piano',
  bass: 'bass',
  guitar: 'guitar',
  synth: 'synth',
  pads: 'pads',
  strings: 'strings',
  brass: 'lead',
  leads: 'lead',
  plucks: 'pluck',
  ambient: 'ambient',
  fx: 'fx',
  drums: 'drums',
  percussion: 'percussion'
};

const CATEGORY_ICONS = {
  piano: Piano,
  bass: Waves,
  guitar: Sparkles,
  synth: Sparkles,
  pads: Waves,
  strings: Waves,
  brass: Sparkles,
  leads: Sparkles,
  plucks: Sparkles,
  ambient: Waves,
  fx: Sparkles,
  drums: Waves,
  percussion: Waves
} as const;

function titleCase(value: string): string {
  return value.charAt(0).toUpperCase() + value.slice(1);
}

export function InstrumentPicker({ className, onSelect }: InstrumentPickerProps) {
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

  const groupedOptions = useMemo(
    () =>
      INSTRUMENT_CATEGORIES.map((category) => ({
        category,
        items: getInstrumentsByCategory(category).slice(0, 6)
      })).filter((group) => group.items.length > 0),
    []
  );

  return (
    <div ref={rootRef} className={`relative ${className ?? ''}`}>
      <Button
        size="sm"
        variant="secondary"
        className="w-full justify-between rounded-md px-3"
        onClick={() => setIsOpen((current) => !current)}
      >
        <span className="flex items-center gap-2">
          <Plus className="size-3.5" />
          Add Track
        </span>
        <ChevronDown className={`size-4 transition-transform ${isOpen ? 'rotate-180' : ''}`} />
      </Button>

      {isOpen ? (
        <div className="absolute bottom-full left-0 z-40 mb-2 w-[320px] max-w-[min(320px,calc(100vw-2rem))] overflow-hidden rounded-xl border border-white/10 bg-[#111418]/96 shadow-[0_18px_48px_rgba(0,0,0,0.45)] backdrop-blur">
          <div className="border-b border-white/8 px-4 py-3">
            <div className="text-[10px] uppercase tracking-[0.22em] text-muted-foreground">Instrument List</div>
            <div className="mt-1 text-sm text-foreground/88">Choose an instrument to create a new timeline track.</div>
          </div>

          <div className="max-h-[420px] overflow-auto p-2">
            {groupedOptions.map((group) => {
              const Icon = CATEGORY_ICONS[group.category];

              return (
                <div key={group.category} className="mb-2 last:mb-0">
                  <div className="flex items-center gap-2 px-2 py-2 text-[10px] uppercase tracking-[0.22em] text-muted-foreground">
                    <Icon className="size-3 text-foreground/55" />
                    {titleCase(group.category)}
                  </div>

                  {group.items.map((instrument) => (
                    <button
                      key={instrument.id}
                      type="button"
                      className="flex w-full items-center justify-between rounded-lg px-3 py-2 text-left transition hover:bg-white/[0.06]"
                      onClick={() => {
                        onSelect({
                          type: CATEGORY_TRACK_TYPE[group.category] ?? 'other',
                          instrumentId: instrument.id as NonNullable<AddTrackRequest['instrumentId']>,
                          name: instrument.name
                        });
                        setIsOpen(false);
                      }}
                    >
                      <span className="text-sm text-foreground/92">{instrument.name}</span>
                      <span className="text-[10px] uppercase tracking-[0.18em] text-muted-foreground">
                        {group.category}
                      </span>
                    </button>
                  ))}
                </div>
              );
            })}
          </div>
        </div>
      ) : null}
    </div>
  );
}
