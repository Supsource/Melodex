import { type ReactNode, useEffect, useState } from 'react';
import { Pause, Play, Square, SkipBack, Repeat, Mic, Sparkles } from 'lucide-react';

import type { MusicProject } from '@common/types';
import { useTimelineStore } from '@/hooks/useTimelineStore';
import { surface, accent, text, typography, elevation } from './timelineTheme';
import { BEATS_PER_BAR } from './timelineMath';

interface TimelineTransportProps {
  project: MusicProject | null;
  isPlaying: boolean;
  currentPlayhead: number;
  zoomLevel: number;
  onPlayPause: () => void;
  onSeek: (bar: number) => void;
  onBpmChange: (bpm: number) => void;
  onZoomIn: () => void;
  onZoomOut: () => void;
  /** Optional right-side slot — used today for the AI Copilot button. */
  headerAction?: ReactNode;
  /** Optional inline suggestions trigger. */
  suggestionsTrigger?: ReactNode;
}

function formatPosition(playheadBars: number): { bar: string; beat: string; tick: string } {
  const safe = Math.max(1, playheadBars);
  const barFloor = Math.floor(safe);
  const fractional = safe - barFloor;
  const beats = fractional * BEATS_PER_BAR;
  const beatFloor = Math.max(1, Math.min(BEATS_PER_BAR, Math.floor(beats) + 1));
  const tickFraction = beats - (beatFloor - 1);
  const tick = Math.max(0, Math.min(239, Math.floor(tickFraction * 240)));
  return {
    bar: String(barFloor).padStart(3, '0'),
    beat: String(beatFloor),
    tick: String(tick).padStart(3, '0')
  };
}

type TransportButtonProps = {
  active?: boolean;
  variant?: 'play' | 'record' | 'default';
  title: string;
  onClick?: (() => void) | undefined;
  disabled?: boolean;
  children: ReactNode;
};

function TransportButton({
  active,
  variant,
  title,
  onClick,
  disabled,
  children
}: TransportButtonProps) {
  const ringColor =
    variant === 'play' ? accent.blue : variant === 'record' ? accent.red : 'rgba(255,255,255,0.18)';
  const fill = active
    ? variant === 'play'
      ? `${accent.blue}26`
      : variant === 'record'
        ? `${accent.red}33`
        : 'rgba(255,255,255,0.10)'
    : 'rgba(255,255,255,0.04)';
  const fg = active
    ? variant === 'record'
      ? '#fecaca'
      : variant === 'play'
        ? '#dbeafe'
        : text.primary
    : text.secondary;
  return (
    <button
      type="button"
      title={title}
      onClick={onClick}
      disabled={disabled}
      className="grid h-8 w-8 place-items-center rounded-md border transition disabled:cursor-not-allowed disabled:opacity-40"
      style={{
        borderColor: active ? ringColor : surface.hairline,
        background: fill,
        color: fg,
        boxShadow: active ? '0 0 0 1px rgba(255,255,255,0.04) inset' : 'none'
      }}
    >
      {children}
    </button>
  );
}

function LcdField({
  label,
  value,
  mono = true,
  onClick,
  title
}: {
  label: string;
  value: ReactNode;
  mono?: boolean;
  onClick?: () => void;
  title?: string;
}) {
  return (
    <button
      type="button"
      onClick={onClick}
      title={title}
      disabled={!onClick}
      className="group flex min-w-[3.25rem] flex-col items-stretch rounded-md border px-2.5 py-1 text-left transition hover:border-white/15 disabled:cursor-default"
      style={{
        borderColor: surface.hairline,
        background: 'rgba(255,255,255,0.025)',
        boxShadow: elevation.innerHighlight
      }}
    >
      <span
        className="text-[8.5px] uppercase leading-none tracking-[0.18em]"
        style={{ color: text.muted }}
      >
        {label}
      </span>
      <span
        className="mt-0.5 text-[12px] font-medium leading-none"
        style={{
          color: text.primary,
          fontFamily: mono ? typography.mono : typography.sans,
          fontVariantNumeric: 'tabular-nums'
        }}
      >
        {value}
      </span>
    </button>
  );
}

interface BpmInlineProps {
  bpm: number;
  onChange: (bpm: number) => void;
}

