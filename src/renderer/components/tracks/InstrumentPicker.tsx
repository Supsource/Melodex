import { useEffect, useLayoutEffect, useRef, useState, type CSSProperties } from 'react';
import { createPortal } from 'react-dom';
import { ChevronDown, Plus } from 'lucide-react';

import type { AddTrackRequest } from '@common/types';
import { catalogEntryLabel, catalogEntryToTrackType, type LibraryCatalogEntry } from '../../../audio/instruments/instrumentBrowser';
import type { InstrumentId } from '../../../audio/instruments/instrumentRegistry';
import { Button } from '@/components/ui/button';
import { InstrumentBrowserList } from '@/components/LibraryPanel/InstrumentBrowserList';

interface InstrumentPickerProps {
  className?: string;
  onSelect: (request: AddTrackRequest) => void;
  onRemove?: () => void;
  mode?: 'add' | 'replace';
  triggerLabel?: string;
}

const MENU_WIDTH = 320;
const MENU_HEADER_HEIGHT = 76;

function positionMenu(rect: DOMRect, preferUp: boolean): { style: CSSProperties; listMaxHeight: number } {
  const left = Math.max(8, Math.min(rect.left, window.innerWidth - MENU_WIDTH - 8));
  const spaceAbove = rect.top - 16;
  const spaceBelow = window.innerHeight - rect.bottom - 16;
  const openUp = preferUp ? spaceAbove >= 180 || spaceAbove > spaceBelow : spaceBelow < 180 && spaceAbove > spaceBelow;
  const available = openUp ? spaceAbove : spaceBelow;
  const maxHeight = Math.min(440, Math.max(180, available));
  const listMaxHeight = Math.max(120, maxHeight - MENU_HEADER_HEIGHT);
  const style: CSSProperties = openUp
    ? {
        position: 'fixed',
        left,
        bottom: window.innerHeight - rect.top + 8,
        width: MENU_WIDTH,
        maxHeight,
        zIndex: 80
      }
    : {
        position: 'fixed',
        left,
        top: rect.bottom + 8,
        width: MENU_WIDTH,
        maxHeight,
        zIndex: 80
      };
  return { style, listMaxHeight };
}

export function InstrumentPicker({ className, onSelect, onRemove, mode = 'add', triggerLabel }: InstrumentPickerProps) {
  const [isOpen, setIsOpen] = useState(false);
  const [menuLayout, setMenuLayout] = useState<{ style: CSSProperties; listMaxHeight: number } | null>(null);
  const triggerRef = useRef<HTMLButtonElement | null>(null);
  const menuRef = useRef<HTMLDivElement | null>(null);

  const updateMenuPosition = () => {
    const trigger = triggerRef.current;
    if (!trigger) {
      return;
    }
    setMenuLayout(positionMenu(trigger.getBoundingClientRect(), mode === 'add'));
  };

  useLayoutEffect(() => {
    if (!isOpen) {
      setMenuLayout(null);
      return;
    }
    updateMenuPosition();
    const onReposition = () => updateMenuPosition();
    window.addEventListener('resize', onReposition);
    window.addEventListener('scroll', onReposition, true);
    return () => {
      window.removeEventListener('resize', onReposition);
      window.removeEventListener('scroll', onReposition, true);
    };
  }, [isOpen, mode]);

  useEffect(() => {
    if (!isOpen) {
      return;
    }
    const handlePointerDown = (event: PointerEvent) => {
      const target = event.target as Node;
      if (triggerRef.current?.contains(target) || menuRef.current?.contains(target)) {
        return;
      }
      setIsOpen(false);
    };
    const handleKeyDown = (event: KeyboardEvent) => {
      if (event.key === 'Escape') {
        setIsOpen(false);
      }
    };
    window.addEventListener('pointerdown', handlePointerDown);
    window.addEventListener('keydown', handleKeyDown);
    return () => {
      window.removeEventListener('pointerdown', handlePointerDown);
      window.removeEventListener('keydown', handleKeyDown);
    };
  }, [isOpen]);

  const handleCatalogSelect = (entry: LibraryCatalogEntry) => {
    onSelect({
      type: catalogEntryToTrackType(entry),
      instrumentId: entry.definition.id as InstrumentId,
      name: catalogEntryLabel(entry)
    });
    setIsOpen(false);
  };

  return (
    <div className={`relative ${className ?? ''}`}>
      <Button
        ref={triggerRef}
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

      {isOpen && menuLayout && typeof document !== 'undefined'
        ? createPortal(
            <div
              ref={menuRef}
              className="overflow-hidden rounded-xl border border-white/10 bg-[#111418] shadow-[0_18px_48px_rgba(0,0,0,0.45)]"
              style={menuLayout.style}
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

              <div className="overflow-auto p-2" style={{ maxHeight: menuLayout.listMaxHeight }}>
                <InstrumentBrowserList onSelect={handleCatalogSelect} defaultExpandAll />
              </div>
              {mode === 'replace' && onRemove ? (
                <div className="border-t border-white/8 p-2">
                  <button
                    type="button"
                    className="flex w-full items-center justify-center rounded-md px-3 py-2 text-sm text-red-300 transition hover:bg-red-500/15"
                    onClick={(event) => {
                      event.stopPropagation();
                      setIsOpen(false);
                      onRemove();
                    }}
                  >
                    Delete track
                  </button>
                </div>
              ) : null}
            </div>,
            document.body
          )
        : null}
    </div>
  );
}
