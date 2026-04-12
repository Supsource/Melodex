import { memo, useEffect, useMemo, useRef, useState, type PointerEvent as ReactPointerEvent } from 'react';
import { Drum, Piano, X } from 'lucide-react';
import * as Tone from 'tone';

import type { MidiClip, MidiNoteEvent, Track } from '@common/types';
import { Button } from '@/components/ui/button';

const DRUM_LANES = [
  { label: 'Kick', midi: 36 },
  { label: 'Snare', midi: 38 },
  { label: 'HiHat', midi: 42 },
  { label: 'Clap', midi: 39 },
  { label: 'Percussion', midi: 45 }
] as const;

const STEPS_PER_BAR = 16;
const STEP_DURATION_BARS = 1 / 16;
const DEFAULT_VELOCITY = 92;
const STEP_LABELS = ['1', 'e', '&', 'a', '2', 'e', '&', 'a', '3', 'e', '&', 'a', '4', 'e', '&', 'a'];
const PIANO_MIN_MIDI = 36; // C2
const PIANO_MAX_MIDI = 84; // C6
const PIANO_ROW_HEIGHT = 22;
const PIANO_BEAT_WIDTH = 28;
const PIANO_SNAP_BEATS = 0.25;
const DEFAULT_MELODIC_DURATION_BEATS = 0.5;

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
  const note = Tone.Frequency(midi, 'midi').toNote();
  synth.triggerAttackRelease(note, duration);
}

interface ClipEditorPanelProps {
  clip: MidiClip;
  height: number;
  onClose: () => void;
  onResize: (height: number) => void;
  onUpdateNotes: (notes: MidiNoteEvent[]) => Promise<void>;
  track: Track;
}

function clipStartTime(clip: MidiClip): number {
  return clip.startBar - 1;
}

function clipEndTime(clip: MidiClip): number {
  return clipStartTime(clip) + clip.lengthBars;
}

function clipVisibleNotes(clip: MidiClip): MidiNoteEvent[] {
  const clipStart = clipStartTime(clip);
  const clipEnd = clipEndTime(clip);
  return clip.notes.filter((note) => note.time >= clipStart && note.time < clipEnd);
}

function clampMidi(midi: number): number {
  return Math.max(PIANO_MIN_MIDI, Math.min(PIANO_MAX_MIDI, midi));
}

function quantizeBeat(beat: number): number {
  return Number((Math.round(beat / PIANO_SNAP_BEATS) * PIANO_SNAP_BEATS).toFixed(4));
}

function beatToBarTime(clip: MidiClip, beat: number): number {
  return Number((clipStartTime(clip) + beat / 4).toFixed(4));
}

function noteLocalBeat(clip: MidiClip, note: MidiNoteEvent): number {
  return Number(((note.time - clipStartTime(clip)) * 4).toFixed(4));
}

function buildDrumNote(midi: number, time: number): MidiNoteEvent {
  return {
    id: crypto.randomUUID(),
    midi,
    pitch: Tone.Frequency(midi, 'midi').toNote(),
    time: Number(time.toFixed(4)),
    duration: STEP_DURATION_BARS,
    velocity: DEFAULT_VELOCITY
  };
}

function buildMelodicNote(clip: MidiClip, beat: number, midi: number): MidiNoteEvent {
  return {
    id: crypto.randomUUID(),
    midi,
    pitch: Tone.Frequency(midi, 'midi').toNote(),
    time: beatToBarTime(clip, beat),
    duration: DEFAULT_MELODIC_DURATION_BEATS / 4,
    velocity: 90
  };
}

