"use client";

import { useMemo, useRef, useState, type UIEvent, type WheelEvent } from "react";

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
import { ArrangementEditContext, type ClipPreview } from "./edit-context";

export function ArrangementTimeline() {
  const project = useProjectStore((state) => state.project);
  const zoomLevel = useProjectStore((state) => state.zoomLevel);
  const setZoomLevel = useProjectStore((state) => state.setZoomLevel);
  const setTimelineScroll = useProjectStore((state) => state.setTimelineScroll);
  const clearClipSelection = useProjectStore((state) => state.clearClipSelection);
  const setEditorFocus = useProjectStore((state) => state.setEditorFocus);
  const scrollRef = useRef<HTMLDivElement>(null);
  const contentRef = useRef<HTMLDivElement>(null);
  const [preview, setPreview] = useState<ClipPreview | null>(null);
  const beatsPerBar = projectBeatsPerBar(project);
  const barCount = arrangementBarCount(project);
  const contentWidth = Math.max(barLengthToWidth(barCount, zoomLevel, beatsPerBar), 640);
  const tracks = project?.tracks ?? [];
  const contentHeight = Math.max(TRACK_ROW_HEIGHT_PX * Math.max(tracks.length, 4) + 56, 280);
  const editValue = useMemo(
    () => ({ preview, setPreview, contentRef }),
    [preview]
  );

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
    <ArrangementEditContext.Provider value={editValue}>
      <div className="relative flex min-h-0 min-w-0 flex-1 flex-col bg-[var(--timeline-arrangement-bg)]">
        <div
          ref={scrollRef}
          className="relative min-h-0 flex-1 overflow-auto"
          onScroll={handleScroll}
          onWheel={handleWheel}
          onPointerDownCapture={() => setEditorFocus("arrangement")}
          data-arrangement-scroll="true"
        >
          <div
            ref={contentRef}
            className="relative min-h-full"
            data-arrangement-content="true"
            style={{ width: contentWidth, minHeight: contentHeight }}
            onPointerDown={(event) => {
              if (event.target === event.currentTarget) {
                clearClipSelection();
              }
            }}
          >
            <ArrangementRuler
              barCount={barCount}
              zoomLevel={zoomLevel}
              beatsPerBar={beatsPerBar}
              width={contentWidth}
              project={project}
            />
            <div
              className="relative"
              style={{ width: contentWidth, minHeight: contentHeight - 56 }}
              onPointerDown={(event) => {
                if (event.target === event.currentTarget) {
                  clearClipSelection();
                }
              }}
            >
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
      </div>
    </ArrangementEditContext.Provider>
  );
}
