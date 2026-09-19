"use client";

import { resolveEditableClipNotes } from "../../../../src/common/clipEditorNotes";
import { getClipLength, getClipStartBar } from "../../../../src/common/project";
import type { Clip, MusicProject } from "../../../../src/common/types";
import { barToX, clipWidthPx, TRACK_ROW_HEIGHT_PX } from "@/daw/math/timeline-math";
import { cn } from "@/lib/utils";
import { useProjectStore } from "@/store/project-store";

type ArrangementClipProps = {
  clip: Clip;
  trackId: string;
  trackColor: string;
  project: MusicProject;
  zoomLevel: number;
  beatsPerBar: number;
};

export function ArrangementClip({
  clip,
  trackId,
  trackColor,
  project,
  zoomLevel,
  beatsPerBar,
}: ArrangementClipProps) {
  const selectedClipId = useProjectStore((state) => state.selectedClipId);
  const selectClip = useProjectStore((state) => state.selectClip);
  const startBar = getClipStartBar(clip);
  const length = getClipLength(clip);
  const left = barToX(startBar, zoomLevel, beatsPerBar);
  const width = clipWidthPx(length, zoomLevel, beatsPerBar);
  const notes = resolveEditableClipNotes(clip, project, beatsPerBar);
  const selected = selectedClipId === clip.id;
  const pitches = notes.map((note) => note.pitch);
  const minPitch = pitches.length ? Math.min(...pitches) : 60;
  const maxPitch = pitches.length ? Math.max(...pitches) : 72;
  const span = Math.max(1, maxPitch - minPitch);
  const totalTicks = Math.max(1, length * beatsPerBar * 480);

  const name = clip.name || String(clip.pattern || clip.section || "");

  return (
    <button
      type="button"
      onClick={(event) => {
        event.stopPropagation();
        selectClip(clip.id, trackId);
      }}
      className={cn(
        "absolute top-1 overflow-hidden rounded-none border text-left",
        selected ? "border-white/55 bg-white/[0.04]" : "border-white/10"
      )}
      style={{
        left,
        width,
        height: TRACK_ROW_HEIGHT_PX - 8,
        background: `${trackColor}2e`,
      }}
      aria-label={name || clip.id}
    >
      {name ? (
        <span className="pointer-events-none absolute left-1 top-0 z-[1] truncate font-mono text-[9px] uppercase tracking-[0.08em] text-white/70">
          {name}
        </span>
      ) : null}
      <svg className="h-full w-full" viewBox="0 0 1000 100" preserveAspectRatio="none">
        {notes.map((note) => {
          const x = (note.startTick / totalTicks) * 1000;
          const w = Math.max(2, (note.durationTicks / totalTicks) * 1000);
          const y = ((maxPitch - note.pitch) / span) * 82 + 6;
          return (
            <rect
              key={note.id}
              x={x}
              y={y}
              width={w}
              height={10}
              fill={trackColor || "#4d9bff"}
              opacity={0.9}
            />
          );
        })}
      </svg>
    </button>
  );
}