const StepSequencer = memo(function StepSequencer({
  clip,
  onUpdateNotes
}: {
  clip: MidiClip;
  onUpdateNotes: (notes: MidiNoteEvent[]) => Promise<void>;
}) {
  const totalSteps = Math.max(STEPS_PER_BAR, Math.round(clip.lengthBars * STEPS_PER_BAR));
  const visibleNotes = clipVisibleNotes(clip);

  const toggleStep = (midi: number, stepIndex: number) => {
    const time = Number((clipStartTime(clip) + stepIndex * STEP_DURATION_BARS).toFixed(4));
    const existing = visibleNotes.find((note) => note.midi === midi && Math.abs(note.time - time) < 0.001);
    
    if (!existing) {
      playNotePreview(midi, STEP_DURATION_BARS * 4);
    }
    
    const nextNotes = existing
      ? clip.notes.filter((note) => note.id !== existing.id)
      : [...clip.notes, buildDrumNote(midi, time)];

    void onUpdateNotes(nextNotes);
  };

  return (
    <div className="overflow-auto rounded-xl border border-white/8 bg-black/18">
      <div
        className="grid min-w-max"
        style={{ gridTemplateColumns: `110px repeat(${totalSteps}, minmax(28px, 1fr))` }}
      >
        <div className="sticky left-0 z-10 border-b border-r border-white/8 bg-[#111317]" />
        {Array.from({ length: totalSteps }, (_, step) => (
          <div
            key={`step-${step}`}
            className={`border-b border-r bg-[#111317] py-2 text-center text-[10px] uppercase tracking-[0.18em] text-muted-foreground ${
              step % 4 === 0 ? 'border-r-white/18' : 'border-r-white/8'
            }`}
          >
            {STEP_LABELS[step % STEPS_PER_BAR]}
          </div>
        ))}

        {DRUM_LANES.map((lane) => (
          <div key={lane.midi} className="contents">
            <div className="sticky left-0 z-10 flex items-center border-b border-r border-white/8 bg-[#16191d] px-3 text-xs font-medium text-foreground">
              {lane.label}
            </div>
            {Array.from({ length: totalSteps }, (_, stepIndex) => {
              const time = Number((clipStartTime(clip) + stepIndex * STEP_DURATION_BARS).toFixed(4));
              const active = visibleNotes.some(
                (note) => note.midi === lane.midi && Math.abs(note.time - time) < 0.001
              );

              return (
                <button
                  key={`${lane.midi}-${stepIndex}`}
                  type="button"
                  className={`h-12 border-b border-r transition ${
                    active
                      ? 'bg-[#88cc6c]/70 shadow-[inset_0_0_0_1px_rgba(255,255,255,0.18)]'
                      : stepIndex % 4 === 0
                        ? 'bg-white/[0.045] hover:bg-white/[0.08]'
                        : 'bg-white/[0.025] hover:bg-white/[0.06]'
                  } ${stepIndex % 4 === 0 ? 'border-r-white/18' : 'border-r-white/8'} border-b-white/8`}
                  onClick={() => toggleStep(lane.midi, stepIndex)}
                />
              );
            })}
          </div>
        ))}
      </div>
    </div>
  );
});

