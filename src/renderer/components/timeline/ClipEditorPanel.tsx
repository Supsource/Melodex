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
import { Pause, Play } from 'lucide-react';
import * as Tone from 'tone';
import type { MidiClip, MidiNoteEvent, Track } from '@common/types';

import {
  PIANO_MIDI_MAX,
  PIANO_MIDI_MIN,
  PIANO_ROW_HEIGHT,
  DRUM_ROW_HEIGHT,
  MIDI_PPQ,
  barToX,
  DRUM_LANE_NAMES,
  DEFAULT_DRUM_LANE_MIDIS,
  displayMidiVelocity,
  durationToWidth,
  filterValidNotes,
  getGridLines,
  midiToY,
  noteXInClip,
  pitchToNoteName,
  quantizeDurationTicksToGrid,
  quantizeStartTickToGrid
} from '@common/midiViewLayout';
import { getClipLength } from '@common/project';
import { isMidiNoteAudibleInClip, clipLocalPlayheadBar } from '@common/midiSchedule';
import { barsToTicks, healMidiNoteTimingForClip, midiChannelForTrackType, ticksToBars, splitMidiNoteAtTick } from '@common/clips';
import { parseTimeSignature, PX_PER_BEAT, gridStepBars, minClipLengthBars } from '@/components/timeline/timelineMath';
import { resumeNativeAudioContext } from '../../../audio/engine/audioContext';
import { hasElectronBridge } from '@/lib/ipc';
import { useAppStore } from '@/hooks/useAppStore';
import { useTimelineStore } from '@/hooks/useTimelineStore';
import { isInsideEditorDock } from '@/lib/arrangementShortcuts';
import { getScalePitchClasses, parseProjectKey, type ScaleType } from '../../../music/harmonicContext';

/** Horizontal rules only once per octave to reduce striped visual noise vs every semitone. */
const PIANO_ROLL_H_CYCLE_PX = 12 * PIANO_ROW_HEIGHT;
const PIANO_KEY_WIDTH = 56;
const DRUM_STEP_LABEL_W = 80;
const MELODIC_NOTE_NAMES = ['C', 'C#', 'D', 'D#', 'E', 'F', 'F#', 'G', 'G#', 'A', 'A#', 'B'] as const;
/** Highest MIDI pitch first (top of roll). */
const PIANO_KEY_ROWS = Array.from({ length: 128 }, (_, pitch) => {
  const pc = ((pitch % 12) + 12) % 12;
  const octave = Math.floor(pitch / 12) - 1;
  const isBlack = [1, 3, 6, 8, 10].includes(pc);
  const name = MELODIC_NOTE_NAMES[pc] ?? 'C';
  const isC = pc === 0;
  return { pitch, name: `${name}${octave}`, isBlack, isC };
}).reverse();

const DEFAULT_VELOCITY = 92;
const DEFAULT_MELODIC_DURATION_BARS = 0.125;
const ZOOM_MIN = 0.25;
const ZOOM_MAX = 2.5;
const ZOOM_STEP = 0.25;
const VELOCITY_LANE_HEIGHT = 72;
const VELOCITY_BAR_MAX_H = 64;

function scaleTypeForMidiCopilot(scale: ScaleType): string {
  if (scale === 'phrygian') {
    return 'minor';
  }
  if (scale === 'lydian') {
    return 'major';
  }
  return scale;
}

/** In-memory clipboard; each note's `startTick` is relative to the earliest copied note (clip-relative ticks). */
let pianoRollClipboard: MidiNoteEvent[] = [];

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
  try {
    void Tone.start();
  } catch {
    /* ignore — user gesture should allow start */
  }
  const synth = getPreviewSynth();
  const n = Tone.Frequency(midi, 'midi').toNote();
  synth.triggerAttackRelease(n, duration);
}

/** Naturals: light «white key» row; sharps/flats: dark «black key» row (sidebar + grid). */
function isNaturalWhiteKeyPitch(pitch: number): boolean {
  return [0, 2, 4, 5, 7, 9, 11].includes(((pitch % 12) + 12) % 12);
}

function clipVisibleNotes(clip: MidiClip): MidiNoteEvent[] {
  return filterValidNotes(clip.notes)
    .map((n) => healMidiNoteTimingForClip(n, clip))
    .filter((note) => isMidiNoteAudibleInClip(clip, note));
}

function clampMidiPiano(midi: number): number {
  return Math.max(PIANO_MIDI_MIN, Math.min(PIANO_MIDI_MAX, midi));
}

function quantizeBar(bar: number, snapBars: number): number {
  const step = Math.max(0.03125, snapBars);
  return Number((Math.round(bar / step) * step).toFixed(6));
}

function buildMelodicNote(localBar: number, midi: number, snapBars: number, channel: number): MidiNoteEvent {
  const q = quantizeBar(localBar, snapBars);
  return {
    id: crypto.randomUUID().slice(0, 16),
    pitch: clampMidiPiano(midi),
    startTick: barsToTicks(q),
    durationTicks: Math.max(1, barsToTicks(DEFAULT_MELODIC_DURATION_BARS)),
    velocity: 90,
    channel
  };
}

interface ClipEditorPanelProps {
  clip: MidiClip;
  /** Project key label (e.g. `C Major`) — drives scale highlighting when set. */
  currentKey?: string;
  /** Diatonic scale type for highlighting; defaults derived from `currentKey` when omitted. */
  currentScale?: ScaleType;
  /** True when this exact clip is playing in isolation (not full timeline). */
  isPreviewPlaying: boolean;
  /** Compact chrome when docked under the arrangement. */
  embedded?: boolean;
  onClose: () => void;
  onPlayClipPreview: () => void;
  playDisabled: boolean;
  playTitle?: string;
  onSelectTargetTrack: (trackId: string) => void;
  onUpdateNotes: (notes: MidiNoteEvent[], options?: { historyLabel?: string }) => Promise<void>;
  timeSignature?: string;
  track: Track;
  /** Tracks with at least one MIDI clip — used for the header track switcher. */
  tracksForPicker: Track[];
}

function inferScaleTypeFromKey(key: string): ScaleType {
  const lower = key.toLowerCase();
  if (/\bdorian\b/.test(lower)) {
    return 'dorian';
  }
  if (/\bphrygian\b/.test(lower)) {
    return 'phrygian';
  }
  if (/\blydian\b/.test(lower)) {
    return 'lydian';
  }
  const { isMinor } = parseProjectKey(key);
  return isMinor ? 'minor' : 'major';
}

