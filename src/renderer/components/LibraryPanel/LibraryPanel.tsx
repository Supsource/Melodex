import { useState } from 'react';
import {
  Disc3,
  FileMusic,
  Music,
  Waves,
  X
} from 'lucide-react';

import { useLibraryStore } from '@/hooks/useLibraryStore';
import type { TrackType } from '@common/types';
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

interface LibraryPanelProps {
  onAddTrack: (type: TrackType) => void;
  onDropMidiClip?: (patternId: string, trackId: string, barStart: number) => void;
}

export function LibraryPanel({ onAddTrack, onDropMidiClip }: LibraryPanelProps) {
  const toggleLibrary = useLibraryStore((s) => s.toggleLibrary);
  const [activeTab, setActiveTab] = useState<LibraryTab>('instruments');

  return (
    <div className="flex h-full w-[280px] shrink-0 flex-col bg-[#111317]">
      <div className="flex flex-1 flex-col overflow-hidden">
        <div className="flex items-center justify-between border-b border-white/[0.06] px-3 py-2.5">
          <h2 className="text-[10px] font-medium uppercase tracking-wider text-muted-foreground">
            Library
          </h2>
          <button
            onClick={toggleLibrary}
            className="flex size-7 items-center justify-center rounded-md border border-white/[0.08] bg-black/20 text-muted-foreground/70 transition-colors hover:bg-white/[0.06] hover:text-foreground"
            title="Close Library"
          >
            <X className="size-3.5" />
          </button>
        </div>

        <div className="flex border-b border-white/[0.06]">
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
      </div>
    </div>
  );
}
