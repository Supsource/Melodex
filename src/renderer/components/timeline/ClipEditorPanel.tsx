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
import {
  BoxSelect,
  Eraser,
  MousePointer2,
  Pause,
  Pencil,
  Play,
  Plus,
  Sparkles,
  X
} from 'lucide-react';
import * as Tone from 'tone';

import {
  PIANO_MIDI_MAX,
  PIANO_MIDI_MIN,
  PIANO_ROW_HEIGHT,
  barToX,
  clipStart0,
  DRUM_LANE_NAMES,
  DEFAULT_DRUM_LANE_MIDIS,
  DRUM_OTHER_ROW,
  durationToWidth,
  drumYFromRow,
  filterValidNotes,
  getGridLines,
  midiToY,
  noteOpacityFromVelocity,
  noteXInClip
} from '@common/midiViewLayout';
import type { MidiClip, MidiNoteEvent, Track } from '@common/types';
import { BEATS_PER_BAR, parseTimeSignature, PX_PER_BEAT } from '@/components/timeline/timelineMath';
import { useAppStore } from '@/hooks/useAppStore';
import { useTimelineStore, type EditorTool } from '@/hooks/useTimelineStore';
import { accent, hexToRgba, surface, text, typography } from './timelineTheme';

const VELOCITY_LANE_HEIGHT = 80;

/** Piano / drum note blocks — muted slate fills, blue only when selected (no neon hover). */
const ED_NOTE_BORDER = 'rgba(0,0,0,0.55)';
const ED_NOTE_BORDER_HOVER = 'rgba(255,255,255,0.18)';
/** Grid: single tone + faint row hairlines — no zebra banding in the editing area. */
const ED_GRID_BG = surface.s1;

const SNAP_BARS = 1 / 16;
const DEFAULT_VELOCITY = 92;
const DEFAULT_MELODIC_DURATION_BARS = 0.125;
const ZOOM_MIN = 0.25;
const ZOOM_MAX = 2.5;
const ZOOM_STEP = 0.25;
const DRUM_HIT_DURATION_BARS = 1 / 32;

let previewSynth: Tone.PolySynth | null = null;

function getPreviewSynth(): Tone.PolySynth {
  if (!previewSynth) {
    previewSynth = new Tone.PolySynth(Tone.Synth, {
      oscillator: { type: 'triangle' },
      envelope: {
        attack: 0.005,
        decay: 0.1,
        sustain: 0.3,
        release: 0.8
      }
    }).toDestination();
    previewSynth.volume.value = -8;
  }
  return previewSynth;
}

function playNotePreview(midi: number, duration: number = 0.3): void {
  const synth = getPreviewSynth();
  const n = Tone.Frequency(midi, 'midi').toNote();
  synth.triggerAttackRelease(n, duration);
}

function clipEndTime(clip: MidiClip): number {
  return clipStart0(clip) + clip.lengthBars;
}

function clipVisibleNotesFromList(notes: MidiNoteEvent[], clip: MidiClip): MidiNoteEvent[] {
  const start = clipStart0(clip);
  const end = clipEndTime(clip);
  return filterValidNotes(notes).filter(
    (note) => note.time >= start - 0.0001 && note.time < end - 0.0001
  );
}

function clipVisibleNotes(clip: MidiClip): MidiNoteEvent[] {
  return clipVisibleNotesFromList(clip.notes, clip);
}

function clampMidiPiano(midi: number): number {
  return Math.max(PIANO_MIDI_MIN, Math.min(PIANO_MIDI_MAX, midi));
}

function quantizeBar(bar: number): number {
  return Number((Math.round(bar / SNAP_BARS) * SNAP_BARS).toFixed(6));
}

function buildDrumNote(midi: number, time: number): MidiNoteEvent {
  return {
    id: crypto.randomUUID(),
    midi,
    pitch: Tone.Frequency(midi, 'midi').toNote(),
    time: Number(time.toFixed(4)),
    duration: DRUM_HIT_DURATION_BARS,
    velocity: DEFAULT_VELOCITY
  };
}

function buildPencilNote(clip: MidiClip, localBar: number, midi: number, durationBars: number = SNAP_BARS): MidiNoteEvent {
  const t = Number((quantizeBar(localBar) + clipStart0(clip)).toFixed(6));
  return {
    id: crypto.randomUUID(),
    midi: clampMidiPiano(midi),
    pitch: Tone.Frequency(clampMidiPiano(midi), 'midi').toNote(),
    time: t,
    duration: Number(Math.max(SNAP_BARS, durationBars).toFixed(6)),
    velocity: DEFAULT_VELOCITY
  };
}

function buildMelodicNote(clip: MidiClip, localBar: number, midi: number): MidiNoteEvent {
  return buildPencilNote(clip, localBar, midi, DEFAULT_MELODIC_DURATION_BARS);
}

interface ClipEditorPanelProps {
  clip: MidiClip;
  /** True when this exact clip is playing in isolation (not full timeline). */
  isPreviewPlaying: boolean;
  onClose: () => void;
  onPlayClipPreview: () => void;
  playDisabled: boolean;
  playTitle?: string;
  onSelectTargetTrack: (trackId: string) => void;
  onUpdateNotes: (notes: MidiNoteEvent[]) => Promise<void>;
  /** Trigger AI copilot scoped to this clip's section. */
  onRequestGenerate?: ((clip: MidiClip) => void) | undefined;
  timeSignature?: string;
  track: Track;
  /** Tracks with at least one MIDI clip — used for the header track switcher. */
  tracksForPicker: Track[];
}

interface MarqueeRect {
  x0: number;
  y0: number;
  x1: number;
  y1: number;
}

interface NoteRect {
  id: string;
  left: number;
  right: number;
  top: number;
  bottom: number;
}

function selectionFromMarquee(marquee: MarqueeRect, rects: NoteRect[]): Set<string> {
  const minX = Math.min(marquee.x0, marquee.x1);
  const maxX = Math.max(marquee.x0, marquee.x1);
  const minY = Math.min(marquee.y0, marquee.y1);
  const maxY = Math.max(marquee.y0, marquee.y1);
  const result = new Set<string>();
  for (const r of rects) {
    const intersects =
      r.right >= minX &&
      r.left <= maxX &&
      r.bottom >= minY &&
      r.top <= maxY;
    if (intersects) {
      result.add(r.id);
    }
  }
  return result;
}

function normalizeClipboardNotes(notes: MidiNoteEvent[]): MidiNoteEvent[] {
  if (notes.length === 0) return [];
  const minTime = Math.min(...notes.map((n) => n.time));
  return notes.map((n) => ({
    ...n,
    id: `clipboard:${n.id}`,
    time: Number((n.time - minTime).toFixed(6))
  }));
}

