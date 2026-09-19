"use client";

import { useEffect, useMemo, useRef, useState, type UIEvent, type WheelEvent } from "react";

import { getClipLength, getClipStartBar } from "../../../../src/common/project";
import { getTrackClips } from "../../../../src/common/tracks";
import {
  arrangementBarCount,
  barLengthToWidth,
  clampZoom,
  projectBeatsPerBar,
  TRACK_ROW_HEIGHT_PX,
  type GridSize,
} from "@/daw/math/timeline-math";
import { cn } from "@/lib/utils";
import { useProjectStore } from "@/store/project-store";

import { ArrangementGrid } from "./grid";
import { ArrangementLane } from "./lane";
import { ArrangementPlayhead } from "./playhead";
import { ArrangementRuler } from "./ruler";
import {
  deleteSelectedClips,
  duplicateSelectedClips,
  findClipLocation,
  selectionAfterDelete,
} from "./edit-clips";
import { ArrangementEditContext, type ClipPreview } from "./edit-context";

const EDIT_GRIDS: GridSize[] = ["1/4", "1/8", "1/16"];

function isTypingTarget(target: EventTarget | null): boolean {
  if (!(target instanceof HTMLElement)) return false;
  const tag = target.tagName;
  return tag === "INPUT" || tag === "TEXTAREA" || tag === "SELECT" || target.isContentEditable;
}

export function ArrangementTimeline() {
  const project = useProjectStore((state) => state.project);
  const zoomLevel = useProjectStore((state) => state.zoomLevel);
  const gridSize = useProjectStore((state) => state.gridSize);
  const setZoomLevel = useProjectStore((state) => state.setZoomLevel);
  const setGridSize = useProjectStore((state) => state.setGridSize);
  const setTimelineScroll = useProjectStore((state) => state.setTimelineScroll);
  const clearClipSelection = useProjectStore((state) => state.clearClipSelection);
  const patchProject = useProjectStore((state) => state.patchProject);
  const selectClip = useProjectStore((state) => state.selectClip);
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

  useEffect(() => {
    function onKeyDown(event: KeyboardEvent) {
      if (isTypingTarget(event.target)) return;
      const store = useProjectStore.getState();
      const current = store.project;
      if (!current) return;
      const selected = store.selectedClipIds.length > 0 ? store.selectedClipIds : store.selectedClipId ? [store.selectedClipId] : [];
      if (selected.length === 0) return;

      if (event.key === "Delete" || event.key === "Backspace") {
        if (store.selectedNoteIds.length > 0) return;
        event.preventDefault();
        const deleted = new Set(selected);
        const next = deleteSelectedClips(current, selected);
        const follow = selectionAfterDelete(next, deleted, store.selectedTrackId);
        patchProject(next);
        if (follow.clipId) {
          selectClip(follow.clipId, follow.trackId ?? undefined);
        } else {
          selectClip(null, follow.trackId ?? undefined);
        }
        return;
      }

      if ((event.metaKey || event.ctrlKey) && event.key.toLowerCase() === "d") {
        event.preventDefault();
        const specs = selected
          .map((clipId) => findClipLocation(current, clipId))
          .filter((item): item is NonNullable<typeof item> => Boolean(item))
          .map((item) => ({ trackId: item.trackId, clipId: item.clip.id }));
        if (specs.length === 0) return;
        const before = new Set(current.tracks.flatMap((track) => getTrackClips(track).map((clip) => clip.id)));
        const next = duplicateSelectedClips(current, specs, store.gridSize);
        patchProject(next);
        const created = next.tracks
          .flatMap((track) => getTrackClips(track).map((clip) => ({ trackId: track.id, clip })))
          .filter((item) => !before.has(item.clip.id))
          .sort((left, right) => getClipStartBar(left.clip) - getClipStartBar(right.clip) || getClipLength(right.clip) - getClipLength(left.clip));
        if (created[0]) {
          selectClip(created[0].clip.id, created[0].trackId);
        }
      }
    }

    window.addEventListener("keydown", onKeyDown);
    return () => window.removeEventListener("keydown", onKeyDown);
  }, [patchProject, selectClip]);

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
        <div className="pointer-events-none absolute right-2 top-1 z-20 flex items-center gap-1">
          {EDIT_GRIDS.map((size) => (
            <button
              key={size}
              type="button"
              className={cn(
                "pointer-events-auto h-5 border px-1.5 font-mono text-[10px]",
                gridSize === size
                  ? "border-[#4d9bff]/50 bg-[#4d9bff]/15 text-[#4d9bff]"
                  : "border-white/10 bg-[#161618]/90 text-white/45 hover:bg-white/[0.06]"
              )}
              onClick={() => setGridSize(size)}
            >
              {size}
            </button>
          ))}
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
    </ArrangementEditContext.Provider>
  );
}
