"use client";

import { Pause, Play, Square } from "lucide-react";

import { formatClock } from "./model";

type TransportProps = {
  bpm: number;
  musicalKey: string;
  playing: boolean;
  loading?: boolean;
  positionSeconds: number;
  durationSeconds: number;
  playDisabled?: boolean;
  onPlay: () => void;
  onPause: () => void;
  onStop: () => void;
};

export function Transport({
  bpm,
  musicalKey,
  playing,
  loading,
  positionSeconds,
  durationSeconds,
  playDisabled,
  onPlay,
  onPause,
  onStop,
}: TransportProps) {
  return (
    <div className="flex h-10 items-center gap-2 border-b border-white/10 bg-[#10131a] px-2 text-xs text-white/70">
      <button
        type="button"
        className="flex size-7 items-center justify-center border border-white/15 bg-white/5 text-white hover:bg-white/10 disabled:opacity-40"
        onClick={() => (playing ? onPause() : onPlay())}
        disabled={playDisabled || loading}
        aria-label={playing ? "Pause" : "Play"}
      >
        {playing ? <Pause className="size-3.5 fill-current" /> : <Play className="size-3.5 fill-current" />}
      </button>
      <button
        type="button"
        className="flex size-7 items-center justify-center border border-white/15 bg-white/5 text-white hover:bg-white/10"
        onClick={onStop}
        aria-label="Stop"
      >
        <Square className="size-3 fill-current" />
      </button>
      <span className="ml-2 tabular-nums text-white">{bpm} BPM</span>
      <span className="text-white/30">·</span>
      <span>{musicalKey}</span>
      <span className="ml-auto tabular-nums text-white/80">
        {formatClock(positionSeconds)} / {formatClock(durationSeconds)}
      </span>
    </div>
  );
}