const PianoRoll = memo(function PianoRoll({
  clip,
  onUpdateNotes,
  pixelsPerBar,
  beatsPerBar
}: {
  clip: MidiClip;
  onUpdateNotes: (notes: MidiNoteEvent[]) => Promise<void>;
  pixelsPerBar: number;
  beatsPerBar: number;
}) {
  const tool = useTimelineStore((s) => s.editorTool);
  const noteClipboard = useTimelineStore((s) => s.editorNoteClipboard);
  const setNoteClipboard = useTimelineStore((s) => s.setEditorNoteClipboard);

  const [selectedNoteIds, setSelectedNoteIds] = useState<Set<string>>(new Set());
  const [hoveredNoteId, setHoveredNoteId] = useState<string | null>(null);
  /** Live, in-flight notes during a drag/draw — rendered instead of clip.notes while non-null. */
  const [liveOverlay, setLiveOverlay] = useState<MidiNoteEvent[] | null>(null);
  const [marqueeRect, setMarqueeRect] = useState<MarqueeRect | null>(null);

  const pitches = useMemo(
    () => Array.from({ length: PIANO_MIDI_MAX - PIANO_MIDI_MIN + 1 }, (_, i) => PIANO_MIDI_MAX - i),
    []
  );
  const start0 = clipStart0(clip);
  const widthPx = useMemo(
    () => barToX(clip.lengthBars, pixelsPerBar),
    [clip.lengthBars, pixelsPerBar]
  );
  const heightPx = pitches.length * PIANO_ROW_HEIGHT;
  const gridLines = useMemo(
    () => getGridLines(Math.ceil(clip.lengthBars) + 1, pixelsPerBar, beatsPerBar),
    [clip.lengthBars, pixelsPerBar, beatsPerBar]
  );

  const renderedNotes = liveOverlay ?? clip.notes;
  const visibleNotes = useMemo(
    () =>
      clipVisibleNotesFromList(renderedNotes, clip).sort(
        (a, b) => a.time - b.time || a.midi - b.midi
      ),
    [renderedNotes, clip]
  );
  const maxLocalBar = clip.lengthBars - SNAP_BARS * 0.5;
  const scrollRef = useRef<HTMLDivElement | null>(null);
  const gridRef = useRef<HTMLDivElement | null>(null);

  // Re-center on first open of a clip with notes.
  useLayoutEffect(() => {
    const id = requestAnimationFrame(() => {
      const el = scrollRef.current;
      if (!el || el.clientHeight < 32) {
        return;
      }
      const toShow = clipVisibleNotes(clip);
      if (toShow.length === 0) {
        return;
      }
      const midis = toShow.map((n) => clampMidiPiano(n.midi));
      const low = Math.min(...midis);
      const high = Math.max(...midis);
      const mid = (low + high) / 2;
      const centerY = midiToY(mid) + PIANO_ROW_HEIGHT / 2;
      const top = Math.max(0, centerY - el.clientHeight / 2);
      el.scrollTo({ top, left: el.scrollLeft });
    });
    return () => cancelAnimationFrame(id);
    // eslint-disable-next-line react-hooks/exhaustive-deps -- re-center only when opening a different clip
  }, [clip.id]);

  // Drop selection ids that no longer exist in the clip.
  useEffect(() => {
    setSelectedNoteIds((prev) => {
      if (prev.size === 0) return prev;
      const next = new Set<string>();
      for (const id of prev) {
        if (clip.notes.some((n) => n.id === id)) {
          next.add(id);
        }
      }
      return next.size === prev.size ? prev : next;
    });
  }, [clip.notes]);

  const localBarForNote = (note: MidiNoteEvent) => note.time - start0;

  /**
   * Bounding rectangles for every visible note — used by the marquee tool to
   * compute selection by box intersection in screen-relative grid coordinates.
   */
  const noteRects: NoteRect[] = useMemo(
    () =>
      visibleNotes.map((note) => {
        const left = noteXInClip(note, clip, pixelsPerBar);
        const w = Math.max(8, durationToWidth(note.duration, pixelsPerBar));
        const top = midiToY(clampMidiPiano(note.midi));
        return {
          id: note.id,
          left,
          right: left + w,
          top,
          bottom: top + PIANO_ROW_HEIGHT - 2
        };
      }),
    [visibleNotes, clip, pixelsPerBar]
  );

  const clearSelection = useCallback(() => setSelectedNoteIds(new Set()), []);
  const selectSingle = useCallback((id: string) => setSelectedNoteIds(new Set([id])), []);
  const toggleInSelection = useCallback(
    (id: string) =>
      setSelectedNoteIds((prev) => {
        const next = new Set(prev);
        if (next.has(id)) {
          next.delete(id);
        } else {
          next.add(id);
        }
        return next;
      }),
    []
  );
  const selectAll = useCallback(() => {
    setSelectedNoteIds(new Set(clip.notes.map((n) => n.id)));
  }, [clip.notes]);

  const deleteSelection = useCallback(() => {
    if (selectedNoteIds.size === 0) return;
    const remaining = clip.notes.filter((n) => !selectedNoteIds.has(n.id));
    setSelectedNoteIds(new Set());
    void onUpdateNotes(remaining);
  }, [clip.notes, onUpdateNotes, selectedNoteIds]);

  const copySelection = useCallback(() => {
    if (selectedNoteIds.size === 0) return;
    const picked = clip.notes.filter((n) => selectedNoteIds.has(n.id));
    if (picked.length === 0) return;
    setNoteClipboard(normalizeClipboardNotes(picked));
  }, [clip.notes, selectedNoteIds, setNoteClipboard]);

  const cutSelection = useCallback(() => {
    if (selectedNoteIds.size === 0) return;
    const picked = clip.notes.filter((n) => selectedNoteIds.has(n.id));
    if (picked.length === 0) return;
    setNoteClipboard(normalizeClipboardNotes(picked));
    deleteSelection();
  }, [clip.notes, deleteSelection, selectedNoteIds, setNoteClipboard]);

  const pasteAtBar = useCallback(
    (anchorLocalBar: number) => {
      if (noteClipboard.length === 0) return;
      const cap = Math.max(SNAP_BARS, maxLocalBar);
      const pasted: MidiNoteEvent[] = [];
      for (const n of noteClipboard) {
        const newLocal = quantizeBar(Math.max(0, Math.min(cap, anchorLocalBar + n.time)));
        const newId = crypto.randomUUID();
        pasted.push({
          ...n,
          id: newId,
          time: Number((start0 + newLocal).toFixed(6)),
          midi: clampMidiPiano(n.midi)
        });
      }
      const next = [...clip.notes, ...pasted];
      setSelectedNoteIds(new Set(pasted.map((p) => p.id)));
      void onUpdateNotes(next);
    },
    [clip.notes, maxLocalBar, noteClipboard, onUpdateNotes, start0]
  );

  const duplicateSelection = useCallback(() => {
    if (selectedNoteIds.size === 0) return;
    const picked = clip.notes.filter((n) => selectedNoteIds.has(n.id));
    if (picked.length === 0) return;
    const minLocal = Math.min(...picked.map((n) => n.time - start0));
    const maxLocalEnd = Math.max(...picked.map((n) => n.time + n.duration - start0));
    const span = Math.max(SNAP_BARS, maxLocalEnd - minLocal);
    const cap = Math.max(SNAP_BARS, maxLocalBar);
    const dups: MidiNoteEvent[] = picked.map((n) => {
      const local = n.time - start0;
      const targetLocal = quantizeBar(Math.min(cap, local + span));
      return {
        ...n,
        id: crypto.randomUUID(),
        time: Number((start0 + targetLocal).toFixed(6))
      };
    });
    setSelectedNoteIds(new Set(dups.map((d) => d.id)));
    void onUpdateNotes([...clip.notes, ...dups]);
  }, [clip.notes, maxLocalBar, onUpdateNotes, selectedNoteIds, start0]);

  // Keyboard shortcuts: delete, select all, copy/cut/paste, duplicate, tool keys.
  useEffect(() => {
    const handleKeyDown = (event: KeyboardEvent) => {
      const target = event.target as HTMLElement | null;
      const isEditingTarget =
        target instanceof HTMLTextAreaElement ||
        target instanceof HTMLInputElement ||
        target?.isContentEditable;
      if (isEditingTarget) return;

      const meta = event.metaKey || event.ctrlKey;
      const key = event.key.toLowerCase();

      if (key === 'backspace' || key === 'delete') {
        if (selectedNoteIds.size > 0) {
          event.preventDefault();
          deleteSelection();
        }
        return;
      }

      if (meta && key === 'a') {
        event.preventDefault();
        selectAll();
        return;
      }

      if (meta && key === 'c') {
        event.preventDefault();
        copySelection();
        return;
      }

      if (meta && key === 'x') {
        event.preventDefault();
        cutSelection();
        return;
      }

      if (meta && key === 'v') {
        event.preventDefault();
        // Paste at start of clip (stable, predictable). Selection follows.
        pasteAtBar(0);
        return;
      }

      if (meta && key === 'd') {
        event.preventDefault();
        duplicateSelection();
        return;
      }
    };
    window.addEventListener('keydown', handleKeyDown);
    return () => window.removeEventListener('keydown', handleKeyDown);
  }, [
    copySelection,
    cutSelection,
    deleteSelection,
    duplicateSelection,
    pasteAtBar,
    selectAll,
    selectedNoteIds.size
  ]);

  const startGroupDrag = (
    event: ReactPointerEvent<HTMLButtonElement>,
    note: MidiNoteEvent
  ) => {
    event.preventDefault();
    event.stopPropagation();

    // Make sure the clicked note is part of the selection. If shift was held,
    // toggle membership; otherwise, if not yet selected, replace selection.
    let selection = new Set(selectedNoteIds);
    if (event.shiftKey) {
      if (selection.has(note.id)) {
        selection.delete(note.id);
      } else {
        selection.add(note.id);
      }
    } else if (!selection.has(note.id)) {
      selection = new Set([note.id]);
    }
    setSelectedNoteIds(selection);
    if (selection.size === 0) return;

    const startX = event.clientX;
    const startY = event.clientY;
    const groupIds = new Set(selection);
    const groupNotes = clip.notes.filter((n) => groupIds.has(n.id));
    const minLocal = Math.min(...groupNotes.map((n) => n.time - start0));
    const maxLocalEnd = Math.max(
      ...groupNotes.map((n) => n.time + n.duration - start0)
    );
    const minMidi = Math.min(...groupNotes.map((n) => n.midi));
    const maxMidi = Math.max(...groupNotes.map((n) => n.midi));

    let lastPreviewMidi = note.midi;
    playNotePreview(note.midi, note.duration);

    const handlePointerMove = (moveEvent: PointerEvent) => {
      const deltaLocal = (moveEvent.clientX - startX) / pixelsPerBar;
      const deltaPitch = Math.round((moveEvent.clientY - startY) / PIANO_ROW_HEIGHT);

      // Clamp so the group doesn't slide outside the clip bounds or MIDI range.
      const minDeltaLocal = -minLocal;
      const maxDeltaLocal = clip.lengthBars - maxLocalEnd;
      const clampedDeltaLocal = Math.max(
        minDeltaLocal,
        Math.min(maxDeltaLocal, quantizeBar(deltaLocal))
      );

      const minDeltaPitch = PIANO_MIDI_MIN - minMidi;
      const maxDeltaPitch = PIANO_MIDI_MAX - maxMidi;
      const clampedDeltaPitch = Math.max(
        minDeltaPitch,
        Math.min(maxDeltaPitch, -deltaPitch)
      );

      const nextMidiForAnchor = clampMidiPiano(note.midi + clampedDeltaPitch);
      if (nextMidiForAnchor !== lastPreviewMidi) {
        playNotePreview(nextMidiForAnchor, note.duration);
        lastPreviewMidi = nextMidiForAnchor;
      }

      const nextNotes = clip.notes.map((c) => {
        if (!groupIds.has(c.id)) return c;
        const nextMidi = clampMidiPiano(c.midi + clampedDeltaPitch);
        const nextLocal = c.time - start0 + clampedDeltaLocal;
        const nextTime = Number((start0 + nextLocal).toFixed(6));
        return {
          ...c,
          midi: nextMidi,
          pitch: Tone.Frequency(nextMidi, 'midi').toNote(),
          time: nextTime
        };
      });
      setLiveOverlay(nextNotes);
    };

    const handlePointerUp = () => {
      window.removeEventListener('pointermove', handlePointerMove);
      window.removeEventListener('pointerup', handlePointerUp);
      setLiveOverlay((overlay) => {
        if (overlay) {
          void onUpdateNotes(overlay);
        }
        return null;
      });
    };

    window.addEventListener('pointermove', handlePointerMove);
    window.addEventListener('pointerup', handlePointerUp);
  };

  const startResize = (
    event: ReactPointerEvent<HTMLButtonElement>,
    note: MidiNoteEvent
  ) => {
    event.preventDefault();
    event.stopPropagation();
    selectSingle(note.id);
    const startX = event.clientX;
    const startDur = note.duration;
    const startL = localBarForNote(note);

    const handlePointerMove = (moveEvent: PointerEvent) => {
      const d = (moveEvent.clientX - startX) / pixelsPerBar;
      const nextD = Math.max(SNAP_BARS, quantizeBar(startDur + d));
      const cap = Math.max(SNAP_BARS, maxLocalBar - startL);
      const dur = Math.min(nextD, cap);
      const next = clip.notes.map((c) =>
        c.id === note.id ? { ...c, duration: Number(dur.toFixed(4)) } : c
      );
      setLiveOverlay(next);
    };

    const handlePointerUp = () => {
      window.removeEventListener('pointermove', handlePointerMove);
      window.removeEventListener('pointerup', handlePointerUp);
      setLiveOverlay((overlay) => {
        if (overlay) {
          void onUpdateNotes(overlay);
        }
        return null;
      });
    };

    window.addEventListener('pointermove', handlePointerMove);
    window.addEventListener('pointerup', handlePointerUp);
  };

  const startPencilDraw = (
    event: ReactPointerEvent<HTMLDivElement>,
    localBar: number,
    midi: number
  ) => {
    event.preventDefault();
    event.stopPropagation();
    const startX = event.clientX;
    const startLocal = quantizeBar(localBar);
    const draft = buildPencilNote(clip, startLocal, midi, SNAP_BARS);
    selectSingle(draft.id);
    playNotePreview(midi, 0.2);
    setLiveOverlay([...clip.notes, draft]);

    const handlePointerMove = (moveEvent: PointerEvent) => {
      const dx = moveEvent.clientX - startX;
      const targetDur = SNAP_BARS + dx / pixelsPerBar;
      const cap = Math.max(SNAP_BARS, maxLocalBar - startLocal);
      const dur = Math.max(SNAP_BARS, Math.min(cap, quantizeBar(targetDur)));
      setLiveOverlay((prev) => {
        if (!prev) return prev;
        return prev.map((n) =>
          n.id === draft.id ? { ...n, duration: Number(dur.toFixed(6)) } : n
        );
      });
    };

    const handlePointerUp = () => {
      window.removeEventListener('pointermove', handlePointerMove);
      window.removeEventListener('pointerup', handlePointerUp);
      setLiveOverlay((overlay) => {
        if (overlay) {
          void onUpdateNotes(overlay);
        }
        return null;
      });
    };

    window.addEventListener('pointermove', handlePointerMove);
    window.addEventListener('pointerup', handlePointerUp);
  };

  const startMarquee = (event: ReactPointerEvent<HTMLDivElement>) => {
    if (!gridRef.current) return;
    event.preventDefault();
    event.stopPropagation();
    const bounds = gridRef.current.getBoundingClientRect();
    const x0 = event.clientX - bounds.left;
    const y0 = event.clientY - bounds.top;
    const baseSelection = event.shiftKey ? new Set(selectedNoteIds) : new Set<string>();
    setMarqueeRect({ x0, y0, x1: x0, y1: y0 });

    const handlePointerMove = (moveEvent: PointerEvent) => {
      if (!gridRef.current) return;
      const b = gridRef.current.getBoundingClientRect();
      const x1 = moveEvent.clientX - b.left;
      const y1 = moveEvent.clientY - b.top;
      const next: MarqueeRect = { x0, y0, x1, y1 };
      setMarqueeRect(next);
      const inMarquee = selectionFromMarquee(next, noteRects);
      const merged = new Set(baseSelection);
      for (const id of inMarquee) merged.add(id);
      setSelectedNoteIds(merged);
    };

    const handlePointerUp = () => {
      window.removeEventListener('pointermove', handlePointerMove);
      window.removeEventListener('pointerup', handlePointerUp);
      setMarqueeRect(null);
    };

    window.addEventListener('pointermove', handlePointerMove);
    window.addEventListener('pointerup', handlePointerUp);
  };

  const eraseUnderPointer = (clientX: number, clientY: number, idsRemoved: Set<string>) => {
    if (!gridRef.current) return;
    const b = gridRef.current.getBoundingClientRect();
    const x = clientX - b.left;
    const y = clientY - b.top;
    for (const r of noteRects) {
      if (idsRemoved.has(r.id)) continue;
      if (x >= r.left && x <= r.right && y >= r.top && y <= r.bottom) {
        idsRemoved.add(r.id);
      }
    }
  };

  const startEraserDrag = (event: ReactPointerEvent<HTMLDivElement>) => {
    event.preventDefault();
    event.stopPropagation();
    const idsRemoved = new Set<string>();
    eraseUnderPointer(event.clientX, event.clientY, idsRemoved);

    const handlePointerMove = (moveEvent: PointerEvent) => {
      eraseUnderPointer(moveEvent.clientX, moveEvent.clientY, idsRemoved);
    };
    const handlePointerUp = () => {
      window.removeEventListener('pointermove', handlePointerMove);
      window.removeEventListener('pointerup', handlePointerUp);
      if (idsRemoved.size === 0) return;
      const remaining = clip.notes.filter((n) => !idsRemoved.has(n.id));
      setSelectedNoteIds((prev) => {
        if (prev.size === 0) return prev;
        const next = new Set<string>();
        for (const id of prev) if (!idsRemoved.has(id)) next.add(id);
        return next;
      });
      void onUpdateNotes(remaining);
    };
    window.addEventListener('pointermove', handlePointerMove);
    window.addEventListener('pointerup', handlePointerUp);
  };

  const handleGridPointerDown = (event: ReactPointerEvent<HTMLDivElement>) => {
    if (event.target !== event.currentTarget) return;
    if (event.button !== 0) return;

    const b = event.currentTarget.getBoundingClientRect();
    const localX = Math.max(0, event.clientX - b.left);
    const localY = Math.max(0, event.clientY - b.top);
    const localBar = quantizeBar(Math.min(maxLocalBar, localX / pixelsPerBar));
    const rowI = Math.floor(localY / PIANO_ROW_HEIGHT);
    const midi = pitches[rowI];

    switch (tool) {
      case 'pointer': {
        if (!event.shiftKey) clearSelection();
        return;
      }
      case 'pencil': {
        if (typeof midi !== 'number') return;
        startPencilDraw(event, localBar, midi);
        return;
      }
      case 'marquee': {
        startMarquee(event);
        return;
      }
      case 'eraser': {
        startEraserDrag(event);
        return;
      }
    }
  };

  const updateNoteVelocity = (noteId: string, velocity: number) => {
    const clamped = Math.max(1, Math.min(127, Math.round(velocity)));
    const next = clip.notes.map((n) => (n.id === noteId ? { ...n, velocity: clamped } : n));
    void onUpdateNotes(next);
  };

  const gridW = Math.max(2400, widthPx);

  const clipPreviewLocalBar = useAppStore((s) =>
    s.audioState.clipPreviewClipId === clip.id ? s.audioState.currentPlayhead : null
  );
  const playheadLeftPx =
    clipPreviewLocalBar === null
      ? null
      : barToX(Math.min(Math.max(0, clipPreviewLocalBar), clip.lengthBars), pixelsPerBar);

  useEffect(() => {
    if (clipPreviewLocalBar === null || playheadLeftPx === null || !scrollRef.current) {
      return;
    }
    const el = scrollRef.current;
    const pianoW = 80;
    const margin = 96;
    const playheadScrollX = pianoW + playheadLeftPx;
    if (playheadScrollX < el.scrollLeft + margin) {
      el.scrollLeft = Math.max(0, playheadScrollX - margin);
    } else if (playheadScrollX > el.scrollLeft + el.clientWidth - margin) {
      el.scrollLeft = playheadScrollX - el.clientWidth + margin;
    }
  }, [clipPreviewLocalBar, playheadLeftPx]);

  const gridCursor: string = (() => {
    switch (tool) {
      case 'pencil':
        return 'crosshair';
      case 'eraser':
        return 'cell';
      case 'marquee':
        return 'crosshair';
      default:
        return 'default';
    }
  })();

  return (
    <div ref={scrollRef} className="h-full min-h-0 w-full overflow-auto" style={{ background: surface.s1 }}>
      <div className="flex flex-col" style={{ width: 80 + gridW, minWidth: '100%' }}>
        <div className="flex">
        <div
          className="sticky left-0 z-20 w-20 shrink-0 border-r"
          style={{
            height: heightPx,
            borderColor: surface.hairlineStrong,
            background: surface.s0,
            boxShadow: '2px 0 8px rgba(0,0,0,0.25)'
          }}
        >
          {pitches.map((pitch) => {
            const noteName = Tone.Frequency(pitch, 'midi').toNote();
            const isC = noteName.startsWith('C') && !noteName.startsWith('C#');
            const isSharp = noteName.includes('#');
            return (
              <div
                key={pitch}
                className="relative flex w-full items-center border-b pl-1.5 pr-1 text-[10.5px] leading-none"
                style={{
                  height: PIANO_ROW_HEIGHT,
                  borderColor: 'rgba(0,0,0,0.35)',
                  background: isSharp ? '#171b22' : '#1f2630',
                  color: isC ? text.secondary : text.faint,
                  fontFamily: typography.mono,
                  fontVariantNumeric: 'tabular-nums'
                }}
              >
                {isC ? noteName : ''}
              </div>
            );
          })}
        </div>
        <div
          ref={gridRef}
          className="relative shrink-0"
          style={{
            width: gridW,
            height: heightPx,
            backgroundColor: ED_GRID_BG,
            backgroundImage: `repeating-linear-gradient(to bottom, transparent 0, transparent ${PIANO_ROW_HEIGHT - 1}px, rgba(255,255,255,0.04) ${PIANO_ROW_HEIGHT - 1}px, rgba(255,255,255,0.04) ${PIANO_ROW_HEIGHT}px)`,
            cursor: gridCursor,
            touchAction: 'none'
          }}
          onPointerDown={handleGridPointerDown}
        >
          {gridLines.map((line) => (
            <div
              key={`${line.type}-${line.x.toFixed(2)}`}
              className="pointer-events-none absolute top-0 bottom-0 w-px"
              style={{
                left: line.x,
                backgroundColor: line.type === 'bar' ? 'rgba(255,255,255,0.08)' : 'rgba(255,255,255,0.04)'
              }}
            />
          ))}
          {playheadLeftPx !== null ? (
            <div
              className="pointer-events-none absolute top-0 bottom-0 z-[6]"
              style={{
                left: playheadLeftPx,
                width: 1,
                background: accent.blueBright,
                boxShadow: `0 0 3px ${hexToRgba(accent.blueBright, 0.35)}`
              }}
              aria-hidden
            />
          ) : null}
          {visibleNotes.map((note) => {
            const left = noteXInClip(note, clip, pixelsPerBar);
            const w = Math.max(8, durationToWidth(note.duration, pixelsPerBar));
            const top = midiToY(clampMidiPiano(note.midi));
            const selected = selectedNoteIds.has(note.id);
            const velMix = Math.min(1, Math.max(0, note.velocity / 127));
            const face = `rgba(175, 186, 202, ${(0.32 + velMix * 0.28).toFixed(2)})`;
            const noteCursor =
              tool === 'pencil'
                ? 'move'
                : tool === 'eraser'
                  ? 'cell'
                  : tool === 'marquee'
                    ? 'crosshair'
                    : 'move';
            return (
              <div
                key={note.id}
                className="absolute rounded-[2px] border transition-colors"
                style={{
                  left,
                  top,
                  width: w,
                  height: PIANO_ROW_HEIGHT - 2,
                  opacity: noteOpacityFromVelocity(note.velocity),
                  backgroundColor: selected ? hexToRgba(accent.blueBright, 0.42) : face,
                  borderColor: selected
                    ? accent.blue
                    : hoveredNoteId === note.id
                      ? ED_NOTE_BORDER_HOVER
                      : ED_NOTE_BORDER,
                  boxShadow: selected
                    ? `inset 0 1px 0 ${hexToRgba('#ffffff', 0.08)}`
                    : `inset 0 1px 0 ${hexToRgba('#ffffff', 0.06)}`
                }}
                onPointerEnter={() => setHoveredNoteId(note.id)}
                onPointerLeave={() => setHoveredNoteId((id) => (id === note.id ? null : id))}
              >
                <button
                  type="button"
                  className="absolute inset-0 rounded-[3px]"
                  style={{ cursor: noteCursor }}
                  onClick={(e) => {
                    e.stopPropagation();
                  }}
                  onPointerDown={(e) => {
                    if (tool === 'eraser') {
                      e.stopPropagation();
                      e.preventDefault();
                      const remaining = clip.notes.filter((n) => n.id !== note.id);
                      setSelectedNoteIds((prev) => {
                        if (!prev.has(note.id)) return prev;
                        const next = new Set(prev);
                        next.delete(note.id);
                        return next;
                      });
                      void onUpdateNotes(remaining);
                      return;
                    }
                    if (tool === 'marquee') {
                      // Let marquee start from the grid background; pass through.
                      return;
                    }
                    // pointer + pencil both drag-move existing notes
                    startGroupDrag(e, note);
                  }}
                />
                {/* Resize handle is only meaningful for pointer / pencil tools. */}
                {(tool === 'pointer' || tool === 'pencil') ? (
                  <button
                    type="button"
                    className="absolute inset-y-0 right-0 w-2 min-w-[8px] cursor-ew-resize rounded-r-[3px]"
                    style={{ background: 'rgba(0,0,0,0.25)' }}
                    onPointerDown={(e) => startResize(e, note)}
                  />
                ) : null}
              </div>
            );
          })}
          {marqueeRect ? (
            <div
              className="pointer-events-none absolute"
              style={{
                left: Math.min(marqueeRect.x0, marqueeRect.x1),
                top: Math.min(marqueeRect.y0, marqueeRect.y1),
                width: Math.abs(marqueeRect.x1 - marqueeRect.x0),
                height: Math.abs(marqueeRect.y1 - marqueeRect.y0),
                border: `1px solid ${hexToRgba(accent.blueBright, 0.85)}`,
                background: hexToRgba(accent.blue, 0.12)
              }}
              aria-hidden
            />
          ) : null}
        </div>
        </div>
        {/* Velocity lane */}
        <div className="flex border-t" style={{ borderColor: surface.hairlineStrong }}>
          <div
            className="sticky left-0 z-20 w-20 shrink-0 border-r flex flex-col items-center justify-center text-[9px] uppercase tracking-[0.2em]"
            style={{
              height: VELOCITY_LANE_HEIGHT,
              borderColor: surface.hairlineStrong,
              background: surface.s0,
              color: text.muted,
              fontFamily: typography.label
            }}
          >
            <span>Velocity</span>
            <span className="mt-0.5" style={{ color: text.faint }}>
              1-127
            </span>
          </div>
          <div
            className="relative shrink-0"
            style={{
              width: gridW,
              height: VELOCITY_LANE_HEIGHT,
              background: surface.s0
            }}
          >
            {gridLines.map((line) => (
              <div
                key={`vel-${line.type}-${line.x.toFixed(2)}`}
                className="pointer-events-none absolute top-0 bottom-0 w-px"
                style={{
                  left: line.x,
                  background: line.type === 'bar' ? 'rgba(255,255,255,0.07)' : 'rgba(255,255,255,0.03)'
                }}
              />
            ))}
            {visibleNotes.map((note) => {
              const left = noteXInClip(note, clip, pixelsPerBar);
              const selected = selectedNoteIds.has(note.id);
              const heightPxBar = Math.max(2, (note.velocity / 127) * (VELOCITY_LANE_HEIGHT - 16));
              return (
                <div
                  key={`vel-${note.id}`}
                  className="absolute bottom-0"
                  style={{ left, width: 6 }}
                >
                  <div
                    className="absolute bottom-0 rounded-[1px]"
                    style={{
                      width: 6,
                      height: heightPxBar,
                      background: selected ? accent.blueBright : 'rgba(148,163,184,0.75)',
                      boxShadow: 'none'
                    }}
                  />
                  <button
                    type="button"
                    title={`Velocity ${note.velocity}`}
                    className="absolute inset-x-0 bottom-0 h-full cursor-ns-resize"
                    style={{ width: 14, marginLeft: -4 }}
                    onPointerDown={(event) => {
                      event.preventDefault();
                      event.stopPropagation();
                      selectSingle(note.id);
                      const startY = event.clientY;
                      const startVel = note.velocity;
                      const onMove = (moveEvent: PointerEvent) => {
                        const dy = startY - moveEvent.clientY;
                        const next = startVel + Math.round(dy * 1.6);
                        updateNoteVelocity(note.id, next);
                      };
                      const onUp = () => {
                        window.removeEventListener('pointermove', onMove);
                        window.removeEventListener('pointerup', onUp);
                      };
                      window.addEventListener('pointermove', onMove);
                      window.addEventListener('pointerup', onUp);
                    }}
                  />
                </div>
              );
            })}
          </div>
        </div>
      </div>
    </div>
  );
});