function BpmInline({ bpm, onChange }: BpmInlineProps) {
  const [editing, setEditing] = useState(false);
  const [draft, setDraft] = useState(String(bpm));
  useEffect(() => {
    setDraft(String(bpm));
  }, [bpm]);

  const commit = () => {
    setEditing(false);
    const next = parseInt(draft, 10);
    if (Number.isFinite(next) && next >= 40 && next <= 240 && next !== bpm) {
      onChange(next);
    } else {
      setDraft(String(bpm));
    }
  };

  if (editing) {
    return (
      <div
        className="flex flex-col items-stretch rounded-md border px-2.5 py-1"
        style={{ borderColor: accent.blue, background: 'rgba(59,130,246,0.08)' }}
      >
        <span
          className="text-[8.5px] uppercase leading-none tracking-[0.18em]"
          style={{ color: text.muted }}
        >
          Tempo
        </span>
        <input
          autoFocus
          type="number"
          min={40}
          max={240}
          value={draft}
          onChange={(e) => setDraft(e.target.value)}
          onBlur={commit}
          onKeyDown={(e) => {
            if (e.key === 'Enter') commit();
            if (e.key === 'Escape') {
              setEditing(false);
              setDraft(String(bpm));
            }
          }}
          className="mt-0.5 w-12 bg-transparent text-[12px] font-medium leading-none outline-none"
          style={{
            color: text.primary,
            fontFamily: typography.mono,
            fontVariantNumeric: 'tabular-nums'
          }}
        />
      </div>
    );
  }

  return <LcdField label="Tempo" value={`${bpm.toFixed(1)}`} onClick={() => setEditing(true)} title="Click to edit BPM" />;
}

