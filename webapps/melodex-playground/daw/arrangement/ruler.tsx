"use client";

import { pixelsPerBar, RULER_HEIGHT_PX } from "@/daw/math/timeline-math";
import type { MusicProject } from "../../../../src/common/types";

type ArrangementRulerProps = {
  barCount: number;
  zoomLevel: number;
  beatsPerBar: number;
  width: number;
  project: MusicProject | null;
};

export function ArrangementRuler({ barCount, zoomLevel, beatsPerBar, width, project }: ArrangementRulerProps) {
  const barWidth = pixelsPerBar(zoomLevel, beatsPerBar);
  const sections = project?.arrangement ?? [];

  return (
    <div
      className="sticky top-0 z-10 border-b border-[var(--panel-divider)] bg-[#161618]"
      style={{ height: RULER_HEIGHT_PX, width }}
    >
      <div className="relative h-[18px] border-b border-white/[0.05]">
        {sections.map((section) => (
          <div
            key={section.id}
            className="absolute top-0 flex h-full items-center overflow-hidden px-1 text-[9px] uppercase tracking-[0.12em] text-white/45"
            style={{ left: (section.startBar - 1) * barWidth, width: section.length * barWidth }}
          >
            {section.type}
          </div>
        ))}
      </div>
      <div className="relative h-[38px]">
        {Array.from({ length: barCount }, (_, index) => {
          const bar = index + 1;
          return (
            <div
              key={bar}
              className="absolute top-0 flex h-full items-end border-l border-white/[0.08] pb-1 pl-1 font-mono text-[10px] text-white/50"
              style={{ left: index * barWidth, width: barWidth }}
            >
              {bar}
            </div>
          );
        })}
      </div>
    </div>
  );
}
