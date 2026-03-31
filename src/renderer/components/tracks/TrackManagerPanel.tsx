import { useEffect, useState } from 'react';
import { ChevronDown, ChevronUp, Minus, PencilLine, Plus, SlidersHorizontal, Volume2, Waves } from 'lucide-react';

import type { Track, TrackType } from '@common/types';
import { Button } from '@/components/ui/button';
import { Separator } from '@/components/ui/separator';

interface TrackManagerPanelProps {
  isDirty: boolean;
  onAddTrack: (type?: TrackType) => void;
  onMoveTrack: (trackId: string, direction: 'up' | 'down') => void;
  onRemoveTrack: (trackId: string) => void;
  onTrackChange: (trackId: string, updater: (track: Track) => Track) => void;
  tracks: Track[];
}

const ADD_TRACK_TYPES: TrackType[] = ['drums', 'percussion', 'bass', 'piano', 'pads', 'lead', 'guitar', 'strings', 'ambient', 'fx'];

function formatPan(pan: number): string {
  if (pan === 0) {
    return 'CTR';
  }

  return pan < 0 ? `${Math.round(Math.abs(pan) * 100)}L` : `${Math.round(Math.abs(pan) * 100)}R`;
}

export function TrackManagerPanel({
  isDirty,
  onAddTrack,
  onMoveTrack,
  onRemoveTrack,
  onTrackChange,
  tracks
}: TrackManagerPanelProps) {
  const [nameDrafts, setNameDrafts] = useState<Record<string, string>>({});

  useEffect(() => {
    setNameDrafts((currentDrafts) => {
      const nextDrafts: Record<string, string> = {};

      tracks.forEach((track) => {
        nextDrafts[track.id] = currentDrafts[track.id] ?? track.name;
      });

      return nextDrafts;
    });
  }, [tracks]);

  const commitTrackName = (trackId: string, fallbackName: string) => {
    const nextName = (nameDrafts[trackId] ?? fallbackName).trim() || fallbackName;

    onTrackChange(trackId, (currentTrack) => ({
      ...currentTrack,
      name: nextName
    }));
  };

  return (
    <div className="flex h-full min-h-0 flex-col bg-[linear-gradient(180deg,#2b2f34,#17181b)]">
      <div className="border-b border-white/6 px-4 py-3">
        <div className="flex items-center gap-2 text-[10px] uppercase tracking-[0.28em] text-muted-foreground">
          <SlidersHorizontal className="size-3 text-foreground/45" />
          Mixer / Inspector
        </div>
        <div className="mt-2 flex items-center justify-between gap-3">
          <h2 className="font-display text-[1.05rem] font-medium text-foreground">Channel Detail</h2>
          <div className="rounded-md border border-white/8 bg-black/18 px-2 py-1 text-[10px] uppercase tracking-[0.18em] text-muted-foreground shadow-[inset_0_1px_0_rgba(255,255,255,0.03)]">
            {isDirty ? 'Edited' : 'Synced'}
          </div>
        </div>
      </div>

      <div className="border-b border-white/6 px-4 py-3">
        <div className="mb-2 flex items-center justify-between text-[10px] uppercase tracking-[0.22em] text-muted-foreground">
          <span>Quick Add</span>
          <span>{tracks.length} tracks</span>
        </div>
        <div className="grid grid-cols-2 gap-2">
          {ADD_TRACK_TYPES.map((trackType) => (
            <Button
              key={trackType}
              size="sm"
              variant="secondary"
              className="justify-start rounded-md px-3"
              onClick={() => onAddTrack(trackType)}
            >
              <Plus className="size-3.5" />
              {trackType}
            </Button>
          ))}
        </div>
      </div>

      <div className="min-h-0 flex-1 overflow-auto px-4 py-3">
        {tracks.length === 0 ? (
          <div className="rounded-lg border border-white/8 bg-[#17181b] p-4 shadow-[inset_0_1px_0_rgba(255,255,255,0.03)]">
            <div className="mb-3 flex size-10 items-center justify-center rounded-lg border border-white/8 bg-white/[0.03]">
              <Waves className="size-4.5 text-foreground/65" />
            </div>
            <h3 className="text-base font-medium text-foreground">No channel strips yet</h3>
            <p className="mt-2 text-sm leading-6 text-muted-foreground">
              Generate a project or add tracks to start building a mixer view.
            </p>
          </div>
        ) : (
          <div className="space-y-3">
            {tracks.map((track) => (
              <div
                key={track.id}
                className="rounded-md border border-white/8 bg-[#17181b] p-3 shadow-[inset_0_1px_0_rgba(255,255,255,0.03)]"
              >
                <div className="flex items-start justify-between gap-3">
                  <div className="min-w-0">
                    <div className="flex items-center gap-2">
                      <span
                        className="size-2.5 rounded-full"
                        style={{ backgroundColor: track.color }}
                      />
                      <input
                        value={nameDrafts[track.id] ?? track.name}
                        onChange={(event) =>
                          setNameDrafts((currentDrafts) => ({
                            ...currentDrafts,
                            [track.id]: event.target.value
                          }))
                        }
                        onBlur={() => commitTrackName(track.id, track.name)}
                        onKeyDown={(event) => {
                          if (event.key === 'Enter') {
                            event.currentTarget.blur();
                          }
                        }}
                        className="min-w-0 flex-1 bg-transparent text-sm font-medium text-foreground outline-none placeholder:text-muted-foreground/60"
                        aria-label={`Rename ${track.name}`}
                      />
                    </div>
                    <div className="mt-1 text-[10px] uppercase tracking-[0.18em] text-muted-foreground">
                      {track.type} · {formatPan(track.pan)}
                    </div>
                  </div>
                  <div className="flex items-center gap-1">
                    <Button
                      variant="ghost"
                      size="sm"
                      onClick={() => onMoveTrack(track.id, 'up')}
                      className="rounded-md px-2 text-muted-foreground"
                      aria-label={`Move ${track.name} up`}
                    >
                      <ChevronUp className="size-4" />
                    </Button>
                    <Button
                      variant="ghost"
                      size="sm"
                      onClick={() => onMoveTrack(track.id, 'down')}
                      className="rounded-md px-2 text-muted-foreground"
                      aria-label={`Move ${track.name} down`}
                    >
                      <ChevronDown className="size-4" />
                    </Button>
                    <Button
                      variant="ghost"
                      size="sm"
                      className="rounded-md px-2 text-muted-foreground"
                      aria-hidden="true"
                      tabIndex={-1}
                    >
                      <PencilLine className="size-4" />
                    </Button>
                    <Button
                      variant="ghost"
                      size="sm"
                      onClick={() => onRemoveTrack(track.id)}
                      className="rounded-md px-2 text-muted-foreground"
                      aria-label={`Remove ${track.name}`}
                    >
                      <Minus className="size-4" />
                    </Button>
                  </div>
                </div>

                <div className="mt-3 grid grid-cols-3 gap-2">
                  <Button
                    size="sm"
                    variant={track.muted ? 'default' : 'secondary'}
                    className="rounded-sm"
                    onClick={() =>
                      onTrackChange(track.id, (currentTrack) => ({
                        ...currentTrack,
                        muted: !currentTrack.muted
                      }))
                    }
                  >
                    Mute
                  </Button>
                  <Button
                    size="sm"
                    variant={track.solo ? 'default' : 'secondary'}
                    className="rounded-sm"
                    onClick={() =>
                      onTrackChange(track.id, (currentTrack) => ({
                        ...currentTrack,
                        solo: !currentTrack.solo
                      }))
                    }
                  >
                    Solo
                  </Button>
                  <div className="rounded-sm border border-white/8 bg-black/18 px-2 py-2 text-center text-[10px] uppercase tracking-[0.18em] text-muted-foreground shadow-[inset_0_1px_0_rgba(255,255,255,0.03)]">
                    {track.volume.toFixed(1)} dB
                  </div>
                </div>

                <Separator className="my-3" />

                <div>
                  <div className="mb-2 flex items-center justify-between text-[10px] uppercase tracking-[0.18em] text-muted-foreground">
                    <div className="flex items-center gap-2">
                      <Volume2 className="size-3.5 text-foreground/55" />
                      Fader
                    </div>
                    <span>{track.muted ? 'Muted' : track.solo ? 'Solo' : 'Live'}</span>
                  </div>
                  <input
                    type="range"
                    min={-24}
                    max={6}
                    step={0.5}
                    value={track.volume}
                    onChange={(event) =>
                      onTrackChange(track.id, (currentTrack) => ({
                        ...currentTrack,
                        volume: Number(event.target.value)
                      }))
                    }
                    className="h-2 w-full cursor-pointer appearance-none rounded-full bg-white/10 accent-[#d9dde3]"
                  />
                </div>
              </div>
            ))}
          </div>
        )}
      </div>
    </div>
  );
}
