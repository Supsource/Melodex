"use client";

import {
  useCallback,
  useEffect,
  useLayoutEffect,
  useMemo,
  useRef,
  useState,
  type PointerEvent as ReactPointerEvent,
  type UIEvent,
} from "react";
import { Loader2, Pause, Play, X } from "lucide-react";

import { resolveEditableClipNotes } from "../../../../src/common/clipEditorNotes";
import { midiToY, PIANO_MIDI_MAX, PIANO_MIDI_MIN } from "../../../../src/common/midiViewLayout";
import { getClipLength, getClipStartBar } from "../../../../src/common/project";
import type { MidiNoteEvent } from "../../../../src/common/types";
import {
  KEYBOARD_WIDTH_PX,
  PIANO_ROW_HEIGHT,
  pixelsPerBar,
  playheadBarsFromSeconds,
  playheadXPx,
  projectBeatsPerBar,
} from "@/daw/math/timeline-math";
import { isDrumTrack } from "@/lib/track-roles";
import { controlChipClass, EDIT_GRIDS } from "@/daw/control-chips";
import { playgroundPlayer, type PlaygroundPlayerStatus } from "@/playback/player";
import { useProjectStore } from "@/store/project-store";

import { gridTicksFor, pointerDeltaToTicks, pointerToMidi, pointerToStartTick } from "./edit-math";
import {
  clipLengthTicks,
  createNoteInClip,
  deleteNotesInClip,
  firstEditableMidiClip,
  isEditableMidiClip,
  locateClip,
  moveNotesInClip,
  nudgeNotesInClip,
  pasteNotesToClip,
  previewMovedNotes,
  previewResizedLeftNotes,
  previewResizedNotes,
  previewVelocityNotes,
  resizeNoteInClip,
  resizeNoteLeftInClip,
  setNotesVelocityInClip,
  sourceClipNotes,
} from "./edit-notes";
import { PianoKeyboard } from "./keyboard";
import { PianoNotes } from "./notes";
import { frameNotesScrollTop, pianoRollGridWidth } from "./frame";
import { emptyGridSelectReleaseAction, normalizeMarquee, noteIdsInMarquee, type MarqueeRect } from "./selection";
import { VELOCITY_LANE_HEIGHT, VelocityLane } from "./velocity-lane";

let pianoRollClipboard: MidiNoteEvent[] = [];

type DragSession =
  | {
      mode: "move";
      originX: number;
      originMidi: number;
      noteIds: string[];
      source: MidiNoteEvent[];
    }
  | {
      mode: "resize-right";
      originX: number;
      noteId: string;
      originDuration: number;
      source: MidiNoteEvent[];
    }
  | {
      mode: "resize-left";
      originX: number;
      noteId: string;
      originStart: number;
      source: MidiNoteEvent[];
    }
  | {
      mode: "marquee";
      originX: number;
      originY: number;
      additive: boolean;
    }
  | {
      mode: "velocity";
      originY: number;
      noteIds: string[];
      originVelocity: number;
      source: MidiNoteEvent[];
    };

function isTypingTarget(target: EventTarget | null): boolean {
  if (!(target instanceof HTMLElement)) return false;
  const tag = target.tagName;
  return tag === "INPUT" || tag === "TEXTAREA" || tag === "SELECT" || target.isContentEditable;
}

