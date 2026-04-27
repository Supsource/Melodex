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
import type { MidiClip, MidiNoteEvent, Track } from '@common/types';
import { BEATS_PER_BAR, parseTimeSignature, PX_PER_BEAT } from '@/components/timeline/timelineMath';
import { useAppStore } from '@/hooks/useAppStore';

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
            backgroundImage: `repeating-linear-gradient(to bottom, rgba(255,255,255,0.06) 0, rgba(255,255,255,0.06) 1px, transparent 1px, transparent ${PIANO_ROW_HEIGHT}px)`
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
              className="pointer-events-none absolute top-0 bottom-0 z-[6] w-px bg-white/90 shadow-[0_0_6px_rgba(255,255,255,0.45)]"
              style={{ left: playheadLeftPx }}
              aria-hidden
            />
          ) : null}
          {visibleNotes.map((note) => {
            const left = noteXInClip(note, clip, pixelsPerBar);
            const w = Math.max(8, durationToWidth(note.duration, pixelsPerBar));
            const top = midiToY(clampMidiPiano(note.midi));
            const selected = selectedNoteId === note.id;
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
                  backgroundColor: 'rgba(100, 168, 115, 0.65)'
                }}
                onPointerEnter={() => setHoveredNoteId(note.id)}
                onPointerLeave={() => setHoveredNoteId((id) => (id === note.id ? null : id))}
              >
                <button
                  type="button"
                  className="absolute inset-0 cursor-move rounded-sm"
                  onClick={(e) => {
                    e.stopPropagation();
                    setSelectedNoteId(note.id);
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
            backgroundImage: `repeating-linear-gradient(to bottom, rgba(255,255,255,0.06) 0, rgba(255,255,255,0.06) 1px, transparent 1px, transparent ${PIANO_ROW_HEIGHT}px)`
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
                  backgroundColor: 'rgba(100, 168, 115, 0.7)'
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
  const [editorZoom, setEditorZoom] = useState(1);
  const pixelsPerBar = BEATS_PER_BAR * PX_PER_BEAT * editorZoom;
  const hasMidi = Boolean(track.midiData?.clips?.length);
  const pickable = useMemo(() => trackPickerList(track, tracksForPicker), [track, tracksForPicker]);
  const instrumentLabel = String(track.instrumentId ?? track.type).replace(/_/g, ' ');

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
