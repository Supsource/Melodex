"use client";

import { useEffect, useRef, type PointerEvent as ReactPointerEvent } from "react";

import { resolveEditableClipNotes } from "../../../../src/common/clipEditorNotes";
import { getClipLength, getClipStartBar } from "../../../../src/common/project";
import type { Clip, MusicProject } from "../../../../src/common/types";
import {
  barToX,
  clipWidthPx,
  contentXFromClient,
  deltaBarsFromPixels,
  snapClipLengthBars,
  snapClipStartBar,
  TRACK_ROW_HEIGHT_PX,
} from "@/daw/math/timeline-math";
import { isEditableMidiClip } from "@/daw/piano-roll/edit-notes";
import { cn } from "@/lib/utils";
import { useProjectStore } from "@/store/project-store";

import { findClipLocation, moveClipsOnTracks, resizeClipRight } from "./edit-clips";
import { useArrangementEdit } from "./edit-context";

const DRAG_THRESHOLD_PX = 3;
const RESIZE_HANDLE_PX = 8;

type ArrangementClipProps = {
  clip: Clip;
  trackId: string;
  trackColor: string;
  project: MusicProject;
  zoomLevel: number;
  beatsPerBar: number;
};

type DragSession = {
  kind: "move" | "resize";
  pointerId: number;
  originContentX: number;
  originClientX: number;
  originStart: number;
  originLength: number;
  clipId: string;
  trackId: string;
  additive: boolean;
  origins: Array<{ trackId: string; clipId: string; startBar: number }>;
  moved: boolean;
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
  const selectedClipIds = useProjectStore((state) => state.selectedClipIds);
  const selectClip = useProjectStore((state) => state.selectClip);
  const setPianoRollOpen = useProjectStore((state) => state.setPianoRollOpen);
  const { preview, setPreview, contentRef } = useArrangementEdit();
  const sessionRef = useRef<DragSession | null>(null);
  const beatsRef = useRef(beatsPerBar);
  const setPreviewRef = useRef(setPreview);
  const selectClipRef = useRef(selectClip);
  const contentNodeRef = useRef(contentRef);
  const attachListenersRef = useRef<() => void>(() => undefined);
  const detachListenersRef = useRef<() => void>(() => undefined);
  beatsRef.current = beatsPerBar;
  setPreviewRef.current = setPreview;
  selectClipRef.current = selectClip;
  contentNodeRef.current = contentRef;
  const startBar = preview?.starts[clip.id] ?? getClipStartBar(clip);
  const length = preview?.lengths[clip.id] ?? getClipLength(clip);
  const left = barToX(startBar, zoomLevel, beatsPerBar);
  const width = clipWidthPx(length, zoomLevel, beatsPerBar);
  const notes = resolveEditableClipNotes(clip, project, beatsPerBar);
  const selected = selectedClipIds.includes(clip.id) || selectedClipId === clip.id;
  const pitches = notes.map((note) => note.pitch);
  const minPitch = pitches.length ? Math.min(...pitches) : 60;
  const maxPitch = pitches.length ? Math.max(...pitches) : 72;
  const span = Math.max(1, maxPitch - minPitch);
  const totalTicks = Math.max(1, getClipLength(clip) * beatsPerBar * 480);
  const name = clip.name || String(clip.pattern || clip.section || "");

  useEffect(() => {
    function onPointerMove(event: PointerEvent) {
      const session = sessionRef.current;
      const content = contentNodeRef.current.current;
      if (!session || event.pointerId !== session.pointerId || !content) return;
      const store = useProjectStore.getState();
      const contentX = contentXFromClient(event.clientX, content.getBoundingClientRect().left);
      if (!session.moved && Math.abs(event.clientX - session.originClientX) < DRAG_THRESHOLD_PX) {
        return;
      }
      session.moved = true;
      const deltaBars = deltaBarsFromPixels(contentX - session.originContentX, store.zoomLevel, beatsRef.current);
      if (session.kind === "resize") {
        setPreviewRef.current({
          starts: { [session.clipId]: session.originStart },
          lengths: { [session.clipId]: snapClipLengthBars(session.originLength + deltaBars, store.gridSize) },
        });
        return;
      }
      const starts: Record<string, number> = {};
      const lengths: Record<string, number> = {};
      for (const origin of session.origins) {
        starts[origin.clipId] = snapClipStartBar(origin.startBar + deltaBars, store.gridSize);
        const located = store.project ? findClipLocation(store.project, origin.clipId) : null;
        lengths[origin.clipId] = located ? getClipLength(located.clip) : session.originLength;
      }
      setPreviewRef.current({ starts, lengths });
    }

    function onPointerUp(event: PointerEvent) {
      const session = sessionRef.current;
      if (!session || event.pointerId !== session.pointerId) return;
      sessionRef.current = null;
      detachListenersRef.current();
      const store = useProjectStore.getState();
      const current = store.project;
      if (!session.moved) {
        if (session.additive) {
          selectClipRef.current(session.clipId, session.trackId, { additive: true });
        } else {
          selectClipRef.current(session.clipId, session.trackId);
        }
        setPreviewRef.current(null);
        return;
      }
      if (!current) {
        setPreviewRef.current(null);
        return;
      }
      const content = contentNodeRef.current.current;
      const contentX = content
        ? contentXFromClient(event.clientX, content.getBoundingClientRect().left)
        : session.originContentX;
      const deltaBars = deltaBarsFromPixels(contentX - session.originContentX, store.zoomLevel, beatsRef.current);
      if (session.kind === "resize") {
        store.patchProject(
          resizeClipRight(current, session.trackId, session.clipId, session.originLength + deltaBars, store.gridSize)
        );
      } else {
        store.patchProject(
          moveClipsOnTracks(
            current,
            session.origins.map((origin) => ({
              trackId: origin.trackId,
              clipId: origin.clipId,
              nextStartBar: origin.startBar + deltaBars,
            })),
            store.gridSize
          )
        );
      }
      setPreviewRef.current(null);
    }

    function detach() {
      window.removeEventListener("pointermove", onPointerMove);
      window.removeEventListener("pointerup", onPointerUp);
      window.removeEventListener("pointercancel", onPointerUp);
    }

    function attach() {
      detach();
      window.addEventListener("pointermove", onPointerMove);
      window.addEventListener("pointerup", onPointerUp);
      window.addEventListener("pointercancel", onPointerUp);
    }

    attachListenersRef.current = attach;
    detachListenersRef.current = detach;
    return detach;
  }, []);

  function beginDrag(event: ReactPointerEvent<HTMLDivElement>, kind: "move" | "resize") {
    event.preventDefault();
    event.stopPropagation();
    const content = contentRef.current;
    const store = useProjectStore.getState();
    if (!content || !store.project) return;
    try {
      event.currentTarget.setPointerCapture(event.pointerId);
    } catch {
      // pointer capture is best-effort
    }
    const additive = event.shiftKey;
    const alreadySelected = store.selectedClipIds.includes(clip.id);
    if (!additive && !alreadySelected) {
      selectClip(clip.id, trackId);
    }
    const movingIds =
      kind === "move" && !additive && alreadySelected && store.selectedClipIds.length > 1
        ? store.selectedClipIds
        : [clip.id];
    const origins: DragSession["origins"] = [];
    for (const id of movingIds) {
      const located = findClipLocation(store.project, id);
      if (!located) continue;
      origins.push({ trackId: located.trackId, clipId: id, startBar: getClipStartBar(located.clip) });
    }
    if (origins.length === 0) {
      origins.push({ trackId, clipId: clip.id, startBar: getClipStartBar(clip) });
    }
    sessionRef.current = {
      kind,
      pointerId: event.pointerId,
      originContentX: contentXFromClient(event.clientX, content.getBoundingClientRect().left),
      originClientX: event.clientX,
      originStart: getClipStartBar(clip),
      originLength: getClipLength(clip),
      clipId: clip.id,
      trackId,
      additive,
      origins,
      moved: false,
    };
    attachListenersRef.current();
  }

  return (
    <div
      role="button"
      tabIndex={0}
      data-arrangement-clip={clip.id}
      onPointerDown={(event) => {
        if ((event.target as HTMLElement).closest("[data-clip-resize]")) return;
        if (event.detail > 1) {
          event.preventDefault();
          event.stopPropagation();
          return;
        }
        beginDrag(event, "move");
      }}
      onClick={(event) => event.stopPropagation()}
      onDoubleClick={(event) => {
        event.preventDefault();
        event.stopPropagation();
        if (!isEditableMidiClip(clip)) return;
        selectClip(clip.id, trackId);
        setPianoRollOpen(true);
      }}
      onKeyDown={(event) => {
        if (event.key === "Enter" || event.key === " ") {
          event.preventDefault();
          selectClip(clip.id, trackId, event.shiftKey ? { additive: true } : undefined);
        }
      }}
      className={cn(
        "absolute top-1 overflow-hidden rounded-none border text-left",
        selected ? "z-[2] border-[#4d9bff] bg-white/[0.04]" : "z-[1] border-white/10"
      )}
      style={{
        left,
        width,
        height: TRACK_ROW_HEIGHT_PX - 8,
        background: `${trackColor}2e`,
        cursor: "grab",
      }}
      aria-label={name || clip.id}
      aria-pressed={selected}
    >
      {name ? (
        <span className="pointer-events-none absolute left-1 top-0 z-[1] truncate font-mono text-[9px] uppercase tracking-[0.08em] text-white/70">
          {name}
        </span>
      ) : null}
      <svg className="pointer-events-none h-full w-full" viewBox="0 0 1000 100" preserveAspectRatio="none">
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
      <div
        role="separator"
        aria-label="Resize clip"
        data-clip-resize="true"
        onPointerDown={(event) => beginDrag(event, "resize")}
        className="absolute inset-y-0 right-0 z-[3] cursor-e-resize bg-white/0 hover:bg-[#4d9bff]/35"
        style={{ width: RESIZE_HANDLE_PX }}
      />
    </div>
  );
}
