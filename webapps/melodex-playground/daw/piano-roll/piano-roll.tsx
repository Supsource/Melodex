"use client";

import {
  useCallback,
  useEffect,
  useMemo,
  useRef,
  useState,
  type PointerEvent as ReactPointerEvent,
  type UIEvent,
} from "react";

import { resolveEditableClipNotes } from "../../../../src/common/clipEditorNotes";
import { midiToY, PIANO_MIDI_MAX, PIANO_MIDI_MIN } from "../../../../src/common/midiViewLayout";
import { getClipLength, getClipStartBar } from "../../../../src/common/project";
import { getTrackClips } from "../../../../src/common/tracks";
import type { MidiNoteEvent } from "../../../../src/common/types";
import {
  KEYBOARD_WIDTH_PX,
  PIANO_ROW_HEIGHT,
  pixelsPerBar,
  playheadBarsFromSeconds,
  playheadXPx,
  projectBeatsPerBar,
  type GridSize,
} from "@/daw/math/timeline-math";
import { isDrumTrack } from "@/lib/track-roles";
import { cn } from "@/lib/utils";
import { playgroundPlayer } from "@/playback/player";
import { useProjectStore } from "@/store/project-store";

import { gridTicksFor, pointerDeltaToTicks, pointerToMidi, pointerToStartTick } from "./edit-math";
import {
  clipLengthTicks,
  createNoteInClip,
  deleteNotesInClip,
  firstEditableMidiClip,
  isEditableMidiClip,
  moveNotesInClip,
  pasteNotesToClip,
  previewMovedNotes,
  previewResizedNotes,
  resizeNoteInClip,
  sourceClipNotes,
} from "./edit-notes";
import { PianoKeyboard } from "./keyboard";
import { PianoNotes } from "./notes";

const EDIT_GRIDS: GridSize[] = ["1/4", "1/8", "1/16"];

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
      mode: "resize";
      originX: number;
      noteId: string;
      originDuration: number;
      source: MidiNoteEvent[];
    };

function isTypingTarget(target: EventTarget | null): boolean {
  if (!(target instanceof HTMLElement)) return false;
  const tag = target.tagName;
  return tag === "INPUT" || tag === "TEXTAREA" || tag === "SELECT" || target.isContentEditable;
}