const DrumRoll = memo(function DrumRoll({
  clip,
  onUpdateNotes,
  pixelsPerBar,
  beatsPerBar
}: {
  clip: MidiClip;
  onUpdateNotes: (notes: MidiNoteEvent[]) => Promise<void>;
  pixelsPerBar: number;
  beatsPerBar: number;
}) {
  const tool = useTimelineStore((s) => s.editorTool);
  const noteClipboard = useTimelineStore((s) => s.editorNoteClipboard);
  const setNoteClipboard = useTimelineStore((s) => s.setEditorNoteClipboard);

  const [selectedIds, setSelectedIds] = useState<Set<string>>(new Set());
  const [hoveredId, setHoveredId] = useState<string | null>(null);
  const [marqueeRect, setMarqueeRect] = useState<MarqueeRect | null>(null);

  const rows = useMemo(
    () => [
      ...DEFAULT_DRUM_LANE_MIDIS.map((midi) => ({ midi, name: `GM ${midi}`, fixed: true as const })),
      { midi: -1, name: 'Other', fixed: false as const }
    ],
    []
  );
  const rowForMidi = (midi: number) => {
    const inOrder = (DEFAULT_DRUM_LANE_MIDIS as number[]).indexOf(midi);
    if (inOrder >= 0) {
      return inOrder;
    }
    return DRUM_OTHER_ROW;
  };
  const start0 = clipStart0(clip);
  const widthPx = useMemo(
    () => barToX(clip.lengthBars, pixelsPerBar),
    [clip.lengthBars, pixelsPerBar]
  );
  const h = rows.length * PIANO_ROW_HEIGHT;
  const gridLines = useMemo(
    () => getGridLines(Math.ceil(clip.lengthBars) + 1, pixelsPerBar, beatsPerBar),
    [clip.lengthBars, pixelsPerBar, beatsPerBar]
  );
  const vis = useMemo(() => clipVisibleNotes(clip), [clip]);
  const maxL = clip.lengthBars - 0.001;
  const drumLaneW = 160;
  const gridWDrum = Math.max(2400, widthPx);
  const scrollRefDrum = useRef<HTMLDivElement | null>(null);
  const drumGridRef = useRef<HTMLDivElement | null>(null);

  const noteRects: NoteRect[] = useMemo(
    () =>
      vis.map((note) => {
        const row = rowForMidi(note.midi);
        const top = drumYFromRow(row, PIANO_ROW_HEIGHT);
        const left = noteXInClip(note, clip, pixelsPerBar);
        const w = Math.max(3, durationToWidth(note.duration, pixelsPerBar));
        return {
          id: note.id,
          left,
          right: left + w,
          top: top + 1,
          bottom: top + 1 + PIANO_ROW_HEIGHT - 2
        };
      }),
    [vis, clip, pixelsPerBar]
  );

  const clearSelection = useCallback(() => setSelectedIds(new Set()), []);
  const selectAll = useCallback(() => {
    setSelectedIds(new Set(clip.notes.map((n) => n.id)));
  }, [clip.notes]);
  const deleteSelection = useCallback(() => {
    if (selectedIds.size === 0) return;
    const remaining = clip.notes.filter((n) => !selectedIds.has(n.id));
    setSelectedIds(new Set());
    void onUpdateNotes(remaining);
  }, [clip.notes, onUpdateNotes, selectedIds]);
  const copySelection = useCallback(() => {
    if (selectedIds.size === 0) return;
    const picked = clip.notes.filter((n) => selectedIds.has(n.id));
    if (picked.length === 0) return;
    setNoteClipboard(normalizeClipboardNotes(picked));
  }, [clip.notes, selectedIds, setNoteClipboard]);
  const cutSelection = useCallback(() => {
    if (selectedIds.size === 0) return;
    const picked = clip.notes.filter((n) => selectedIds.has(n.id));
    if (picked.length === 0) return;
    setNoteClipboard(normalizeClipboardNotes(picked));
    deleteSelection();
  }, [clip.notes, deleteSelection, selectedIds, setNoteClipboard]);
  const pasteAtBar = useCallback(
    (anchorLocalBar: number) => {
      if (noteClipboard.length === 0) return;
      const cap = Math.max(SNAP_BARS, maxL);
      const pasted: MidiNoteEvent[] = [];
      for (const n of noteClipboard) {
        const newLocal = quantizeBar(Math.max(0, Math.min(cap, anchorLocalBar + n.time)));
        pasted.push({
          ...n,
          id: crypto.randomUUID(),
          time: Number((start0 + newLocal).toFixed(6))
        });
      }
      setSelectedIds(new Set(pasted.map((p) => p.id)));
      void onUpdateNotes([...clip.notes, ...pasted]);
    },
    [clip.notes, maxL, noteClipboard, onUpdateNotes, start0]
  );
  const duplicateSelection = useCallback(() => {
    if (selectedIds.size === 0) return;
    const picked = clip.notes.filter((n) => selectedIds.has(n.id));
    if (picked.length === 0) return;
    const minLocal = Math.min(...picked.map((n) => n.time - start0));
    const maxLocalEnd = Math.max(...picked.map((n) => n.time + n.duration - start0));
    const span = Math.max(SNAP_BARS, maxLocalEnd - minLocal);
    const cap = Math.max(SNAP_BARS, maxL);
    const dups: MidiNoteEvent[] = picked.map((n) => {
      const local = n.time - start0;
      const targetLocal = quantizeBar(Math.min(cap, local + span));
      return {
        ...n,
        id: crypto.randomUUID(),
        time: Number((start0 + targetLocal).toFixed(6))
      };
    });
    setSelectedIds(new Set(dups.map((d) => d.id)));
    void onUpdateNotes([...clip.notes, ...dups]);
  }, [clip.notes, maxL, onUpdateNotes, selectedIds, start0]);

  useEffect(() => {
    setSelectedIds((prev) => {
      if (prev.size === 0) return prev;
      const next = new Set<string>();
      for (const id of prev) {
        if (clip.notes.some((n) => n.id === id)) {
          next.add(id);
        }
      }
      return next.size === prev.size ? prev : next;
    });
  }, [clip.notes]);

  useEffect(() => {
    const handleKeyDown = (event: KeyboardEvent) => {
      const target = event.target as HTMLElement | null;
      const isEditingTarget =
        target instanceof HTMLTextAreaElement ||
        target instanceof HTMLInputElement ||
        target?.isContentEditable;
      if (isEditingTarget) return;

      const meta = event.metaKey || event.ctrlKey;
      const key = event.key.toLowerCase();

      if (key === 'backspace' || key === 'delete') {
        if (selectedIds.size > 0) {
          event.preventDefault();
          deleteSelection();
        }
        return;
      }
      if (meta && key === 'a') {
        event.preventDefault();
        selectAll();
        return;
      }
      if (meta && key === 'c') {
        event.preventDefault();
        copySelection();
        return;
      }
      if (meta && key === 'x') {
        event.preventDefault();
        cutSelection();
        return;
      }
      if (meta && key === 'v') {
        event.preventDefault();
        pasteAtBar(0);
        return;
      }
      if (meta && key === 'd') {
        event.preventDefault();
        duplicateSelection();
        return;
      }
    };
    window.addEventListener('keydown', handleKeyDown);
    return () => window.removeEventListener('keydown', handleKeyDown);
  }, [
    copySelection,
    cutSelection,
    deleteSelection,
    duplicateSelection,
    pasteAtBar,
    selectAll,
    selectedIds.size
  ]);

  const clipPreviewLocalBarDrum = useAppStore((s) =>
    s.audioState.clipPreviewClipId === clip.id ? s.audioState.currentPlayhead : null
  );
  const playheadLeftPxDrum =
    clipPreviewLocalBarDrum === null
      ? null
      : barToX(Math.min(Math.max(0, clipPreviewLocalBarDrum), clip.lengthBars), pixelsPerBar);

  useEffect(() => {
    if (clipPreviewLocalBarDrum === null || playheadLeftPxDrum === null || !scrollRefDrum.current) {
      return;
    }
    const el = scrollRefDrum.current;
    const margin = 96;
    const playheadScrollX = drumLaneW + playheadLeftPxDrum;
    if (playheadScrollX < el.scrollLeft + margin) {
      el.scrollLeft = Math.max(0, playheadScrollX - margin);
    } else if (playheadScrollX > el.scrollLeft + el.clientWidth - margin) {
      el.scrollLeft = playheadScrollX - el.clientWidth + margin;
    }
  }, [clipPreviewLocalBarDrum, playheadLeftPxDrum, drumLaneW]);

  const startMarquee = (event: ReactPointerEvent<HTMLDivElement>) => {
    if (!drumGridRef.current) return;
    event.preventDefault();
    event.stopPropagation();
    const bounds = drumGridRef.current.getBoundingClientRect();
    const x0 = event.clientX - bounds.left;
    const y0 = event.clientY - bounds.top;
    const baseSelection = event.shiftKey ? new Set(selectedIds) : new Set<string>();
    setMarqueeRect({ x0, y0, x1: x0, y1: y0 });

    const handlePointerMove = (moveEvent: PointerEvent) => {
      if (!drumGridRef.current) return;
      const b = drumGridRef.current.getBoundingClientRect();
      const x1 = moveEvent.clientX - b.left;
      const y1 = moveEvent.clientY - b.top;
      const next: MarqueeRect = { x0, y0, x1, y1 };
      setMarqueeRect(next);
      const inMarquee = selectionFromMarquee(next, noteRects);
      const merged = new Set(baseSelection);
      for (const id of inMarquee) merged.add(id);
      setSelectedIds(merged);
    };

    const handlePointerUp = () => {
      window.removeEventListener('pointermove', handlePointerMove);
      window.removeEventListener('pointerup', handlePointerUp);
      setMarqueeRect(null);
    };

    window.addEventListener('pointermove', handlePointerMove);
    window.addEventListener('pointerup', handlePointerUp);
  };

  const eraseUnderPointer = (clientX: number, clientY: number, idsRemoved: Set<string>) => {
    if (!drumGridRef.current) return;
    const b = drumGridRef.current.getBoundingClientRect();
    const x = clientX - b.left;
    const y = clientY - b.top;
    for (const r of noteRects) {
      if (idsRemoved.has(r.id)) continue;
      if (x >= r.left && x <= r.right && y >= r.top && y <= r.bottom) {
        idsRemoved.add(r.id);
      }
    }
  };

  const startEraserDrag = (event: ReactPointerEvent<HTMLDivElement>) => {
    event.preventDefault();
    event.stopPropagation();
    const idsRemoved = new Set<string>();
    eraseUnderPointer(event.clientX, event.clientY, idsRemoved);

    const handlePointerMove = (moveEvent: PointerEvent) => {
      eraseUnderPointer(moveEvent.clientX, moveEvent.clientY, idsRemoved);
    };
    const handlePointerUp = () => {
      window.removeEventListener('pointermove', handlePointerMove);
      window.removeEventListener('pointerup', handlePointerUp);
      if (idsRemoved.size === 0) return;
      const remaining = clip.notes.filter((n) => !idsRemoved.has(n.id));
      setSelectedIds((prev) => {
        if (prev.size === 0) return prev;
        const next = new Set<string>();
        for (const id of prev) if (!idsRemoved.has(id)) next.add(id);
        return next;
      });
      void onUpdateNotes(remaining);
    };
    window.addEventListener('pointermove', handlePointerMove);
    window.addEventListener('pointerup', handlePointerUp);
  };

  const handleGridPointerDown = (event: ReactPointerEvent<HTMLDivElement>) => {
    if (event.target !== event.currentTarget) return;
    if (event.button !== 0) return;

    const b = event.currentTarget.getBoundingClientRect();
    const lx = Math.max(0, event.clientX - b.left);
    const ly = Math.max(0, event.clientY - b.top);
    const localB = quantizeBar(Math.min(maxL, lx / pixelsPerBar));
    const ri = Math.min(rows.length - 1, Math.floor(ly / PIANO_ROW_HEIGHT));

    switch (tool) {
      case 'pointer': {
        if (!event.shiftKey) clearSelection();
        return;
      }
      case 'pencil': {
        if (ri === rows.length - 1) return; // 'Other' row is read-only
        const midi = DEFAULT_DRUM_LANE_MIDIS[ri] ?? 36;
        const t = start0 + localB;
        if (!Number.isFinite(t)) return;
        const n = buildDrumNote(midi, t);
        setSelectedIds(new Set([n.id]));
        playNotePreview(midi, 0.1);
        void onUpdateNotes([...clip.notes, n]);
        return;
      }
      case 'marquee': {
        startMarquee(event);
        return;
      }
      case 'eraser': {
        startEraserDrag(event);
        return;
      }
    }
  };

  const gridCursor: string = (() => {
    switch (tool) {
      case 'pencil':
        return 'crosshair';
      case 'eraser':
        return 'cell';
      case 'marquee':
        return 'crosshair';
      default:
        return 'default';
    }
  })();

  return (
    <div
      ref={scrollRefDrum}
      className="h-full min-h-0 w-full overflow-auto"
      style={{ background: surface.s1 }}
    >
      <div className="flex" style={{ width: drumLaneW + gridWDrum, minWidth: '100%' }}>
        <div
          className="sticky left-0 z-20 shrink-0 border-r"
          style={{
            width: drumLaneW,
            height: h,
            borderColor: surface.hairlineStrong,
            background: surface.s0,
            boxShadow: '2px 0 8px rgba(0,0,0,0.25)'
          }}
        >
          {rows.map((r, rowIndex) => {
            const key = r.fixed ? `m-${r.midi}` : 'other';
            const rowTone = rowIndex % 2 === 0 ? '#1f2630' : '#1a2028';
            return (
              <div
                key={key}
                className="flex w-full items-center border-b px-2 text-[11px] leading-snug"
                style={{
                  height: PIANO_ROW_HEIGHT,
                  borderColor: 'rgba(0,0,0,0.35)',
                  background: rowTone,
                  color: text.muted
                }}
              >
                {r.fixed
                  ? `${Tone.Frequency(r.midi, 'midi').toNote()} · ${DRUM_LANE_NAMES[r.midi] ?? r.midi}`
                  : 'Other (GM)'}
              </div>
            );
          })}
        </div>
        <div
          ref={drumGridRef}
          className="relative shrink-0"
          style={{
            width: gridWDrum,
            height: h,
            backgroundColor: ED_GRID_BG,
            backgroundImage: `repeating-linear-gradient(to bottom, transparent 0, transparent ${PIANO_ROW_HEIGHT - 1}px, rgba(255,255,255,0.04) ${PIANO_ROW_HEIGHT - 1}px, rgba(255,255,255,0.04) ${PIANO_ROW_HEIGHT}px)`,
            cursor: gridCursor,
            touchAction: 'none'
          }}
          onPointerDown={handleGridPointerDown}
        >
          {gridLines.map((line) => (
            <div
              key={`d-${line.type}-${line.x.toFixed(2)}`}
              className="pointer-events-none absolute top-0 bottom-0 w-px"
                style={{
                left: line.x,
                backgroundColor: line.type === 'bar' ? 'rgba(255,255,255,0.08)' : 'rgba(255,255,255,0.04)'
              }}
            />
          ))}
          {playheadLeftPxDrum !== null ? (
            <div
              className="pointer-events-none absolute top-0 bottom-0 z-[6]"
              style={{
                left: playheadLeftPxDrum,
                width: 1,
                background: accent.blueBright,
                boxShadow: `0 0 3px ${hexToRgba(accent.blueBright, 0.35)}`
              }}
              aria-hidden
            />
          ) : null}
          {vis.map((note) => {
            const row = rowForMidi(note.midi);
            const top = drumYFromRow(row, PIANO_ROW_HEIGHT);
            const left = noteXInClip(note, clip, pixelsPerBar);
            const w = Math.max(3, durationToWidth(note.duration, pixelsPerBar));
            const selected = selectedIds.has(note.id);
            const velMix = Math.min(1, Math.max(0, note.velocity / 127));
            const face = `rgba(175, 186, 202, ${(0.34 + velMix * 0.28).toFixed(2)})`;
            return (
              <div
                key={note.id}
                className="absolute rounded-[2px] border transition-colors"
                style={{
                  left,
                  top: top + 1,
                  width: w,
                  height: PIANO_ROW_HEIGHT - 2,
                  opacity: noteOpacityFromVelocity(note.velocity),
                  backgroundColor: selected ? hexToRgba(accent.blueBright, 0.42) : face,
                  borderColor: selected
                    ? accent.blue
                    : hoveredId === note.id
                      ? ED_NOTE_BORDER_HOVER
                      : ED_NOTE_BORDER,
                  boxShadow: `inset 0 1px 0 ${hexToRgba('#ffffff', selected ? 0.1 : 0.06)}`
                }}
                onPointerEnter={() => setHoveredId(note.id)}
                onPointerLeave={() => setHoveredId((x) => (x === note.id ? null : x))}
                role="presentation"
                onPointerDown={(e) => {
                  if (tool === 'eraser') {
                    e.stopPropagation();
                    e.preventDefault();
                    const remaining = clip.notes.filter((n) => n.id !== note.id);
                    setSelectedIds((prev) => {
                      if (!prev.has(note.id)) return prev;
                      const next = new Set(prev);
                      next.delete(note.id);
                      return next;
                    });
                    void onUpdateNotes(remaining);
                    return;
                  }
                  if (tool === 'marquee') {
                    return;
                  }
                  // pointer / pencil: select-on-click (toggles with shift)
                  e.stopPropagation();
                  setSelectedIds((prev) => {
                    if (e.shiftKey) {
                      const next = new Set(prev);
                      if (next.has(note.id)) {
                        next.delete(note.id);
                      } else {
                        next.add(note.id);
                      }
                      return next;
                    }
                    return new Set([note.id]);
                  });
                }}
              />
            );
          })}
          {marqueeRect ? (
            <div
              className="pointer-events-none absolute"
              style={{
                left: Math.min(marqueeRect.x0, marqueeRect.x1),
                top: Math.min(marqueeRect.y0, marqueeRect.y1),
                width: Math.abs(marqueeRect.x1 - marqueeRect.x0),
                height: Math.abs(marqueeRect.y1 - marqueeRect.y0),
                border: `1px solid ${hexToRgba(accent.blueBright, 0.85)}`,
                background: hexToRgba(accent.blue, 0.12)
              }}
              aria-hidden
            />
          ) : null}
        </div>
      </div>
    </div>
  );
});