const PianoRoll = memo(function PianoRoll({
  clip,
  onUpdateNotes
}: {
  clip: MidiClip;
  onUpdateNotes: (notes: MidiNoteEvent[]) => Promise<void>;
}) {
  const [selectedNoteId, setSelectedNoteId] = useState<string | null>(null);
  const dragNoteRef = useRef<MidiNoteEvent[] | null>(null);
  const pitches = useMemo(
    () => Array.from({ length: PIANO_MAX_MIDI - PIANO_MIN_MIDI + 1 }, (_, index) => PIANO_MAX_MIDI - index),
    []
  );
  const totalBeats = Math.max(4, clip.lengthBars * 4);
  const gridWidth = totalBeats * PIANO_BEAT_WIDTH;
  const gridHeight = pitches.length * PIANO_ROW_HEIGHT;
  const visibleNotes = clipVisibleNotes(clip).sort((a, b) => a.time - b.time || a.midi - b.midi);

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
    return () => {
      window.removeEventListener('keydown', handleKeyDown);
    };
  }, [clip.notes, onUpdateNotes, selectedNoteId]);

  const startNoteDrag = (event: ReactPointerEvent<HTMLButtonElement>, note: MidiNoteEvent) => {
    event.preventDefault();
    event.stopPropagation();
    setSelectedNoteId(note.id);

    const startX = event.clientX;
    const startY = event.clientY;
    const startBeat = noteLocalBeat(clip, note);
    const startMidi = note.midi;
    let currentNotes = clip.notes;
    let lastPreviewMidi = startMidi;

    const handlePointerMove = (moveEvent: PointerEvent) => {
      const deltaBeat = quantizeBeat((moveEvent.clientX - startX) / PIANO_BEAT_WIDTH);
      const deltaPitch = Math.round((moveEvent.clientY - startY) / PIANO_ROW_HEIGHT);
      const nextBeat = Math.max(0, Math.min(totalBeats - PIANO_SNAP_BEATS, startBeat + deltaBeat));
      const nextMidi = clampMidi(startMidi - deltaPitch);

      if (nextMidi !== lastPreviewMidi) {
        playNotePreview(nextMidi, note.duration);
        lastPreviewMidi = nextMidi;
      }

      currentNotes = clip.notes.map((candidate) =>
        candidate.id === note.id
          ? {
              ...candidate,
              midi: nextMidi,
              pitch: Tone.Frequency(nextMidi, 'midi').toNote(),
              time: beatToBarTime(clip, nextBeat)
            }
          : candidate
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
    const startDurationBeats = note.duration * 4;
    let currentNotes = clip.notes;

    const handlePointerMove = (moveEvent: PointerEvent) => {
      const deltaBeat = quantizeBeat((moveEvent.clientX - startX) / PIANO_BEAT_WIDTH);
      const nextDurationBeats = Math.max(PIANO_SNAP_BEATS, startDurationBeats + deltaBeat);
      const noteStartBeat = noteLocalBeat(clip, note);
      const maxDurationBeats = Math.max(PIANO_SNAP_BEATS, totalBeats - noteStartBeat);

      currentNotes = clip.notes.map((candidate) =>
        candidate.id === note.id
          ? {
              ...candidate,
              duration: Number((Math.min(maxDurationBeats, nextDurationBeats) / 4).toFixed(4))
            }
          : candidate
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

  return (
    <div className="overflow-auto rounded-xl border border-white/8 bg-black/18">
      <div className="flex min-w-max">
        <div className="sticky left-0 z-10 border-r border-white/8 bg-[#121418]">
          {pitches.map((pitch) => (
            <div
              key={pitch}
              className="flex h-[22px] w-16 items-center border-b border-white/8 px-2 text-[10px] text-muted-foreground"
            >
              {Tone.Frequency(pitch, 'midi').toNote()}
            </div>
          ))}
        </div>

        <div
          className="relative"
          style={{
            width: gridWidth,
            height: gridHeight,
            backgroundImage:
              'linear-gradient(to right, rgba(255,255,255,0.08) 1px, transparent 1px), linear-gradient(to bottom, rgba(255,255,255,0.06) 1px, transparent 1px)',
            backgroundSize: `${PIANO_BEAT_WIDTH}px ${PIANO_ROW_HEIGHT}px`
          }}
          onClick={(event) => {
            if (event.target !== event.currentTarget) {
              return;
            }

            const bounds = event.currentTarget.getBoundingClientRect();
            const localX = Math.max(0, event.clientX - bounds.left);
            const localY = Math.max(0, event.clientY - bounds.top);
            const beat = quantizeBeat(localX / PIANO_BEAT_WIDTH);
            const pitchIndex = Math.floor(localY / PIANO_ROW_HEIGHT);
            const midi = pitches[pitchIndex];

            if (typeof midi !== 'number') {
              return;
            }

            const nextNote = buildMelodicNote(clip, beat, midi);
            setSelectedNoteId(nextNote.id);
            playNotePreview(midi, DEFAULT_MELODIC_DURATION_BEATS / 4);
            void onUpdateNotes([...clip.notes, nextNote]);
          }}
        >
          {visibleNotes.map((note) => {
            const left = noteLocalBeat(clip, note) * PIANO_BEAT_WIDTH;
            const width = Math.max(12, note.duration * 4 * PIANO_BEAT_WIDTH);
            const top = (PIANO_MAX_MIDI - note.midi) * PIANO_ROW_HEIGHT;

            return (
              <div
                key={note.id}
                className={`absolute rounded-md border ${
                  selectedNoteId === note.id
                    ? 'border-white/70 bg-[#9de884]/88'
                    : 'border-white/15 bg-[#82cf67]/78'
                }`}
                style={{ left, top, width, height: PIANO_ROW_HEIGHT - 2 }}
              >
                <button
                  type="button"
                  className="absolute inset-0 cursor-move rounded-md"
                  onClick={(event) => {
                    event.stopPropagation();
                    setSelectedNoteId(note.id);
                  }}
                  onPointerDown={(event) => startNoteDrag(event, note)}
                />
                <button
                  type="button"
                  className="absolute inset-y-0 right-0 w-2 cursor-ew-resize rounded-r-md bg-black/15"
                  onPointerDown={(event) => startResize(event, note)}
                />
              </div>
            );
          })}
        </div>
      </div>
    </div>
  );
});

export const ClipEditorPanel = memo(function ClipEditorPanel({
  clip,
  height,
  onClose,
  onResize,
  onUpdateNotes,
  track
}: ClipEditorPanelProps) {
  return (
    <div
      className="border-t border-white/8 bg-[linear-gradient(180deg,#171a1f,#0f1115)]"
      style={{ height }}
    >
      <button
        type="button"
        className="flex h-3 w-full cursor-row-resize items-center justify-center bg-white/[0.03] hover:bg-white/[0.06]"
        onPointerDown={(event) => {
          event.preventDefault();
          const startY = event.clientY;
          const startHeight = height;

          const handlePointerMove = (moveEvent: PointerEvent) => {
            onResize(startHeight - (moveEvent.clientY - startY));
          };

          const handlePointerUp = () => {
            window.removeEventListener('pointermove', handlePointerMove);
            window.removeEventListener('pointerup', handlePointerUp);
          };

          window.addEventListener('pointermove', handlePointerMove);
          window.addEventListener('pointerup', handlePointerUp);
        }}
      >
        <span className="h-px w-16 bg-white/20" />
      </button>

      <div style={{ height: height - 12 }} className="overflow-hidden">
        <div className="flex h-full flex-col">
          <div className="flex items-center justify-between border-b border-white/8 px-4 py-3">
            <div className="min-w-0">
              <div className="flex items-center gap-2 text-[10px] uppercase tracking-[0.22em] text-muted-foreground">
                {track.type === 'drums' ? <Drum className="size-3" /> : <Piano className="size-3" />}
                Clip Editor
              </div>
              <div className="mt-1 truncate text-sm text-foreground">
                {track.name} · {clip.pattern}
              </div>
            </div>
            <Button variant="ghost" size="sm" onClick={onClose} className="h-8 w-8 rounded-md px-0">
              <X className="size-4" />
            </Button>
          </div>

          <div className="flex-1 overflow-auto p-4">
            {track.type === 'drums' ? (
              <StepSequencer clip={clip} onUpdateNotes={onUpdateNotes} />
            ) : (
              <PianoRoll clip={clip} onUpdateNotes={onUpdateNotes} />
            )}
          </div>
        </div>
      </div>
    </div>
  );
});