export function PianoRoll() {
  const project = useProjectStore((state) => state.project);
  const selectedTrackId = useProjectStore((state) => state.selectedTrackId);
  const selectedClipId = useProjectStore((state) => state.selectedClipId);
  const selectedNoteIds = useProjectStore((state) => state.selectedNoteIds);
  const zoomLevel = useProjectStore((state) => state.zoomLevel);
  const gridSize = useProjectStore((state) => state.gridSize);
  const setGridSize = useProjectStore((state) => state.setGridSize);
  const setPianoRollScroll = useProjectStore((state) => state.setPianoRollScroll);
  const selectClip = useProjectStore((state) => state.selectClip);
  const setSelectedNoteIds = useProjectStore((state) => state.setSelectedNoteIds);
  const patchProject = useProjectStore((state) => state.patchProject);
  const playheadRef = useRef<HTMLDivElement>(null);
  const gridRef = useRef<HTMLDivElement>(null);
  const scrollRef = useRef<HTMLDivElement>(null);
  const dragRef = useRef<DragSession | null>(null);
  const [draftNotes, setDraftNotes] = useState<MidiNoteEvent[] | null>(null);
  const [hint, setHint] = useState<string | null>(null);
  const beatsPerBar = projectBeatsPerBar(project);
  const ppb = pixelsPerBar(zoomLevel, beatsPerBar);
  const track = project?.tracks.find((item) => item.id === selectedTrackId) ?? project?.tracks[0];
  const clips = track ? getTrackClips(track) : [];
  const clip = selectedClipId
    ? clips.find((item) => item.id === selectedClipId) ?? clips[0]
    : undefined;
  const editable = isEditableMidiClip(clip);
  const committedNotes = useMemo(
    () => (clip && project && editable ? resolveEditableClipNotes(clip, project, beatsPerBar) : []),
    [clip, project, beatsPerBar, editable]
  );
  const notes = draftNotes ?? committedNotes;
  const clipLength = clip ? getClipLength(clip) : 4;
  const lengthTicks = clip && editable ? clipLengthTicks(clip, beatsPerBar) : 1;
  const gridWidth = Math.max(ppb * clipLength, 480);
  const gridHeight = (PIANO_MIDI_MAX - PIANO_MIDI_MIN + 1) * PIANO_ROW_HEIGHT;
  const beatCount = Math.ceil(clipLength * beatsPerBar);
  const subdivision = gridSize === "1/16" ? 4 : gridSize === "1/8" ? 2 : 1;

  useEffect(() => {
    let frame = 0;
    const tick = () => {
      const node = playheadRef.current;
      if (node && project) {
        const bars = playheadBarsFromSeconds(playgroundPlayer.getPosition(), project.bpm, beatsPerBar);
        const local = clip ? bars - (getClipStartBar(clip) - 1) : bars;
        node.style.transform = `translateX(${playheadXPx(Math.max(0, local), zoomLevel, beatsPerBar)}px)`;
      }
      frame = window.requestAnimationFrame(tick);
    };
    frame = window.requestAnimationFrame(tick);
    return () => window.cancelAnimationFrame(frame);
  }, [project, beatsPerBar, zoomLevel, clip]);

  useEffect(() => {
    const node = scrollRef.current;
    if (!node) return;
    const pitches = committedNotes.map((note) => note.pitch);
    const hi = pitches.length ? Math.max(...pitches) : 72;
    const topY = midiToY(Math.min(PIANO_MIDI_MAX, hi + 8), PIANO_ROW_HEIGHT, PIANO_MIDI_MAX);
    node.scrollTop = Math.max(0, topY - 24);
    // Only re-frame when the active clip changes.
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [clip?.id]);

  const endDrag = useCallback(() => {
    dragRef.current = null;
    setDraftNotes(null);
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
      const deltaTicks = pointerDeltaToTicks(event.clientX - drag.originX, ppb, beatsPerBar);
      setDraftNotes(
        previewResizedNotes(drag.source, drag.noteId, drag.originDuration + deltaTicks, gridSize, beatsPerBar, lengthTicks)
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
        if (Math.abs(event.clientX - drag.originX) < 3 && pointerToMidi((event.clientY - (gridRef.current?.getBoundingClientRect().top ?? 0)), PIANO_ROW_HEIGHT) === drag.originMidi) {
          endDrag();
          return;
        }
        const top = gridRef.current?.getBoundingClientRect().top ?? 0;
        const deltaTicks = pointerDeltaToTicks(event.clientX - drag.originX, ppb, beatsPerBar);
        const deltaPitch = pointerToMidi(event.clientY - top, PIANO_ROW_HEIGHT) - drag.originMidi;
        patchProject(moveNotesInClip(current, trackId, clip.id, drag.noteIds, deltaTicks, deltaPitch, gridSize, beatsPerBar));
      } else {
        if (Math.abs(event.clientX - drag.originX) < 3) {
          endDrag();
          return;
        }
        const deltaTicks = pointerDeltaToTicks(event.clientX - drag.originX, ppb, beatsPerBar);
        patchProject(
          resizeNoteInClip(current, trackId, clip.id, drag.noteId, drag.originDuration + deltaTicks, gridSize, beatsPerBar)
        );
      }
      endDrag();
    }

    window.addEventListener("pointermove", onPointerMove);
    window.addEventListener("pointerup", onPointerUp);
    return () => {
      window.removeEventListener("pointermove", onPointerMove);
      window.removeEventListener("pointerup", onPointerUp);
    };
  }, [beatsPerBar, clip, endDrag, gridSize, lengthTicks, patchProject, ppb, track?.id]);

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
      }
    }

    function findActiveClip() {
      const current = useProjectStore.getState().project;
      const trackId = useProjectStore.getState().selectedTrackId;
      if (!current || !trackId) return undefined;
      const currentTrack = current.tracks.find((item) => item.id === trackId);
      if (!currentTrack) return undefined;
      const currentClips = getTrackClips(currentTrack);
      const clipId = useProjectStore.getState().selectedClipId;
      return currentClips.find((item) => item.id === clipId) ?? currentClips[0];
    }

    window.addEventListener("keydown", onKeyDown);
    return () => window.removeEventListener("keydown", onKeyDown);
  }, [beatsPerBar, patchProject, setSelectedNoteIds]);

  function ensureEditableClip(): { trackId: string; clipId: string } | null {
    if (!project || !track) {
      setHint("Generate a project, then select a MIDI clip to edit.");
      return null;
    }
    if (editable && clip) {
      setHint(null);
      return { trackId: track.id, clipId: clip.id };
    }
    const fallback = firstEditableMidiClip(project, track.id);
    if (fallback) {
      selectClip(fallback.id, track.id);
      setHint(null);
      return { trackId: track.id, clipId: fallback.id };
    }
    setHint("Select a MIDI clip to edit notes.");
    return null;
  }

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

  const onResizePointerDown = useCallback(
    (event: ReactPointerEvent<HTMLElement>, note: MidiNoteEvent) => {
      event.preventDefault();
      event.stopPropagation();
      if (!project || !clip) return;
      setSelectedNoteIds([note.id]);
      dragRef.current = {
        mode: "resize",
        originX: event.clientX,
        noteId: note.id,
        originDuration: note.durationTicks,
        source: sourceClipNotes(project, clip),
      };
    },
    [clip, project, setSelectedNoteIds]
  );

  function onGridPointerDown(event: ReactPointerEvent<HTMLDivElement>) {
    if (event.button !== 0) return;
    if ((event.target as HTMLElement).closest("[data-piano-note]")) return;
    const target = ensureEditableClip();
    if (!target || !gridRef.current) return;
    const rect = gridRef.current.getBoundingClientRect();
    const created = createNoteInClip(useProjectStore.getState().project!, target.trackId, target.clipId, {
      pitch: pointerToMidi(event.clientY - rect.top, PIANO_ROW_HEIGHT),
      startTick: pointerToStartTick(event.clientX - rect.left, ppb, beatsPerBar),
      gridSize,
      beatsPerBar,
      channel: track && isDrumTrack(track) ? 9 : 0,
    });
    if (!created.note) {
      setHint("Select a MIDI clip to edit notes.");
      return;
    }
    patchProject(created.project);
    setSelectedNoteIds([created.note.id]);
  }

  function handleScroll(event: UIEvent<HTMLDivElement>) {
    setPianoRollScroll({ x: event.currentTarget.scrollLeft, y: event.currentTarget.scrollTop });
  }

  return (
    <div className="flex min-h-0 flex-1 flex-col bg-[#0b0c0e]">
      <div className="flex h-[var(--studio-panel-header-h)] shrink-0 items-center gap-2 border-b border-[var(--panel-divider)] bg-[#161618] px-2 text-[10px] uppercase tracking-[0.14em] text-white/40">
        Editor
        <span className="ml-1 normal-case tracking-normal text-white/55">
          {track ? `${track.name}${clip ? ` · ${clip.name || clip.pattern || clip.id}` : ""}` : "Select a MIDI clip"}
        </span>
        <span className="ml-auto flex items-center gap-1 normal-case tracking-normal">
          {EDIT_GRIDS.map((size) => (
            <button
              key={size}
              type="button"
              onClick={() => setGridSize(size)}
              className={cn(
                "h-5 rounded-none border px-1.5 font-mono text-[10px]",
                gridSize === size
                  ? "border-[#4d9bff]/50 bg-[#4d9bff]/15 text-[#4d9bff]"
                  : "border-white/10 text-white/45 hover:bg-white/[0.06]"
              )}
            >
              {size}
            </button>
          ))}
        </span>
      </div>
      {hint ? (
        <p className="shrink-0 border-b border-[var(--panel-divider)] px-2 py-1 text-[11px] text-white/45">{hint}</p>
      ) : !track ? (
        <p className="shrink-0 border-b border-[var(--panel-divider)] px-2 py-1 text-[11px] text-white/35">Select a MIDI clip</p>
      ) : null}
      <div ref={scrollRef} className="relative min-h-0 flex-1 overflow-auto" onScroll={handleScroll}>
        <div className="relative select-none" style={{ width: KEYBOARD_WIDTH_PX + gridWidth, height: gridHeight }}>
          <PianoKeyboard height={gridHeight} />
          <div
            ref={gridRef}
            className="absolute top-0"
            style={{ left: KEYBOARD_WIDTH_PX, width: gridWidth, height: gridHeight }}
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
            {Array.from({ length: beatCount * subdivision + 1 }, (_, index) => {
              const beat = index / subdivision;
              const barLine = beat % beatsPerBar === 0;
              const beatLine = Number.isInteger(beat);
              return (
                <div
                  key={index}
                  className={
                    barLine
                      ? "absolute inset-y-0 w-px bg-white/[0.12]"
                      : beatLine
                        ? "absolute inset-y-0 w-px bg-white/[0.05]"
                        : "absolute inset-y-0 w-px bg-white/[0.03]"
                  }
                  style={{ left: (beat / beatsPerBar) * ppb }}
                />
              );
            })}
            <PianoNotes
              notes={notes}
              selectedNoteIds={selectedNoteIds}
              pixelsPerBar={ppb}
              beatsPerBar={beatsPerBar}
              color={track?.color || "#4a9eda"}
              onNotePointerDown={onNotePointerDown}
              onResizePointerDown={onResizePointerDown}
            />
            <div
              ref={playheadRef}
              className="pointer-events-none absolute top-0 z-20 w-px bg-white/90 will-change-transform"
              style={{ height: gridHeight, left: 0 }}
            />
          </div>
        </div>
      </div>
    </div>
  );
}
