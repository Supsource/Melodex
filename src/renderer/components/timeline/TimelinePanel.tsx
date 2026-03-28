import { Grid2X2, Waves } from 'lucide-react';

import type { ProjectSummary } from '@common/types';
import { Button } from '@/components/ui/button';

interface TimelinePanelProps {
  onStartFromPrompt: () => void;
  project: ProjectSummary | null;
}

const BARS = ['01', '02', '03', '04', '05', '06', '07', '08'];
const LANES = ['Drums', 'Bass', 'Harmony', 'Lead', 'FX'];

export function TimelinePanel({ onStartFromPrompt, project }: TimelinePanelProps) {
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

        <div className="rounded-full border border-white/8 bg-muted px-3 py-1.5 text-[10px] uppercase tracking-[0.28em] text-muted-foreground">
          Grid armed
        </div>
      </div>

      <div className="timeline-grid relative min-h-0 flex-1 overflow-hidden border-y border-white/6 bg-[linear-gradient(180deg,rgba(255,255,255,0.03),rgba(0,0,0,0.18))]">
        <div className="flex h-12 items-center border-b border-white/6 px-6">
          <div className="grid w-full grid-cols-8 gap-0 text-[11px] uppercase tracking-[0.3em] text-muted-foreground">
            {BARS.map((bar) => (
              <div key={bar}>{bar}</div>
            ))}
          </div>
        </div>

        <div className="absolute inset-0 top-12 flex flex-col">
          {LANES.map((lane, index) => (
            <div
              key={lane}
              className="flex h-[68px] items-center border-b border-white/5 px-6"
            >
              <div className="w-full rounded-2xl border border-dashed border-white/8 bg-white/[0.015] px-4 py-3">
                <div className="flex items-center justify-between gap-4">
                  <div className="text-sm text-foreground/88">{lane}</div>
                  <div className="text-[10px] uppercase tracking-[0.28em] text-muted-foreground">
                    Lane {index + 1}
                  </div>
                </div>
              </div>
            </div>
          ))}
        </div>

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
              This timeline is ready for generated sections, clip blocks, arrangement intelligence, and future audio
              playback. Start with a prompt on the left to seed the first scene.
            </p>
            <Button
              className="mt-7 rounded-full px-6"
              onClick={onStartFromPrompt}
            >
              Send Prompt to Timeline
            </Button>
          </div>
        </div>
      </div>
    </div>
  );
}
