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

function buildBars(durationBars: number): string[] {
  const totalBars = Math.max(8, Math.min(durationBars, 32));
  return Array.from({ length: totalBars }, (_, index) => String(index + 1).padStart(2, '0'));
}

function laneAccent(track: Track, index: number): string {
  return `linear-gradient(135deg, ${track.color}, rgba(255,255,255,${0.08 + index * 0.02}))`;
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
  const hasTracks = (project?.tracks.length ?? 0) > 0;
  const playheadPercent = Math.max(0, Math.min(100, (currentPlayhead / Math.max(project?.durationBars ?? 16, 1)) * 100));

  return (
    <div className="noise-overlay flex h-full min-h-0 flex-col overflow-hidden">
      <div className="flex items-center justify-between px-5 py-4">
        <div>
          <div className="flex items-center gap-2 text-[11px] uppercase tracking-[0.3em] text-muted-foreground">
            <Grid2X2 className="size-3.5 text-accent" />
            Timeline
          </div>
          <h2 className="mt-2 font-display text-lg font-medium text-foreground">
            {project?.name ?? 'Arrangement Workspace'}
          </h2>
        </div>

        <div className="flex items-center gap-2">
          <Button
            variant={isPlaying ? 'default' : 'secondary'}
            size="sm"
            className="rounded-full px-4"
            onClick={onPlayPause}
            disabled={!project}
          >
            {isPlaying ? <Pause className="size-3.5" /> : <Play className="size-3.5" />}
            {isPlaying ? 'Pause' : 'Play'}
          </Button>
          <div className="rounded-full border border-white/8 bg-muted px-3 py-1.5 text-[10px] uppercase tracking-[0.28em] text-muted-foreground">
            {project ? `${project.tracks.length} lanes · ${project.durationBars} bars` : 'Grid armed'}
          </div>
        </div>
      </div>

      <div className="timeline-grid relative min-h-0 flex-1 overflow-hidden border-y border-white/6 bg-[linear-gradient(180deg,rgba(255,255,255,0.03),rgba(0,0,0,0.18))]">
        {project ? (
          <div
            className="pointer-events-none absolute inset-y-0 z-10 w-px bg-[linear-gradient(180deg,rgba(125,92,255,0),rgba(125,92,255,0.95),rgba(61,139,255,0.7),rgba(125,92,255,0))] shadow-[0_0_18px_rgba(125,92,255,0.7)]"
            style={{ left: `${playheadPercent}%` }}
          />
        ) : null}

        <div className="flex h-12 items-center border-b border-white/6 px-6">
          <div
            className="grid w-full gap-0 text-[11px] uppercase tracking-[0.3em] text-muted-foreground"
            style={{ gridTemplateColumns: `repeat(${bars.length}, minmax(0, 1fr))` }}
          >
            {bars.map((bar, index) => (
              <button
                key={bar}
                type="button"
                onClick={() => onSeek(index)}
                className="cursor-pointer border-none bg-transparent p-0 text-left text-[11px] uppercase tracking-[0.3em] text-muted-foreground"
              >
                {bar}
              </button>
            ))}
          </div>
        </div>

        {hasTracks ? (
          <div className="min-h-0 overflow-auto px-6 py-5">
            <div className="space-y-4">
              {project?.tracks.map((track, index) => (
                <div
                  key={track.id}
                  className="rounded-[24px] border border-white/8 bg-black/18 p-3 shadow-[0_16px_36px_rgba(0,0,0,0.24)]"
                >
                  <div className="mb-3 flex items-center justify-between gap-4 px-2">
                    <div className="flex items-center gap-3">
                      <span
                        className="size-3 rounded-full"
                        style={{ backgroundColor: track.color }}
                      />
                      <div>
                        <div className="text-sm font-medium text-foreground">{track.name}</div>
                        <div className="text-[10px] uppercase tracking-[0.28em] text-muted-foreground">
                          {track.type}
                        </div>
                      </div>
                    </div>
                    <div className="text-[10px] uppercase tracking-[0.28em] text-muted-foreground">
                      {track.muted ? 'Muted' : track.solo ? 'Solo' : `${trackClips(track).length} clips`}
                    </div>
                  </div>

                  <div className="relative grid gap-2" style={{ gridTemplateColumns: `repeat(${bars.length}, minmax(0, 1fr))` }}>
                    {trackClips(track).map((clip, clipIndex) => (
                      <div
                        key={clip.id}
                        className="group relative overflow-hidden rounded-2xl border border-white/10 px-3 py-3 text-left"
                        style={{
                          gridColumn: `${Math.max(1, clip.barStart)} / span ${Math.max(1, Math.min(clip.barLength, bars.length))}`,
                          backgroundImage: laneAccent(track, index + clipIndex)
                        }}
                      >
                        <div className="text-[10px] uppercase tracking-[0.28em] text-white/70">
                          {clip.section}
                        </div>
                        <div className="mt-2 text-sm text-white/92">{clip.pattern}</div>
                        <div className="mt-2 text-[11px] text-white/70">{clip.notes.length} notes</div>
                      </div>
                    ))}
                  </div>
                </div>
              ))}
            </div>
          </div>
        ) : (
          <div className="absolute inset-0 flex items-center justify-center p-8">
            <div className="max-w-2xl rounded-[32px] border border-white/8 bg-[radial-gradient(circle_at_top,rgba(125,92,255,0.22),transparent_38%),linear-gradient(180deg,rgba(16,16,22,0.92),rgba(8,8,11,0.94))] p-10 text-center shadow-[0_24px_80px_rgba(0,0,0,0.38)] backdrop-blur-2xl">
              <div className="mx-auto mb-5 flex size-16 items-center justify-center rounded-3xl border border-accent/20 bg-accent/10">
                <Waves className="size-7 text-accent-secondary" />
              </div>
              <div className="mb-3 text-[11px] uppercase tracking-[0.34em] text-muted-foreground">
                Drop prompt to generate music
              </div>
              <h3 className="font-display text-3xl font-medium tracking-tight text-foreground">
                Welcome to AI Music OS
              </h3>
              <p className="mx-auto mt-4 max-w-xl text-base leading-7 text-foreground/72">
                Describe the music you want to create...
              </p>
              <p className="mx-auto mt-3 max-w-xl text-sm leading-6 text-muted-foreground">
                The first prompt will create clips, arrange sections, and arm playback through the Tone transport.
              </p>
              <Button
                className="mt-7 rounded-full px-6"
                onClick={onStartFromPrompt}
              >
                Send Prompt to Timeline
              </Button>
            </div>
          </div>
        )}
      </div>
    </div>
  );
}
