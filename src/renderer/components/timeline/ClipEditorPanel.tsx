import { memo } from 'react';
import { Drum, X } from 'lucide-react';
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

const StepSequencer = memo(function StepSequencer({
  clip,
  onUpdateNotes
}: {
  clip: MidiClip;
  onUpdateNotes: (notes: MidiNoteEvent[]) => Promise<void>;
}) {
  const totalSteps = Math.max(STEPS_PER_BAR, Math.round(clip.lengthBars * STEPS_PER_BAR));
  const visibleNotes = clip.notes.filter((note) => {
    const clipStart = clipStartTime(clip);
    const clipEnd = clipStart + clip.lengthBars;
    return note.time >= clipStart && note.time < clipEnd;
  });

  const toggleStep = (midi: number, stepIndex: number) => {
    const time = Number((clipStartTime(clip) + stepIndex * STEP_DURATION_BARS).toFixed(4));
    const existing = visibleNotes.find((note) => note.midi === midi && Math.abs(note.time - time) < 0.001);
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
                <Drum className="size-3" />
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
              <div className="flex h-full min-h-[180px] items-center justify-center rounded-xl border border-dashed border-white/10 bg-black/16 px-6 text-center text-sm text-muted-foreground">
                Melodic clip editing is coming next. Drum clips can already be edited with the step sequencer.
              </div>
            )}
          </div>
        </div>
      </div>
    </div>
  );
});
