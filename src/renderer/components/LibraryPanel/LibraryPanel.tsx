import { useEffect, useRef, useState } from 'react';
import {
  Disc3,
  FileMusic,
  Music,
  Waves,
  X
} from 'lucide-react';

import { useLibraryStore } from '@/hooks/useLibraryStore';
import type { AddTrackRequest, TrackType } from '@common/types';
import { cn } from '@/lib/utils';
import { InstrumentList } from './InstrumentList';
import { SampleList } from './SampleList';
import { MidiClipList } from './MidiClipList';
import { TemplateList } from './TemplateList';

type LibraryTab = 'instruments' | 'samples' | 'midiclips' | 'templates';

const TABS: Array<{ id: LibraryTab; label: string; icon: typeof Disc3 }> = [
  { id: 'instruments', label: 'Instruments', icon: Disc3 },
  { id: 'samples', label: 'Samples', icon: Waves },
  { id: 'midiclips', label: 'MIDI Clips', icon: FileMusic },
  { id: 'templates', label: 'Templates', icon: Music }
];

const LIBRARY_TAB_STORAGE_KEY = 'melodex-studio.library.tab.v1';

function readStoredLibraryTab(): LibraryTab {
  if (typeof window === 'undefined') {
    return 'instruments';
  }
  try {
    const stored = window.localStorage.getItem(LIBRARY_TAB_STORAGE_KEY);
    if (stored === 'instruments' || stored === 'samples' || stored === 'midiclips' || stored === 'templates') {
      return stored;
    }
  } catch {
    // ignore
  }
  return 'instruments';
}

interface LibraryPanelProps {
  onAddTrack: (request: TrackType | AddTrackRequest) => void;
  onDropMidiClip?: (patternId: string, trackId: string, barStart: number) => void;
  onAddMidiClip?: (clipId: string) => void;
}

export function LibraryPanel({ onAddTrack, onDropMidiClip, onAddMidiClip }: LibraryPanelProps) {
  const toggleLibrary = useLibraryStore((s) => s.toggleLibrary);
  const [activeTab, setActiveTab] = useState<LibraryTab>(readStoredLibraryTab);
  const tabContainerRef = useRef<HTMLDivElement>(null);
  const tabButtonRefs = useRef<Partial<Record<LibraryTab, HTMLButtonElement | null>>>({});
  const isDragging = useRef(false);
  const dragMoved = useRef(false);
  const startX = useRef(0);
  const scrollLeft = useRef(0);

  useEffect(() => {
    try {
      window.localStorage.setItem(LIBRARY_TAB_STORAGE_KEY, activeTab);
    } catch {
      // ignore
    }
    tabButtonRefs.current[activeTab]?.scrollIntoView({ behavior: 'smooth', block: 'nearest', inline: 'nearest' });
  }, [activeTab]);

  const selectTab = (id: LibraryTab) => {
    setActiveTab(id);
  };

  const handleWheel = (e: React.WheelEvent) => {
    const container = tabContainerRef.current;
    if (container) {
      container.scrollLeft += e.deltaY;
    }
  };

  const handlePointerDown = (e: React.PointerEvent) => {
    if (e.button !== 0) {
      return;
    }
    if ((e.target as HTMLElement).closest('button')) {
      return;
    }
    const container = tabContainerRef.current;
    if (!container) return;
    isDragging.current = true;
    dragMoved.current = false;
    startX.current = e.pageX - container.offsetLeft;
    scrollLeft.current = container.scrollLeft;
    container.style.cursor = 'grabbing';
    container.setPointerCapture(e.pointerId);
  };

  const handlePointerMove = (e: React.PointerEvent) => {
    if (!isDragging.current) return;
    const container = tabContainerRef.current;
    if (!container) return;
    const x = e.pageX - container.offsetLeft;
    const walk = (x - startX.current) * 1.5;
    if (Math.abs(walk) > 2) {
      dragMoved.current = true;
    }
    e.preventDefault();
    container.scrollLeft = scrollLeft.current - walk;
  };

  const handlePointerUp = () => {
    const container = tabContainerRef.current;
    if (container) {
      container.style.cursor = 'grab';
    }
    isDragging.current = false;
  };

  return (
    <div className="flex h-full w-[240px] shrink-0 flex-col bg-[#111317]">
      <div className="flex flex-1 flex-col overflow-hidden">
        <div className="studio-panel-header justify-between px-2">
          <h2 className="text-[10px] font-medium uppercase tracking-wider text-muted-foreground">
            Library
          </h2>
          <button
            onClick={toggleLibrary}
            className="flex size-7 items-center justify-center rounded-none border border-white/[0.08] bg-black/20 text-muted-foreground/70 transition-colors hover:bg-white/[0.06] hover:text-foreground"
            title="Close Library"
          >
            <X className="size-3.5" />
          </button>
        </div>

        <div
          ref={tabContainerRef}
          onWheel={handleWheel}
          onPointerDown={handlePointerDown}
          onPointerMove={handlePointerMove}
          onPointerUp={handlePointerUp}
          onPointerLeave={handlePointerUp}
          className="flex h-8 cursor-grab items-center gap-3 overflow-x-auto border-b border-[var(--panel-divider)] px-2 scrollbar-none select-none"
        >
          {TABS.map(({ id, label }) => (
            <button
              key={id}
              ref={(node) => {
                tabButtonRefs.current[id] = node;
              }}
              type="button"
              onClick={() => {
                if (dragMoved.current) {
                  dragMoved.current = false;
                  return;
                }
                selectTab(id);
              }}
              onPointerDown={(event) => event.stopPropagation()}
              className={cn(
                'shrink-0 text-[10px] font-medium uppercase tracking-[0.1em] transition-colors duration-150',
                activeTab === id
                  ? 'text-white/90'
                  : 'text-white/40 hover:text-white/90'
              )}
            >
              <span className="relative inline-block">
                {label}
                {activeTab === id && (
                  <span className="absolute bottom-0 left-0 right-0 h-px bg-white/70" />
                )}
              </span>
            </button>
          ))}
        </div>

        <div className="flex-1 overflow-y-auto p-1">
          {activeTab === 'instruments' && (
            <InstrumentList
              onSelect={(request) => {
                onAddTrack(request);
              }}
            />
          )}
          {activeTab === 'samples' && (
            <SampleList />
          )}
          {activeTab === 'midiclips' && (
            onAddMidiClip ? <MidiClipList onAddClip={onAddMidiClip} /> : <MidiClipList />
          )}
          {activeTab === 'templates' && (
            <TemplateList onSelect={(template) => {
              template.tracks.forEach((trackType) => {
                onAddTrack(trackType);
              });
            }} />
          )}
        </div>
      </div>
    </div>
  );
}
