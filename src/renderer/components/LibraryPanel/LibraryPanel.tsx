import { useState } from 'react';
import {
  ChevronLeft,
  Disc3,
  FileMusic,
  Music,
  Waves
} from 'lucide-react';

import { useLibraryStore } from '@/hooks/useLibraryStore';
import type { TrackType } from '@common/types';
import { cn } from '@/lib/utils';
import { PanelSurface } from '@/components/layout/PanelSurface';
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

interface LibraryPanelProps {
  onAddTrack: (type: TrackType) => void;
  onDropMidiClip?: (patternId: string, trackId: string, barStart: number) => void;
}

export function LibraryPanel({ onAddTrack, onDropMidiClip }: LibraryPanelProps) {
  const isLibraryOpen = useLibraryStore((s) => s.isLibraryOpen);
  const toggleLibrary = useLibraryStore((s) => s.toggleLibrary);
  const [activeTab, setActiveTab] = useState<LibraryTab>('instruments');

  if (!isLibraryOpen) {
    return (
      <button
        onClick={toggleLibrary}
        className="absolute left-2 top-1/2 z-10 flex size-8 -translate-y-1/2 items-center justify-center rounded-[10px] border border-white/8 bg-black/20 text-muted-foreground shadow-[inset_0_1px_0_rgba(255,255,255,0.03)] backdrop-blur-sm transition-colors hover:bg-white/[0.06] hover:text-foreground"
        title="Open Library"
      >
        <ChevronLeft className="size-4 rotate-180" />
      </button>
    );
  }

  return (
    <div className="flex h-full w-[280px] shrink-0 flex-col">
      <PanelSurface className="flex flex-1 flex-col overflow-hidden rounded-lg border border-white/8 bg-[rgba(15,15,18,0.8)] backdrop-blur-xl">
        <div className="flex items-center justify-between border-b border-white/8 px-3 py-2.5">
          <h2 className="text-[10px] font-medium uppercase tracking-wider text-muted-foreground">
            Library
          </h2>
          <button
            onClick={toggleLibrary}
            className="flex size-5 items-center justify-center rounded-[4px] text-muted-foreground/60 transition-colors hover:bg-white/[0.06] hover:text-foreground"
            title="Collapse Library"
          >
            <ChevronLeft className="size-3" />
          </button>
        </div>

        <div className="flex border-b border-white/8">
          {TABS.map(({ id, label, icon: Icon }) => (
            <button
              key={id}
              onClick={() => setActiveTab(id)}
              className={cn(
                'flex flex-1 flex-col items-center gap-0.5 border-b-2 py-2 transition-colors',
                activeTab === id
                  ? 'border-accent text-accent'
                  : 'border-transparent text-muted-foreground/60 hover:text-foreground'
              )}
            >
              <Icon className="size-3.5" />
              <span className="text-[8px] font-medium uppercase tracking-wide">{label}</span>
            </button>
          ))}
        </div>

        <div className="flex-1 overflow-y-auto p-2">
          {activeTab === 'instruments' && (
            <InstrumentList
              onSelect={(instrument) => {
                onAddTrack(instrument.type);
              }}
            />
          )}
          {activeTab === 'samples' && (
            <SampleList />
          )}
          {activeTab === 'midiclips' && (
            <MidiClipList />
          )}
          {activeTab === 'templates' && (
            <TemplateList onSelect={(template) => {
              template.tracks.forEach((trackType) => {
                onAddTrack(trackType);
              });
            }} />
          )}
        </div>
      </PanelSurface>
    </div>
  );
}
