import { Minus, Plus, SlidersHorizontal, Volume2, Waves } from 'lucide-react';

import type { Track, TrackType } from '@common/types';
import { Button } from '@/components/ui/button';
import { Separator } from '@/components/ui/separator';

interface TrackManagerPanelProps {
  isDirty: boolean;
  onAddTrack: (type?: TrackType) => void;
  onRemoveTrack: (trackId: string) => void;
  onTrackChange: (trackId: string, updater: (track: Track) => Track) => void;
  tracks: Track[];
}

const ADD_TRACK_TYPES: TrackType[] = ['drums', 'bass', 'piano', 'synth', 'strings', 'fx'];

function formatPan(pan: number): string {
  if (pan === 0) {
    return 'Center';
  }

  return pan < 0 ? `${Math.round(Math.abs(pan) * 100)}L` : `${Math.round(Math.abs(pan) * 100)}R`;
}

export function TrackManagerPanel({
  isDirty,
  onAddTrack,
  onRemoveTrack,
  onTrackChange,
  tracks
}: TrackManagerPanelProps) {
  return (
    <div className="flex h-full min-h-0 flex-col">
      <div className="px-5 py-4">
        <div className="flex items-center gap-2 text-[11px] uppercase tracking-[0.3em] text-muted-foreground">
          <SlidersHorizontal className="size-3.5 text-accent-secondary" />
          Track Manager
        </div>
        <div className="mt-2 flex items-center justify-between gap-3">
          <h2 className="font-display text-lg font-medium text-foreground">Inspector</h2>
          <div className="rounded-full border border-white/8 bg-muted px-3 py-1 text-[10px] uppercase tracking-[0.28em] text-muted-foreground">
            {isDirty ? 'Unsaved changes' : 'Synced'}
          </div>
        </div>
      </div>

      <Separator className="mx-5" />

      <div className="border-b border-white/6 px-5 py-4">
        <div className="mb-3 flex items-center justify-between gap-2">
          <div className="text-[10px] uppercase tracking-[0.28em] text-muted-foreground">Add Track</div>
          <div className="text-[10px] uppercase tracking-[0.28em] text-muted-foreground">{tracks.length} total</div>
        </div>
        <div className="flex flex-wrap gap-2">
          {ADD_TRACK_TYPES.map((trackType) => (
            <Button
              key={trackType}
              size="sm"
              variant="secondary"
              className="rounded-full px-3"
              onClick={() => onAddTrack(trackType)}
            >
              <Plus className="size-3.5" />
              {trackType}
            </Button>
          ))}
        </div>
      </div>

      <div className="min-h-0 flex-1 overflow-auto px-5 py-5">
        {tracks.length === 0 ? (
          <div className="flex h-full flex-col gap-5">
            <div className="rounded-[26px] border border-white/8 bg-white/[0.02] p-5">
              <div className="mb-4 flex size-12 items-center justify-center rounded-2xl border border-white/8 bg-muted">
                <Waves className="size-5 text-accent" />
              </div>
              <h3 className="font-display text-lg text-foreground">No tracks yet</h3>
              <p className="mt-2 text-sm leading-6 text-muted-foreground">
                Create a project to load the default writing template or add a fresh track from the controls above.
              </p>
            </div>
          </div>
        ) : (
          <div className="space-y-4">
            {tracks.map((track) => (
              <div
                key={track.id}
                className="rounded-[24px] border border-white/8 bg-white/[0.03] px-4 py-4"
              >
                <div className="flex items-start justify-between gap-3">
                  <div className="min-w-0">
                    <div className="flex items-center gap-2">
                      <span
                        className="size-3 rounded-full"
                        style={{ backgroundColor: track.color }}
                      />
                      <div className="truncate font-medium text-foreground">{track.name}</div>
                    </div>
                    <div className="mt-1 text-[10px] uppercase tracking-[0.2em] text-muted-foreground">
                      {track.type} · {formatPan(track.pan)}
                    </div>
                  </div>

                  <Button
                    variant="ghost"
                    size="sm"
                    onClick={() => onRemoveTrack(track.id)}
                    className="rounded-full px-2 text-muted-foreground hover:text-white"
                    aria-label={`Remove ${track.name}`}
                  >
                    <Minus className="size-4" />
                  </Button>
                </div>

                <div className="mt-4 flex items-center gap-2">
                  <Button
                    size="sm"
                    variant={track.muted ? 'default' : 'secondary'}
                    className="min-w-[48px] rounded-full"
                    onClick={() =>
                      onTrackChange(track.id, (currentTrack) => ({
                        ...currentTrack,
                        muted: !currentTrack.muted
                      }))
                    }
                  >
                    M
                  </Button>
                  <Button
                    size="sm"
                    variant={track.solo ? 'default' : 'secondary'}
                    className="min-w-[48px] rounded-full"
                    onClick={() =>
                      onTrackChange(track.id, (currentTrack) => ({
                        ...currentTrack,
                        solo: !currentTrack.solo
                      }))
                    }
                  >
                    S
                  </Button>
                  <div className="ml-auto text-[10px] uppercase tracking-[0.24em] text-muted-foreground">
                    {track.muted ? 'Muted' : track.solo ? 'Soloed' : 'Ready'}
                  </div>
                </div>

                <div className="mt-4">
                  <div className="mb-2 flex items-center justify-between gap-2 text-[10px] uppercase tracking-[0.24em] text-muted-foreground">
                    <div className="flex items-center gap-2">
                      <Volume2 className="size-3.5 text-accent-secondary" />
                      Volume
                    </div>
                    <div>{track.volume.toFixed(1)} dB</div>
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
                    className="h-2 w-full cursor-pointer appearance-none rounded-full bg-white/10 accent-[#7d5cff]"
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
