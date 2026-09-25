"use client";

import { PIANO_MIDI_MAX, PIANO_MIDI_MIN, midiToY, pitchToNoteName } from "../../../../src/common/midiViewLayout";
import { KEYBOARD_WIDTH_PX, PIANO_ROW_HEIGHT } from "@/daw/math/timeline-math";
import { cn } from "@/lib/utils";

const BLACK_PCS = new Set([1, 3, 6, 8, 10]);

type PianoKeyboardProps = {
  height: number;
  onPreviewStart: (midi: number) => void;
  onPreviewEnd: () => void;
};

export function PianoKeyboard({ height, onPreviewStart, onPreviewEnd }: PianoKeyboardProps) {
  const rows: number[] = [];
  for (let midi = PIANO_MIDI_MAX; midi >= PIANO_MIDI_MIN; midi -= 1) {
    rows.push(midi);
  }

  return (
    <div
      className="sticky left-0 z-10 border-r border-[var(--panel-divider)] bg-[#1c1c20]"
      style={{ width: KEYBOARD_WIDTH_PX, height }}
    >
      {rows.map((midi) => {
        const pc = ((midi % 12) + 12) % 12;
        const black = BLACK_PCS.has(pc);
        const y = midiToY(midi, PIANO_ROW_HEIGHT, PIANO_MIDI_MAX);
        return (
          <button
            key={midi}
            type="button"
            aria-label={pitchToNoteName(midi)}
            onPointerDown={(event) => {
              event.preventDefault();
              event.currentTarget.setPointerCapture(event.pointerId);
              onPreviewStart(midi);
            }}
            onPointerUp={onPreviewEnd}
            onPointerCancel={onPreviewEnd}
            className={cn(
              "absolute flex items-center border-b pr-1.5 text-right font-mono text-[9px] leading-none",
              black
                ? "z-10 justify-start pl-1.5 text-white/45"
                : "z-0 justify-end text-[#2a2a2e]"
            )}
            style={{
              top: y,
              height: PIANO_ROW_HEIGHT,
              left: 0,
              width: black ? 34 : KEYBOARD_WIDTH_PX,
              background: black ? "#111113" : "#e6e6ea",
              borderBottomColor: black ? "rgba(255,255,255,0.04)" : "rgba(0,0,0,0.12)",
            }}
          >
            {pc === 0 ? pitchToNoteName(midi) : ""}
          </button>
        );
      })}
    </div>
  );
}
