import { SlidersHorizontal, Volume2, Waves } from 'lucide-react';

import type { TrackSummary } from '@common/types';
import { Separator } from '@/components/ui/separator';

interface TrackManagerPanelProps {
  tracks: TrackSummary[];
}

const INSPECTOR_FIELDS = ['Instrument', 'Dynamics', 'Pan', 'FX Chain'];

export function TrackManagerPanel({ tracks }: TrackManagerPanelProps) {
  return (
    <div className="flex h-full min-h-0 flex-col">
      <div className="px-5 py-4">
        <div className="flex items-center gap-2 text-[11px] uppercase tracking-[0.3em] text-muted-foreground">
          <SlidersHorizontal className="size-3.5 text-accent-secondary" />
          Track Manager
        </div>
        <h2 className="mt-2 font-display text-lg font-medium text-foreground">Inspector</h2>
      </div>

      <Separator className="mx-5" />

      <div className="min-h-0 flex-1 px-5 py-5">
        {tracks.length === 0 ? (
          <div className="flex h-full flex-col gap-5">
            <div className="rounded-[26px] border border-white/8 bg-white/[0.02] p-5">
              <div className="mb-4 flex size-12 items-center justify-center rounded-2xl border border-white/8 bg-muted">
                <Waves className="size-5 text-accent" />
              </div>
              <h3 className="font-display text-lg text-foreground">No tracks yet</h3>
              <p className="mt-2 text-sm leading-6 text-muted-foreground">
                Generated tracks will appear here with mute, solo, level, and instrument context once the music engine
                is connected.
              </p>
            </div>

            <div className="space-y-3">
              {INSPECTOR_FIELDS.map((field) => (
                <div
                  key={field}
                  className="rounded-2xl border border-dashed border-white/8 bg-white/[0.015] px-4 py-3"
                >
                  <div className="mb-1 flex items-center gap-2 text-[10px] uppercase tracking-[0.28em] text-muted-foreground">
                    <Volume2 className="size-3.5 text-accent-secondary" />
                    {field}
                  </div>
                  <div className="h-9 rounded-xl border border-white/6 bg-black/20" />
                </div>
              ))}
            </div>
          </div>
        ) : (
          <div className="space-y-3">
            {tracks.map((track) => (
              <div
                key={track.id}
                className="rounded-2xl border border-white/8 bg-white/[0.03] px-4 py-3"
              >
                <div className="flex items-center justify-between gap-3">
                  <div>
                    <div className="font-medium text-foreground">{track.name}</div>
                    <div className="text-xs uppercase tracking-[0.2em] text-muted-foreground">{track.kind}</div>
                  </div>
                  <div className="font-mono text-xs text-muted-foreground">{track.volumeDb.toFixed(1)} dB</div>
                </div>
              </div>
            ))}
          </div>
        )}
      </div>
    </div>
  );
}
