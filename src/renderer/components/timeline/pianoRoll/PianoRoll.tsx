import {
  memo,
  useCallback,
  useEffect,
  useLayoutEffect,
  useMemo,
  useRef,
  useState,
  type PointerEvent as ReactPointerEvent
} from 'react';
import type { MidiClip, MidiNoteEvent } from '@common/types';
import { resolveEditableClipNotes } from '@common/clipEditorNotes';
import { quantizeMidiNotesWithStrength } from '@common/midiQuantize';
import {
  barsToTick,
  clipStart0,
  displayMidiVelocity,
  durationToWidth,
  midiToY,
  pitchToNoteName,
  quantizeDurationTicksToGrid,
  quantizeStartTickToGrid,
  tickToBars,
  tickToX
} from '@common/midiViewLayout';
import { getClipLength, getClipStartBar } from '@common/project';
import { clipLocalPlayheadBar } from '@common/midiSchedule';
import { splitMidiNoteAtTick, attachNoteBarTimesFromTicks } from '@common/clips';
import { formatBbt } from '@common/timeCoordinates';
import {
  fitPitchToScale,
  getActiveChordAtTime,
  getChordTones,
  getScalePitchClasses,
  parseProjectKey,
  type ScaleType
} from '../../../../music/harmonicContext';
import { useAppStore } from '@/hooks/useAppStore';
import { useTimelineStore } from '@/hooks/useTimelineStore';
import { isInsideEditorDock } from '@/lib/arrangementShortcuts';

import { clampMidi, midiRowTop, pointerDeltaToTicks, pointerToMidi, pointerToStartTick } from './pianoRollCoords';
import {
  DEFAULT_VERTICAL_ZOOM_PCT,
  PIANO_RULER_HEIGHT_PX,
  adaptivePlacementSnapBars,
  duplicateNoteStartTick,
  frameNotesScrollTop,
  noteHitGeometry,
  pianoRollRulerMarks,
  pianoRollTimeGridCss,
  pitchesFromNotes,
  resizeNoteLeft,
  resizeNoteRight,
  rowHeightForZoomPct,
  scrollLeftAfterZoom,
  scrollTopPreservingMidiCenter,
  snapMoveStartTick,
  type VerticalZoomPct
} from './pianoRollLayout';
import {
  emptyGridSelectReleaseAction,
  noteIdsInMarquee,
  normalizeMarquee,
  type MarqueeRect
} from './pianoRollSelection';
import { previewTrackPitch } from './pianoRollPreview';
import { ClipLocalPlayhead } from '@/components/timeline/TimelinePlayhead';
import { audioEngine } from '@/services/audioEngine';

const PIANO_KEY_WIDTH = 56;
const VELOCITY_LANE_HEIGHT = 72;
const VELOCITY_BAR_MAX_H = 64;
const DEFAULT_VELOCITY = 92;
const MELODIC_NOTE_NAMES = ['C', 'C#', 'D', 'D#', 'E', 'F', 'F#', 'G', 'G#', 'A', 'A#', 'B'] as const;
const PIANO_KEY_ROWS = Array.from({ length: 128 }, (_, pitch) => {
  const pc = ((pitch % 12) + 12) % 12;
  const octave = Math.floor(pitch / 12) - 1;
  const isBlack = [1, 3, 6, 8, 10].includes(pc);
  const name = MELODIC_NOTE_NAMES[pc] ?? 'C';
  return { pitch, name: `${name}${octave}`, isBlack, isC: pc === 0 };
}).reverse();

let pianoRollClipboard: MidiNoteEvent[] = [];

function isNaturalWhiteKeyPitch(pitch: number): boolean {
  return [0, 2, 4, 5, 7, 9, 11].includes(((pitch % 12) + 12) % 12);
}

function notesFingerprint(notes: MidiNoteEvent[]): string {
  return notes
    .map((n) => `${n.id}:${n.pitch}:${n.startTick}:${n.durationTicks}:${n.velocity}`)
    .join('|');
}

function clipWorkingNotes(
  clip: MidiClip,
  project: ReturnType<typeof useAppStore.getState>['currentProject'],
  beatsPerBar = 4
): MidiNoteEvent[] {
  return resolveEditableClipNotes(clip, project, beatsPerBar);
}

export interface PianoRollProps {
  clip: MidiClip;
  trackId: string;
  onUpdateNotes: (notes: MidiNoteEvent[], options?: { historyLabel?: string }) => Promise<void>;
  pixelsPerBar: number;
  beatsPerBar: number;
  snapBars: number;
  placeSnapBars: number;
  quantizeStrength: number;
  /** Editing-context key label (does not write project.key). */
  currentKey?: string | undefined;
  currentScale?: ScaleType | undefined;
  midiChannel: number;
  ghostNotes: MidiNoteEvent[];
  proposalNotes?: MidiNoteEvent[];
  clearGhostNotes: () => void;
  copilotEnabled: boolean;
  chordProgression?: string[] | undefined;
  verticalZoomPct: VerticalZoomPct;
  frameToken: number;
  onHorizontalZoom?: (direction: 1 | -1) => void;
}

