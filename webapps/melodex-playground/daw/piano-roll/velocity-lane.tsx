"use client";

import type { PointerEvent as ReactPointerEvent } from "react";

import { tickToX } from "../../../../src/common/midiViewLayout";
import type { MidiNoteEvent } from "../../../../src/common/types";
import { KEYBOARD_WIDTH_PX } from "@/daw/math/timeline-math";

export const VELOCITY_LANE_HEIGHT = 56;

type VelocityLaneProps = {
  notes: MidiNoteEvent[];
  selectedNoteIds: string[];
  pixelsPerBar: number;
  beatsPerBar: number;
  gridWidth: number;
  color: string;
  onBarPointerDown: (event: ReactPointerEvent<HTMLButtonElement>, note: MidiNoteEvent) => void;
};

export function VelocityLane({
  notes,
  selectedNoteIds,
  pixelsPerBar,
  beatsPerBar,
  gridWidth,
  color,
  onBarPointerDown,
}: VelocityLaneProps) {
  const selected = new Set(selectedNoteIds);
  return (
    <div className="relative h-[56px] min-w-full bg-[#101114]" style={{ width: KEYBOARD_WIDTH_PX + gridWidth }}>
      <div className="sticky left-0 z-10 flex h-full w-[56px] items-end justify-end border-r border-[var(--panel-divider)] bg-[#101114] px-1 pb-1 text-[9px] uppercase tracking-[0.12em] text-white/30">
        Vel
      </div>
      <div className="absolute inset-y-0" style={{ left: KEYBOARD_WIDTH_PX, width: gridWidth }}>
        {notes.map((note) => {
          const left = tickToX(note.startTick, pixelsPerBar, beatsPerBar);
          const width = Math.max(4, tickToX(note.durationTicks, pixelsPerBar, beatsPerBar));
          const height = Math.max(3, Math.round(((note.velocity ?? 92) / 127) * 40));
          const active = selected.has(note.id);
          return (
            <button
              key={note.id}
              type="button"
              aria-label={`Velocity ${note.velocity ?? 92}`}
              className="absolute bottom-1.5 cursor-ns-resize rounded-[1px]"
              style={{
                left,
                width: Math.max(4, width - 1),
                height,
                background: active ? "#ffffff" : color || "#4a9eda",
                opacity: active ? 1 : 0.75,
              }}
              onPointerDown={(event) => onBarPointerDown(event, note)}
            />
          );
        })}
      </div>
    </div>
  );
}