const EmptyEditorState = memo(function EmptyEditorState({ message }: { message: string }) {
  return (
    <div
      className="flex h-full min-h-[120px] items-center justify-center border border-dashed px-4 text-center text-sm"
      style={{ borderColor: surface.hairlineStrong, background: surface.s1, color: text.muted }}
    >
      {message}
    </div>
  );
});

interface ClipEmptyGenerateCardProps {
  clip: MidiClip;
  track: Track;
  onRequestGenerate?: ((clip: MidiClip) => void) | undefined;
  onAddManually: () => void;
}

const ClipEmptyGenerateCard = memo(function ClipEmptyGenerateCard({
  clip,
  track,
  onRequestGenerate,
  onAddManually
}: ClipEmptyGenerateCardProps) {
  const setEditorTool = useTimelineStore((s) => s.setEditorTool);
  return (
    <div
      className="flex h-full w-full items-center justify-center"
      style={{ background: surface.s1 }}
    >
      <div
        className="flex w-[min(420px,90%)] flex-col items-center gap-3 rounded-lg border px-6 py-8 text-center"
        style={{
          borderColor: surface.hairlineStrong,
          background: `linear-gradient(180deg, ${surface.s2}, ${surface.s1})`,
          boxShadow: '0 4px 24px rgba(0,0,0,0.35)'
        }}
      >
        <div
          className="flex size-9 items-center justify-center rounded-full"
          style={{ background: hexToRgba(accent.blue, 0.15), color: accent.blueBright }}
        >
          <Sparkles className="size-4" />
        </div>
        <div
          className="text-[13px] font-semibold uppercase tracking-[0.2em]"
          style={{ color: text.primary }}
        >
          No notes in this clip
        </div>
        <div className="text-[12px] leading-relaxed" style={{ color: text.muted }}>
          {track.name} · {clip.section} — generate with AI, or pick the pencil tool and draw your
          own notes on the grid.
        </div>
        <div className="mt-2 flex items-center gap-2">
          {onRequestGenerate ? (
            <button
              type="button"
              onClick={() => onRequestGenerate(clip)}
              className="flex items-center gap-1.5 rounded-md px-3 py-2 text-[11px] font-semibold uppercase tracking-[0.16em] transition"
              style={{
                background: accent.blue,
                color: '#fff',
                boxShadow: `inset 0 1px 0 ${hexToRgba('#ffffff', 0.12)}, 0 1px 2px rgba(0,0,0,0.45)`
              }}
            >
              <Sparkles className="size-3.5" />
              Generate with AI
            </button>
          ) : null}
          <button
            type="button"
            onClick={() => {
              setEditorTool('pencil');
              onAddManually();
            }}
            className="flex items-center gap-1.5 rounded-md border px-3 py-2 text-[11px] font-semibold uppercase tracking-[0.16em] transition"
            style={{
              borderColor: surface.hairlineStrong,
              background: 'rgba(255,255,255,0.04)',
              color: text.primary
            }}
          >
            <Pencil className="size-3.5" />
            Draw manually
          </button>
        </div>
      </div>
    </div>
  );
});