export const PianoRoll = memo(function PianoRoll({
  clip,
  trackId,
  onUpdateNotes,
  pixelsPerBar,
  beatsPerBar,
  snapBars,
  placeSnapBars: placeSnapBarsProp,
  quantizeStrength,
  currentKey,
  currentScale,
  midiChannel,
  ghostNotes,
  proposalNotes = [],
  clearGhostNotes,
  copilotEnabled,
  chordProgression,
  verticalZoomPct = DEFAULT_VERTICAL_ZOOM_PCT,
  frameToken = 0,
  onHorizontalZoom
}: PianoRollProps) {
  const [selectedNoteIds, setSelectedNoteIds] = useState<string[]>([]);
  const [hoveredNoteId, setHoveredNoteId] = useState<string | null>(null);
  const [draftNotes, setDraftNotes] = useState<MidiNoteEvent[] | null>(null);
  const draftNotesRef = useRef<MidiNoteEvent[] | null>(null);
  draftNotesRef.current = draftNotes;
  const [marquee, setMarquee] = useState<MarqueeRect | null>(null);
  const [velocityLive, setVelocityLive] = useState<{ id: string; v: number; x: number; y: number } | null>(null);
  const editorTool = useTimelineStore((s) => s.editorTool);
  const project = useAppStore((s) => s.currentProject);
  const rowHeight = rowHeightForZoomPct(verticalZoomPct);

  const clipLen = getClipLength(clip);
  const widthPx = useMemo(() => clipLen * pixelsPerBar, [clipLen, pixelsPerBar]);
  const heightPx = PIANO_KEY_ROWS.length * rowHeight;
  const committedNotes = useMemo(
    () => clipWorkingNotes(clip, project, beatsPerBar),
    [beatsPerBar, clip, project]
  );

  useEffect(() => {
    if (!draftNotes) {
      return;
    }
    if (notesFingerprint(committedNotes) === notesFingerprint(draftNotes)) {
      setDraftNotes(null);
    }
  }, [committedNotes, draftNotes]);
  const workingNotes = draftNotes ?? committedNotes;
  const visibleNotes = useMemo(
    () => [...workingNotes].sort((a, b) => a.startTick - b.startTick || a.pitch - b.pitch),
    [workingNotes]
  );
  const maxStartTick = Math.max(0, barsToTick(clipLen, beatsPerBar) - 1);
  const clipLengthTicks = Math.max(1, barsToTick(clipLen, beatsPerBar));
  const placeSnapBars = adaptivePlacementSnapBars(
    placeSnapBarsProp > 0 ? placeSnapBarsProp : snapBars,
    pixelsPerBar
  );
  const placeGridTicks = placeSnapBars > 0 ? Math.max(1, barsToTick(placeSnapBars, beatsPerBar)) : 1;
  const scrollRef = useRef<HTMLDivElement | null>(null);
  const gridRef = useRef<HTMLDivElement | null>(null);
  const zoomAnchorRef = useRef<{ contentX: number; viewportOffsetX: number } | null>(null);
  const prevPixelsPerBarRef = useRef(pixelsPerBar);
  const prevRowHeightRef = useRef(rowHeight);
  const rowHeightRef = useRef(rowHeight);
  rowHeightRef.current = rowHeight;

  const scalePitchClasses = useMemo(() => {
    const key = currentKey?.trim();
    if (!key) {
      return null;
    }
    try {
      const { tonic } = parseProjectKey(key);
      const scale = currentScale ?? (parseProjectKey(key).isMinor ? 'minor' : 'major');
      return { tonic, scale, pcs: new Set(getScalePitchClasses(tonic, scale)) };
    } catch {
      return null;
    }
  }, [currentKey, currentScale]);

  const chordPitchClasses = useMemo(() => {
    if (!chordProgression?.length || !scalePitchClasses) {
      return null;
    }
    try {
      const chord = getActiveChordAtTime(chordProgression, clipStart0(clip), 1);
      return new Set(getChordTones(chord, scalePitchClasses.tonic, scalePitchClasses.scale === 'minor'));
    } catch {
      return null;
    }
  }, [chordProgression, clip, scalePitchClasses]);

  const committedNotesRef = useRef(committedNotes);
  committedNotesRef.current = committedNotes;

  useLayoutEffect(() => {
    const el = scrollRef.current;
    if (!el) {
      return;
    }
    const apply = () => {
      if (!el || el.clientHeight < 32) {
        return;
      }
      el.scrollLeft = 0;
      el.scrollTop = frameNotesScrollTop({
        pitches: pitchesFromNotes(committedNotesRef.current),
        rowHeight: rowHeightRef.current,
        viewportHeight: el.clientHeight
      });
    };
    apply();
    const t = window.setTimeout(apply, 50);
    return () => window.clearTimeout(t);
  }, [clip.id, frameToken]);

  useLayoutEffect(() => {
    const el = scrollRef.current;
    const old = prevPixelsPerBarRef.current;
    prevPixelsPerBarRef.current = pixelsPerBar;
    if (!el || !(old > 0) || old === pixelsPerBar) {
      return;
    }
    const anchor = zoomAnchorRef.current;
    zoomAnchorRef.current = null;
    const gridViewport = Math.max(0, el.clientWidth - PIANO_KEY_WIDTH);
    const viewportOffsetX = anchor?.viewportOffsetX ?? gridViewport / 2;
    const contentX = anchor?.contentX ?? el.scrollLeft + viewportOffsetX;
    el.scrollLeft = Math.max(
      0,
      scrollLeftAfterZoom({
        contentX,
        viewportOffsetX,
        oldPixelsPerBar: old,
        newPixelsPerBar: pixelsPerBar
      })
    );
  }, [pixelsPerBar]);

  useLayoutEffect(() => {
    const el = scrollRef.current;
    const old = prevRowHeightRef.current;
    prevRowHeightRef.current = rowHeight;
    if (!el || old === rowHeight) {
      return;
    }
    el.scrollTop = scrollTopPreservingMidiCenter({
      scrollTop: el.scrollTop,
      viewportHeight: el.clientHeight,
      oldRowHeight: old,
      newRowHeight: rowHeight
    });
  }, [rowHeight]);

  useEffect(() => {
    const el = scrollRef.current;
    if (!el || !onHorizontalZoom) {
      return;
    }
    const onWheel = (event: WheelEvent) => {
      if (!(event.ctrlKey || event.metaKey)) {
        return;
      }
      event.preventDefault();
      const rect = el.getBoundingClientRect();
      const xInViewport = event.clientX - rect.left;
      const gridOffset = Math.max(0, xInViewport - PIANO_KEY_WIDTH);
      zoomAnchorRef.current = {
        contentX: el.scrollLeft + gridOffset,
        viewportOffsetX: gridOffset
      };
      onHorizontalZoom(event.deltaY < 0 ? 1 : -1);
    };
    el.addEventListener('wheel', onWheel, { passive: false });
    return () => el.removeEventListener('wheel', onWheel);
  }, [onHorizontalZoom]);

  const commitNotes = useCallback(
    (notes: MidiNoteEvent[], historyLabel: string) => {
      clearGhostNotes();
      const next = notes.filter((n) => n.id !== '_draw');
      setDraftNotes(next);
      const synced = next.map((n) => attachNoteBarTimesFromTicks(n, clip, beatsPerBar));
      void onUpdateNotes(synced, { historyLabel });
    },
    [beatsPerBar, clearGhostNotes, clip, onUpdateNotes]
  );

  const sourceNotes = useCallback((): MidiNoteEvent[] => {
    if (draftNotesRef.current) {
      return draftNotesRef.current;
    }
    return clipWorkingNotes(clip, project, beatsPerBar);
  }, [beatsPerBar, clip, project]);

  const acceptGhostNotes = useCallback(
    (notes: MidiNoteEvent[]) => {
      if (notes.length === 0) {
        return;
      }
      const additions = notes.map((n) => ({
        ...n,
        id: crypto.randomUUID().slice(0, 16),
        channel: midiChannel
      }));
      commitNotes([...sourceNotes(), ...additions], 'Accept MIDI Copilot');
    },
    [commitNotes, midiChannel, sourceNotes]
  );

  useEffect(() => {
    const handleKeyDown = (event: KeyboardEvent) => {
      const target = event.target as HTMLElement | null;
      if (target && (target.tagName === 'INPUT' || target.tagName === 'SELECT' || target.tagName === 'TEXTAREA' || target.isContentEditable)) {
        return;
      }

      if (
        event.key === 'Tab' &&
        copilotEnabled &&
        ghostNotes.length > 0 &&
        !event.shiftKey &&
        !(event.ctrlKey || event.metaKey || event.altKey)
      ) {
        event.preventDefault();
        acceptGhostNotes(ghostNotes);
        return;
      }

      if (!isInsideEditorDock(event.target)) {
        return;
      }

      if (event.key === 'Escape') {
        event.preventDefault();
        setSelectedNoteIds([]);
        setMarquee(null);
        return;
      }

      if ((event.metaKey || event.ctrlKey) && event.key.toLowerCase() === 'a') {
        event.preventDefault();
        setSelectedNoteIds(visibleNotes.map((n) => n.id));
        return;
      }

      if ((event.key === 'Backspace' || event.key === 'Delete') && selectedNoteIds.length > 0) {
        event.preventDefault();
        const selected = new Set(selectedNoteIds);
        commitNotes(
          sourceNotes().filter((note) => !selected.has(note.id)),
          'Delete notes'
        );
        setSelectedNoteIds([]);
        return;
      }

      if ((event.metaKey || event.ctrlKey) && event.key.toLowerCase() === 'd' && selectedNoteIds.length > 0) {
        event.preventDefault();
        const selected = sourceNotes().filter((note) => selectedNoteIds.includes(note.id));
        const duplicates = selected.map((note) => ({
          ...note,
          id: crypto.randomUUID().slice(0, 16),
          startTick: duplicateNoteStartTick(note, maxStartTick)
        }));
        commitNotes([...sourceNotes(), ...duplicates], 'Duplicate notes');
        setSelectedNoteIds(duplicates.map((note) => note.id));
        return;
      }

      if ((event.key === 'q' || event.key === 'Q') && !(event.metaKey || event.ctrlKey)) {
        event.preventDefault();
        const targetIds =
          selectedNoteIds.length > 0 ? new Set(selectedNoteIds) : new Set(visibleNotes.map((n) => n.id));
        const gridTicks = Math.max(1, barsToTick(snapBars, beatsPerBar));
        const next = quantizeMidiNotesWithStrength(sourceNotes(), targetIds, gridTicks, quantizeStrength);
        commitNotes(next, 'Quantize notes');
        return;
      }

      if ((event.ctrlKey || event.metaKey) && event.key.toLowerCase() === 'c' && selectedNoteIds.length > 0) {
        event.preventDefault();
        const selected = sourceNotes().filter((note) => selectedNoteIds.includes(note.id));
        const earliest = Math.min(...selected.map((n) => n.startTick));
        pianoRollClipboard = selected.map((n) => ({ ...n, startTick: n.startTick - earliest }));
        return;
      }

      if ((event.ctrlKey || event.metaKey) && event.key.toLowerCase() === 'x' && selectedNoteIds.length > 0) {
        event.preventDefault();
        const selected = sourceNotes().filter((note) => selectedNoteIds.includes(note.id));
        const earliest = Math.min(...selected.map((n) => n.startTick));
        pianoRollClipboard = selected.map((n) => ({ ...n, startTick: n.startTick - earliest }));
        const sel = new Set(selectedNoteIds);
        commitNotes(
          sourceNotes().filter((note) => !sel.has(note.id)),
          'Cut notes'
        );
        setSelectedNoteIds([]);
        return;
      }

      if ((event.ctrlKey || event.metaKey) && event.key.toLowerCase() === 'v' && pianoRollClipboard.length > 0) {
        event.preventDefault();
        const audio = useAppStore.getState().audioState;
        const playheadLocal =
          audio.clipPreviewClipId === clip.id
            ? Math.max(0, Math.min(clipLen, audio.currentPlayhead))
            : 0;
        const anchorTicks = barsToTick(playheadLocal, beatsPerBar);
        const pasted = pianoRollClipboard.map((n) => ({
          ...n,
          id: crypto.randomUUID().slice(0, 16),
          startTick: Math.min(maxStartTick, Math.max(0, anchorTicks + n.startTick)),
          pitch: clampMidi(n.pitch),
          channel: midiChannel
        }));
        commitNotes([...sourceNotes(), ...pasted], 'Paste notes');
        setSelectedNoteIds(pasted.map((p) => p.id));
        return;
      }

      if (selectedNoteIds.length === 0) {
        return;
      }

      let transpose = 0;
      if (event.key === 'ArrowUp' && event.shiftKey && !(event.metaKey || event.ctrlKey)) {
        transpose = 12;
      } else if (event.key === 'ArrowDown' && event.shiftKey && !(event.metaKey || event.ctrlKey)) {
        transpose = -12;
      } else if (event.key === 'ArrowUp' && !(event.metaKey || event.ctrlKey)) {
        transpose = 1;
      } else if (event.key === 'ArrowDown' && !(event.metaKey || event.ctrlKey)) {
        transpose = -1;
      }

      if (transpose !== 0) {
        event.preventDefault();
        const sel = new Set(selectedNoteIds);
        const next = sourceNotes().map((note) => {
          if (!sel.has(note.id)) {
            return note;
          }
          const pitch = clampMidi(note.pitch + transpose);
          return { ...note, pitch };
        });
        const preview = next.find((n) => sel.has(n.id));
        if (preview) {
          previewTrackPitch(trackId, preview.pitch, displayMidiVelocity(preview.velocity));
        }
        commitNotes(next, 'Transpose notes');
      }
    };
    window.addEventListener('keydown', handleKeyDown, true);
    return () => window.removeEventListener('keydown', handleKeyDown, true);
  }, [
    acceptGhostNotes,
    beatsPerBar,
    clip.id,
    clipLen,
    commitNotes,
    copilotEnabled,
    ghostNotes,
    maxStartTick,
    midiChannel,
    quantizeStrength,
    selectedNoteIds,
    snapBars,
    sourceNotes,
    trackId,
    visibleNotes
  ]);

  const startNoteDrag = (event: ReactPointerEvent<HTMLButtonElement>, note: MidiNoteEvent) => {
    if (editorTool === 'erase' || editorTool === 'split') {
      return;
    }
    event.preventDefault();
    event.stopPropagation();
    const selectedIds = selectedNoteIds.includes(note.id) ? selectedNoteIds : [note.id];
    setSelectedNoteIds(selectedIds);
    const startX = event.clientX;
    const startY = event.clientY;
    const base = sourceNotes();
    const selectedAtStart = base.filter((n) => selectedIds.includes(n.id));
    const startMap = new Map(selectedAtStart.map((n) => [n.id, { startTick: n.startTick, pitch: n.pitch }]));
    let lastPreviewPitch = note.pitch;
    let latest = base;

    const handlePointerMove = (moveEvent: PointerEvent) => {
      const deltaTicks = pointerDeltaToTicks(moveEvent.clientX - startX, pixelsPerBar, beatsPerBar);
      const deltaPitch = Math.round((moveEvent.clientY - startY) / rowHeight);
      latest = base.map((c) => {
        if (!selectedIds.includes(c.id)) {
          return c;
        }
        const start = startMap.get(c.id);
        if (!start) {
          return c;
        }
        const rawTick = start.startTick + deltaTicks;
        const nextTick = Math.max(
          0,
          Math.min(maxStartTick, snapMoveStartTick(rawTick, snapBars, beatsPerBar, moveEvent.altKey))
        );
        const nextPitch = clampMidi(start.pitch - deltaPitch);
        return { ...c, pitch: nextPitch, startTick: nextTick };
      });
      setDraftNotes(latest);
      const primaryNext = latest.find((n) => n.id === note.id);
      if (primaryNext && primaryNext.pitch !== lastPreviewPitch) {
        previewTrackPitch(trackId, primaryNext.pitch, displayMidiVelocity(primaryNext.velocity), 0.15);
        lastPreviewPitch = primaryNext.pitch;
      }
    };

    const handlePointerUp = () => {
      window.removeEventListener('pointermove', handlePointerMove);
      window.removeEventListener('pointerup', handlePointerUp);
      const changed = latest.some((n, i) => {
        const orig = base[i];
        return !orig || orig.pitch !== n.pitch || orig.startTick !== n.startTick;
      });
      if (changed) {
        commitNotes(latest, 'Move notes');
      }
    };
    window.addEventListener('pointermove', handlePointerMove);
    window.addEventListener('pointerup', handlePointerUp);
  };

  const startResize = (
    event: ReactPointerEvent<HTMLButtonElement>,
    note: MidiNoteEvent,
    edge: 'left' | 'right'
  ) => {
    event.preventDefault();
    event.stopPropagation();
    setSelectedNoteIds([note.id]);
    const startX = event.clientX;
    const base = sourceNotes();
    let latest = base;

    const handlePointerMove = (moveEvent: PointerEvent) => {
      const dTicks = pointerDeltaToTicks(moveEvent.clientX - startX, pixelsPerBar, beatsPerBar);
      latest = base.map((c) => {
        if (c.id !== note.id) {
          return c;
        }
        const resized =
          edge === 'right'
            ? resizeNoteRight({
                startTick: note.startTick,
                durationTicks: note.durationTicks,
                deltaTicks: dTicks,
                clipLengthTicks,
                gridTicks: placeGridTicks,
                alt: moveEvent.altKey
              })
            : resizeNoteLeft({
                startTick: note.startTick,
                durationTicks: note.durationTicks,
                deltaTicks: dTicks,
                clipLengthTicks,
                gridTicks: placeGridTicks,
                alt: moveEvent.altKey,
                quantizeStart: (tick) =>
                  placeSnapBars > 0 ? quantizeStartTickToGrid(tick, placeSnapBars, beatsPerBar) : tick
              });
        return { ...c, startTick: resized.startTick, durationTicks: resized.durationTicks };
      });
      setDraftNotes(latest);
    };

    const handlePointerUp = () => {
      window.removeEventListener('pointermove', handlePointerMove);
      window.removeEventListener('pointerup', handlePointerUp);
      const changed = latest.some((n, i) => {
        const orig = base[i];
        return !orig || orig.startTick !== n.startTick || orig.durationTicks !== n.durationTicks;
      });
      if (changed) {
        commitNotes(latest, 'Resize notes');
      }
    };
    window.addEventListener('pointermove', handlePointerMove);
    window.addEventListener('pointerup', handlePointerUp);
  };

  const startVelocityDrag = (event: ReactPointerEvent<HTMLDivElement>, note: MidiNoteEvent) => {
    event.preventDefault();
    event.stopPropagation();
    const laneEl = event.currentTarget;
    laneEl.setPointerCapture(event.pointerId);
    setSelectedNoteIds((prev) => (prev.includes(note.id) ? prev : [note.id]));
    const startY = event.clientY;
    const startV = displayMidiVelocity(note.velocity);
    let finalV = startV;

    const handlePointerMove = (moveEvent: PointerEvent) => {
      const dy = startY - moveEvent.clientY;
      const deltaV = Math.round((dy / VELOCITY_BAR_MAX_H) * 127);
      finalV = Math.min(127, Math.max(1, startV + deltaV));
      setVelocityLive({
        id: note.id,
        v: finalV,
        x: moveEvent.clientX,
        y: moveEvent.clientY
      });
    };

    const handlePointerUp = (moveEvent: PointerEvent) => {
      try {
        laneEl.releasePointerCapture(moveEvent.pointerId);
      } catch {
        /* released */
      }
      window.removeEventListener('pointermove', handlePointerMove);
      window.removeEventListener('pointerup', handlePointerUp);
      setVelocityLive(null);
      if (startV !== finalV) {
        commitNotes(
          sourceNotes().map((c) => (c.id === note.id ? { ...c, velocity: finalV } : c)),
          'Edit velocity'
        );
        previewTrackPitch(trackId, note.pitch, finalV, 0.2);
      }
    };

    window.addEventListener('pointermove', handlePointerMove);
    window.addEventListener('pointerup', handlePointerUp);
  };

  const gridW = Math.max(1, widthPx);
  const clipStartBar = getClipStartBar(clip);
  const rulerMarks = useMemo(
    () =>
      pianoRollRulerMarks({
        clipLenBars: clipLen,
        pixelsPerBar,
        beatsPerBar,
        clipStartBar
      }),
    [beatsPerBar, clipLen, clipStartBar, pixelsPerBar]
  );
  const timeGridCss = useMemo(
    () => pianoRollTimeGridCss({ pixelsPerBar, beatsPerBar, rowHeight }),
    [beatsPerBar, pixelsPerBar, rowHeight]
  );

  const isPlaying = useAppStore((s) => s.audioState.isPlaying);
  const clipPreviewClipId = useAppStore((s) => s.audioState.clipPreviewClipId ?? null);

  useEffect(() => {
    const live = isPlaying || clipPreviewClipId === clip.id;
    if (!live) {
      return;
    }
    let frame = 0;
    const tick = () => {
      const el = scrollRef.current;
      const local = clipLocalPlayheadBar(
        clip,
        audioEngine.getPlayheadBars(),
        isPlaying,
        clipPreviewClipId,
        clip.id
      );
      if (el && local !== null) {
        const playheadScrollX = PIANO_KEY_WIDTH + Math.min(Math.max(0, local), clipLen) * pixelsPerBar;
        const margin = 96;
        if (playheadScrollX < el.scrollLeft + margin) {
          el.scrollLeft = Math.max(0, playheadScrollX - margin);
        } else if (playheadScrollX > el.scrollLeft + el.clientWidth - margin) {
          el.scrollLeft = playheadScrollX - el.clientWidth + margin;
        }
      }
      frame = window.requestAnimationFrame(tick);
    };
    frame = window.requestAnimationFrame(tick);
    return () => window.cancelAnimationFrame(frame);
  }, [clip, clip.id, clipLen, clipPreviewClipId, isPlaying, pixelsPerBar]);

  const selectedNotes = visibleNotes.filter((note) => selectedNoteIds.includes(note.id));
  const inspectorNote = selectedNotes[0] ?? visibleNotes.find((n) => n.id === hoveredNoteId) ?? null;

  const fitSelectedToScale = () => {
    if (!scalePitchClasses || selectedNoteIds.length === 0) {
      return;
    }
    const sel = new Set(selectedNoteIds);
    const next = sourceNotes().map((note) => {
      if (!sel.has(note.id)) {
        return note;
      }
      return { ...note, pitch: fitPitchToScale(note.pitch, scalePitchClasses.tonic, scalePitchClasses.scale) };
    });
    commitNotes(next, 'Fit to scale');
  };

  const startDrawOrMarquee = (event: ReactPointerEvent<HTMLDivElement>) => {
    if ((event.target as HTMLElement).closest('[data-piano-note]')) {
      return;
    }
    const gridEl = gridRef.current;
    if (!gridEl) {
      return;
    }
    const b = gridEl.getBoundingClientRect();
    const origin = {
      x: Math.min(Math.max(0, event.clientX - b.left), Math.max(0, widthPx - 0.5)),
      y: event.clientY - b.top
    };
    const rawTick = pointerToStartTick(origin.x, pixelsPerBar, beatsPerBar);
    const startTick0 = Math.min(
      maxStartTick,
      event.altKey || placeSnapBars <= 0
        ? rawTick
        : quantizeStartTickToGrid(rawTick, placeSnapBars, beatsPerBar)
    );
    const midi0 = pointerToMidi(origin.y, rowHeight);
    const clickDur = placeGridTicks;

    const commitCreated = (durationTicks: number) => {
      const created: MidiNoteEvent = {
        id: crypto.randomUUID().slice(0, 16),
        pitch: midi0,
        startTick: startTick0,
        durationTicks: Math.min(Math.max(1, durationTicks), Math.max(1, clipLengthTicks - startTick0)),
        velocity: DEFAULT_VELOCITY,
        channel: midiChannel
      };
      setSelectedNoteIds([created.id]);
      previewTrackPitch(trackId, midi0, DEFAULT_VELOCITY, 0.2);
      commitNotes(
        [...sourceNotes().filter((n) => n.id !== '_draw'), created],
        'Create note'
      );
    };

    if (event.detail > 1) {
      return;
    }

    if (editorTool === 'draw') {
      event.preventDefault();
      let duration = clickDur;
      const handleMove = (moveEvent: PointerEvent) => {
        const x = moveEvent.clientX - b.left;
        const tick = pointerToStartTick(x, pixelsPerBar, beatsPerBar);
        const rawDur = tick - startTick0;
        duration =
          moveEvent.altKey || placeSnapBars <= 0
            ? Math.max(1, rawDur)
            : Math.max(clickDur, quantizeDurationTicksToGrid(rawDur, placeSnapBars, beatsPerBar));
        const ghost: MidiNoteEvent = {
          id: '_draw',
          pitch: midi0,
          startTick: startTick0,
          durationTicks: duration,
          velocity: DEFAULT_VELOCITY,
          channel: midiChannel
        };
        setDraftNotes([...sourceNotes().filter((n) => n.id !== '_draw'), ghost]);
      };
      const handleUp = (upEvent: PointerEvent) => {
        window.removeEventListener('pointermove', handleMove);
        window.removeEventListener('pointerup', handleUp);
        const x = upEvent.clientX - b.left;
        const tick = pointerToStartTick(Math.max(origin.x, x), pixelsPerBar, beatsPerBar);
        const rawDur = tick - startTick0;
        const dur =
          Math.abs(x - origin.x) < 4
            ? clickDur
            : upEvent.altKey || placeSnapBars <= 0
              ? Math.max(1, rawDur)
              : Math.max(clickDur, quantizeDurationTicksToGrid(rawDur, placeSnapBars, beatsPerBar));
        commitCreated(dur);
      };
      window.addEventListener('pointermove', handleMove);
      window.addEventListener('pointerup', handleUp);
      previewTrackPitch(trackId, midi0, DEFAULT_VELOCITY, 0.15);
      return;
    }

    if (editorTool === 'select') {
      event.preventDefault();
      const additive = event.shiftKey;
      const handleMove = (moveEvent: PointerEvent) => {
        const cur = { x: moveEvent.clientX - b.left, y: moveEvent.clientY - b.top };
        setMarquee(normalizeMarquee(origin, cur));
      };
      const handleUp = (upEvent: PointerEvent) => {
        window.removeEventListener('pointermove', handleMove);
        window.removeEventListener('pointerup', handleUp);
        const cur = { x: upEvent.clientX - b.left, y: upEvent.clientY - b.top };
        const rect = normalizeMarquee(origin, cur);
        setMarquee(null);
        const action = emptyGridSelectReleaseAction(rect, additive);
        if (action === 'clear') {
          setSelectedNoteIds([]);
          return;
        }
        if (action === 'ignore') {
          return;
        }
        const hit = noteIdsInMarquee(visibleNotes, rect, pixelsPerBar, beatsPerBar, rowHeight);
        setSelectedNoteIds((prev) => (additive ? [...new Set([...prev, ...hit])] : hit));
      };
      window.addEventListener('pointermove', handleMove);
      window.addEventListener('pointerup', handleUp);
    }
  };

  return (
    <>
      <div ref={scrollRef} className="h-full min-h-0 w-full overflow-auto bg-[#1A2233]">
        <div className="flex flex-col" style={{ width: PIANO_KEY_WIDTH + gridW, minWidth: '100%' }}>
          <div className="sticky top-0 z-30 flex" style={{ width: PIANO_KEY_WIDTH + gridW }}>
            <div
              className="sticky left-0 z-40 flex shrink-0 items-center justify-end border-b border-r border-white/10 bg-[#12161c] pr-1.5"
              style={{ width: PIANO_KEY_WIDTH, height: PIANO_RULER_HEIGHT_PX }}
            >
              <span className="font-mono text-[9px] uppercase tracking-wide text-white/35">Bar</span>
            </div>
            <div
              className="relative shrink-0 border-b border-white/10 bg-[#141820]"
              style={{ width: gridW, height: PIANO_RULER_HEIGHT_PX }}
            >
              {rulerMarks.map((mark, index) => (
                <div
                  key={`${mark.kind}-${mark.x}-${index}`}
                  className="absolute top-0"
                  style={{
                    left: mark.x,
                    height: PIANO_RULER_HEIGHT_PX,
                    width: 1,
                    background:
                      mark.kind === 'bar'
                        ? 'rgba(255,255,255,0.22)'
                        : mark.kind === 'beat'
                          ? 'rgba(255,255,255,0.10)'
                          : 'rgba(255,255,255,0.05)'
                  }}
                >
                  {mark.label ? (
                    <span
                      className="absolute left-1 top-0.5 font-mono text-[9px] tabular-nums text-white/55"
                      style={{ whiteSpace: 'nowrap' }}
                    >
                      {mark.label}
                    </span>
                  ) : null}
                </div>
              ))}
            </div>
          </div>
          <div className="flex">
            <div
              className="sticky left-0 z-20 shrink-0 border-r border-white/10 shadow-[2px_0_8px_rgba(0,0,0,0.25)]"
              style={{ width: PIANO_KEY_WIDTH, height: heightPx }}
            >
              {PIANO_KEY_ROWS.map((key) => {
                const whiteRow = isNaturalWhiteKeyPitch(key.pitch);
                const selectedPitch = selectedNotes.some((n) => n.pitch === key.pitch);
                return (
                  <div
                    key={key.pitch}
                    style={{
                      height: rowHeight,
                      boxSizing: 'border-box',
                      background: selectedPitch
                        ? whiteRow
                          ? '#c5d4f5'
                          : '#3a3a58'
                        : whiteRow
                          ? key.isC
                            ? '#e8eaf2'
                            : '#f2f4fb'
                          : '#101018',
                      color: whiteRow ? '#252530' : '#b4b4c8',
                      fontSize: 9,
                      display: 'flex',
                      alignItems: 'center',
                      justifyContent: 'flex-end',
                      paddingRight: 4,
                      borderBottom: key.isC
                        ? '1px solid rgba(90,90,130,0.65)'
                        : whiteRow
                          ? '1px solid rgba(0,0,0,0.1)'
                          : '1px solid #06060c',
                      cursor: 'pointer',
                      userSelect: 'none',
                      fontFamily: 'ui-monospace, monospace',
                      fontWeight: key.isC ? 600 : 400
                    }}
                    onMouseDown={(e) => {
                      e.preventDefault();
                      previewTrackPitch(trackId, key.pitch, DEFAULT_VELOCITY);
                    }}
                    onMouseEnter={(e) => {
                      if (e.buttons === 1) {
                        previewTrackPitch(trackId, key.pitch, DEFAULT_VELOCITY, 0.12);
                      }
                    }}
                  >
                    {key.isC || rowHeight >= 24 ? (
                      <span style={{ pointerEvents: 'none' }}>{key.name}</span>
                    ) : null}
                  </div>
                );
              })}
            </div>
            <div
              ref={gridRef}
              className="relative shrink-0 bg-[#1e2838]"
              style={{
                width: gridW,
                height: heightPx,
                cursor:
                  editorTool === 'draw'
                    ? 'crosshair'
                    : editorTool === 'erase'
                      ? 'cell'
                      : editorTool === 'split'
                        ? 'col-resize'
                        : 'default',
                backgroundImage: timeGridCss
              }}
              onPointerDown={startDrawOrMarquee}
            >
              {PIANO_KEY_ROWS.map((key) => {
                const pc = ((key.pitch % 12) + 12) % 12;
                const inScale = scalePitchClasses ? scalePitchClasses.pcs.has(pc) : true;
                const inChord = chordPitchClasses ? chordPitchClasses.has(pc) : false;
                const whiteRow = isNaturalWhiteKeyPitch(key.pitch);
                const rowBgLayers: string[] = [];
                if (inChord) {
                  rowBgLayers.push('linear-gradient(rgba(120, 190, 255, 0.07), rgba(120, 190, 255, 0.07))');
                } else if (!inScale) {
                  rowBgLayers.push('linear-gradient(rgba(255, 80, 80, 0.035), rgba(255, 80, 80, 0.035))');
                }
                if (!whiteRow) {
                  rowBgLayers.push('linear-gradient(rgba(0, 0, 0, 0.32), rgba(0, 0, 0, 0.32))');
                }
                return (
                  <div
                    key={`row-bg-${key.pitch}`}
                    style={{
                      position: 'absolute',
                      top: midiToY(key.pitch, rowHeight),
                      left: 0,
                      right: 0,
                      height: rowHeight,
                      backgroundImage: rowBgLayers.length > 0 ? rowBgLayers.reverse().join(', ') : undefined,
                      pointerEvents: 'none'
                    }}
                  />
                );
              })}
              <ClipLocalPlayhead
                clip={clip}
                clipId={clip.id}
                clipLen={clipLen}
                pixelsPerBar={pixelsPerBar}
                isPlaying={isPlaying}
                clipPreviewClipId={clipPreviewClipId}
              />
              {marquee ? (
                <div
                  className="pointer-events-none absolute z-[8] border border-sky-400/70 bg-sky-400/15"
                  style={{ left: marquee.x, top: marquee.y, width: marquee.w, height: marquee.h }}
                />
              ) : null}
              {ghostNotes.map((note, gi) => {
                const gl = tickToX(note.startTick, pixelsPerBar, beatsPerBar);
                const gw = Math.max(4, durationToWidth(tickToBars(note.durationTicks, beatsPerBar), pixelsPerBar));
                const pitch = clampMidi(note.pitch);
                const pc = ((pitch % 12) + 12) % 12;
                const inScale = scalePitchClasses ? scalePitchClasses.pcs.has(pc) : true;
                return (
                  <button
                    key={note.id + String(gi)}
                    type="button"
                    title="Click to add this suggestion · Tab adds all"
                    className={`absolute z-[4] rounded-[2px] border border-dashed border-sky-200/80 ${
                      editorTool === 'draw' ? 'pointer-events-none' : 'cursor-pointer'
                    }`}
                    style={{
                      left: gl,
                      top: midiRowTop(pitch, rowHeight) + 1,
                      width: Math.max(8, gw - 1),
                      height: rowHeight - 2,
                      opacity: 0.72,
                      backgroundColor: inScale ? 'rgba(99, 179, 237, 0.4)' : 'rgba(252, 129, 74, 0.4)'
                    }}
                    onPointerDown={(e) => {
                      e.preventDefault();
                      e.stopPropagation();
                      acceptGhostNotes([note]);
                    }}
                  />
                );
              })}
              {proposalNotes.map((note, pi) => {
                const live = visibleNotes.find((entry) => entry.id === note.id);
                if (live && live.pitch === note.pitch && live.startTick === note.startTick && live.durationTicks === note.durationTicks) {
                  return null;
                }
                const gl = tickToX(note.startTick, pixelsPerBar, beatsPerBar);
                const gw = Math.max(4, durationToWidth(tickToBars(note.durationTicks, beatsPerBar), pixelsPerBar));
                const pitch = clampMidi(note.pitch);
                return (
                  <div
                    key={`proposal-${note.id}-${pi}`}
                    className="pointer-events-none absolute z-[4] rounded-[2px] border border-dashed border-[#4d9bff]/70 bg-[#4d9bff]/25"
                    style={{
                      left: gl,
                      top: midiRowTop(pitch, rowHeight) + 1,
                      width: Math.max(8, gw - 1),
                      height: rowHeight - 2
                    }}
                  />
                );
              })}
              {visibleNotes.map((note) => {
                const left = tickToX(note.startTick, pixelsPerBar, beatsPerBar);
                const w = durationToWidth(tickToBars(note.durationTicks, beatsPerBar), pixelsPerBar);
                const hit = noteHitGeometry(left, w);
                const pitch = clampMidi(note.pitch);
                const proposalRemoved = proposalNotes.length > 0 && !proposalNotes.some((entry) => entry.id === note.id);
                const selected = selectedNoteIds.includes(note.id);
                const pc = ((pitch % 12) + 12) % 12;
                const isInScale = scalePitchClasses ? scalePitchClasses.pcs.has(pc) : true;
                const top = midiRowTop(pitch, rowHeight) + 1;
                const noteH = rowHeight - 2;
                return (
                  <div
                    key={`${note.id}-${note.startTick}-${note.pitch}`}
                    data-piano-note="true"
                    className="absolute"
                    style={{
                      left: Math.min(hit.leftHandleLeft, hit.visualLeft),
                      top,
                      width: Math.max(
                        hit.rightHandleLeft + hit.handleWidth,
                        hit.bodyLeft + hit.bodyWidth
                      ) - Math.min(hit.leftHandleLeft, hit.visualLeft),
                      height: noteH,
                      zIndex: selected ? 3 : 2,
                      opacity: proposalRemoved ? 0.28 : 1
                    }}
                    onPointerEnter={() => setHoveredNoteId(note.id)}
                    onPointerLeave={() => setHoveredNoteId((id) => (id === note.id ? null : id))}
                  >
                    <div
                      className="pointer-events-none absolute rounded-[2px]"
                      style={{
                        left: hit.visualLeft - Math.min(hit.leftHandleLeft, hit.visualLeft),
                        top: 0,
                        width: hit.visualWidth,
                        height: noteH,
                        background: selected ? '#ffffff' : isInScale ? '#4a9eda' : '#e07b4a',
                        border: selected ? '1px solid #ffffff' : '1px solid rgba(255,255,255,0.2)',
                        boxShadow: selected ? 'inset 2px 0 0 #63b3ed' : 'inset 2px 0 0 rgba(255,255,255,0.3)',
                        fontSize: 9,
                        color: selected ? 'rgba(0,0,0,0.85)' : 'rgba(255,255,255,0.95)',
                        fontFamily: 'ui-monospace, monospace',
                        overflow: 'hidden'
                      }}
                    >
                      {hit.visualWidth > 24 ? (
                        <span className="pl-1">{pitchToNoteName(pitch)}</span>
                      ) : null}
                    </div>
                    <button
                      type="button"
                      aria-label="Resize note start"
                      className="absolute top-0 z-[3] cursor-ew-resize bg-transparent"
                      style={{
                        left: hit.leftHandleLeft - Math.min(hit.leftHandleLeft, hit.visualLeft),
                        width: hit.handleWidth,
                        height: noteH
                      }}
                      onPointerDown={(e) => startResize(e, note, 'left')}
                    />
                    <button
                      type="button"
                      aria-label="Select or move note"
                      className="absolute top-0 z-[2] cursor-grab bg-transparent"
                      style={{
                        left: hit.bodyLeft - Math.min(hit.leftHandleLeft, hit.visualLeft),
                        width: hit.bodyWidth,
                        height: noteH
                      }}
                      onClick={(e) => {
                        e.stopPropagation();
                        if (editorTool === 'erase') {
                          commitNotes(
                            sourceNotes().filter((n) => n.id !== note.id),
                            'Erase note'
                          );
                          return;
                        }
                        if (editorTool === 'split') {
                          const rect = (e.currentTarget as HTMLElement).getBoundingClientRect();
                          const ratio = Math.min(
                            0.92,
                            Math.max(0.08, (e.clientX - rect.left) / Math.max(1, rect.width))
                          );
                          const parts = splitMidiNoteAtTick(note, note.startTick + note.durationTicks * ratio);
                          if (!parts) {
                            return;
                          }
                          commitNotes(
                            sourceNotes().flatMap((n) => (n.id === note.id ? parts : [n])),
                            'Split note'
                          );
                          setSelectedNoteIds(parts.map((p) => p.id));
                          return;
                        }
                        if (e.shiftKey || e.metaKey || e.ctrlKey) {
                          setSelectedNoteIds((prev) =>
                            prev.includes(note.id) ? prev.filter((id) => id !== note.id) : [...prev, note.id]
                          );
                        } else {
                          setSelectedNoteIds([note.id]);
                        }
                      }}
                      onPointerDown={(e) => startNoteDrag(e, note)}
                    />
                    <button
                      type="button"
                      aria-label="Resize note end"
                      className="absolute top-0 z-[3] cursor-ew-resize bg-transparent"
                      style={{
                        left: hit.rightHandleLeft - Math.min(hit.leftHandleLeft, hit.visualLeft),
                        width: hit.handleWidth,
                        height: noteH
                      }}
                      onPointerDown={(e) => startResize(e, note, 'right')}
                    />
                  </div>
                );
              })}
              {copilotEnabled && ghostNotes.length > 0 ? (
                <button
                  type="button"
                  className="absolute left-2 top-2 z-20 rounded border border-sky-400/35 bg-[#10151f]/90 px-1.5 py-1 text-[10px] text-sky-100 hover:bg-sky-500/20"
                  title="Add all dashed suggestions"
                  onClick={() => acceptGhostNotes(ghostNotes)}
                >
                  Tab · add {ghostNotes.length} {ghostNotes.length === 1 ? 'note' : 'notes'}
                </button>
              ) : null}
              {selectedNotes.length > 1 ? (
                <div className="pointer-events-none absolute right-2 top-2 z-20 rounded border border-white/12 bg-[#10151f]/85 px-1.5 py-1 font-mono text-[10px] text-white/80">
                  {selectedNotes.length} notes · {pitchToNoteName(Math.min(...selectedNotes.map((n) => n.pitch)))}
                  –{pitchToNoteName(Math.max(...selectedNotes.map((n) => n.pitch)))}
                </div>
              ) : inspectorNote && selectedNoteIds.length === 1 ? (
                <div className="pointer-events-auto absolute right-2 top-2 z-20 max-w-[168px] rounded border border-white/12 bg-[#10151f]/88 px-1.5 py-1 text-[10px] text-white/80">
                  <div className="font-mono text-white">
                    {pitchToNoteName(inspectorNote.pitch)} {inspectorNote.pitch}
                  </div>
                  <div className="text-white/50">
                    v{displayMidiVelocity(inspectorNote.velocity)} · {formatBbt(tickToBars(inspectorNote.startTick, beatsPerBar), beatsPerBar)}
                    · {tickToBars(inspectorNote.durationTicks, beatsPerBar).toFixed(2)}b
                  </div>
                  {scalePitchClasses ? (
                    <button
                      type="button"
                      className="mt-0.5 rounded border border-white/12 px-1 py-px text-[9px] uppercase tracking-wide text-white/65 hover:bg-white/10"
                      title="Move selected pitches to the nearest scale tone. Does not change project key."
                      onClick={fitSelectedToScale}
                    >
                      Fit scale
                    </button>
                  ) : null}
                </div>
              ) : null}
            </div>
          </div>

          <div className="flex border-t border-white/10">
            <div
              className="sticky left-0 z-20 flex shrink-0 items-start border-r border-white/10 bg-[#121a22] px-1.5 pt-2"
              style={{ width: PIANO_KEY_WIDTH, height: VELOCITY_LANE_HEIGHT }}
            >
              <span className="font-mono text-[9px] text-white/30">VEL</span>
            </div>
            <div className="relative shrink-0 bg-[rgba(0,0,0,0.2)]" style={{ width: gridW, height: VELOCITY_LANE_HEIGHT }}>
              {visibleNotes.map((note) => {
                const left = tickToX(note.startTick, pixelsPerBar, beatsPerBar);
                const w = Math.max(4, durationToWidth(tickToBars(note.durationTicks, beatsPerBar), pixelsPerBar));
                const vel = displayMidiVelocity(velocityLive?.id === note.id ? velocityLive.v : note.velocity);
                const barH = Math.max(3, (vel / 127) * VELOCITY_BAR_MAX_H);
                return (
                  <div
                    key={`vel-${note.id}-${note.startTick}-${note.pitch}`}
                    className="absolute cursor-ns-resize rounded-t-[2px] bg-[rgba(99,179,237,0.7)]"
                    style={{
                      left,
                      bottom: 4,
                      width: Math.max(3, w - 1),
                      height: barH,
                      touchAction: 'none'
                    }}
                    title={`Vel ${vel}`}
                    onPointerDown={(e) => startVelocityDrag(e, note)}
                  />
                );
              })}
            </div>
          </div>
        </div>
      </div>
      {velocityLive ? (
        <div
          className="pointer-events-none fixed z-[200] rounded border border-white/20 bg-[#10151f]/95 px-2 py-1 font-mono text-[11px] text-white/90"
          style={{ left: velocityLive.x + 14, top: velocityLive.y - 32 }}
        >
          Vel {velocityLive.v}
        </div>
      ) : null}
    </>
  );
});