export function PianoRoll({ playerStatus }: { playerStatus: PlaygroundPlayerStatus }) {
  const project = useProjectStore((state) => state.project);
  const selectedTrackId = useProjectStore((state) => state.selectedTrackId);
  const selectedClipId = useProjectStore((state) => state.selectedClipId);
  const selectedNoteIds = useProjectStore((state) => state.selectedNoteIds);
  const zoomLevel = useProjectStore((state) => state.zoomLevel);
  const gridSize = useProjectStore((state) => state.gridSize);
  const setGridSize = useProjectStore((state) => state.setGridSize);
  const setPianoRollOpen = useProjectStore((state) => state.setPianoRollOpen);
  const setPianoRollScroll = useProjectStore((state) => state.setPianoRollScroll);
  const selectClip = useProjectStore((state) => state.selectClip);
  const setSelectedNoteIds = useProjectStore((state) => state.setSelectedNoteIds);
  const patchProject = useProjectStore((state) => state.patchProject);
  const playheadRef = useRef<HTMLDivElement>(null);
  const gridRef = useRef<HTMLDivElement>(null);
  const scrollRef = useRef<HTMLDivElement>(null);
  const velocityScrollRef = useRef<HTMLDivElement>(null);
  const dragRef = useRef<DragSession | null>(null);
  const [draftNotes, setDraftNotes] = useState<MidiNoteEvent[] | null>(null);
  const [marquee, setMarquee] = useState<MarqueeRect | null>(null);
  const [viewportWidth, setViewportWidth] = useState(0);
  const beatsPerBar = projectBeatsPerBar(project);
  const ppb = pixelsPerBar(zoomLevel, beatsPerBar);
  const located = project ? locateClip(project, selectedClipId, selectedTrackId) : undefined;
  const track = located?.track ?? project?.tracks.find((item) => item.id === selectedTrackId) ?? project?.tracks[0];
  const clip = located?.clip;
  const editable = isEditableMidiClip(clip);
  const committedNotes = useMemo(
    () => (clip && project && editable ? resolveEditableClipNotes(clip, project, beatsPerBar) : []),
    [clip, project, beatsPerBar, editable]
  );
  const notes = draftNotes ?? committedNotes;
  const clipLength = clip ? getClipLength(clip) : 4;
  const lengthTicks = clip && editable ? clipLengthTicks(clip, beatsPerBar) : 1;
  const clipWidth = ppb * clipLength;
  const gridWidth = pianoRollGridWidth(clipWidth, viewportWidth, KEYBOARD_WIDTH_PX);
  const gridHeight = (PIANO_MIDI_MAX - PIANO_MIDI_MIN + 1) * PIANO_ROW_HEIGHT;
  const beatPx = ppb / Math.max(1, beatsPerBar);
  const subdivision = gridSize === "1/16" ? 4 : gridSize === "1/8" ? 2 : 1;
  const subPx = beatPx / subdivision;
  const clipId = clip?.id ?? "";

  useEffect(() => {
    if (!project || !track) return;
    if (editable && clip) return;
    const fallback = firstEditableMidiClip(project, track.id);
    if (fallback && fallback.id !== selectedClipId) {
      selectClip(fallback.id, track.id);
    }
  }, [clip, editable, project, selectClip, selectedClipId, track]);

  useEffect(() => {
    let frame = 0;
    const tick = () => {
      const node = playheadRef.current;
      if (node && project) {
        const snapshot = playgroundPlayer.getSnapshot();
        const bars = playheadBarsFromSeconds(playgroundPlayer.getPosition(), project.bpm, beatsPerBar);
        const local =
          clip && snapshot.scope === "clip" && snapshot.clipId === clip.id
            ? bars
            : clip
              ? bars - (getClipStartBar(clip) - 1)
              : bars;
        node.style.transform = `translateX(${playheadXPx(Math.max(0, local), zoomLevel, beatsPerBar)}px)`;
      }
      frame = window.requestAnimationFrame(tick);
    };
    frame = window.requestAnimationFrame(tick);
    return () => window.cancelAnimationFrame(frame);
  }, [project, beatsPerBar, zoomLevel, clip]);

  const committedNotesRef = useRef(committedNotes);
  committedNotesRef.current = committedNotes;

  useLayoutEffect(() => {
    const node = scrollRef.current;
    if (!node || !editable) return;
    const updateSize = () => {
      setViewportWidth(node.clientWidth);
    };
    updateSize();
    const observer = new ResizeObserver(updateSize);
    observer.observe(node);
    return () => observer.disconnect();
  }, [editable]);

  useLayoutEffect(() => {
    const node = scrollRef.current;
    if (!node || !editable) return;
    let framed = false;
    const apply = () => {
      if (framed || node.clientHeight < 32) return;
      node.scrollTop = frameNotesScrollTop({
        pitches: committedNotesRef.current.map((note) => note.pitch),
        rowHeight: PIANO_ROW_HEIGHT,
        viewportHeight: node.clientHeight,
      });
      framed = true;
    };
    apply();
    const timeout = window.setTimeout(apply, 50);
    return () => window.clearTimeout(timeout);
  }, [clipId, editable]);

  const endDrag = useCallback(() => {
    dragRef.current = null;
    setDraftNotes(null);
    setMarquee(null);
  }, []);

  useEffect(() => {
    function onPointerMove(event: PointerEvent) {
      const drag = dragRef.current;
      if (!drag) return;
      if (drag.mode === "move") {
        const top = gridRef.current?.getBoundingClientRect().top ?? 0;
        const deltaTicks = pointerDeltaToTicks(event.clientX - drag.originX, ppb, beatsPerBar);
        const deltaPitch = pointerToMidi(event.clientY - top, PIANO_ROW_HEIGHT) - drag.originMidi;
        setDraftNotes(
          previewMovedNotes(drag.source, drag.noteIds, deltaTicks, deltaPitch, gridSize, beatsPerBar, lengthTicks)
        );
        return;
      }
      if (drag.mode === "resize-right") {
        const deltaTicks = pointerDeltaToTicks(event.clientX - drag.originX, ppb, beatsPerBar);
        setDraftNotes(
          previewResizedNotes(drag.source, drag.noteId, drag.originDuration + deltaTicks, gridSize, beatsPerBar, lengthTicks)
        );
        return;
      }
      if (drag.mode === "resize-left") {
        const deltaTicks = pointerDeltaToTicks(event.clientX - drag.originX, ppb, beatsPerBar);
        setDraftNotes(
          previewResizedLeftNotes(
            drag.source,
            drag.noteId,
            drag.originStart + deltaTicks,
            gridSize,
            beatsPerBar,
            lengthTicks
          )
        );
        return;
      }
      if (drag.mode === "velocity") {
        const nextVelocity = drag.originVelocity - (event.clientY - drag.originY);
        setDraftNotes(previewVelocityNotes(drag.source, drag.noteIds, nextVelocity));
        return;
      }
      const rect = gridRef.current?.getBoundingClientRect();
      if (!rect) return;
      setMarquee(
        normalizeMarquee(
          { x: drag.originX, y: drag.originY },
          { x: event.clientX - rect.left, y: event.clientY - rect.top }
        )
      );
    }

    function onPointerUp(event: PointerEvent) {
      const drag = dragRef.current;
      const current = useProjectStore.getState().project;
      const trackId = track?.id;
      if (!drag || !current || !trackId || !clip) {
        endDrag();
        return;
      }
      if (drag.mode === "move") {
        const top = gridRef.current?.getBoundingClientRect().top ?? 0;
        if (
          Math.abs(event.clientX - drag.originX) < 3 &&
          pointerToMidi(event.clientY - top, PIANO_ROW_HEIGHT) === drag.originMidi
        ) {
          endDrag();
          return;
        }
        const deltaTicks = pointerDeltaToTicks(event.clientX - drag.originX, ppb, beatsPerBar);
        const deltaPitch = pointerToMidi(event.clientY - top, PIANO_ROW_HEIGHT) - drag.originMidi;
        patchProject(moveNotesInClip(current, trackId, clip.id, drag.noteIds, deltaTicks, deltaPitch, gridSize, beatsPerBar));
      } else if (drag.mode === "resize-right") {
        if (Math.abs(event.clientX - drag.originX) < 3) {
          endDrag();
          return;
        }
        const deltaTicks = pointerDeltaToTicks(event.clientX - drag.originX, ppb, beatsPerBar);
        patchProject(
          resizeNoteInClip(current, trackId, clip.id, drag.noteId, drag.originDuration + deltaTicks, gridSize, beatsPerBar)
        );
      } else if (drag.mode === "resize-left") {
        if (Math.abs(event.clientX - drag.originX) < 3) {
          endDrag();
          return;
        }
        const deltaTicks = pointerDeltaToTicks(event.clientX - drag.originX, ppb, beatsPerBar);
        patchProject(
          resizeNoteLeftInClip(current, trackId, clip.id, drag.noteId, drag.originStart + deltaTicks, gridSize, beatsPerBar)
        );
      } else if (drag.mode === "velocity") {
        const nextVelocity = drag.originVelocity - (event.clientY - drag.originY);
        patchProject(setNotesVelocityInClip(current, trackId, clip.id, drag.noteIds, nextVelocity));
      } else {
        const rect = gridRef.current?.getBoundingClientRect();
        const box = normalizeMarquee(
          { x: drag.originX, y: drag.originY },
          { x: event.clientX - (rect?.left ?? 0), y: event.clientY - (rect?.top ?? 0) }
        );
        const action = emptyGridSelectReleaseAction(box, drag.additive);
        if (action === "marquee") {
          const ids = noteIdsInMarquee(sourceClipNotes(current, clip), box, ppb, beatsPerBar, PIANO_ROW_HEIGHT);
          setSelectedNoteIds(drag.additive ? Array.from(new Set([...useProjectStore.getState().selectedNoteIds, ...ids])) : ids);
        } else if (action === "create") {
          const created = createNoteInClip(current, trackId, clip.id, {
            pitch: pointerToMidi(drag.originY, PIANO_ROW_HEIGHT),
            startTick: pointerToStartTick(drag.originX, ppb, beatsPerBar),
            gridSize,
            beatsPerBar,
            channel: track && isDrumTrack(track) ? 9 : 0,
          });
          if (created.note) {
            patchProject(created.project);
            setSelectedNoteIds([created.note.id]);
          }
        }
      }
      endDrag();
    }

    window.addEventListener("pointermove", onPointerMove);
    window.addEventListener("pointerup", onPointerUp);
    return () => {
      window.removeEventListener("pointermove", onPointerMove);
      window.removeEventListener("pointerup", onPointerUp);
    };
  }, [beatsPerBar, clip, endDrag, gridSize, lengthTicks, patchProject, ppb, setSelectedNoteIds, track]);

  useEffect(() => {
    function onKeyDown(event: KeyboardEvent) {
      if (isTypingTarget(event.target)) return;
      const store = useProjectStore.getState();
      const current = store.project;
      const trackId = store.selectedTrackId;
      const clipId = store.selectedClipId;
      if (!current || !trackId || !clipId) return;
      const activeClip = findActiveClip();
      if (!activeClip) return;

      if ((event.metaKey || event.ctrlKey) && event.key.toLowerCase() === "a") {
        event.preventDefault();
        setSelectedNoteIds(sourceClipNotes(current, activeClip).map((note) => note.id));
        return;
      }

      if (event.key === "Delete" || event.key === "Backspace") {
        if (store.selectedNoteIds.length === 0) return;
        event.preventDefault();
        patchProject(deleteNotesInClip(current, trackId, clipId, store.selectedNoteIds));
        setSelectedNoteIds([]);
        return;
      }

      if ((event.metaKey || event.ctrlKey) && event.key.toLowerCase() === "c") {
        const selected = sourceClipNotes(current, activeClip).filter((note) => store.selectedNoteIds.includes(note.id));
        pianoRollClipboard = selected.map((note) => ({ ...note }));
        return;
      }

      if ((event.metaKey || event.ctrlKey) && event.key.toLowerCase() === "v" && pianoRollClipboard.length > 0) {
        event.preventDefault();
        const pasted = pasteNotesToClip(
          current,
          trackId,
          clipId,
          pianoRollClipboard,
          gridTicksFor(store.gridSize, beatsPerBar),
          beatsPerBar
        );
        patchProject(pasted.project);
        setSelectedNoteIds(pasted.noteIds);
        return;
      }

      if (store.selectedNoteIds.length === 0) return;
      if (event.key === "ArrowLeft" || event.key === "ArrowRight") {
        event.preventDefault();
        const step = event.shiftKey ? 1 : gridTicksFor(store.gridSize, beatsPerBar);
        const delta = event.key === "ArrowLeft" ? -step : step;
        if (event.shiftKey) {
          patchProject(nudgeNotesInClip(current, trackId, clipId, store.selectedNoteIds, delta, 0, beatsPerBar));
        } else {
          patchProject(
            moveNotesInClip(current, trackId, clipId, store.selectedNoteIds, delta, 0, store.gridSize, beatsPerBar)
          );
        }
        return;
      }
      if (event.key === "ArrowUp" || event.key === "ArrowDown") {
        event.preventDefault();
        const delta = event.key === "ArrowUp" ? 1 : -1;
        patchProject(nudgeNotesInClip(current, trackId, clipId, store.selectedNoteIds, 0, delta, beatsPerBar));
      }
    }

    function findActiveClip() {
      const store = useProjectStore.getState();
      if (!store.project) return undefined;
      return locateClip(store.project, store.selectedClipId, store.selectedTrackId)?.clip;
    }

    window.addEventListener("keydown", onKeyDown);
    return () => window.removeEventListener("keydown", onKeyDown);
  }, [beatsPerBar, patchProject, setSelectedNoteIds]);

  const onNotePointerDown = useCallback(
    (event: ReactPointerEvent<HTMLElement>, note: MidiNoteEvent) => {
      event.preventDefault();
      event.stopPropagation();
      if (!project || !track || !clip) return;
      const source = sourceClipNotes(project, clip);
      let ids = selectedNoteIds;
      if (event.shiftKey) {
        ids = selectedNoteIds.includes(note.id)
          ? selectedNoteIds.filter((id) => id !== note.id)
          : [...selectedNoteIds, note.id];
        setSelectedNoteIds(ids);
      } else if (!selectedNoteIds.includes(note.id)) {
        ids = [note.id];
        setSelectedNoteIds(ids);
      }
      dragRef.current = {
        mode: "move",
        originX: event.clientX,
        originMidi: pointerToMidi(event.clientY - (gridRef.current?.getBoundingClientRect().top ?? 0), PIANO_ROW_HEIGHT),
        noteIds: ids.length ? ids : [note.id],
        source,
      };
    },
    [clip, project, selectedNoteIds, setSelectedNoteIds, track]
  );

  const onResizeRightPointerDown = useCallback(
    (event: ReactPointerEvent<HTMLElement>, note: MidiNoteEvent) => {
      event.preventDefault();
      event.stopPropagation();
      if (!project || !clip) return;
      setSelectedNoteIds([note.id]);
      dragRef.current = {
        mode: "resize-right",
        originX: event.clientX,
        noteId: note.id,
        originDuration: note.durationTicks,
        source: sourceClipNotes(project, clip),
      };
    },
    [clip, project, setSelectedNoteIds]
  );

  const onResizeLeftPointerDown = useCallback(
    (event: ReactPointerEvent<HTMLElement>, note: MidiNoteEvent) => {
      event.preventDefault();
      event.stopPropagation();
      if (!project || !clip) return;
      setSelectedNoteIds([note.id]);
      dragRef.current = {
        mode: "resize-left",
        originX: event.clientX,
        noteId: note.id,
        originStart: note.startTick,
        source: sourceClipNotes(project, clip),
      };
    },
    [clip, project, setSelectedNoteIds]
  );

  function onGridPointerDown(event: ReactPointerEvent<HTMLDivElement>) {
    if (event.button !== 0) return;
    if ((event.target as HTMLElement).closest("[data-piano-note]")) return;
    if (!project || !track || !clip || !editable || !gridRef.current) return;
    const rect = gridRef.current.getBoundingClientRect();
    dragRef.current = {
      mode: "marquee",
      originX: event.clientX - rect.left,
      originY: event.clientY - rect.top,
      additive: event.shiftKey,
    };
    setMarquee({ x: event.clientX - rect.left, y: event.clientY - rect.top, w: 0, h: 0 });
  }

  function onVelocityPointerDown(event: ReactPointerEvent<HTMLButtonElement>, note: MidiNoteEvent) {
    event.preventDefault();
    event.stopPropagation();
    if (!project || !clip) return;
    const ids = selectedNoteIds.includes(note.id) ? selectedNoteIds : [note.id];
    setSelectedNoteIds(ids);
    dragRef.current = {
      mode: "velocity",
      originY: event.clientY,
      noteIds: ids,
      originVelocity: note.velocity ?? 92,
      source: sourceClipNotes(project, clip),
    };
  }

  function handleScroll(event: UIEvent<HTMLDivElement>) {
    setPianoRollScroll({ x: event.currentTarget.scrollLeft, y: event.currentTarget.scrollTop });
    if (velocityScrollRef.current && velocityScrollRef.current.scrollLeft !== event.currentTarget.scrollLeft) {
      velocityScrollRef.current.scrollLeft = event.currentTarget.scrollLeft;
    }
  }

  function handleVelocityScroll(event: UIEvent<HTMLDivElement>) {
    if (scrollRef.current && scrollRef.current.scrollLeft !== event.currentTarget.scrollLeft) {
      scrollRef.current.scrollLeft = event.currentTarget.scrollLeft;
    }
  }

  const emptyMessage = !project
    ? "Generate a project from Copilot to edit MIDI."
    : "Select a MIDI clip on the timeline.";
  const clipPreviewing = Boolean(
    clip && playerStatus.scope === "clip" && playerStatus.clipId === clip.id
  );
  const clipPlaying = clipPreviewing && playerStatus.state === "playing";
  const clipLoading = clipPreviewing && playerStatus.state === "loading";

  function toggleClipPlayback() {
    if (!project || !track || !clip || !editable) return;
    if (clipPlaying) {
      playgroundPlayer.pause();
      return;
    }
    void playgroundPlayer.playClip(project, track.id, clip.id);
  }

  return (
    <div className="flex h-full min-h-0 min-w-0 w-full flex-1 flex-col overflow-hidden bg-[#0b0c0e]">
      <div className="flex h-[var(--studio-panel-header-h)] shrink-0 items-center gap-2 border-b border-[var(--panel-divider)] bg-[#161618] px-2 text-[11px] text-white/45">
        <button
          type="button"
          aria-label={clipPlaying ? "Pause clip" : "Play clip"}
          title={clipPlaying ? "Pause this clip" : "Play this clip"}
          disabled={!editable}
          onClick={toggleClipPlayback}
          className="inline-flex size-7 items-center justify-center border border-white/[0.08] bg-white/[0.06] text-white hover:bg-white/[0.1] disabled:opacity-40"
        >
          {clipLoading ? (
            <Loader2 className="size-3.5 animate-spin" />
          ) : clipPlaying ? (
            <Pause className="size-3.5 fill-current" />
          ) : (
            <Play className="size-3.5 fill-current" />
          )}
        </button>
        <span className="text-white/80">Editor</span>
        <span className="truncate text-white/60">
          {editable && track && clip ? `${track.name} · ${clip.name || clip.pattern || "clip"}` : "MIDI"}
        </span>
        <span className="ml-auto flex items-center gap-1">
          <div className="flex h-7 items-center border border-white/[0.07] bg-black/20">
            {EDIT_GRIDS.map((size) => (
              <button
                key={size}
                type="button"
                onClick={() => setGridSize(size)}
                className={controlChipClass(gridSize === size)}
              >
                {size}
              </button>
            ))}
          </div>
          <button
            type="button"
            aria-label="Hide piano roll"
            title="Hide piano roll"
            onClick={() => setPianoRollOpen(false)}
            className="ml-1 inline-flex size-6 items-center justify-center rounded-sm border border-white/30 bg-[#2c2c32] text-white hover:border-white/50 hover:bg-[#3d3d46]"
          >
            <X className="size-3.5" strokeWidth={2.5} />
          </button>
        </span>
      </div>
      {!editable ? (
        <p className="flex min-h-0 flex-1 items-center justify-center px-4 text-[12px] text-white/35">{emptyMessage}</p>
      ) : (
        <>
          <div ref={scrollRef} className="relative min-h-0 min-w-0 flex-1 overflow-auto" onScroll={handleScroll}>
            <div
              className="relative min-w-full select-none"
              style={{ width: KEYBOARD_WIDTH_PX + gridWidth, height: gridHeight }}
            >
              <PianoKeyboard
                height={gridHeight}
                onPreviewStart={(midi) => playgroundPlayer.previewPitch(midi, track && isDrumTrack(track) ? 9 : 0)}
                onPreviewEnd={() => playgroundPlayer.stopPreview()}
              />
              <div
                ref={gridRef}
                className="absolute top-0"
                style={{
                  left: KEYBOARD_WIDTH_PX,
                  width: gridWidth,
                  height: gridHeight,
                  backgroundImage: `
                    repeating-linear-gradient(to right, rgba(255,255,255,0.12) 0, rgba(255,255,255,0.12) 1px, transparent 1px, transparent ${ppb}px),
                    repeating-linear-gradient(to right, rgba(255,255,255,0.05) 0, rgba(255,255,255,0.05) 1px, transparent 1px, transparent ${beatPx}px),
                    repeating-linear-gradient(to right, rgba(255,255,255,0.03) 0, rgba(255,255,255,0.03) 1px, transparent 1px, transparent ${subPx}px)
                  `,
                }}
                onPointerDown={onGridPointerDown}
              >
                {Array.from({ length: PIANO_MIDI_MAX - PIANO_MIDI_MIN + 1 }, (_, index) => {
                  const midi = PIANO_MIDI_MAX - index;
                  const black = [1, 3, 6, 8, 10].includes(((midi % 12) + 12) % 12);
                  return (
                    <div
                      key={midi}
                      className={black ? "absolute inset-x-0 bg-white/[0.02]" : "absolute inset-x-0 border-b border-white/[0.035]"}
                      style={{ top: midiToY(midi, PIANO_ROW_HEIGHT, PIANO_MIDI_MAX), height: PIANO_ROW_HEIGHT }}
                    />
                  );
                })}
                {gridWidth > clipWidth + 1 ? (
                  <div className="pointer-events-none absolute inset-y-0 w-px bg-white/20" style={{ left: clipWidth }} />
                ) : null}
                <PianoNotes
                  notes={notes}
                  selectedNoteIds={selectedNoteIds}
                  pixelsPerBar={ppb}
                  beatsPerBar={beatsPerBar}
                  color={track?.color || "#4a9eda"}
                  onNotePointerDown={onNotePointerDown}
                  onResizeLeftPointerDown={onResizeLeftPointerDown}
                  onResizeRightPointerDown={onResizeRightPointerDown}
                />
                {marquee ? (
                  <div
                    className="pointer-events-none absolute border border-[#4d9bff]/80 bg-[#4d9bff]/15"
                    style={{ left: marquee.x, top: marquee.y, width: marquee.w, height: marquee.h }}
                  />
                ) : null}
                <div
                  ref={playheadRef}
                  className="pointer-events-none absolute top-0 z-20 w-px bg-white/90 will-change-transform"
                  style={{ height: gridHeight, left: 0 }}
                />
              </div>
            </div>
          </div>
          <div
            ref={velocityScrollRef}
            className="min-w-0 shrink-0 overflow-x-auto overflow-y-hidden"
            style={{ height: VELOCITY_LANE_HEIGHT }}
            onScroll={handleVelocityScroll}
          >
            <div className="min-w-full" style={{ width: KEYBOARD_WIDTH_PX + gridWidth }}>
              <VelocityLane
                notes={notes}
                selectedNoteIds={selectedNoteIds}
                pixelsPerBar={ppb}
                beatsPerBar={beatsPerBar}
                gridWidth={gridWidth}
                color={track?.color || "#4a9eda"}
                onBarPointerDown={onVelocityPointerDown}
              />
            </div>
          </div>
        </>
      )}
    </div>
  );
}
