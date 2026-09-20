"use client";

import { useEffect, useRef } from "react";

import { playgroundPlayer } from "@/playback/player";
import { playheadBarsFromSeconds, playheadXPx, RULER_HEIGHT_PX } from "@/daw/math/timeline-math";

type ArrangementPlayheadProps = {
  bpm: number;
  beatsPerBar: number;
  zoomLevel: number;
  height: number;
};

export function ArrangementPlayhead({ bpm, beatsPerBar, zoomLevel, height }: ArrangementPlayheadProps) {
  const ref = useRef<HTMLDivElement>(null);

  useEffect(() => {
    let frame = 0;
    const tick = () => {
      const node = ref.current;
      if (node) {
        const bars = playheadBarsFromSeconds(playgroundPlayer.getArrangementPosition(), bpm, beatsPerBar);
        const x = playheadXPx(bars, zoomLevel, beatsPerBar);
        node.style.transform = `translateX(${x}px)`;
      }
      frame = window.requestAnimationFrame(tick);
    };
    frame = window.requestAnimationFrame(tick);
    return () => window.cancelAnimationFrame(frame);
  }, [bpm, beatsPerBar, zoomLevel]);

  return (
    <div
      ref={ref}
      className="pointer-events-none absolute top-0 z-30 will-change-transform"
      style={{
        left: 0,
        width: 1,
        height,
        backgroundColor: "rgba(255,255,255,0.92)",
        boxShadow: "0 0 8px rgba(255,255,255,0.35)",
      }}
    >
      <div
        className="absolute -left-[4px] top-0 h-0 w-0 border-x-[4px] border-t-[7px] border-x-transparent border-t-white"
        style={{ marginTop: 0 }}
      />
      <div className="absolute inset-x-0 top-0" style={{ height: RULER_HEIGHT_PX }} />
    </div>
  );
}