function trackPickerList(track: Track, list: Track[]): Track[] {
  if (list.some((t) => t.id === track.id)) {
    return list;
  }
  return [track, ...list];
}

interface ToolButtonSpec {
  id: EditorTool;
  label: string;
  shortcut: string;
  Icon: typeof MousePointer2;
}

const TOOL_BUTTONS: ToolButtonSpec[] = [
  { id: 'pointer', label: 'Pointer', shortcut: '1', Icon: MousePointer2 },
  { id: 'pencil', label: 'Pencil', shortcut: '2', Icon: Pencil },
  { id: 'eraser', label: 'Eraser', shortcut: '3', Icon: Eraser },
  { id: 'marquee', label: 'Marquee', shortcut: '4', Icon: BoxSelect }
];

function EditorToolToolbar({
  tool,
  onSelect
}: {
  tool: EditorTool;
  onSelect: (tool: EditorTool) => void;
}) {
  return (
    <div
      className="flex h-8 items-center gap-0.5 rounded-md border p-0.5"
      style={{
        borderColor: surface.hairline,
        background: 'rgba(0,0,0,0.3)'
      }}
      role="toolbar"
      aria-label="Editor tools"
    >
      {TOOL_BUTTONS.map(({ id, label, shortcut, Icon }) => {
        const active = tool === id;
        return (
          <button
            key={id}
            type="button"
            onClick={() => onSelect(id)}
            title={`${label} (${shortcut})`}
            aria-pressed={active}
            aria-label={`${label} tool`}
            className="flex h-7 w-7 items-center justify-center rounded transition"
            style={{
              background: active ? hexToRgba(accent.blue, 0.2) : 'transparent',
              color: active ? accent.blueBright : text.muted,
              boxShadow: active
                ? `inset 0 0 0 1px ${hexToRgba(accent.blue, 0.55)}`
                : undefined
            }}
          >
            <Icon className="size-[15px]" strokeWidth={2.1} />
          </button>
        );
      })}
    </div>
  );
}

