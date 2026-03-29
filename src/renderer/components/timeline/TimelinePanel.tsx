import { Grid2X2, Pause, Play, Waves } from 'lucide-react';

import type { MidiClip, MusicProject, Track } from '@common/types';
import { Button } from '@/components/ui/button';

interface TimelinePanelProps {
  currentPlayhead: number;
  isPlaying: boolean;
  onPlayPause: () => void;
  onSeek: (bar: number) => void;
  onStartFromPrompt: () => void;
  project: MusicProject | null;
}

const TRACK_HEADER_WIDTH = 170;

function buildBars(durationBars: number): string[] {
  const totalBars = Math.max(16, Math.min(durationBars, 32));
  return Array.from({ length: totalBars }, (_, index) => String(index + 1).padStart(2, '0'));
}

function laneAccent(index: number): string {
  const green = 124 + (index % 4) * 18;
  return `linear-gradient(180deg, rgba(${green},${Math.min(green + 24, 220)},86,0.95), rgba(${green - 18},${Math.min(green + 6, 200)},68,0.95))`;
}

function trackClips(track: Track): MidiClip[] {
  return [...(track.midiData?.clips ?? [])].sort((a, b) => a.barStart - b.barStart);
}

export function TimelinePanel({
  currentPlayhead,
  isPlaying,
  onPlayPause,
  onSeek,
  onStartFromPrompt,
  project
}: TimelinePanelProps) {
  const bars = buildBars(project?.durationBars ?? 16);
  const tracks = project?.tracks ?? [];
  const hasTracks = tracks.length > 0;
  const playheadPercent = Math.max(0, Math.min(100, (currentPlayhead / Math.max(project?.durationBars ?? 16, 1)) * 100));

  return (
    <div className="flex h-full min-h-0 flex-col bg-[linear-gradient(180deg,#212429,#141518)]">
      <div className="flex items-center justify-between border-b border-white/6 px-4 py-3">
        <div>
          <div className="flex items-center gap-2 text-[10px] uppercase tracking-[0.28em] text-muted-foreground">
            <Grid2X2 className="size-3 text-foreground/45" />
            Arrangement
          </div>
          <h2 className="mt-1 font-display text-[1.05rem] font-medium text-foreground">
            {project?.name ?? 'Timeline'}
          </h2>
        </div>

        <div className="flex items-center gap-2">
          <div className="rounded-md border border-white/8 bg-black/18 px-2.5 py-1 text-[10px] uppercase tracking-[0.18em] text-muted-foreground">
            {project ? `${project.bpm} BPM` : 'No Project'}
          </div>
          <Button
            variant={isPlaying ? 'default' : 'secondary'}
            size="sm"
            className="rounded-md px-3"
            onClick={onPlayPause}
            disabled={!project}
          >
            {isPlaying ? <Pause className="size-3.5" /> : <Play className="size-3.5" />}
            {isPlaying ? 'Pause' : 'Play'}
          </Button>
        </div>
      </div>

      <div className="flex min-h-0 flex-1">
        <div
          className="flex shrink-0 flex-col border-r border-white/6 bg-[linear-gradient(180deg,#31353a,#21242a)]"
          style={{ width: TRACK_HEADER_WIDTH }}
        >
          <div className="flex h-12 items-center border-b border-white/6 px-3 text-[10px] uppercase tracking-[0.24em] text-muted-foreground shadow-[inset_0_1px_0_rgba(255,255,255,0.04)]">
            Track Headers
          </div>

          {hasTracks ? (
            <div className="min-h-0 flex-1 overflow-auto">
              {tracks.map((track) => (
                <div
                  key={track.id}
                  className="flex h-[72px] items-center justify-between border-b border-white/6 bg-[linear-gradient(180deg,rgba(255,255,255,0.02),transparent)] px-3"
                >
                  <div className="min-w-0">
                    <div className="truncate text-sm font-medium text-foreground">{track.name}</div>
                    <div className="mt-1 text-[10px] uppercase tracking-[0.18em] text-muted-foreground">
                      {track.type}
                    </div>
                  </div>
                    <div className="flex gap-1">
                    <div className="rounded-sm border border-white/8 bg-black/18 px-1.5 py-0.5 text-[10px] text-muted-foreground shadow-[inset_0_1px_0_rgba(255,255,255,0.03)]">
                      M
                    </div>
                    <div className="rounded-sm border border-white/8 bg-black/18 px-1.5 py-0.5 text-[10px] text-muted-foreground shadow-[inset_0_1px_0_rgba(255,255,255,0.03)]">
                      S
                    </div>
                  </div>
                </div>
              ))}
            </div>
          ) : (
            <div className="flex flex-1 items-center justify-center p-4 text-center text-xs leading-5 text-muted-foreground">
              Tracks will appear here once a project is created.
            </div>
          )}
        </div>

        <div className="timeline-grid relative min-h-0 flex-1 overflow-hidden bg-[linear-gradient(180deg,#1e2124,#101114)]">
          {project ? (
            <div
              className="pointer-events-none absolute inset-y-0 z-20 w-px bg-[linear-gradient(180deg,rgba(127,224,125,0),rgba(127,224,125,0.95),rgba(127,224,125,0))] shadow-[0_0_12px_rgba(127,224,125,0.42)]"
              style={{ left: `${playheadPercent}%` }}
            />
          ) : null}

          <div className="flex h-12 items-center border-b border-white/6 px-3">
            <div
              className="grid w-full gap-0 text-[10px] uppercase tracking-[0.22em] text-muted-foreground"
              style={{ gridTemplateColumns: `repeat(${bars.length}, minmax(0, 1fr))` }}
            >
              {bars.map((bar, index) => (
                <button
                  key={bar}
                  type="button"
                  onClick={() => onSeek(index)}
                  className="border-none bg-transparent p-0 text-left text-[10px] uppercase tracking-[0.22em] text-muted-foreground"
                >
                  {bar}
                </button>
              ))}
            </div>
          </div>

          {hasTracks ? (
            <div className="min-h-0 overflow-auto">
              {tracks.map((track, index) => (
                <div
                  key={track.id}
                  className="relative h-[72px] border-b border-white/6 bg-[linear-gradient(180deg,rgba(255,255,255,0.015),transparent)] px-3 py-2"
                >
                  <div className="grid h-full gap-1.5" style={{ gridTemplateColumns: `repeat(${bars.length}, minmax(0, 1fr))` }}>
                    {trackClips(track).map((clip, clipIndex) => (
                      <div
                        key={clip.id}
                        className="overflow-hidden rounded-sm border border-white/12 px-2 py-1.5 shadow-[inset_0_1px_0_rgba(255,255,255,0.04)]"
                        style={{
                          gridColumn: `${Math.max(1, clip.barStart)} / span ${Math.max(1, Math.min(clip.barLength, bars.length))}`,
                          backgroundImage: laneAccent(index + clipIndex)
                        }}
                      >
                        <div className="truncate text-[10px] uppercase tracking-[0.16em] text-white/72">
                          {clip.section}
                        </div>
                        <div className="mt-1 truncate text-xs text-white/92">{clip.pattern}</div>
                      </div>
                    ))}
                  </div>
                </div>
              ))}
            </div>
          ) : (
            <div className="flex h-full items-center justify-center p-10">
              <div className="rounded-xl border border-white/8 bg-[linear-gradient(180deg,#1d1f22,#151619)] px-8 py-7 text-center shadow-[0_12px_30px_rgba(0,0,0,0.24)]">
                <div className="mx-auto mb-4 flex size-12 items-center justify-center rounded-xl border border-white/8 bg-white/[0.03]">
                  <Waves className="size-5 text-foreground/68" />
                </div>
                <div className="text-[10px] uppercase tracking-[0.28em] text-muted-foreground">
                  Arrangement Engine
                </div>
                <h3 className="mt-3 font-display text-2xl font-medium text-foreground">
                  Start with a prompt
                </h3>
                <p className="mx-auto mt-3 max-w-md text-sm leading-6 text-muted-foreground">
                  Use the AI dock below to generate tracks, arrange sections, and build the first playable loop directly into the timeline.
                </p>
                <Button
                  className="mt-5 rounded-md px-5"
                  onClick={onStartFromPrompt}
                >
                  Open Prompt in Dock
                </Button>
              </div>
            </div>
          )}
        </div>
      </div>
    </div>
  );
}
