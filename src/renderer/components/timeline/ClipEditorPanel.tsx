import {
  memo,
  useEffect,
  useLayoutEffect,
  useMemo,
  useRef,
  useState,
  type PointerEvent as ReactPointerEvent
} from 'react';
import { Pause, Play } from 'lucide-react';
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
import { getClipLength } from '@common/project';
import { isMidiNoteAudibleInClip } from '@common/midiSchedule';

/** Horizontal rules only once per octave to reduce striped visual noise vs every semitone. */
const PIANO_ROLL_H_CYCLE_PX = 12 * PIANO_ROW_HEIGHT;
import type { MidiClip, MidiNoteEvent, Track } from '@common/types';
import { parseTimeSignature, PX_PER_BEAT } from '@/components/timeline/timelineMath';
import { useAppStore } from '@/hooks/useAppStore';
import { useTimelineStore } from '@/hooks/useTimelineStore';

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

function clipVisibleNotes(clip: MidiClip): MidiNoteEvent[] {
  return filterValidNotes(clip.notes).filter((note) => isMidiNoteAudibleInClip(clip, note));
}

function clampMidiPiano(midi: number): number {
  return Math.max(PIANO_MIDI_MIN, Math.min(PIANO_MIDI_MAX, midi));
}

function quantizeBar(bar: number, snapBars: number): number {
  const step = Math.max(0.03125, snapBars);
  return Number((Math.round(bar / step) * step).toFixed(6));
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

function buildMelodicNote(clip: MidiClip, localBar: number, midi: number, snapBars: number): MidiNoteEvent {
  const t = quantizeBar(localBar, snapBars) + clipStart0(clip);
  return {
    id: crypto.randomUUID(),
    midi: clampMidiPiano(midi),
    pitch: Tone.Frequency(clampMidiPiano(midi), 'midi').toNote(),
    time: t,
    duration: DEFAULT_MELODIC_DURATION_BARS,
    velocity: 90
  };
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
  timeSignature?: string;
  track: Track;
  /** Tracks with at least one MIDI clip — used for the header track switcher. */
  tracksForPicker: Track[];
}

const PianoRoll = memo(function PianoRoll({
  clip,
  onUpdateNotes,
  pixelsPerBar,
  beatsPerBar,
  snapBars,
  catalogLo,
  catalogHi,
  debugLabel = ''
}: {
  clip: MidiClip;
  onUpdateNotes: (notes: MidiNoteEvent[]) => Promise<void>;
  pixelsPerBar: number;
  beatsPerBar: number;
  snapBars: number;
  /** GM / track register hints — used to scroll the view to the right octave when opening the editor. */
  catalogLo?: number;
  catalogHi?: number;
  debugLabel?: string;
}) {
  const [selectedNoteIds, setSelectedNoteIds] = useState<string[]>([]);
  const [hoveredNoteId, setHoveredNoteId] = useState<string | null>(null);
  const dragNoteRef = useRef<MidiNoteEvent[] | null>(null);

  const pitches = useMemo(
    () => Array.from({ length: PIANO_MIDI_MAX - PIANO_MIDI_MIN + 1 }, (_, i) => PIANO_MIDI_MAX - i),
    []
  );
  const clipLen = getClipLength(clip);
  const start0 = clipStart0(clip);
  const widthPx = useMemo(() => barToX(clipLen, pixelsPerBar), [clipLen, pixelsPerBar]);
  const heightPx = pitches.length * PIANO_ROW_HEIGHT;
  const gridLines = useMemo(
    () => getGridLines(Math.ceil(clipLen) + 1, pixelsPerBar, beatsPerBar),
    [clipLen, pixelsPerBar, beatsPerBar]
  );
  const visibleNotes = useMemo(() => {
    const sorted = clipVisibleNotes(clip).sort((a, b) => a.time - b.time || a.midi - b.midi);
    const bassLike =
      /\bbass\b/i.test(debugLabel) ||
      debugLabel.toLowerCase().includes('warm') ||
      debugLabel.toLowerCase().includes('tape');
    if (bassLike) {
      console.log(
        `[MidiPipeline] pianoRoll:read | ${debugLabel || clip.id} clip=${clip.id.slice(0, 8)}… raw=${
          clip.notes.length
        } visible=${sorted.length} getClipLength=${clipLen}`
      );
    }
    return sorted;
  }, [clip, clipLen, debugLabel]);
  const maxLocalBar = clipLen - snapBars * 0.5;
  const scrollRef = useRef<HTMLDivElement | null>(null);

  useLayoutEffect(() => {
    const id = requestAnimationFrame(() => {
      const el = scrollRef.current;
      if (!el || el.clientHeight < 32) {
        return;
      }
      const raw = filterValidNotes(clip.notes);
      let midMidi: number;
      if (raw.length > 0) {
        const midis = raw.map((n) => clampMidiPiano(n.midi));
        midMidi = (Math.min(...midis) + Math.max(...midis)) / 2;
      } else if (typeof catalogLo === 'number' && typeof catalogHi === 'number' && catalogHi >= catalogLo) {
        midMidi = (catalogLo + catalogHi) / 2;
      } else {
        midMidi = 64;
      }
      const centerY = midiToY(midMidi) + PIANO_ROW_HEIGHT / 2;
      const top = Math.max(0, centerY - el.clientHeight / 2);
      el.scrollTo({ top, left: el.scrollLeft });
    });
    return () => cancelAnimationFrame(id);
  }, [clip, catalogLo, catalogHi]);

  useEffect(() => {
    setSelectedNoteIds((prev) => prev.filter((id) => visibleNotes.some((note) => note.id === id)));
  }, [visibleNotes]);

  useEffect(() => {
    const handleKeyDown = (event: KeyboardEvent) => {
      if ((event.key === 'Backspace' || event.key === 'Delete') && selectedNoteIds.length > 0) {
        event.preventDefault();
        const selected = new Set(selectedNoteIds);
        void onUpdateNotes(clip.notes.filter((note) => !selected.has(note.id)));
        setSelectedNoteIds([]);
        return;
      }

      if ((event.metaKey || event.ctrlKey) && event.key.toLowerCase() === 'd' && selectedNoteIds.length > 0) {
        event.preventDefault();
        const selected = clip.notes.filter((note) => selectedNoteIds.includes(note.id));
        const duplicates = selected.map((note) => ({
          ...note,
          id: crypto.randomUUID(),
          time: note.time + note.duration
        }));
        void onUpdateNotes([...clip.notes, ...duplicates]);
        setSelectedNoteIds(duplicates.map((note) => note.id));
      }
    };
    window.addEventListener('keydown', handleKeyDown);
    return () => window.removeEventListener('keydown', handleKeyDown);
  }, [clip.notes, onUpdateNotes, selectedNoteIds]);

  const localBarForNote = (note: MidiNoteEvent) => note.time - start0;

  const startNoteDrag = (event: ReactPointerEvent<HTMLButtonElement>, note: MidiNoteEvent) => {
    event.preventDefault();
    event.stopPropagation();
    const selectedIds = selectedNoteIds.includes(note.id) ? selectedNoteIds : [note.id];
    setSelectedNoteIds(selectedIds);
    const startX = event.clientX;
    const startY = event.clientY;
    const selectedAtStart = clip.notes.filter((n) => selectedIds.includes(n.id));
    const startMap = new Map(selectedAtStart.map((n) => [n.id, { local: localBarForNote(n), midi: n.midi }]));
    let currentNotes = clip.notes;
    let lastPreviewMidi = note.midi;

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
        const nextMidi = clampMidiPiano(start.midi - deltaPitch);
        return {
          ...c,
          midi: nextMidi,
          pitch: Tone.Frequency(nextMidi, 'midi').toNote(),
          time: start0 + nextLocal
        };
      });
      const primaryNext = currentNotes.find((n) => n.id === note.id);
      if (primaryNext && primaryNext.midi !== lastPreviewMidi) {
        playNotePreview(primaryNext.midi, note.duration);
        lastPreviewMidi = primaryNext.midi;
      }
      dragNoteRef.current = currentNotes;
    };

    const handlePointerUp = () => {
      window.removeEventListener('pointermove', handlePointerMove);
      window.removeEventListener('pointerup', handlePointerUp);
      const nextNotes = dragNoteRef.current ?? currentNotes;
      dragNoteRef.current = null;
      if (nextNotes !== clip.notes) {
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
    const startDur = note.duration;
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
      currentNotes = clip.notes.map((c) => (c.id === note.id ? { ...c, duration: Number(dur.toFixed(4)) } : c));
      dragNoteRef.current = currentNotes;
    };
    const handlePointerUp = () => {
      window.removeEventListener('pointermove', handlePointerMove);
      window.removeEventListener('pointerup', handlePointerUp);
      const nextNotes = dragNoteRef.current ?? currentNotes;
      dragNoteRef.current = null;
      if (nextNotes !== clip.notes) {
        void onUpdateNotes(nextNotes);
      }
    };
    window.addEventListener('pointermove', handlePointerMove);
    window.addEventListener('pointerup', handlePointerUp);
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

  const selectedVelocity = useMemo(() => {
    if (selectedNoteIds.length === 0) {
      return DEFAULT_VELOCITY;
    }
    const selected = visibleNotes.filter((note) => selectedNoteIds.includes(note.id));
    if (selected.length === 0) {
      return DEFAULT_VELOCITY;
    }
    return Math.round(selected.reduce((sum, note) => sum + note.velocity, 0) / selected.length);
  }, [selectedNoteIds, visibleNotes]);

  return (
    <div ref={scrollRef} className="h-full min-h-0 w-full overflow-auto bg-[#1A2233]">
      <div className="flex" style={{ width: 80 + gridW, minWidth: '100%' }}>
        <div
          className="sticky left-0 z-20 w-20 shrink-0 border-r border-white/10 bg-[#121a22] shadow-[2px_0_8px_rgba(0,0,0,0.25)]"
          style={{ height: heightPx }}
        >
          {pitches.map((pitch) => (
            <div
              key={pitch}
              className="flex w-full items-center border-b border-white/[0.05] pl-1.5 pr-1 text-xs tabular-nums text-white/55"
              style={{ height: PIANO_ROW_HEIGHT }}
            >
              {Tone.Frequency(pitch, 'midi').toNote()}
            </div>
          ))}
        </div>
        <div
          className="relative shrink-0"
          style={{
            width: gridW,
            height: heightPx,
            backgroundImage: `repeating-linear-gradient(to bottom,
              transparent 0,
              transparent ${PIANO_ROLL_H_CYCLE_PX - 1}px,
              rgba(255,255,255,0.05) ${PIANO_ROLL_H_CYCLE_PX - 1}px,
              rgba(255,255,255,0.05) ${PIANO_ROLL_H_CYCLE_PX}px)`
          }}
          onClick={(e) => {
            if (e.target !== e.currentTarget) {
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
            const next = buildMelodicNote(clip, localBar, midi, snapBars);
            setSelectedNoteIds([next.id]);
            playNotePreview(midi, 0.2);
            void onUpdateNotes([...clip.notes, next]);
          }}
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
              className="pointer-events-none absolute top-0 bottom-0 z-[6] w-px bg-white/90 shadow-[0_0_6px_rgba(255,255,255,0.45)]"
              style={{ left: playheadLeftPx }}
              aria-hidden
            />
          ) : null}
          {visibleNotes.map((note) => {
            const left = noteXInClip(note, clip, pixelsPerBar);
            const w = Math.max(8, durationToWidth(note.duration, pixelsPerBar));
            const top = midiToY(clampMidiPiano(note.midi));
            const selected = selectedNoteIds.includes(note.id);
            return (
              <div
                key={note.id}
                className={`absolute rounded-sm border transition-[box-shadow,filter] ${
                  selected
                    ? 'z-[2] border-white/60 shadow-[0_0_0_1px_rgba(255,255,255,0.2)]'
                    : 'border-white/10'
                } ${hoveredNoteId === note.id && !selected ? 'brightness-110' : ''}`}
                style={{
                  left,
                  top,
                  width: w,
                  height: PIANO_ROW_HEIGHT - 2,
                  opacity: noteOpacityFromVelocity(note.velocity),
                  backgroundColor: 'rgba(126, 146, 172, 0.72)'
                }}
                onPointerEnter={() => setHoveredNoteId(note.id)}
                onPointerLeave={() => setHoveredNoteId((id) => (id === note.id ? null : id))}
              >
                <button
                  type="button"
                  className="absolute inset-0 cursor-move rounded-sm"
                  onClick={(e) => {
                    e.stopPropagation();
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
                  className="absolute inset-y-0 right-0 w-2.5 min-w-[10px] cursor-ew-resize rounded-r-sm bg-black/25"
                  onPointerDown={(e) => startResize(e, note)}
                />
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
    </div>
  );
});

const DrumRoll = memo(function DrumRoll({
  clip,
  onUpdateNotes,
  pixelsPerBar,
  beatsPerBar,
  snapBars
}: {
  clip: MidiClip;
  onUpdateNotes: (notes: MidiNoteEvent[]) => Promise<void>;
  pixelsPerBar: number;
  beatsPerBar: number;
  snapBars: number;
}) {
  const [selectedId, setSelectedId] = useState<string | null>(null);
  const [hoveredId, setHoveredId] = useState<string | null>(null);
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
  const clipLenDrum = getClipLength(clip);
  const widthPx = useMemo(() => barToX(clipLenDrum, pixelsPerBar), [clipLenDrum, pixelsPerBar]);
  const h = rows.length * PIANO_ROW_HEIGHT;
  const gridLines = useMemo(
    () => getGridLines(Math.ceil(clipLenDrum) + 1, pixelsPerBar, beatsPerBar),
    [clipLenDrum, pixelsPerBar, beatsPerBar]
  );
  const vis = useMemo(() => clipVisibleNotes(clip), [clip]);
  const maxL = clipLenDrum - 0.001;
  const dragRef = useRef<MidiNoteEvent[] | null>(null);

  useEffect(() => {
    const handleKeyDown = (event: KeyboardEvent) => {
      if ((event.key === 'Backspace' || event.key === 'Delete') && selectedId) {
        event.preventDefault();
        void onUpdateNotes(clip.notes.filter((note) => note.id !== selectedId));
        setSelectedId(null);
      }
    };
    window.addEventListener('keydown', handleKeyDown);
    return () => window.removeEventListener('keydown', handleKeyDown);
  }, [clip.notes, onUpdateNotes, selectedId]);
  const drumLaneW = 160;
  const gridWDrum = Math.max(2400, widthPx);
  const scrollRefDrum = useRef<HTMLDivElement | null>(null);

  const clipPreviewLocalBarDrum = useAppStore((s) =>
    s.audioState.clipPreviewClipId === clip.id ? s.audioState.currentPlayhead : null
  );
  const playheadLeftPxDrum =
    clipPreviewLocalBarDrum === null
      ? null
      : barToX(Math.min(Math.max(0, clipPreviewLocalBarDrum), clipLenDrum), pixelsPerBar);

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

  return (
    <div ref={scrollRefDrum} className="h-full min-h-0 w-full overflow-auto bg-[#1A2233]">
      <div className="flex" style={{ width: drumLaneW + gridWDrum, minWidth: '100%' }}>
        <div
          className="sticky left-0 z-20 shrink-0 border-r border-white/10 bg-[#121a22] shadow-[2px_0_8px_rgba(0,0,0,0.25)]"
          style={{ width: drumLaneW, height: h }}
        >
          {rows.map((r) => {
            const key = r.fixed ? `m-${r.midi}` : 'other';
            return (
              <div
                key={key}
                className="flex w-full items-center border-b border-white/[0.05] px-2 text-[11px] leading-snug text-white/55"
                style={{ height: PIANO_ROW_HEIGHT }}
              >
                {r.fixed
                  ? `${Tone.Frequency(r.midi, 'midi').toNote()} · ${DRUM_LANE_NAMES[r.midi] ?? r.midi}`
                  : 'Other (GM)'}
              </div>
            );
          })}
        </div>
        <div
          className="relative shrink-0"
          style={{
            width: gridWDrum,
            height: h,
            backgroundImage: `repeating-linear-gradient(to bottom,
              transparent 0,
              transparent ${PIANO_ROLL_H_CYCLE_PX - 1}px,
              rgba(255,255,255,0.05) ${PIANO_ROLL_H_CYCLE_PX - 1}px,
              rgba(255,255,255,0.05) ${PIANO_ROLL_H_CYCLE_PX}px)`
          }}
          onClick={(e) => {
            if (e.target !== e.currentTarget) {
              return;
            }
            const b = e.currentTarget.getBoundingClientRect();
            const lx = Math.max(0, e.clientX - b.left);
            const ly = Math.max(0, e.clientY - b.top);
            const rawBClick = Math.min(maxL, lx / pixelsPerBar);
            const localB = e.altKey ? Number(rawBClick.toFixed(5)) : quantizeBar(rawBClick, snapBars);
            const ri = Math.min(rows.length - 1, Math.floor(ly / PIANO_ROW_HEIGHT));
            if (ri === rows.length - 1) {
              return;
            }
            const midi = DEFAULT_DRUM_LANE_MIDIS[ri] ?? 36;
            const t = start0 + localB;
            if (!Number.isFinite(t)) {
              return;
            }
            const n = buildDrumNote(midi, t);
            setSelectedId(n.id);
            playNotePreview(midi, 0.1);
            void onUpdateNotes([...clip.notes, n]);
          }}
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
              className="pointer-events-none absolute top-0 bottom-0 z-[6] w-px bg-white/90 shadow-[0_0_6px_rgba(255,255,255,0.45)]"
              style={{ left: playheadLeftPxDrum }}
              aria-hidden
            />
          ) : null}
          {vis.map((note) => {
            const row = rowForMidi(note.midi);
            const top = drumYFromRow(row, PIANO_ROW_HEIGHT);
            const left = noteXInClip(note, clip, pixelsPerBar);
            const w = Math.max(3, durationToWidth(note.duration, pixelsPerBar));
            const selected = selectedId === note.id;
            return (
              <div
                key={note.id}
                className={`absolute rounded-sm border transition ${
                  selected
                    ? 'z-[2] border-white/80'
                    : hoveredId === note.id
                      ? 'border-white/35'
                      : 'border-white/12'
                }`}
                style={{
                  left,
                  top: top + 1,
                  width: w,
                  height: PIANO_ROW_HEIGHT - 2,
                  opacity: noteOpacityFromVelocity(note.velocity),
                  backgroundColor: 'rgba(126, 146, 172, 0.75)'
                }}
                onPointerEnter={() => setHoveredId(note.id)}
                onPointerLeave={() => setHoveredId((x) => (x === note.id ? null : x))}
                role="presentation"
                onClick={(e) => {
                  e.stopPropagation();
                  setSelectedId(note.id);
                }}
                onPointerDown={(event) => {
                  event.stopPropagation();
                  setSelectedId(note.id);
                  const startX = event.clientX;
                  const startTime = note.time;
                  let nextNotes = clip.notes;
                  const handleMove = (moveEvent: PointerEvent) => {
                    const delta = (moveEvent.clientX - startX) / pixelsPerBar;
                    const rawT = Math.max(0, Math.min(maxL, startTime - start0 + delta));
                    const local = moveEvent.altKey
                      ? Number(rawT.toFixed(5))
                      : quantizeBar(rawT, snapBars);
                    nextNotes = clip.notes.map((candidate) =>
                      candidate.id === note.id
                        ? { ...candidate, time: Number((start0 + local).toFixed(4)) }
                        : candidate
                    );
                    dragRef.current = nextNotes;
                  };
                  const handleUp = () => {
                    window.removeEventListener('pointermove', handleMove);
                    window.removeEventListener('pointerup', handleUp);
                    const commit = dragRef.current ?? nextNotes;
                    dragRef.current = null;
                    if (commit !== clip.notes) {
                      void onUpdateNotes(commit);
                    }
                  };
                  window.addEventListener('pointermove', handleMove);
                  window.addEventListener('pointerup', handleUp, { once: true });
                }}
              />
            );
          })}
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
  isPreviewPlaying,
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
  const { beatsPerBar: tsBeats } = parseTimeSignature(timeSignature);
  const beatsPerBar = tsBeats > 0 ? tsBeats : 4;
  const gridSize = useTimelineStore((state) => state.gridSize);
  const [editorZoom, setEditorZoom] = useState(1);
  const pixelsPerBar = beatsPerBar * PX_PER_BEAT * editorZoom;
  const hasMidi = Boolean(track.midiData?.clips?.length);
  const pickable = useMemo(() => trackPickerList(track, tracksForPicker), [track, tracksForPicker]);
  const instrumentLabel = String(track.instrumentId ?? track.type).replace(/_/g, ' ');
  const snapBars = Math.max(0.03125, gridSize);

  return (
    <div className="flex h-full w-full min-w-0 flex-col bg-[#0B0F1A]">
      <header className="grid w-full shrink-0 grid-cols-[1fr_minmax(0,auto)_1fr] items-center gap-2 border-b border-white/10 px-4 py-3 min-h-14 sm:px-5">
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
        <div className="flex items-center justify-center gap-2.5 text-sm text-white/75">
          <button
            type="button"
            className={`mr-1 flex h-9 w-9 shrink-0 items-center justify-center rounded-md border text-white/90 transition hover:bg-white/[0.1] disabled:pointer-events-none disabled:opacity-40 ${
              isPreviewPlaying
                ? 'border-emerald-400/35 bg-emerald-500/15'
                : 'border-white/12 bg-white/[0.05]'
            }`}
            onClick={() => void onPlayClipPreview()}
            disabled={playDisabled}
            aria-label={isPreviewPlaying ? 'Pause clip preview' : 'Play clip in isolation'}
            title={playTitle}
          >
            {isPreviewPlaying ? (
              <Pause className="size-[18px]" strokeWidth={2.25} />
            ) : (
              <Play className="size-[18px] pl-0.5" strokeWidth={2.25} />
            )}
          </button>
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
              const start = clipStart0(clip);
              const quantized = clip.notes.map((note) => ({
                ...note,
                time: Number((start + quantizeBar(Math.max(0, note.time - start), snapBars)).toFixed(4)),
                duration: Number(Math.max(snapBars, quantizeBar(note.duration, snapBars)).toFixed(4))
              }));
              void onUpdateNotes(quantized);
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
          <button
            type="button"
            className="rounded-md p-1.5 text-2xl leading-none text-white/50 transition hover:bg-white/5 hover:text-white"
            onClick={onClose}
            aria-label="Close clip editor"
          >
            ✕
          </button>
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
          />
        ) : (
          <PianoRoll
            clip={clip}
            onUpdateNotes={onUpdateNotes}
            pixelsPerBar={pixelsPerBar}
            beatsPerBar={beatsPerBar}
            snapBars={snapBars}
            {...catalogRangeForMelodicTrack(track)}
            debugLabel={`${track.name}:${track.type}`}
          />
        )}
      </div>
    </div>
  );
});
