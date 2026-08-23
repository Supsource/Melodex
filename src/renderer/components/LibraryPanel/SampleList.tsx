import { useEffect, useRef } from 'react';
import { AudioLines, FolderPlus, Loader2 } from 'lucide-react';
import * as Tone from 'tone';

import { useLibraryStore } from '@/hooks/useLibraryStore';
import type { LibrarySample } from '@common/types';
import { getDesktopApi, hasElectronBridge } from '@/lib/ipc';

function formatDuration(seconds: number): string {
  if (seconds < 1) {
    return `${Math.round(seconds * 1000)}ms`;
  }
  return `${seconds.toFixed(1)}s`;
}

interface SampleItemProps {
  sample: LibrarySample;
  onDragStart?: ((data: { type: string; id: string; filePath?: string; name?: string; duration?: number }) => void) | undefined;
  onAudition: (sample: LibrarySample) => void;
}

function SampleItem({ sample, onDragStart, onAudition }: SampleItemProps) {
  const handleDragStart = (e: React.DragEvent) => {
    e.dataTransfer.setData(
      'application/json',
      JSON.stringify({
        type: 'sample',
        id: sample.id,
        filePath: sample.filePath,
        name: sample.name,
        duration: sample.duration
      })
    );
    e.dataTransfer.effectAllowed = 'copy';
    onDragStart?.({
      type: 'sample',
      id: sample.id,
      ...(sample.filePath ? { filePath: sample.filePath } : {}),
      name: sample.name,
      duration: sample.duration
    });
  };

  return (
    <button
      draggable={Boolean(sample.filePath)}
      onDragStart={handleDragStart}
      onClick={() => onAudition(sample)}
      title={sample.filePath ? 'Click to preview, drag to timeline' : sample.name}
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
      {sample.waveformData && sample.waveformData.length > 0 && (
        <div className="flex h-3 items-end gap-[1px]">
          {sample.waveformData.slice(0, 12).map((height, i) => (
            <div
              key={i}
              className="w-[2px] rounded-sm bg-accent/30 transition-colors group-hover:bg-accent/50"
              style={{ height: `${Math.max(2, height * 12)}px` }}
            />
          ))}
        </div>
      )}
    </button>
  );
}

interface SampleListProps {
  onDragStart?: (data: {
    type: string;
    id: string;
    filePath?: string;
    name?: string;
    duration?: number;
  }) => void;
}

export function SampleList({ onDragStart }: SampleListProps) {
  const samples = useLibraryStore((s) => s.samples);
  const isLoadingSamples = useLibraryStore((s) => s.isLoadingSamples);
  const loadSamples = useLibraryStore((s) => s.loadSamples);
  const addSampleFolder = useLibraryStore((s) => s.addSampleFolder);
  const playerRef = useRef<Tone.Player | null>(null);

  useEffect(() => {
    void loadSamples();
    return () => {
      playerRef.current?.dispose();
      playerRef.current = null;
    };
  }, [loadSamples]);

  const handleAudition = async (sample: LibrarySample) => {
    if (!sample.filePath || !hasElectronBridge()) {
      return;
    }

    try {
      await Tone.start();
      const api = getDesktopApi();
      const bytes = await api.audio.readAudioFile(sample.filePath);
      if (!bytes) return;

      const audioContext = Tone.getContext().rawContext as AudioContext;
      const arrayBuffer = bytes.buffer.slice(bytes.byteOffset, bytes.byteOffset + bytes.byteLength) as ArrayBuffer;
      const audioBuffer = await audioContext.decodeAudioData(arrayBuffer.slice(0));

      playerRef.current?.dispose();
      const player = new Tone.Player(new Tone.ToneAudioBuffer(audioBuffer)).toDestination();
      playerRef.current = player;
      player.start();
    } catch (error) {
      console.warn('[SampleList] audition failed', error);
    }
  };

  const categories = [...new Set(samples.map((s) => s.category))];

  return (
    <div className="flex flex-col gap-3">
      <div className="flex items-center gap-2 px-2">
        <button
          type="button"
          onClick={() => void addSampleFolder()}
          className="inline-flex items-center gap-1.5 rounded-[6px] border border-white/[0.08] bg-white/[0.03] px-2 py-1 text-[10px] font-medium text-muted-foreground transition-colors hover:bg-white/[0.06] hover:text-foreground"
        >
          <FolderPlus className="size-3" />
          Add sample folder
        </button>
        {isLoadingSamples && <Loader2 className="size-3 animate-spin text-muted-foreground/60" />}
      </div>

      {categories.length === 0 && !isLoadingSamples && (
        <p className="px-2 text-[11px] text-muted-foreground/60">No samples found. Add a folder to get started.</p>
      )}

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
                  onAudition={handleAudition}
                />
              ))}
          </div>
        </div>
      ))}
    </div>
  );
}