const PianoRoll = memo(function PianoRoll({
  clip,
  onUpdateNotes,
  pixelsPerBar,
  beatsPerBar,
  snapBars,
  catalogLo,
  catalogHi,
  currentKey,
  currentScale,
  midiChannel,
  ghostNotes,
  clearGhostNotes,
  copilotEnabled,
  debugLabel: _debugLabel = ''
}: {
  clip: MidiClip;
  onUpdateNotes: (notes: MidiNoteEvent[], options?: { historyLabel?: string }) => Promise<void>;
  pixelsPerBar: number;
  beatsPerBar: number;
  snapBars: number;
  catalogLo?: number;
  catalogHi?: number;
  currentKey?: string;
  currentScale?: ScaleType;
  midiChannel: number;
  ghostNotes: MidiNoteEvent[];
  clearGhostNotes: () => void;
  copilotEnabled: boolean;
  debugLabel?: string;
}) {
  const [selectedNoteIds, setSelectedNoteIds] = useState<string[]>([]);
  const [hoveredNoteId, setHoveredNoteId] = useState<string | null>(null);
  const [velocityLive, setVelocityLive] = useState<{ id: string; v: number; x: number; y: number } | null>(null);
  const dragNoteRef = useRef<MidiNoteEvent[] | null>(null);
  const editorTool = useTimelineStore((s) => s.editorTool);

  const clipLen = getClipLength(clip);
  const widthPx = useMemo(() => barToX(clipLen, pixelsPerBar), [clipLen, pixelsPerBar]);
  const heightPx = PIANO_KEY_ROWS.length * PIANO_ROW_HEIGHT;
  const gridLines = useMemo(
    () => getGridLines(Math.ceil(clipLen) + 1, pixelsPerBar, beatsPerBar),
    [clipLen, pixelsPerBar, beatsPerBar]
  );
  const visibleNotes = useMemo(() => {
    return clipVisibleNotes(clip).sort((a, b) => a.startTick - b.startTick || a.pitch - b.pitch);
  }, [clip]);
  const maxLocalBar = clipLen - snapBars * 0.5;
  const scrollRef = useRef<HTMLDivElement | null>(null);

  const scalePitchClasses = useMemo(() => {
    const key = currentKey?.trim();
    if (!key) {
      return null;
    }
    try {
      const { tonic } = parseProjectKey(key);
      const scale = currentScale ?? inferScaleTypeFromKey(key);
      return new Set(getScalePitchClasses(tonic, scale));
    } catch {
      return null;
    }
  }, [currentKey, currentScale]);

  /** Center viewport on note pitches (retry when the scroll area has no height yet). */
  useLayoutEffect(() => {
    const el = scrollRef.current;
    if (!el) {
      return;
    }
    const scrollToNotes = () => {
      if (!el || el.clientHeight < 32) {
        return;
      }
      const raw = filterValidNotes(clip.notes).map((n) => ({
        ...healMidiNoteTimingForClip(n, clip),
        pitch: clampMidiPiano(n.pitch)
      }));
      let centerPitch: number;
      const audible = raw.filter((n) => isMidiNoteAudibleInClip(clip, n)).map((n) => n.pitch);
      const anyPitches = raw.map((n) => n.pitch);
      const midisPool = audible.length > 0 ? audible : anyPitches;
      if (midisPool.length > 0) {
        centerPitch = Math.round((Math.min(...midisPool) + Math.max(...midisPool)) / 2);
      } else if (typeof catalogLo === 'number' && typeof catalogHi === 'number' && catalogHi >= catalogLo) {
        centerPitch = Math.round((catalogLo + catalogHi) / 2);
      } else {
        centerPitch = 64;
      }
      centerPitch = clampMidiPiano(centerPitch);
      const centerY = midiToY(centerPitch) + PIANO_ROW_HEIGHT / 2;
      const maxScrollY = Math.max(0, el.scrollHeight - el.clientHeight);
      const scrollY = Math.min(Math.max(0, centerY - el.clientHeight / 2), maxScrollY);
      el.scrollTo({ top: scrollY, left: el.scrollLeft });
    };

    const run = () => {
      requestAnimationFrame(() => {
        scrollToNotes();
        requestAnimationFrame(scrollToNotes);
      });
    };
    run();
    const ro = typeof ResizeObserver !== 'undefined' ? new ResizeObserver(() => run()) : null;
    ro?.observe(el);
    const t = window.setTimeout(run, 100);
    return () => {
      ro?.disconnect();
      window.clearTimeout(t);
    };
  }, [clip.id, clip.notes, catalogLo, catalogHi, pixelsPerBar, heightPx]);

  useEffect(() => {
    setSelectedNoteIds((prev) => prev.filter((id) => visibleNotes.some((note) => note.id === id)));
  }, [visibleNotes]);

  useEffect(() => {
    const handleKeyDown = (event: KeyboardEvent) => {
      const target = event.target as HTMLElement | null;
      if (
        target &&
        (target.tagName === 'INPUT' ||
          target.tagName === 'TEXTAREA' ||
          target.tagName === 'SELECT' ||
          target.isContentEditable)
      ) {
        return;
      }

      if (!isInsideEditorDock(event.target)) {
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
        const additions = ghostNotes.map((n) => ({
          ...n,
          id: crypto.randomUUID().slice(0, 16),
          channel: midiChannel
        }));
        void onUpdateNotes([...clip.notes, ...additions], { historyLabel: 'Accept MIDI Copilot' });
        return;
      }

      if ((event.key === 'Backspace' || event.key === 'Delete') && selectedNoteIds.length > 0) {
        event.preventDefault();
        clearGhostNotes();
        const selected = new Set(selectedNoteIds);
        void onUpdateNotes(clip.notes.filter((note) => !selected.has(note.id)), { historyLabel: 'Delete notes' });
        setSelectedNoteIds([]);
        return;
      }

      if ((event.metaKey || event.ctrlKey) && event.key.toLowerCase() === 'd' && selectedNoteIds.length > 0) {
        event.preventDefault();
        clearGhostNotes();
        const selected = clip.notes.filter((note) => selectedNoteIds.includes(note.id));
        const duplicates = selected.map((note) => ({
          ...note,
          id: crypto.randomUUID().slice(0, 16),
          startTick: note.startTick + note.durationTicks
        }));
        void onUpdateNotes([...clip.notes, ...duplicates], { historyLabel: 'Duplicate notes' });
        setSelectedNoteIds(duplicates.map((note) => note.id));
        return;
      }

      if ((event.key === 'q' || event.key === 'Q') && !(event.metaKey || event.ctrlKey)) {
        event.preventDefault();
        clearGhostNotes();
        const targetIds =
          selectedNoteIds.length > 0 ? new Set(selectedNoteIds) : new Set(visibleNotes.map((n) => n.id));
        const next = clip.notes.map((note) => {
          if (!targetIds.has(note.id)) {
            return note;
          }
          const snappedStart = quantizeStartTickToGrid(note.startTick, snapBars, beatsPerBar);
          return {
            ...note,
            startTick: snappedStart,
            durationTicks: quantizeDurationTicksToGrid(note.durationTicks, snapBars, beatsPerBar)
          };
        });
        void onUpdateNotes(next, { historyLabel: 'Quantize notes' });
        return;
      }

      if ((event.ctrlKey || event.metaKey) && event.key.toLowerCase() === 'c' && selectedNoteIds.length > 0) {
        event.preventDefault();
        const selected = clip.notes.filter((note) => selectedNoteIds.includes(note.id));
        const earliest = Math.min(...selected.map((n) => n.startTick));
        pianoRollClipboard = selected.map((n) => ({ ...n, startTick: n.startTick - earliest }));
        return;
      }

      if ((event.ctrlKey || event.metaKey) && event.key.toLowerCase() === 'x' && selectedNoteIds.length > 0) {
        event.preventDefault();
        clearGhostNotes();
        const selected = clip.notes.filter((note) => selectedNoteIds.includes(note.id));
        const earliest = Math.min(...selected.map((n) => n.startTick));
        pianoRollClipboard = selected.map((n) => ({ ...n, startTick: n.startTick - earliest }));
        const sel = new Set(selectedNoteIds);
        void onUpdateNotes(clip.notes.filter((note) => !sel.has(note.id)), { historyLabel: 'Cut notes' });
        setSelectedNoteIds([]);
        return;
      }

      if ((event.ctrlKey || event.metaKey) && event.key.toLowerCase() === 'v' && pianoRollClipboard.length > 0) {
        event.preventDefault();
        clearGhostNotes();
        const audio = useAppStore.getState().audioState;
        const playheadLocal =
          audio.clipPreviewClipId === clip.id ? Math.max(0, Math.min(maxLocalBar, audio.currentPlayhead)) : 0;
        const anchorTicks = barsToTicks(playheadLocal);
        const pasted = pianoRollClipboard.map((n) => {
          const pitch = clampMidiPiano(n.pitch);
          return {
            ...n,
            id: crypto.randomUUID().slice(0, 16),
            startTick: anchorTicks + n.startTick,
            pitch,
            channel: midiChannel
          };
        });
        void onUpdateNotes([...clip.notes, ...pasted], { historyLabel: 'Paste notes' });
        setSelectedNoteIds(pasted.map((p) => p.id));
        return;
      }

      if (selectedNoteIds.length === 0) {
        return;
      }

      let transpose = 0;
      if (event.key === 'ArrowUp' && event.shiftKey && !(event.metaKey || event.ctrlKey)) {
        transpose = 1;
      } else if (event.key === 'ArrowDown' && event.shiftKey && !(event.metaKey || event.ctrlKey)) {
        transpose = -1;
      } else if (event.key === 'ArrowUp' && (event.metaKey || event.ctrlKey)) {
        transpose = 12;
      } else if (event.key === 'ArrowDown' && (event.metaKey || event.ctrlKey)) {
        transpose = -12;
      }

      if (transpose !== 0) {
        event.preventDefault();
        clearGhostNotes();
        const sel = new Set(selectedNoteIds);
        const next = clip.notes.map((note) => {
          if (!sel.has(note.id)) {
            return note;
          }
          const pitch = clampMidiPiano(note.pitch + transpose);
          return { ...note, pitch };
        });
        void onUpdateNotes(next, { historyLabel: 'Transpose notes' });
      }
    };
    window.addEventListener('keydown', handleKeyDown);
    return () => window.removeEventListener('keydown', handleKeyDown);
  }, [
    beatsPerBar,
    clip.id,
    clip.notes,
    clearGhostNotes,
    copilotEnabled,
    ghostNotes,
    maxLocalBar,
    midiChannel,
    onUpdateNotes,
    selectedNoteIds,
    snapBars,
    visibleNotes,
    editorTool
  ]);

  const localBarForNote = (note: MidiNoteEvent) => ticksToBars(note.startTick);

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
    const selectedAtStart = visibleNotes.filter((n) => selectedIds.includes(n.id));
    const startMap = new Map(
      selectedAtStart.map((n) => [n.id, { local: ticksToBars(n.startTick), pitch: n.pitch }])
    );
    let currentNotes = clip.notes;
    let lastPreviewPitch = note.pitch;

    const handlePointerMove = (moveEvent: PointerEvent) => {
      const deltaLocal = (moveEvent.clientX - startX) / pixelsPerBar;
      const deltaPitch = Math.round((moveEvent.clientY - startY) / PIANO_ROW_HEIGHT);
      currentNotes = clip.notes.map((c) => {
        if (!selectedIds.includes(c.id)) {
          return c;
        }
        const start = startMap.get(c.id);
        if (!start) {
          return c;
        }
        const rawLocal = start.local + deltaLocal;
        const nextLocal = Math.max(
          0,
          Math.min(maxLocalBar, moveEvent.altKey ? Number(rawLocal.toFixed(5)) : quantizeBar(rawLocal, snapBars))
        );
        const nextPitch = clampMidiPiano(start.pitch - deltaPitch);
        return {
          ...c,
          pitch: nextPitch,
          startTick: barsToTicks(nextLocal)
        };
      });
      const primaryNext = currentNotes.find((n) => n.id === note.id);
      if (primaryNext && primaryNext.pitch !== lastPreviewPitch) {
        playNotePreview(primaryNext.pitch, 0.15);
        lastPreviewPitch = primaryNext.pitch;
      }
      dragNoteRef.current = currentNotes;
    };

    const handlePointerUp = () => {
      window.removeEventListener('pointermove', handlePointerMove);
      window.removeEventListener('pointerup', handlePointerUp);
      const nextNotes = dragNoteRef.current ?? currentNotes;
      dragNoteRef.current = null;
      if (nextNotes !== clip.notes) {
        clearGhostNotes();
        void onUpdateNotes(nextNotes);
      }
    };
    window.addEventListener('pointermove', handlePointerMove);
    window.addEventListener('pointerup', handlePointerUp);
  };

  const startResize = (event: ReactPointerEvent<HTMLButtonElement>, note: MidiNoteEvent) => {
    event.preventDefault();
    event.stopPropagation();
    setSelectedNoteIds([note.id]);
    const startX = event.clientX;
    const startDur = ticksToBars(note.durationTicks);
    const startL = localBarForNote(note);
    let currentNotes = clip.notes;
    const handlePointerMove = (moveEvent: PointerEvent) => {
      const d = (moveEvent.clientX - startX) / pixelsPerBar;
      const rawDur = startDur + d;
      const nextD = moveEvent.altKey
        ? Math.max(0.03125, Number(rawDur.toFixed(5)))
        : Math.max(snapBars, quantizeBar(rawDur, snapBars));
      const cap = Math.max(snapBars, maxLocalBar - startL);
      const dur = Math.min(nextD, cap);
      currentNotes = clip.notes.map((c) =>
        c.id === note.id ? { ...c, durationTicks: Math.max(1, barsToTicks(dur)) } : c
      );
      dragNoteRef.current = currentNotes;
    };
    const handlePointerUp = () => {
      window.removeEventListener('pointermove', handlePointerMove);
      window.removeEventListener('pointerup', handlePointerUp);
      const nextNotes = dragNoteRef.current ?? currentNotes;
      dragNoteRef.current = null;
      if (nextNotes !== clip.notes) {
        clearGhostNotes();
        void onUpdateNotes(nextNotes);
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
      const nextNotes = clip.notes.map((c) => (c.id === note.id ? { ...c, velocity: finalV } : c));
      const before = clip.notes.find((c) => c.id === note.id)?.velocity;
      if (before !== finalV) {
        void onUpdateNotes(nextNotes, { historyLabel: 'Edit velocity' });
      }
    };

    window.addEventListener('pointermove', handlePointerMove);
    window.addEventListener('pointerup', handlePointerUp);
  };

  const gridW = Math.max(2400, widthPx);

  const audioState = useAppStore((s) => s.audioState);
  const clipPlayheadLocalBar = clipLocalPlayheadBar(
    clip,
    audioState.currentPlayhead,
    audioState.isPlaying,
    audioState.clipPreviewClipId ?? null,
    clip.id
  );
  const playheadLeftPx =
    clipPlayheadLocalBar === null
      ? null
      : barToX(Math.min(Math.max(0, clipPlayheadLocalBar), clipLen), pixelsPerBar);

  useEffect(() => {
    if (clipPlayheadLocalBar === null || playheadLeftPx === null || !scrollRef.current) {
      return;
    }
    const el = scrollRef.current;
    const pianoW = PIANO_KEY_WIDTH;
    const margin = 96;
    const playheadScrollX = pianoW + playheadLeftPx;
    if (playheadScrollX < el.scrollLeft + margin) {
      el.scrollLeft = Math.max(0, playheadScrollX - margin);
    } else if (playheadScrollX > el.scrollLeft + el.clientWidth - margin) {
      el.scrollLeft = playheadScrollX - el.clientWidth + margin;
    }
  }, [clipPlayheadLocalBar, playheadLeftPx]);

  const selectedVelocity = useMemo(() => {
    if (selectedNoteIds.length === 0) {
      return DEFAULT_VELOCITY;
    }
    const selected = visibleNotes.filter((note) => selectedNoteIds.includes(note.id));
    if (selected.length === 0) {
      return DEFAULT_VELOCITY;
    }
    return Math.round(
      selected.reduce((sum, n) => sum + displayMidiVelocity(n.velocity), 0) / selected.length
    );
  }, [selectedNoteIds, visibleNotes]);

  const pitches = useMemo(() => PIANO_KEY_ROWS.map((r) => r.pitch), []);

  return (
    <>
      <div ref={scrollRef} className="h-full min-h-0 w-full overflow-auto bg-[#1A2233]">
      <div className="flex flex-col" style={{ width: PIANO_KEY_WIDTH + gridW, minWidth: '100%' }}>
        <div className="flex">
          <div
            className="sticky left-0 z-20 shrink-0 border-r border-white/10 shadow-[2px_0_8px_rgba(0,0,0,0.25)]"
            style={{ width: PIANO_KEY_WIDTH, height: heightPx }}
          >
            {PIANO_KEY_ROWS.map((key) => {
              const whiteRow = isNaturalWhiteKeyPitch(key.pitch);
              return (
              <div
                key={key.pitch}
                style={{
                  height: PIANO_ROW_HEIGHT,
                  boxSizing: 'border-box',
                  background: whiteRow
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
                  transition: 'background 0.05s',
                  fontFamily: 'ui-monospace, monospace',
                  fontWeight: key.isC ? 600 : 400
                }}
                onMouseDown={(e) => {
                  e.preventDefault();
                  playNotePreview(key.pitch);
                }}
                onMouseEnter={(e) => {
                  if (e.buttons === 1) {
                    playNotePreview(key.pitch);
                  }
                }}
              >
                {key.isC || PIANO_ROW_HEIGHT >= 16 ? (
                  <span style={{ pointerEvents: 'none' }}>{key.name}</span>
                ) : null}
              </div>
              );
            })}
          </div>
          <div
            className="relative shrink-0 bg-[#1e2838]"
            style={{
              width: gridW,
              height: heightPx,
              cursor:
                editorTool === 'draw' ? 'crosshair' : editorTool === 'erase' ? 'cell' : editorTool === 'split' ? 'col-resize' : 'default',
              backgroundImage: `repeating-linear-gradient(to bottom,
              transparent 0,
              transparent ${PIANO_ROLL_H_CYCLE_PX - 1}px,
              rgba(255,255,255,0.04) ${PIANO_ROLL_H_CYCLE_PX - 1}px,
              rgba(255,255,255,0.04) ${PIANO_ROLL_H_CYCLE_PX}px)`
            }}
            onClick={(e) => {
              if ((e.target as HTMLElement).closest('[data-piano-note]')) {
                return;
              }
              if (editorTool !== 'draw') {
                setSelectedNoteIds([]);
                return;
              }
              const b = e.currentTarget.getBoundingClientRect();
              const localX = Math.max(0, e.clientX - b.left);
              const localY = Math.max(0, e.clientY - b.top);
              const rawBarClick = Math.min(maxLocalBar, localX / pixelsPerBar);
              const localBar = e.altKey ? Number(rawBarClick.toFixed(5)) : quantizeBar(rawBarClick, snapBars);
              const rowI = Math.floor(localY / PIANO_ROW_HEIGHT);
              const midi = pitches[rowI];
              if (typeof midi !== 'number') {
                return;
              }
              const next = buildMelodicNote(localBar, midi, snapBars, midiChannel);
              setSelectedNoteIds([next.id]);
              playNotePreview(midi, 0.2);
              clearGhostNotes();
              void onUpdateNotes([...clip.notes, next]);
            }}
          >
            {PIANO_KEY_ROWS.map((key) => {
              const inScale = scalePitchClasses ? scalePitchClasses.has(key.pitch % 12) : true;
              const whiteRow = isNaturalWhiteKeyPitch(key.pitch);
              const rowBgLayers: string[] = [];
              if (!inScale) {
                rowBgLayers.push('linear-gradient(rgba(255, 80, 80, 0.035), rgba(255, 80, 80, 0.035))');
              }
              if (!whiteRow) {
                rowBgLayers.push('linear-gradient(rgba(0, 0, 0, 0.32), rgba(0, 0, 0, 0.32))');
              }
              if (key.isC) {
                rowBgLayers.push('linear-gradient(rgba(255,255,255,0.05), rgba(255,255,255,0.05))');
              }
              return (
                <div
                  key={`row-bg-${key.pitch}`}
                  style={{
                    position: 'absolute',
                    top: midiToY(key.pitch),
                    left: 0,
                    right: 0,
                    height: PIANO_ROW_HEIGHT,
                    backgroundImage: rowBgLayers.length > 0 ? [...rowBgLayers].reverse().join(', ') : undefined,
                    borderBottom: key.isC
                      ? '1px solid rgba(255,255,255,0.1)'
                      : !whiteRow
                        ? '1px solid rgba(0,0,0,0.28)'
                        : '1px solid rgba(0,0,0,0.06)',
                    pointerEvents: 'none'
                  }}
                />
              );
            })}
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
                className="pointer-events-none absolute top-0 bottom-0 z-[6] w-px bg-white/90 shadow-[0_0_6px_rgba(255,255,255,0.45)]"
                style={{ left: playheadLeftPx }}
                aria-hidden
              />
            ) : null}
            {ghostNotes.map((note, gi) => {
              const gl = noteXInClip(note, clip, pixelsPerBar);
              const gw = Math.max(4, durationToWidth(ticksToBars(note.durationTicks), pixelsPerBar));
              const pitch = clampMidiPiano(note.pitch);
              const gtop = midiToY(pitch) + 1;
              const pc = ((pitch % 12) + 12) % 12;
              const inScale = scalePitchClasses ? scalePitchClasses.has(pc) : true;
              return (
                <div
                  key={note.id + String(gi)}
                  className="pointer-events-none absolute z-[1] rounded-[2px] border border-dashed border-white/35"
                  style={{
                    left: gl,
                    top: gtop,
                    width: gw - 1,
                    height: PIANO_ROW_HEIGHT - 2,
                    opacity: 0.35,
                    backgroundColor: inScale ? 'rgba(99, 179, 237, 0.45)' : 'rgba(252, 129, 74, 0.45)'
                  }}
                  aria-hidden
                />
              );
            })}
            {visibleNotes.map((note) => {
              const left = noteXInClip(note, clip, pixelsPerBar);
              const w = Math.max(4, durationToWidth(ticksToBars(note.durationTicks), pixelsPerBar));
              const pitch = clampMidiPiano(note.pitch);
              const top = (PIANO_MIDI_MAX - pitch) * PIANO_ROW_HEIGHT + 1;
              const selected = selectedNoteIds.includes(note.id);
              const pc = ((pitch % 12) + 12) % 12;
              const isInScale = scalePitchClasses ? scalePitchClasses.has(pc) : true;
              return (
                <div
                  key={note.id}
                  data-piano-note="true"
                  className={`absolute rounded-[2px] transition-[box-shadow,filter] ${
                    hoveredNoteId === note.id && !selected ? 'brightness-110' : ''
                  }`}
                  style={{
                    left,
                    top,
                    width: Math.max(6, w - 1),
                    height: PIANO_ROW_HEIGHT - 2,
                    background: selected ? '#ffffff' : isInScale ? '#4a9eda' : '#e07b4a',
                    borderRadius: 2,
                    border: selected ? '1px solid #ffffff' : '1px solid rgba(255,255,255,0.2)',
                    boxShadow: selected
                      ? 'inset 2px 0 0 #63b3ed'
                      : 'inset 2px 0 0 rgba(255,255,255,0.3)',
                    boxSizing: 'border-box',
                    cursor: 'grab',
                    display: 'flex',
                    alignItems: 'center',
                    overflow: 'hidden',
                    fontSize: 9,
                    color: selected ? 'rgba(0,0,0,0.85)' : 'rgba(255,255,255,0.95)',
                    paddingLeft: 3,
                    fontFamily: 'ui-monospace, monospace',
                    pointerEvents: 'all',
                    zIndex: selected ? 2 : 1
                  }}
                  onPointerEnter={() => setHoveredNoteId(note.id)}
                  onPointerLeave={() => setHoveredNoteId((id) => (id === note.id ? null : id))}
                >
                  <button
                    type="button"
                    className="absolute inset-0 cursor-grab rounded-[2px] bg-transparent"
                    onClick={(e) => {
                      e.stopPropagation();
                      if (editorTool === 'erase') {
                        clearGhostNotes();
                        void onUpdateNotes(
                          clip.notes.filter((n) => n.id !== note.id),
                          { historyLabel: 'Erase note' }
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
                        clearGhostNotes();
                        void onUpdateNotes(
                          clip.notes.flatMap((n) => (n.id === note.id ? parts : [n])),
                          { historyLabel: 'Split note' }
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
                    className="absolute inset-y-0 right-0 z-[1] w-2 min-w-[8px] cursor-ew-resize rounded-r-[2px] bg-black/20"
                    onPointerDown={(e) => startResize(e, note)}
                  />
                  {w > 24 ? (
                    <span
                      className="pointer-events-none relative z-[2] max-w-[calc(100%-12px)] overflow-hidden text-ellipsis whitespace-nowrap"
                      aria-hidden
                    >
                      {pitchToNoteName(pitch)}
                    </span>
                  ) : null}
                </div>
              );
            })}
            {selectedNoteIds.length > 0 ? (
              <div className="absolute right-3 top-3 z-20 rounded-md border border-white/15 bg-[#10151f]/90 px-2 py-1.5 text-xs text-white/80 backdrop-blur">
                <div className="mb-1 text-[10px] uppercase tracking-[0.12em] text-white/55">Velocity</div>
                <input
                  type="range"
                  min={20}
                  max={127}
                  value={selectedVelocity}
                  onChange={(event) => {
                    const nextVelocity = Number(event.target.value);
                    const selected = new Set(selectedNoteIds);
                    const nextNotes = clip.notes.map((note) =>
                      selected.has(note.id) ? { ...note, velocity: nextVelocity } : note
                    );
                    void onUpdateNotes(nextNotes);
                  }}
                />
              </div>
            ) : null}
          </div>
        </div>

        <div className="flex border-t border-white/10">
          <div
            className="sticky left-0 z-20 flex shrink-0 items-start border-r border-white/10 bg-[#121a22] px-1.5 pt-2 shadow-[2px_0_8px_rgba(0,0,0,0.25)]"
            style={{ width: PIANO_KEY_WIDTH, height: VELOCITY_LANE_HEIGHT }}
          >
            <span className="font-mono text-[9px] text-white/30">VEL</span>
          </div>
          <div
            className="relative shrink-0 bg-[rgba(0,0,0,0.2)]"
            style={{
              width: gridW,
              height: VELOCITY_LANE_HEIGHT,
              borderTop: '1px solid rgba(255,255,255,0.1)'
            }}
          >
            <div className="relative h-full w-full">
              {gridLines.map((line) => (
                <div
                  key={`vl-${line.type}-${line.x.toFixed(2)}`}
                  className="pointer-events-none absolute top-0 bottom-0 w-px"
                  style={{
                    left: line.x,
                    backgroundColor: line.type === 'bar' ? 'rgba(255,255,255,0.06)' : 'rgba(255,255,255,0.03)'
                  }}
                />
              ))}
              {playheadLeftPx !== null ? (
                <div
                  className="pointer-events-none absolute top-0 bottom-0 z-[6] w-px bg-white/90 shadow-[0_0_6px_rgba(255,255,255,0.45)]"
                  style={{ left: playheadLeftPx }}
                  aria-hidden
                />
              ) : null}
              {visibleNotes.map((note) => {
                const left = noteXInClip(note, clip, pixelsPerBar);
                const w = Math.max(4, durationToWidth(ticksToBars(note.durationTicks), pixelsPerBar));
                const vel = displayMidiVelocity(velocityLive?.id === note.id ? velocityLive.v : note.velocity);
                const barH = Math.max(3, (vel / 127) * VELOCITY_BAR_MAX_H);
                return (
                  <div
                    key={`vel-${note.id}`}
                    className="absolute cursor-ns-resize rounded-t-[2px] bg-[rgba(99,179,237,0.7)] hover:bg-[rgba(99,179,237,0.85)]"
                    style={{
                      left,
                      bottom: 4,
                      width: Math.max(3, w - 1),
                      height: barH,
                      touchAction: 'none'
                    }}
                    title={String(vel)}
                    onPointerDown={(e) => startVelocityDrag(e, note)}
                  />
                );
              })}
            </div>
          </div>
        </div>
      </div>
      </div>
      {velocityLive ? (
        <div
          className="pointer-events-none fixed z-[200] rounded border border-white/20 bg-[#10151f]/95 px-2 py-1 font-mono text-[11px] text-white/90 shadow-lg"
          style={{ left: velocityLive.x + 14, top: velocityLive.y - 32 }}
        >
          Vel {velocityLive.v}
        </div>
      ) : null}
    </>
  );
});

const DrumRoll = memo(function DrumRoll({
  clip,
  onUpdateNotes,
  pixelsPerBar,
  beatsPerBar,
  trackColor,
  snapBars: _snapBars
}: {
  clip: MidiClip;
  onUpdateNotes: (notes: MidiNoteEvent[], options?: { historyLabel?: string }) => Promise<void>;
  pixelsPerBar: number;
  beatsPerBar: number;
  trackColor: string;
  snapBars: number;
}) {
  const drumRows = useMemo(
    () =>
      DEFAULT_DRUM_LANE_MIDIS.map((midi) => ({
        pitch: midi,
        label: DRUM_LANE_NAMES[midi] ?? `MIDI ${midi}`
      })),
    []
  );

  const editorToolDrum = useTimelineStore((s) => s.editorTool);
  const clipLenDrum = getClipLength(clip);
  const widthPx = useMemo(() => barToX(clipLenDrum, pixelsPerBar), [clipLenDrum, pixelsPerBar]);
  const stepsPerBar = Math.max(4, Math.round(beatsPerBar * 4));
  const numBars = Math.max(1, Math.ceil(clipLenDrum));
  const gridWDrum = Math.max(2400, widthPx);
  const scrollRefDrum = useRef<HTMLDivElement | null>(null);
  const drumNotes = useMemo(() => clipVisibleNotes(clip), [clip]);

  const tickPerStep = MIDI_PPQ / 4;
  const sixteenthIndex = (startTick: number) => Math.round(startTick / tickPerStep);

  const stepStartTick = (barIdx: number, stepIdx: number) =>
    barIdx * beatsPerBar * MIDI_PPQ + stepIdx * tickPerStep;

  const findDrumHit = (pitch: number, barIdx: number, stepIdx: number): MidiNoteEvent | undefined => {
    const cellIdx = sixteenthIndex(stepStartTick(barIdx, stepIdx));
    return drumNotes.find((n) => n.pitch === pitch && sixteenthIndex(n.startTick) === cellIdx);
  };

  const toggleDrumStep = (pitch: number, barIdx: number, stepIdx: number) => {
    const t = stepStartTick(barIdx, stepIdx);
    const cellIdx = sixteenthIndex(t);
    const existing = drumNotes.find((n) => n.pitch === pitch && sixteenthIndex(n.startTick) === cellIdx);
    if (editorToolDrum === 'erase') {
      if (existing) {
        void onUpdateNotes(clip.notes.filter((n) => n.id !== existing.id), { historyLabel: 'Drum step' });
      }
      return;
    }
    if (editorToolDrum === 'draw' && existing) {
      return;
    }
    if (editorToolDrum === 'split') {
      return;
    }
    if (existing) {
      void onUpdateNotes(clip.notes.filter((n) => n.id !== existing.id), { historyLabel: 'Drum step' });
    } else {
      const nn: MidiNoteEvent = {
        id: crypto.randomUUID().slice(0, 8),
        pitch,
        startTick: t,
        durationTicks: Math.max(1, Math.round(MIDI_PPQ / 8)),
        velocity: 100,
        channel: 9
      };
      void onUpdateNotes([...clip.notes, nn], { historyLabel: 'Drum step' });
    }
    playNotePreview(pitch, 0.08);
  };

  const audioStateDrum = useAppStore((s) => s.audioState);
  const clipPlayheadLocalBarDrum = clipLocalPlayheadBar(
    clip,
    audioStateDrum.currentPlayhead,
    audioStateDrum.isPlaying,
    audioStateDrum.clipPreviewClipId ?? null,
    clip.id
  );
  const playheadLeftPxDrum =
    clipPlayheadLocalBarDrum === null
      ? null
      : barToX(Math.min(Math.max(0, clipPlayheadLocalBarDrum), clipLenDrum), pixelsPerBar);

  useEffect(() => {
    if (clipPlayheadLocalBarDrum === null || playheadLeftPxDrum === null || !scrollRefDrum.current) {
      return;
    }
    const el = scrollRefDrum.current;
    const margin = 96;
    const playheadScrollX = DRUM_STEP_LABEL_W + playheadLeftPxDrum;
    if (playheadScrollX < el.scrollLeft + margin) {
      el.scrollLeft = Math.max(0, playheadScrollX - margin);
    } else if (playheadScrollX > el.scrollLeft + el.clientWidth - margin) {
      el.scrollLeft = playheadScrollX - el.clientWidth + margin;
    }
  }, [clipPlayheadLocalBarDrum, playheadLeftPxDrum]);

  const totalH = drumRows.length * DRUM_ROW_HEIGHT;

  return (
    <div ref={scrollRefDrum} className="h-full min-h-0 w-full overflow-auto bg-[#1A2233]">
      <div className="flex" style={{ width: DRUM_STEP_LABEL_W + gridWDrum, minWidth: '100%' }}>
        <div
          className="sticky left-0 z-20 shrink-0 border-r border-white/10 bg-[#121a22] shadow-[2px_0_8px_rgba(0,0,0,0.25)]"
          style={{ width: DRUM_STEP_LABEL_W, height: totalH }}
        >
          {drumRows.map((row, rowIdx) => (
            <div
              key={row.pitch}
              className="flex items-center gap-2 border-b border-white/[0.06] pl-3 pr-2"
              style={{
                height: DRUM_ROW_HEIGHT,
                background: rowIdx % 2 === 0 ? 'rgba(255,255,255,0.02)' : 'transparent'
              }}
            >
              <div
                className="size-[10px] shrink-0 rounded-full ring-1 ring-white/20"
                style={{ background: trackColor }}
                aria-hidden
              />
              <span className="truncate font-mono text-[11px] text-white/60">{row.label}</span>
            </div>
          ))}
        </div>
        <div className="relative shrink-0 bg-[#1e2838]" style={{ width: gridWDrum, height: totalH }}>
          {playheadLeftPxDrum !== null ? (
            <div
              className="pointer-events-none absolute bottom-0 top-0 z-[6] w-px bg-white/90 shadow-[0_0_6px_rgba(255,255,255,0.45)]"
              style={{ left: playheadLeftPxDrum }}
              aria-hidden
            />
          ) : null}
          <div className="flex h-full flex-col">
            {drumRows.map((row, rowIdx) => (
              <div
                key={row.pitch}
                className="flex border-b border-white/[0.06]"
                style={{
                  height: DRUM_ROW_HEIGHT,
                  background: rowIdx % 2 === 0 ? 'rgba(255,255,255,0.02)' : 'transparent'
                }}
              >
                <div className="flex h-full min-w-0 flex-1">
                  {Array.from({ length: numBars }, (_, barIdx) => (
                    <div
                      key={barIdx}
                      className="flex shrink-0 border-l border-white/[0.06]"
                      style={{ width: pixelsPerBar }}
                    >
                      {Array.from({ length: stepsPerBar }, (_, step) => {
                        const beat = findDrumHit(row.pitch, barIdx, step);
                        const isOn = !!beat;
                        const isDownbeat = step % 4 === 0;
                        return (
                          <div
                            key={step}
                            role="button"
                            tabIndex={0}
                            className="flex h-full min-h-0 min-w-0 flex-1 cursor-pointer items-center justify-center outline-none focus-visible:ring-1 focus-visible:ring-sky-400/50"
                            style={{
                              background: isDownbeat ? 'rgba(255,255,255,0.03)' : 'transparent',
                              borderLeft: isDownbeat
                                ? '1px solid rgba(255,255,255,0.08)'
                                : '1px solid rgba(255,255,255,0.03)'
                            }}
                            onKeyDown={(e) => {
                              if (e.key === 'Enter' || e.key === ' ') {
                                e.preventDefault();
                                toggleDrumStep(row.pitch, barIdx, step);
                              }
                            }}
                            onClick={(e) => {
                              e.stopPropagation();
                              toggleDrumStep(row.pitch, barIdx, step);
                            }}
                          >
                            {isOn ? (
                              <div
                                className="rounded-full shadow-[0_0_6px_rgba(99,179,237,0.4)]"
                                style={{
                                  width: 24,
                                  height: 24,
                                  background: `hsla(${rowIdx * 37}, 70%, 58%, ${Math.max(
                                    0.35,
                                    displayMidiVelocity(beat.velocity) / 127
                                  )})`
                                }}
                              />
                            ) : null}
                          </div>
                        );
                      })}
                    </div>
                  ))}
                </div>
              </div>
            ))}
          </div>
        </div>
      </div>
    </div>
  );
});

const EmptyEditorState = memo(function EmptyEditorState({ message }: { message: string }) {
  return (
    <div className="flex h-full min-h-[120px] items-center justify-center border border-dashed border-white/10 bg-[#1A2233] px-4 text-center text-sm text-white/50">
      {message}
    </div>
  );
});

function trackPickerList(track: Track, list: Track[]): Track[] {
  if (list.some((t) => t.id === track.id)) {
    return list;
  }
  return [track, ...list];
}

/** When `midiData.noteRange*` is missing, infer a sensible roll band so the editor does not open scrolled to C8. */
function catalogRangeForMelodicTrack(track: Track): { catalogLo: number; catalogHi: number } {
  const mn = track.midiData?.noteRangeMin;
  const mx = track.midiData?.noteRangeMax;
  if (typeof mn === 'number' && typeof mx === 'number' && mx >= mn) {
    return { catalogLo: mn, catalogHi: mx };
  }
  const t = track.type;
  const name = track.name.toLowerCase();
  if (t === 'bass' || t === 'sub_bass' || t === 'synth_bass' || /\bbass\b/.test(name) || name.includes('warmtape')) {
    return { catalogLo: 28, catalogHi: 55 };
  }
  if (t === 'electric_piano' || t === 'piano' || t === 'organ' || name.includes('rhodes') || name.includes('wurlitzer')) {
    return { catalogLo: 48, catalogHi: 90 };
  }
  if (t === 'strings' || t === 'cello' || t === 'violin' || /\bpad\b/.test(name)) {
    return { catalogLo: 48, catalogHi: 84 };
  }
  if (
    t === 'lead' ||
    t === 'synth_lead' ||
    t === 'pluck' ||
    t === 'flute' ||
    t === 'bansuri' ||
    name.includes('lead')
  ) {
    return { catalogLo: 55, catalogHi: 96 };
  }
  return { catalogLo: 52, catalogHi: 78 };
}

export const ClipEditorPanel = memo(function ClipEditorPanel({
  clip,
  currentKey,
  currentScale,
  isPreviewPlaying,
  embedded = false,
  onClose,
  onPlayClipPreview,
  playDisabled,
  playTitle,
  onSelectTargetTrack,
  onUpdateNotes,
  timeSignature = '4/4',
  track,
  tracksForPicker
}: ClipEditorPanelProps) {
  const { beatsPerBar: tsBeats, beatUnit } = parseTimeSignature(timeSignature);
  const beatsPerBar = tsBeats > 0 ? tsBeats : 4;
  const gridSize = useTimelineStore((state) => state.gridSize);
  const [editorZoom, setEditorZoom] = useState(1);
  const pixelsPerBar = beatsPerBar * PX_PER_BEAT * editorZoom;
  const hasMidi = Boolean(clip) || Boolean(track.midiData?.clips?.length);
  const pickable = useMemo(() => trackPickerList(track, tracksForPicker), [track, tracksForPicker]);
  const instrumentLabel = String(track.instrumentId ?? track.type).replace(/_/g, ' ');
  const snapBars = Math.max(
    minClipLengthBars(beatsPerBar, beatUnit),
    gridStepBars(gridSize, beatsPerBar, beatUnit) || minClipLengthBars(beatsPerBar, beatUnit)
  );
  const highlightScale =
    currentKey?.trim().length ? currentScale ?? inferScaleTypeFromKey(currentKey) : undefined;

  const midiCopilotSettings = useAppStore((s) => s.midiCopilotSettings);
  const projectBpm = useAppStore((s) => s.currentProject?.bpm ?? 85);
  const [ghostNotes, setGhostNotes] = useState<MidiNoteEvent[]>([]);
  const copilotRequestId = useRef(0);

  const handlePreviewPlay = useCallback(() => {
    void (async () => {
      try {
        await Tone.start();
      } catch {
        /* gesture/context */
      }
      await resumeNativeAudioContext();
      onPlayClipPreview();
    })();
  }, [onPlayClipPreview]);

  const clipLenDisplay =
    typeof clip.lengthBars === 'number' && Number.isFinite(clip.lengthBars)
      ? clip.lengthBars
      : typeof clip.length === 'number' && Number.isFinite(clip.length)
        ? clip.length
        : getClipLength(clip);

  const previewTransportActive = isPreviewPlaying;

  useEffect(() => {
    let cancelled = false;
    let timerId: ReturnType<typeof setTimeout> | undefined;

    if (!midiCopilotSettings.enabled || track.type === 'drums') {
      setGhostNotes([]);
      return () => undefined;
    }

    const valid = filterValidNotes(clip.notes);
    if (valid.length < 4 || !hasElectronBridge()) {
      setGhostNotes([]);
      return () => undefined;
    }

    const el = typeof window !== 'undefined' ? window.electron?.midiCopilot : undefined;
    if (!el?.predict) {
      return () => undefined;
    }

    const { tonic } = parseProjectKey((currentKey ?? 'C Major').trim() || 'C Major');
    const scaleResolved = highlightScale ?? inferScaleTypeFromKey(currentKey ?? 'C Major');
    const scaleTok = scaleTypeForMidiCopilot(scaleResolved);
    const suggestionCount =
      midiCopilotSettings.aggressiveness === 'conservative'
        ? 4
        : midiCopilotSettings.aggressiveness === 'creative'
          ? 16
          : 8;
    const ch = midiChannelForTrackType(track.type);

    timerId = setTimeout(() => {
      const requestId = ++copilotRequestId.current;
      void (async () => {
        try {
          const payload = {
            notes: valid.map((n) => ({
              pitch: n.pitch,
              startTick: n.startTick,
              durationTicks: n.durationTicks,
              velocity: n.velocity
            })),
            key: tonic,
            scale: scaleTok,
            bpm: projectBpm,
            ppq: MIDI_PPQ,
            noteCount: suggestionCount
          };
          const res = await window.electron!.midiCopilot.predict(payload);
          if (cancelled || requestId !== copilotRequestId.current) {
            return;
          }
          const nextGhost: MidiNoteEvent[] = (res.suggestions ?? []).map((s, i) => ({
            id: `_ghost_${s.startTick}_${s.pitch}_${i}`,
            pitch: s.pitch,
            startTick: s.startTick,
            durationTicks: Math.max(1, s.durationTicks),
            velocity: Math.max(1, Math.min(127, Math.round(s.velocity))),
            channel: ch
          }));
          setGhostNotes(nextGhost);
        } catch {
          if (!cancelled) {
            setGhostNotes([]);
          }
        }
      })();
    }, 400);

    return () => {
      cancelled = true;
      if (timerId !== undefined) {
        window.clearTimeout(timerId);
      }
    };
  }, [
    clip.id,
    clip.notes,
    currentKey,
    highlightScale,
    midiCopilotSettings.aggressiveness,
    midiCopilotSettings.enabled,
    projectBpm,
    track.type
  ]);

  return (
    <div className={`flex h-full w-full min-w-0 flex-col ${embedded ? 'bg-[#121214]' : 'bg-[#0B0F1A]'}`}>
      <header
        className={`grid w-full shrink-0 grid-cols-[1fr_minmax(0,auto)_1fr] items-center gap-2 border-b border-white/10 ${
          embedded ? 'min-h-10 px-3 py-1.5' : 'min-h-14 px-4 py-3 sm:px-5'
        }`}
      >
        <div className="flex min-w-0 items-center gap-3 pr-2">
          <div className="flex min-w-0 items-center gap-2.5 text-sm">
            <span className="shrink-0 text-sm font-medium text-white/50">Track</span>
            <select
              className="max-w-[min(100%,260px)] rounded-md border border-white/12 bg-black/35 py-2 pl-2.5 pr-2 text-base text-white/95 shadow-sm outline-none focus:border-white/25"
              value={track.id}
              onChange={(e) => onSelectTargetTrack(e.target.value)}
            >
              {pickable.map((t) => (
                <option key={t.id} value={t.id}>
                  {t.name}
                </option>
              ))}
            </select>
          </div>
          <div className="hidden h-5 w-px shrink-0 bg-white/10 md:block" />
          <div className="min-w-0 max-md:hidden">
            <div className="truncate text-base font-medium text-white/90">
              {track.name} · {clip.pattern}
            </div>
            <div className="truncate text-sm capitalize text-white/45">{instrumentLabel}</div>
          </div>
        </div>
        <div className="flex flex-wrap items-center justify-center gap-2.5 text-sm text-white/75">
          <button
            type="button"
            className={`mr-1 flex h-9 w-9 shrink-0 items-center justify-center rounded-md border text-white/90 transition hover:bg-white/[0.1] disabled:pointer-events-none disabled:opacity-40 ${
              previewTransportActive
                ? 'border-emerald-400/35 bg-emerald-500/15'
                : 'border-white/12 bg-white/[0.05]'
            }`}
            onClick={handlePreviewPlay}
            disabled={playDisabled}
            aria-label={previewTransportActive ? 'Stop clip preview' : 'Play clip preview'}
            title={playTitle}
          >
            {previewTransportActive ? (
              <Pause className="size-[18px]" strokeWidth={2.25} />
            ) : (
              <Play className="size-[18px] pl-0.5" strokeWidth={2.25} />
            )}
          </button>
          <span style={{ fontSize: 11, color: 'rgba(255,255,255,0.4)', marginLeft: 12 }}>
            {isPreviewPlaying
              ? '▶ Playing preview...'
              : `${clip.notes?.length ?? 0} notes · ${Number(clipLenDisplay).toFixed(1)} bars`}
          </span>
          <button
            type="button"
            className="flex h-9 w-9 items-center justify-center rounded-md border border-white/12 bg-white/[0.05] text-lg font-medium text-white/90 transition hover:bg-white/[0.1]"
            onClick={() => setEditorZoom((z) => Math.max(ZOOM_MIN, z - ZOOM_STEP))}
            aria-label="Zoom out"
          >
            −
          </button>
          <span className="min-w-[4.5rem] text-center font-mono text-sm tabular-nums text-white/90">
            {editorZoom.toFixed(2)}x
          </span>
          <button
            type="button"
            className="rounded-md border border-white/12 bg-white/[0.05] px-2 py-1 text-xs text-white/85 hover:bg-white/[0.1]"
            title="Quantize all notes to the current snap grid (100%). Hold Alt while drawing or dragging notes to skip snap."
            onClick={() => {
              setGhostNotes([]);
              const quantized = clip.notes.map((note) => ({
                ...note,
                startTick: quantizeStartTickToGrid(note.startTick, snapBars, beatsPerBar),
                durationTicks: quantizeDurationTicksToGrid(note.durationTicks, snapBars, beatsPerBar)
              }));
              void onUpdateNotes(quantized, { historyLabel: 'Quantize notes' });
            }}
          >
            Quantize
          </button>
          <button
            type="button"
            className="flex h-9 w-9 items-center justify-center rounded-md border border-white/12 bg-white/[0.05] text-lg font-medium text-white/90 transition hover:bg-white/[0.1]"
            onClick={() => setEditorZoom((z) => Math.min(ZOOM_MAX, z + ZOOM_STEP))}
            aria-label="Zoom in"
          >
            +
          </button>
        </div>
        <div className="flex justify-end pl-2">
          {!embedded ? (
            <button
              type="button"
              className="rounded-md p-1.5 text-2xl leading-none text-white/50 transition hover:bg-white/5 hover:text-white"
              onClick={() => {
                onClose();
              }}
              aria-label="Close clip editor"
            >
              ✕
            </button>
          ) : null}
        </div>
      </header>

      <div className="min-h-0 flex-1 overflow-hidden">
        {!hasMidi ? (
          <EmptyEditorState message="No MIDI clips on this track — project data may need normalization." />
        ) : track.type === 'drums' ? (
          <DrumRoll
            clip={clip}
            onUpdateNotes={onUpdateNotes}
            pixelsPerBar={pixelsPerBar}
            beatsPerBar={beatsPerBar}
            snapBars={snapBars}
            trackColor={track.color}
          />
        ) : (
          <PianoRoll
            clip={clip}
            onUpdateNotes={onUpdateNotes}
            pixelsPerBar={pixelsPerBar}
            beatsPerBar={beatsPerBar}
            snapBars={snapBars}
            {...catalogRangeForMelodicTrack(track)}
            {...(typeof currentKey === 'string' ? { currentKey } : {})}
            {...(highlightScale !== undefined ? { currentScale: highlightScale } : {})}
            midiChannel={midiChannelForTrackType(track.type)}
            ghostNotes={ghostNotes}
            clearGhostNotes={() => setGhostNotes([])}
            copilotEnabled={midiCopilotSettings.enabled}
            debugLabel={`${track.name}:${track.type}`}
          />
        )}
      </div>
    </div>
  );
});
