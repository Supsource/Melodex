"use client";

import { memo, type PointerEvent as ReactPointerEvent } from "react";

import { midiToY, PIANO_MIDI_MAX, pitchToNoteName, tickToX } from "../../../../src/common/midiViewLayout";
import type { MidiNoteEvent } from "../../../../src/common/types";
import { PIANO_ROW_HEIGHT } from "@/daw/math/timeline-math";
import { cn } from "@/lib/utils";

import { RESIZE_HANDLE_PX } from "./edit-math";

type PianoNotesProps = {
  notes: MidiNoteEvent[];
  selectedNoteIds: string[];
  pixelsPerBar: number;
  beatsPerBar: number;
  color: string;
  onNotePointerDown: (event: ReactPointerEvent<HTMLElement>, note: MidiNoteEvent) => void;
  onResizeLeftPointerDown: (event: ReactPointerEvent<HTMLElement>, note: MidiNoteEvent) => void;
  onResizeRightPointerDown: (event: ReactPointerEvent<HTMLElement>, note: MidiNoteEvent) => void;
};

export const PianoNotes = memo(function PianoNotes({
  notes,
  selectedNoteIds,
  pixelsPerBar,
  beatsPerBar,
  color,
  onNotePointerDown,
  onResizeLeftPointerDown,
  onResizeRightPointerDown,
}: PianoNotesProps) {
  const selected = new Set(selectedNoteIds);
  return (
    <>
      {notes.map((note) => {
        const isSelected = selected.has(note.id);
        const left = tickToX(note.startTick, pixelsPerBar, beatsPerBar);
        const width = Math.max(4, tickToX(note.durationTicks, pixelsPerBar, beatsPerBar));
        const top = midiToY(note.pitch, PIANO_ROW_HEIGHT, PIANO_MIDI_MAX);
        return (
          <div
            key={note.id}
            data-piano-note="true"
            className="absolute"
            style={{
              left,
              top,
              width,
              height: PIANO_ROW_HEIGHT - 1,
              zIndex: isSelected ? 4 : 2,
            }}
          >
            <div
              className={cn(
                "absolute inset-0 cursor-grab overflow-hidden active:cursor-grabbing",
                isSelected ? "ring-1 ring-white" : ""
              )}
              style={{
                background: isSelected ? "#ffffff" : color || "#4a9eda",
                boxShadow: isSelected ? "inset 2px 0 0 #63b3ed" : "inset 2px 0 0 rgba(255,255,255,0.28)",
              }}
              onPointerDown={(event) => onNotePointerDown(event, note)}
            >
              {width > 28 ? (
                <span
                  className="pointer-events-none pl-1.5 font-mono text-[9px]"
                  style={{ color: isSelected ? "rgba(0,0,0,0.85)" : "rgba(255,255,255,0.95)" }}
                >
                  {pitchToNoteName(note.pitch)}
                </span>
              ) : null}
            </div>
            <button
              type="button"
              aria-label="Resize note start"
              className="absolute inset-y-0 left-0 z-[3] cursor-ew-resize bg-transparent"
              style={{ width: Math.min(RESIZE_HANDLE_PX, Math.max(4, width / 3)) }}
              onPointerDown={(event) => onResizeLeftPointerDown(event, note)}
            />
            <button
              type="button"
              aria-label="Resize note end"
              className="absolute inset-y-0 right-0 z-[3] cursor-ew-resize bg-transparent"
              style={{ width: Math.min(RESIZE_HANDLE_PX, Math.max(4, width / 3)) }}
              onPointerDown={(event) => onResizeRightPointerDown(event, note)}
            />
          </div>
        );
      })}
    </>
  );
});
