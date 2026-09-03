import { useEffect, useMemo, useRef, useState } from 'react';
import {
  Circle,
  Clock3,
  Download,
  Link2,
  Pause,
  Play,
  Settings,
  Square,
  Timer
} from 'lucide-react';

import { formatBbt, formatClockSeconds, musicalBarsToSeconds } from '@common/timeCoordinates';
import { getProjectLength } from '@common/project';
import type { MusicProject } from '@common/types';
import { projectBeatsPerBar } from '@/components/timeline/timelineMath';
import { GridSizeSelector } from '@/components/timeline/GridSizeSelector';
import { Button } from '@/components/ui/button';
import { audioEngine } from '@/services/audioEngine';
import { useAppStore } from '@/hooks/useAppStore';

const KEY_OPTIONS = [
  'C Major',
  'G Major',
  'D Major',
  'A Major',
  'E Major',
  'F Major',
  'Bb Major',
  'A Minor',
  'E Minor',
  'D Minor',
  'B Minor',
  'C Minor',
  'F# Minor'
];

const TIME_SIGNATURE_OPTIONS = ['4/4', '3/4', '6/8', '2/4', '5/4', '7/8'];

interface TransportBarProps {
  project: MusicProject | null;
  currentPlayhead: number;
  isPlaying: boolean;
  canPlay: boolean;
  playbackHint: string | null;
  isBusy: boolean;
  isMetronomeOn: boolean;
  isCountInOn: boolean;
  onToggleMetronome: () => void;
  onToggleCountIn: () => void;
  onPlayPause: () => void;
  onStop: () => void;
  onRecord: () => void;
  isRecording?: boolean;
  onExport: () => void;
  onOpenSettings: () => void;
}

function CompactMeter() {
  const canvasRef = useRef<HTMLCanvasElement>(null);

  useEffect(() => {
    let id = 0;
    const draw = () => {
      const meters = audioEngine.getMasterMeters();
      const c = canvasRef.current;
      if (c && meters) {
        const ctx = c.getContext('2d');
        if (ctx) {
          const buf = new Float32Array(meters.l.fftSize);
          meters.l.getFloatTimeDomainData(buf);
          let s = 0;
          for (let i = 0; i < buf.length; i++) {
            const v = buf[i] ?? 0;
            s += v * v;
          }
          const rms = Math.sqrt(s / buf.length);
          const db = rms > 0 ? 20 * Math.log10(rms) : -96;
          const norm = Math.min(1, Math.max(0, (db + 50) / 50));
          const w = c.width;
          const h = c.height;
          ctx.clearRect(0, 0, w, h);
          ctx.fillStyle = 'rgba(0,0,0,0.45)';
          ctx.fillRect(0, 0, w, h);
          ctx.fillStyle = db > -3 ? '#f87171' : db > -12 ? '#facc15' : '#4ade80';
          ctx.fillRect(1, 1, Math.max(1, (w - 2) * norm), h - 2);
        }
      }
      id = requestAnimationFrame(draw);
    };
    id = requestAnimationFrame(draw);
    return () => cancelAnimationFrame(id);
  }, []);

  return <canvas ref={canvasRef} width={72} height={14} className="rounded-sm border border-white/10 bg-black/40" />;
}

function TransportField({
  label,
  children
}: {
  label: string;
  children: React.ReactNode;
}) {
  return (
    <label className="flex min-w-0 flex-col gap-0.5">
      <span className="text-[8px] font-medium uppercase tracking-[0.16em] text-muted-foreground/80">{label}</span>
      {children}
    </label>
  );
}

