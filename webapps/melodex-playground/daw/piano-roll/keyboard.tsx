"use client";

import { PIANO_MIDI_MAX, PIANO_MIDI_MIN, midiToY, pitchToNoteName } from "../../../../src/common/midiViewLayout";
import { KEYBOARD_WIDTH_PX, PIANO_ROW_HEIGHT } from "@/daw/math/timeline-math";
import { cn } from "@/lib/utils";

const BLACK_PCS = new Set([1, 3, 6, 8, 10]);

type PianoKeyboardProps = {
  height: number;
};

export function PianoKeyboard({ height }: PianoKeyboardProps) {
  const rows: number[] = [];
  for (let midi = PIANO_MIDI_MAX; midi >= PIANO_MIDI_MIN; midi -= 1) {
    rows.push(midi);
  }

  return (
    <div
      className="sticky left-0 z-10 border-r border-[var(--panel-divider)] bg-[#161618]"
      style={{ width: KEYBOARD_WIDTH_PX, height }}
    >
      {rows.map((midi) => {
        const pc = ((midi % 12) + 12) % 12;
        const black = BLACK_PCS.has(pc);
        const y = midiToY(midi, PIANO_ROW_HEIGHT, PIANO_MIDI_MAX);
        return (
          <div
            key={midi}
            className={cn(
              "absolute right-0 flex items-center justify-end border-b border-white/[0.04] pr-1 font-mono text-[9px]",
              black ? "bg-[#0f0f12] text-white/35" : "bg-[#d9d9de] text-[#222]"
            )}
            style={{ top: y, height: PIANO_ROW_HEIGHT, width: black ? 36 : KEYBOARD_WIDTH_PX }}
          >
            {pc === 0 ? pitchToNoteName(midi) : ""}
          </div>
        );
      })}
    </div>
  );
}