export const ClipEditorPanel = memo(function ClipEditorPanel({
  clip,
  isPreviewPlaying,
  onClose,
  onPlayClipPreview,
  playDisabled,
  playTitle,
  onSelectTargetTrack,
  onUpdateNotes,
  onRequestGenerate,
  timeSignature = '4/4',
  track,
  tracksForPicker
}: ClipEditorPanelProps) {
  const { beatsPerBar: tsBeats } = parseTimeSignature(timeSignature);
  const beatsPerBar = tsBeats > 0 ? tsBeats : 4;
  const [editorZoom, setEditorZoom] = useState(1);
  const pixelsPerBar = BEATS_PER_BAR * PX_PER_BEAT * editorZoom;
  const hasMidi = Boolean(track.midiData?.clips?.length);
  const pickable = useMemo(() => trackPickerList(track, tracksForPicker), [track, tracksForPicker]);
  const instrumentLabel = String(track.instrumentId ?? track.type).replace(/_/g, ' ');
  const selectedClip = clip;

  const tool = useTimelineStore((s) => s.editorTool);
  const setEditorTool = useTimelineStore((s) => s.setEditorTool);

  // Tool shortcut keys: 1/2/3/4 cycle the pointer/pencil/eraser/marquee tools
  // when the editor is mounted and no input is being edited.
  useEffect(() => {
    const handler = (event: KeyboardEvent) => {
      const target = event.target as HTMLElement | null;
      const isEditingTarget =
        target instanceof HTMLTextAreaElement ||
        target instanceof HTMLInputElement ||
        target?.isContentEditable;
      if (isEditingTarget) return;
      if (event.metaKey || event.ctrlKey || event.altKey) return;
      switch (event.key) {
        case '1':
          event.preventDefault();
          setEditorTool('pointer');
          break;
        case '2':
          event.preventDefault();
          setEditorTool('pencil');
          break;
        case '3':
          event.preventDefault();
          setEditorTool('eraser');
          break;
        case '4':
          event.preventDefault();
          setEditorTool('marquee');
          break;
        default:
          break;
      }
    };
    window.addEventListener('keydown', handler);
    return () => window.removeEventListener('keydown', handler);
  }, [setEditorTool]);

  useEffect(() => {
    console.log('[PIANO DEBUG]', {
      clipId: selectedClip?.id,
      noteCount: selectedClip?.notes?.length ?? 0
    });
  }, [selectedClip?.id, selectedClip?.notes?.length]);

  const isClipEmpty = clip.notes.length === 0;
  const showEmptyCard = hasMidi && isClipEmpty;

  return (
    <div
      className="flex h-full w-full min-w-0 flex-col"
      style={{ background: surface.s0 }}
    >
      <header
        className="grid w-full shrink-0 grid-cols-[1fr_minmax(0,auto)_1fr] items-center gap-2 border-b px-4 py-2.5 min-h-12 sm:px-5"
        style={{
          borderColor: surface.hairlineStrong,
          background: `linear-gradient(180deg, ${surface.s2}, ${surface.s0})`
        }}
      >
        <div className="flex min-w-0 items-center gap-3 pr-2">
          <select
            className="max-w-[min(100%,260px)] rounded-md border py-1.5 pl-2 pr-2 text-[12.5px] outline-none"
            style={{
              borderColor: surface.hairline,
              background: 'rgba(0,0,0,0.35)',
              color: text.primary
            }}
            value={track.id}
            onChange={(e) => onSelectTargetTrack(e.target.value)}
          >
            {pickable.map((t) => (
              <option key={t.id} value={t.id}>
                {t.name}
              </option>
            ))}
          </select>
          <div className="hidden h-5 w-px shrink-0 md:block" style={{ background: surface.hairline }} />
          <EditorToolToolbar tool={tool} onSelect={setEditorTool} />
          <div className="hidden h-5 w-px shrink-0 md:block" style={{ background: surface.hairline }} />
          <div className="min-w-0 max-md:hidden">
            <div
              className="truncate text-[13px] font-medium leading-tight"
              style={{ color: text.primary }}
            >
              {track.name} · <span style={{ color: text.muted }}>{clip.pattern}</span>
            </div>
            <div
              className="truncate text-[10px] uppercase leading-tight tracking-[0.18em]"
              style={{ color: text.muted, fontFamily: typography.label }}
            >
              {instrumentLabel}
            </div>
          </div>
        </div>
        <div className="flex items-center justify-center gap-1.5">
          <button
            type="button"
            className="flex h-8 w-8 shrink-0 items-center justify-center rounded-md border transition disabled:pointer-events-none disabled:opacity-40"
            style={{
              borderColor: isPreviewPlaying ? accent.blue : surface.hairline,
              background: isPreviewPlaying ? hexToRgba(accent.blue, 0.18) : 'rgba(255,255,255,0.04)',
              color: isPreviewPlaying ? '#dbeafe' : text.secondary
            }}
            onClick={() => void onPlayClipPreview()}
            disabled={playDisabled}
            aria-label={isPreviewPlaying ? 'Pause clip preview' : 'Play clip in isolation'}
            title={playTitle}
          >
            {isPreviewPlaying ? (
              <Pause className="size-[15px]" strokeWidth={2.25} />
            ) : (
              <Play className="size-[15px] pl-0.5" strokeWidth={2.25} />
            )}
          </button>
          {onRequestGenerate ? (
            <button
              type="button"
              className="ml-1 flex h-8 items-center gap-1 rounded-md border px-2.5 text-[10px] font-semibold uppercase tracking-[0.18em] transition hover:bg-white/5"
              style={{
                borderColor: hexToRgba(accent.blue, 0.45),
                background: hexToRgba(accent.blue, 0.1),
                color: text.secondary
              }}
              onClick={() => onRequestGenerate(clip)}
              title="Regenerate this clip with AI"
            >
              <Sparkles className="size-3" style={{ color: accent.blueBright }} />
              AI
            </button>
          ) : null}
          <div className="mx-1.5 h-5 w-px" style={{ background: surface.hairline }} />
          <button
            type="button"
            className="flex h-8 w-7 items-center justify-center rounded-md border text-base font-medium transition"
            style={{ borderColor: surface.hairline, background: 'rgba(255,255,255,0.04)', color: text.secondary }}
            onClick={() => setEditorZoom((z) => Math.max(ZOOM_MIN, z - ZOOM_STEP))}
            aria-label="Zoom out"
          >
            −
          </button>
          <span
            className="min-w-[3.5rem] text-center text-[11px] tabular-nums"
            style={{ color: text.secondary, fontFamily: typography.mono }}
          >
            {editorZoom.toFixed(2)}×
          </span>
          <button
            type="button"
            className="flex h-8 w-7 items-center justify-center rounded-md border text-base font-medium transition"
            style={{ borderColor: surface.hairline, background: 'rgba(255,255,255,0.04)', color: text.secondary }}
            onClick={() => setEditorZoom((z) => Math.min(ZOOM_MAX, z + ZOOM_STEP))}
            aria-label="Zoom in"
          >
            +
          </button>
        </div>
        <div className="flex justify-end pl-2">
          <button
            type="button"
            className="grid h-8 w-8 place-items-center rounded-md transition hover:bg-white/5"
            style={{ color: text.muted }}
            onClick={onClose}
            aria-label="Close clip editor"
          >
            <X className="size-4" />
          </button>
        </div>
      </header>

      <div className="min-h-0 flex-1 overflow-hidden">
        {!hasMidi ? (
          <EmptyEditorState message="No MIDI clips on this track — project data may need normalization." />
        ) : showEmptyCard ? (
          <ClipEmptyGenerateCard
            clip={clip}
            track={track}
            onRequestGenerate={onRequestGenerate}
            onAddManually={() => {
              // Seed a single quiet placeholder so the user lands on the grid
              // and can immediately start drawing notes with the pencil tool.
              const seedTime = clipStart0(clip);
              const seedNote: MidiNoteEvent = {
                id: crypto.randomUUID(),
                midi: 60,
                pitch: Tone.Frequency(60, 'midi').toNote(),
                time: seedTime,
                duration: DEFAULT_MELODIC_DURATION_BARS,
                velocity: 1
              };
              void onUpdateNotes([...clip.notes, seedNote]);
            }}
          />
        ) : track.type === 'drums' ? (
          <DrumRoll
            clip={clip}
            onUpdateNotes={onUpdateNotes}
            pixelsPerBar={pixelsPerBar}
            beatsPerBar={beatsPerBar}
          />
        ) : (
          <PianoRoll
            clip={clip}
            onUpdateNotes={onUpdateNotes}
            pixelsPerBar={pixelsPerBar}
            beatsPerBar={beatsPerBar}
          />
        )}
      </div>
    </div>
  );
});

void Plus;
void buildMelodicNote;