export function TransportBar({
  project,
  currentPlayhead,
  isPlaying,
  canPlay,
  playbackHint,
  isBusy,
  isMetronomeOn,
  isCountInOn,
  onToggleMetronome,
  onToggleCountIn,
  onPlayPause,
  onStop,
  onRecord,
  isRecording = false,
  onExport,
  onOpenSettings
}: TransportBarProps) {
  const updateProject = useAppStore((s) => s.updateProject);
  const [bpmDraft, setBpmDraft] = useState(String(project?.bpm ?? 120));

  useEffect(() => {
    setBpmDraft(String(project?.bpm ?? 120));
  }, [project?.id, project?.bpm]);

  const beatsPerBar = useMemo(() => projectBeatsPerBar(project), [project]);
  const [livePlayhead, setLivePlayhead] = useState(currentPlayhead);

  useEffect(() => {
    setLivePlayhead(currentPlayhead);
  }, [currentPlayhead]);

  useEffect(() => {
    if (!isPlaying) {
      return;
    }
    let frame = 0;
    const tick = () => {
      setLivePlayhead(audioEngine.getPlayheadBars());
      frame = window.requestAnimationFrame(tick);
    };
    frame = window.requestAnimationFrame(tick);
    return () => window.cancelAnimationFrame(frame);
  }, [isPlaying]);

  const playheadBars = isPlaying ? livePlayhead : currentPlayhead;
  const bbt = formatBbt(playheadBars, beatsPerBar);
  const bpm = project?.bpm ?? 120;
  const elapsedClock = formatClockSeconds(musicalBarsToSeconds(playheadBars, bpm, beatsPerBar));
  const lengthClock = formatClockSeconds(
    musicalBarsToSeconds(project ? getProjectLength(project) : 0, bpm, beatsPerBar)
  );
  const keyLabel = (project?.key ?? 'C Major').replace(/\s+/g, '').replace(/Major/i, 'maj').replace(/Minor/i, 'min');

  const commitBpm = () => {
    const next = Number(bpmDraft);
    if (!project || !Number.isFinite(next) || next < 40 || next > 240) {
      setBpmDraft(String(project?.bpm ?? 120));
      return;
    }
    const rounded = Math.round(next * 100) / 100;
    if (rounded === project.bpm) return;
    void updateProject((p) => ({ ...p, bpm: rounded }), {
      historyLabel: `Changed tempo to ${rounded} BPM`,
      statusLine: `Tempo: ${rounded} BPM`
    });
  };

  return (
    <header
      className="relative z-20 flex h-[52px] shrink-0 items-center gap-3 border-b border-white/[0.07] bg-[var(--studio-chrome,#161618)] px-3"
      style={{ WebkitAppRegion: 'drag' } as React.CSSProperties}
    >
      <div className="min-w-[140px] shrink-0" style={{ WebkitAppRegion: 'no-drag' } as React.CSSProperties}>
        <div className="truncate text-[13px] font-medium text-white/90">{project?.name ?? 'Untitled Project'}</div>
      </div>

      <div
        className="flex min-w-0 flex-1 items-center justify-center gap-3"
        style={{ WebkitAppRegion: 'no-drag' } as React.CSSProperties}
      >
        <div className="flex items-center gap-1 rounded-md border border-white/[0.07] bg-black/25 p-1">
          <Button
            variant="secondary"
            size="sm"
            onClick={onPlayPause}
            disabled={!project || isBusy || (!isPlaying && !canPlay)}
            aria-label={isPlaying ? 'Pause' : 'Play'}
            title={playbackHint ?? (isPlaying ? 'Pause' : 'Play')}
            className={`size-8 rounded-md px-0 ${
              isPlaying
                ? 'border-emerald-500/30 bg-emerald-500/15 text-emerald-300'
                : 'border-white/8 bg-black/20 text-foreground/90'
            }`}
          >
            {isPlaying ? <Pause className="size-3.5" /> : <Play className="size-3.5" />}
          </Button>
          <Button
            variant="secondary"
            size="sm"
            onClick={onStop}
            disabled={!project}
            title="Stop"
            aria-label="Stop"
            className="size-8 rounded-md border-white/8 bg-black/20 px-0 text-red-300/90"
          >
            <Square className="size-3 fill-current" />
          </Button>
          <Button
            variant="secondary"
            size="sm"
            onClick={onRecord}
            title={isRecording ? 'Stop recording' : 'Record MIDI'}
            aria-label="Record"
            className={`size-8 rounded-md px-0 ${
              isRecording
                ? 'border-red-400/60 bg-red-500/40 text-white'
                : 'border-[#d46d6d]/25 bg-[#d46d6d]/10 text-[#f0b0b0]'
            }`}
          >
            <Circle className="size-3 fill-current" />
          </Button>
        </div>

        <div className="flex items-stretch gap-1.5">
          <div
            className="bbt-display min-w-[8.75rem] rounded-md border border-white/[0.08] bg-black/35 px-3 py-1 text-center"
            title="Bar.beat.tick (musical position)"
          >
            <div className="text-[7px] font-medium uppercase tracking-[0.16em] text-white/35">Bars</div>
            <div className="font-mono text-[20px] font-light leading-none tracking-wider text-white/92 tabular-nums">
              {bbt}
            </div>
          </div>
          <div
            className="min-w-[7.25rem] rounded-md border border-white/[0.08] bg-black/35 px-2.5 py-1 text-center"
            title="Elapsed time at the playhead / total song length"
          >
            <div className="text-[7px] font-medium uppercase tracking-[0.16em] text-white/35">Time</div>
            <div className="font-mono text-[13px] font-light leading-none tabular-nums text-white/88">
              {elapsedClock}
              <span className="text-white/30"> / </span>
              <span className="text-white/55">{lengthClock}</span>
            </div>
          </div>
        </div>

        <div className="flex items-end gap-2.5 rounded-md border border-white/[0.07] bg-black/20 px-2.5 py-1.5">
          <TransportField label="Tempo">
            <input
              value={bpmDraft}
              onChange={(e) => setBpmDraft(e.target.value)}
              onBlur={commitBpm}
              onKeyDown={(e) => {
                if (e.key === 'Enter') {
                  (e.target as HTMLInputElement).blur();
                }
              }}
              disabled={!project}
              className="w-[58px] rounded border border-white/10 bg-black/30 px-1.5 py-0.5 font-mono text-[12px] tabular-nums text-white/90 outline-none focus:border-white/25"
            />
          </TransportField>
          <TransportField label="Time">
            <select
              value={project?.timeSignature ?? '4/4'}
              disabled={!project}
              onChange={(e) => {
                const timeSignature = e.target.value;
                void updateProject((p) => ({ ...p, timeSignature }), {
                  historyLabel: `Time signature ${timeSignature}`,
                  statusLine: `Time signature: ${timeSignature}`
                });
              }}
              className="rounded border border-white/10 bg-black/30 px-1.5 py-0.5 font-mono text-[12px] text-white/90 outline-none focus:border-white/25"
            >
              {TIME_SIGNATURE_OPTIONS.map((sig) => (
                <option key={sig} value={sig}>
                  {sig}
                </option>
              ))}
            </select>
          </TransportField>
          <TransportField label="Key">
            <select
              value={project?.key ?? 'C Major'}
              disabled={!project}
              onChange={(e) => {
                const key = e.target.value;
                void updateProject((p) => ({ ...p, key }), {
                  historyLabel: `Key ${key}`,
                  statusLine: `Key: ${key}`
                });
              }}
              className="max-w-[88px] rounded border border-white/10 bg-black/30 px-1.5 py-0.5 text-[12px] text-white/90 outline-none focus:border-white/25"
              title={project?.key ?? 'C Major'}
            >
              {!KEY_OPTIONS.includes(project?.key ?? '') && project?.key ? (
                <option value={project.key}>{keyLabel}</option>
              ) : null}
              {KEY_OPTIONS.map((k) => (
                <option key={k} value={k}>
                  {k.replace(' Major', 'maj').replace(' Minor', 'min')}
                </option>
              ))}
            </select>
          </TransportField>
        </div>

        <div className="hidden items-center gap-1.5 lg:flex">
          <Button
            variant="secondary"
            size="sm"
            title="Link (coming soon)"
            className="h-7 rounded-md border-white/8 bg-black/20 px-2 text-[10px] uppercase tracking-[0.12em] text-foreground/70"
          >
            <Link2 className="mr-1 size-3" />
            Link
          </Button>
          <Button
            variant="secondary"
            size="sm"
            onClick={onToggleMetronome}
            title={isMetronomeOn ? 'Metronome On' : 'Metronome Off'}
            className={`h-7 rounded-md border-white/8 px-2 text-[10px] uppercase tracking-[0.12em] ${
              isMetronomeOn ? 'bg-white/[0.12] text-white' : 'bg-black/20 text-foreground/70'
            }`}
          >
            <Clock3 className="mr-1 size-3" />
            Tap
          </Button>
          <Button
            variant="secondary"
            size="sm"
            onClick={onToggleCountIn}
            title={isCountInOn ? 'Count-in On' : 'Count-in Off'}
            className={`h-7 rounded-md border-white/8 px-2 text-[10px] uppercase tracking-[0.12em] ${
              isCountInOn ? 'bg-white/[0.12] text-white' : 'bg-black/20 text-foreground/70'
            }`}
          >
            <Timer className="mr-1 size-3" />
            Count
          </Button>
          <GridSizeSelector />
        </div>
      </div>

      <div
        className="flex shrink-0 items-center gap-2"
        style={{ WebkitAppRegion: 'no-drag' } as React.CSSProperties}
      >
        <CompactMeter />
        <Button
          variant="secondary"
          size="sm"
          onClick={onExport}
          disabled={!project || isBusy}
          className="h-8 rounded-md border-white/8 bg-black/20 px-3 text-[11px] text-foreground/90"
        >
          <Download className="mr-1.5 size-3.5" />
          Export
        </Button>
        <Button
          variant="secondary"
          size="sm"
          onClick={onOpenSettings}
          title="Settings"
          aria-label="Settings"
          className="size-8 rounded-md border-white/8 bg-black/20 px-0"
        >
          <Settings className="size-3.5" />
        </Button>
      </div>
    </header>
  );
}
