"use client";

import { useRef, type UIEvent, type WheelEvent } from "react";

import {
  arrangementBarCount,
  barLengthToWidth,
  clampZoom,
  projectBeatsPerBar,
  TRACK_ROW_HEIGHT_PX,
} from "@/daw/math/timeline-math";
import { useProjectStore } from "@/store/project-store";

import { ArrangementGrid } from "./grid";
import { ArrangementLane } from "./lane";
import { ArrangementPlayhead } from "./playhead";
import { ArrangementRuler } from "./ruler";

export function ArrangementTimeline() {
  const project = useProjectStore((state) => state.project);
  const zoomLevel = useProjectStore((state) => state.zoomLevel);
  const setZoomLevel = useProjectStore((state) => state.setZoomLevel);
  const setTimelineScroll = useProjectStore((state) => state.setTimelineScroll);
  const scrollRef = useRef<HTMLDivElement>(null);
  const beatsPerBar = projectBeatsPerBar(project);
  const barCount = arrangementBarCount(project);
  const contentWidth = Math.max(barLengthToWidth(barCount, zoomLevel, beatsPerBar), 640);
  const tracks = project?.tracks ?? [];
  const contentHeight = Math.max(TRACK_ROW_HEIGHT_PX * Math.max(tracks.length, 4) + 56, 280);

  function handleScroll(event: UIEvent<HTMLDivElement>) {
    const target = event.currentTarget;
    setTimelineScroll({ x: target.scrollLeft, y: target.scrollTop });
    const trackList = target.closest("[data-daw-main]")?.querySelector<HTMLElement>("[data-track-list-scroll]");
    if (trackList && trackList.scrollTop !== target.scrollTop) {
      trackList.scrollTop = target.scrollTop;
    }
  }

  function handleWheel(event: WheelEvent<HTMLDivElement>) {
    if (!(event.metaKey || event.ctrlKey)) return;
    event.preventDefault();
    const next = clampZoom(zoomLevel * (event.deltaY > 0 ? 0.9 : 1.1));
    setZoomLevel(next);
  }

  return (
    <div className="relative flex min-h-0 min-w-0 flex-1 flex-col bg-[var(--timeline-arrangement-bg)]">
      <div
        ref={scrollRef}
        className="relative min-h-0 flex-1 overflow-auto"
        onScroll={handleScroll}
        onWheel={handleWheel}
        data-arrangement-scroll="true"
      >
        <div className="relative min-h-full" style={{ width: contentWidth, minHeight: contentHeight }}>
          <ArrangementRuler
            barCount={barCount}
            zoomLevel={zoomLevel}
            beatsPerBar={beatsPerBar}
            width={contentWidth}
            project={project}
          />
          <div className="relative" style={{ width: contentWidth, minHeight: contentHeight - 56 }}>
            <ArrangementGrid
              barCount={barCount}
              zoomLevel={zoomLevel}
              beatsPerBar={beatsPerBar}
              height={Math.max(contentHeight - 56, TRACK_ROW_HEIGHT_PX * 4)}
              project={project}
            />
            {project
              ? project.tracks.map((track) => (
                  <ArrangementLane
                    key={track.id}
                    track={track}
                    project={project}
                    width={contentWidth}
                    zoomLevel={zoomLevel}
                    beatsPerBar={beatsPerBar}
                  />
                ))
              : null}
            <ArrangementPlayhead
              bpm={project?.bpm ?? 120}
              beatsPerBar={beatsPerBar}
              zoomLevel={zoomLevel}
              height={Math.max(contentHeight - 56, TRACK_ROW_HEIGHT_PX * 4)}
            />
          </div>
        </div>
        {!project ? (
          <p className="pointer-events-none absolute inset-0 flex items-center justify-center text-[12px] text-white/30">
            Generate a project from Copilot
          </p>
        ) : null}
      </div>
      <div className="pointer-events-none absolute right-2 top-1 z-20 flex items-center gap-1">
        <button
          type="button"
          className="pointer-events-auto h-5 border border-white/10 bg-[#161618]/90 px-1.5 text-[10px] text-white/70 hover:bg-white/[0.06]"
          onClick={() => setZoomLevel(zoomLevel / 1.2)}
        >
          −
        </button>
        <span className="font-mono text-[10px] text-white/45">{Math.round(zoomLevel * 100)}%</span>
        <button
          type="button"
          className="pointer-events-auto h-5 border border-white/10 bg-[#161618]/90 px-1.5 text-[10px] text-white/70 hover:bg-white/[0.06]"
          onClick={() => setZoomLevel(zoomLevel * 1.2)}
        >
          +
        </button>
      </div>
    </div>
  );
}
