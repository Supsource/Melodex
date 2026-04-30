import {
  memo,
  useEffect,
  useLayoutEffect,
  useMemo,
  useRef,
  useState,
  type PointerEvent as ReactPointerEvent
} from 'react';
import { Pause, Play, Plus, Sparkles, X } from 'lucide-react';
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

function clipVisibleNotes(clip: MidiClip): MidiNoteEvent[] {
  const start = clipStart0(clip);
  const end = clipEndTime(clip);
  return filterValidNotes(clip.notes).filter(
    (note) => note.time >= start - 0.0001 && note.time < end - 0.0001
  );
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

function buildMelodicNote(clip: MidiClip, localBar: number, midi: number): MidiNoteEvent {
  const t = quantizeBar(localBar) + clipStart0(clip);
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
  /** Trigger AI copilot scoped to this clip's section. */
  onRequestGenerate?: ((clip: MidiClip) => void) | undefined;
  timeSignature?: string;
  track: Track;
  /** Tracks with at least one MIDI clip — used for the header track switcher. */
  tracksForPicker: Track[];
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
  const [selectedNoteId, setSelectedNoteId] = useState<string | null>(null);
  const [hoveredNoteId, setHoveredNoteId] = useState<string | null>(null);
  const dragNoteRef = useRef<MidiNoteEvent[] | null>(null);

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
  const visibleNotes = useMemo(
    () => clipVisibleNotes(clip).sort((a, b) => a.time - b.time || a.midi - b.midi),
    [clip]
  );
  const maxLocalBar = clip.lengthBars - SNAP_BARS * 0.5;
  const scrollRef = useRef<HTMLDivElement | null>(null);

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

  useEffect(() => {
    if (selectedNoteId && !visibleNotes.some((note) => note.id === selectedNoteId)) {
      setSelectedNoteId(null);
    }
  }, [selectedNoteId, visibleNotes]);

  useEffect(() => {
    const handleKeyDown = (event: KeyboardEvent) => {
      if ((event.key === 'Backspace' || event.key === 'Delete') && selectedNoteId) {
        event.preventDefault();
        void onUpdateNotes(clip.notes.filter((note) => note.id !== selectedNoteId));
        setSelectedNoteId(null);
      }
    };
    window.addEventListener('keydown', handleKeyDown);
    return () => window.removeEventListener('keydown', handleKeyDown);
  }, [clip.notes, onUpdateNotes, selectedNoteId]);

  const localBarForNote = (note: MidiNoteEvent) => note.time - start0;

  const startNoteDrag = (event: ReactPointerEvent<HTMLButtonElement>, note: MidiNoteEvent) => {
    event.preventDefault();
    event.stopPropagation();
    setSelectedNoteId(note.id);
    const startX = event.clientX;
    const startY = event.clientY;
    const startLocal = localBarForNote(note);
    const startMidi = note.midi;
    let currentNotes = clip.notes;
    let lastPreviewMidi = startMidi;

    const handlePointerMove = (moveEvent: PointerEvent) => {
      const deltaLocal = (moveEvent.clientX - startX) / pixelsPerBar;
      const deltaPitch = Math.round((moveEvent.clientY - startY) / PIANO_ROW_HEIGHT);
      const nextLocal = Math.max(0, Math.min(maxLocalBar, quantizeBar(startLocal + deltaLocal)));
      const nextMidi = clampMidiPiano(startMidi - deltaPitch);
      if (nextMidi !== lastPreviewMidi) {
        playNotePreview(nextMidi, note.duration);
        lastPreviewMidi = nextMidi;
      }
      const nextT = start0 + nextLocal;
      currentNotes = clip.notes.map((c) =>
        c.id === note.id
          ? {
              ...c,
              midi: nextMidi,
              pitch: Tone.Frequency(nextMidi, 'midi').toNote(),
              time: nextT
            }
          : c
      );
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
    setSelectedNoteId(note.id);
    const startX = event.clientX;
    const startDur = note.duration;
    const startL = localBarForNote(note);
    let currentNotes = clip.notes;
    const handlePointerMove = (moveEvent: PointerEvent) => {
      const d = (moveEvent.clientX - startX) / pixelsPerBar;
      const nextD = Math.max(SNAP_BARS, quantizeBar(startDur + d));
      const cap = Math.max(SNAP_BARS, maxLocalBar - startL);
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

  const updateNoteVelocity = (noteId: string, velocity: number) => {
    const clamped = Math.max(1, Math.min(127, Math.round(velocity)));
    const next = clip.notes.map((n) => (n.id === noteId ? { ...n, velocity: clamped } : n));
    void onUpdateNotes(next);
  };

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
          className="relative shrink-0"
          style={{
            width: gridW,
            height: heightPx,
            backgroundColor: ED_GRID_BG,
            backgroundImage: `repeating-linear-gradient(to bottom, transparent 0, transparent ${PIANO_ROW_HEIGHT - 1}px, rgba(255,255,255,0.04) ${PIANO_ROW_HEIGHT - 1}px, rgba(255,255,255,0.04) ${PIANO_ROW_HEIGHT}px)`
          }}
          onClick={(e) => {
            if (e.target !== e.currentTarget) {
              return;
            }
            const b = e.currentTarget.getBoundingClientRect();
            const localX = Math.max(0, e.clientX - b.left);
            const localY = Math.max(0, e.clientY - b.top);
            const localBar = quantizeBar(Math.min(maxLocalBar, localX / pixelsPerBar));
            const rowI = Math.floor(localY / PIANO_ROW_HEIGHT);
            const midi = pitches[rowI];
            if (typeof midi !== 'number') {
              return;
            }
            const next = buildMelodicNote(clip, localBar, midi);
            setSelectedNoteId(next.id);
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
            const selected = selectedNoteId === note.id;
            const velMix = Math.min(1, Math.max(0, note.velocity / 127));
            const face = `rgba(175, 186, 202, ${(0.32 + velMix * 0.28).toFixed(2)})`;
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
                  className="absolute inset-0 cursor-move rounded-[3px]"
                  onClick={(e) => {
                    e.stopPropagation();
                    setSelectedNoteId(note.id);
                  }}
                  onPointerDown={(e) => startNoteDrag(e, note)}
                />
                <button
                  type="button"
                  className="absolute inset-y-0 right-0 w-2 min-w-[8px] cursor-ew-resize rounded-r-[3px]"
                  style={{ background: 'rgba(0,0,0,0.25)' }}
                  onPointerDown={(e) => startResize(e, note)}
                />
              </div>
            );
          })}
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
              const selected = selectedNoteId === note.id;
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
                      setSelectedNoteId(note.id);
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
          className="relative shrink-0"
          style={{
            width: gridWDrum,
            height: h,
            backgroundColor: ED_GRID_BG,
            backgroundImage: `repeating-linear-gradient(to bottom, transparent 0, transparent ${PIANO_ROW_HEIGHT - 1}px, rgba(255,255,255,0.04) ${PIANO_ROW_HEIGHT - 1}px, rgba(255,255,255,0.04) ${PIANO_ROW_HEIGHT}px)`
          }}
          onClick={(e) => {
            if (e.target !== e.currentTarget) {
              return;
            }
            const b = e.currentTarget.getBoundingClientRect();
            const lx = Math.max(0, e.clientX - b.left);
            const ly = Math.max(0, e.clientY - b.top);
            const localB = quantizeBar(Math.min(maxL, lx / pixelsPerBar));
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
            const selected = selectedId === note.id;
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
                onClick={(e) => {
                  e.stopPropagation();
                  setSelectedId(note.id);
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
          {track.name} · {clip.section} — generate a {clip.section} variation with AI or paint notes
          manually on the grid.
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
            onClick={onAddManually}
            className="flex items-center gap-1.5 rounded-md border px-3 py-2 text-[11px] font-semibold uppercase tracking-[0.16em] transition"
            style={{
              borderColor: surface.hairlineStrong,
              background: 'rgba(255,255,255,0.04)',
              color: text.primary
            }}
          >
            <Plus className="size-3.5" />
            Add manually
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
              // and can immediately start drawing notes.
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