export function TimelineTransport({
  project,
  isPlaying,
  currentPlayhead,
  zoomLevel,
  onPlayPause,
  onSeek,
  onBpmChange,
  onZoomIn,
  onZoomOut,
  headerAction,
  suggestionsTrigger
}: TimelineTransportProps) {
  const playbackLoop = useTimelineStore((state) => state.playbackLoop);
  const setPlaybackLoop = useTimelineStore((state) => state.setPlaybackLoop);
  const lastAiEditAt = useTimelineStore((state) => state.lastAiEditAt);
  const aiHighlightCutoffIso = useTimelineStore((state) => state.aiHighlightCutoffIso);
  const [recordArmed, setRecordArmed] = useState(false);
  const [metronomeOn, setMetronomeOn] = useState(false);
  const position = formatPosition(currentPlayhead);

  const aiActive = (() => {
    if (typeof lastAiEditAt !== 'number') return false;
    if (aiHighlightCutoffIso) {
      const cutoff = Date.parse(aiHighlightCutoffIso);
      if (Number.isFinite(cutoff) && lastAiEditAt <= cutoff) return false;
    }
    return Date.now() - lastAiEditAt < 8000;
  })();

  return (
    <div
      className="relative flex h-14 w-full items-center justify-between gap-3 border-b px-4"
      style={{
        background: `linear-gradient(180deg, ${surface.s2}, ${surface.s0})`,
        borderColor: surface.hairline,
        boxShadow: elevation.innerHighlight
      }}
    >
      <div className="flex min-w-0 items-center gap-3">
        <div className="flex flex-col leading-tight">
          <span
            className="text-[8.5px] uppercase leading-none tracking-[0.28em]"
            style={{ color: text.muted }}
          >
            Project
          </span>
          <span
            className="mt-1 truncate text-[12.5px] font-medium leading-none"
            style={{ color: text.primary, fontFamily: typography.sans, maxWidth: '14rem' }}
          >
            {project?.name ?? 'Untitled Project'}
          </span>
        </div>
        <div className="h-7 w-px" style={{ background: surface.hairline }} />
        <LcdField
          label="Position"
          value={
            <span>
              <span>{position.bar}</span>
              <span style={{ color: text.muted }}>.</span>
              <span>{position.beat}</span>
              <span style={{ color: text.muted }}>.</span>
              <span style={{ color: text.muted }}>{position.tick}</span>
            </span>
          }
          onClick={() => onSeek(0)}
          title="Click to return to start"
        />
        <BpmInline bpm={project?.bpm ?? 120} onChange={onBpmChange} />
        <LcdField label="Key" value={project?.key ?? 'A Min'} mono={false} />
        <LcdField label="Sig" value={project?.timeSignature ?? '4/4'} />
      </div>

      <div
        className="absolute left-1/2 top-1/2 -translate-x-1/2 -translate-y-1/2"
        style={{ pointerEvents: 'auto' }}
      >
        <div
          className="flex items-center gap-1 rounded-lg border px-1.5 py-1"
          style={{
            borderColor: surface.hairline,
            background: surface.s1,
            boxShadow: elevation.innerHighlight
          }}
        >
          <TransportButton title="Return to start" onClick={() => onSeek(0)}>
            <SkipBack className="size-3.5" />
          </TransportButton>
          <TransportButton title="Stop" onClick={isPlaying ? onPlayPause : undefined} disabled={!isPlaying}>
            <Square className="size-3.5" />
          </TransportButton>
          <TransportButton
            title={isPlaying ? 'Pause' : 'Play'}
            variant="play"
            active={isPlaying}
            onClick={onPlayPause}
            disabled={!project}
          >
            {isPlaying ? <Pause className="size-3.5" /> : <Play className="size-3.5" />}
          </TransportButton>
          <TransportButton
            title={recordArmed ? 'Disarm record' : 'Arm record'}
            variant="record"
            active={recordArmed}
            onClick={() => setRecordArmed((value) => !value)}
          >
            <Mic className="size-3.5" />
          </TransportButton>
          <div className="mx-0.5 h-5 w-px" style={{ background: surface.hairline }} />
          <TransportButton
            title={playbackLoop ? 'Disable cycle' : 'Enable cycle on selection'}
            active={Boolean(playbackLoop)}
            onClick={() => setPlaybackLoop(playbackLoop ? null : { startBar: Math.floor(currentPlayhead), endBar: Math.floor(currentPlayhead) + 4 })}
          >
            <Repeat className="size-3.5" />
          </TransportButton>
          <TransportButton
            title={metronomeOn ? 'Disable metronome' : 'Enable metronome'}
            active={metronomeOn}
            onClick={() => setMetronomeOn((v) => !v)}
          >
            <span
              className="text-[10px] font-semibold leading-none"
              style={{ fontFamily: typography.mono, fontVariantNumeric: 'tabular-nums' }}
            >
              4/4
            </span>
          </TransportButton>
        </div>
      </div>

      <div className="flex items-center gap-2">
        <div
          className="flex items-center gap-1.5 rounded-md border px-2 py-1 text-[10px] uppercase tracking-[0.16em]"
          style={{
            borderColor: aiActive ? accent.ai : surface.hairline,
            color: aiActive ? '#a7f3d0' : text.muted,
            background: aiActive ? 'rgba(94,234,212,0.08)' : 'rgba(255,255,255,0.025)',
            transition: 'all 200ms ease'
          }}
          title={aiActive ? 'Copilot just updated this arrangement' : 'AI status'}
        >
          <Sparkles className="size-3" />
          <span>{aiActive ? 'AI · LIVE' : 'AI · IDLE'}</span>
        </div>
        {suggestionsTrigger}
        <div
          className="flex items-center gap-0.5 rounded-md border"
          style={{ borderColor: surface.hairline, background: 'rgba(255,255,255,0.03)' }}
        >
          <button
            type="button"
            onClick={onZoomOut}
            className="grid h-8 w-7 place-items-center text-sm leading-none transition hover:text-white"
            style={{ color: text.secondary }}
            title="Zoom out"
          >
            −
          </button>
          <div
            className="px-1 text-[10px] font-medium uppercase tracking-[0.12em]"
            style={{
              color: text.secondary,
              fontFamily: typography.mono,
              fontVariantNumeric: 'tabular-nums'
            }}
          >
            {zoomLevel.toFixed(2)}×
          </div>
          <button
            type="button"
            onClick={onZoomIn}
            className="grid h-8 w-7 place-items-center text-sm leading-none transition hover:text-white"
            style={{ color: text.secondary }}
            title="Zoom in"
          >
            +
          </button>
        </div>
        {headerAction}
      </div>
    </div>
  );
}
