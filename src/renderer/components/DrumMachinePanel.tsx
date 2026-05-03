import { Fragment, useCallback, useEffect, useMemo, useRef, useState } from 'react';
import { Drum } from 'lucide-react';
import * as Tone from 'tone';

import { barsToTicks, midiChannelForTrackType, syncClipFields } from '@common/clips';
import { findSectionAtBar } from '@common/project';
import type { AudioPlaybackState, MidiClip, MidiNoteEvent, MusicProject, Track, TrackType } from '@common/types';
import { Button } from '@/components/ui/button';
import { hasElectronBridge, getDesktopApi } from '@/lib/ipc';
import { useTimelineStore } from '@/hooks/useTimelineStore';
import { useToastStore } from '@/hooks/useToastStore';

const DRUM_ROWS: { label: string; midi: number }[] = [
  { label: 'Kick', midi: 36 },
  { label: 'Snare', midi: 38 },
  { label: 'Hi-hat closed', midi: 42 },
  { label: 'Hi-hat open', midi: 46 },
  { label: 'Clap', midi: 39 },
  { label: 'Tom', midi: 45 },
  { label: 'Crash', midi: 49 },
  { label: 'Perc', midi: 54 }
];

const MIDI_TO_ROW = new Map(DRUM_ROWS.map((r, i) => [r.midi, i]));

const DRUMISH: TrackType[] = ['drums', 'kick', 'snare', 'hihat', 'clap', 'percussion'];

const HIT_DUR = 1 / 32;

function isDrumTrack(track: Track | undefined): boolean {
  return Boolean(track && DRUMISH.includes(track.type));
}

type Cell = { on: boolean; v: number };

function emptyGrid(rows: number, steps: number): Cell[][] {
  return Array.from({ length: rows }, () =>
    Array.from({ length: steps }, () => ({ on: false, v: 100 }))
  );
}

function notesFromGrid(
  grid: Cell[][],
  stepCount: number,
  swingPercent: number,
  channel: number
): MidiNoteEvent[] {
  const stepTicks = barsToTicks(1 / 16);
  const swingTicks = (swingPercent / 100) * (stepTicks / 2);
  const notes: MidiNoteEvent[] = [];

  for (let r = 0; r < grid.length; r += 1) {
    const midi = DRUM_ROWS[r]?.midi ?? 36;
    const row = grid[r];
    if (!row) {
      continue;
    }
    for (let s = 0; s < stepCount; s += 1) {
      const cell = row[s];
      if (!cell?.on) {
        continue;
      }
      const swingAdd = s % 2 === 1 ? Math.round(swingTicks) : 0;
      const startTick = Math.round(s * stepTicks + swingAdd);
      notes.push({
        id: crypto.randomUUID().slice(0, 16),
        pitch: midi,
        startTick,
        durationTicks: Math.max(1, barsToTicks(HIT_DUR)),
        velocity: Math.max(1, Math.min(127, cell.v)),
        channel
      });
    }
  }

  return notes.sort((a, b) => a.startTick - b.startTick);
}

function loadGridFromClip(clip: MidiClip | null, steps: number): Cell[][] {
  const g = emptyGrid(DRUM_ROWS.length, steps);
  if (!clip?.notes?.length) {
    return g;
  }
  const stepTicks = barsToTicks(1 / 16);
  for (const n of clip.notes) {
    const rowIdx = MIDI_TO_ROW.get(n.pitch);
    if (rowIdx === undefined) {
      continue;
    }
    const step = Math.round(n.startTick / Math.max(1, stepTicks));
    if (step < 0 || step >= steps) {
      continue;
    }
    const row = g[rowIdx];
    if (row?.[step]) {
      row[step]!.on = true;
      row[step]!.v = Math.max(1, Math.min(127, n.velocity));
    }
  }
  return g;
}

let previewSynth: Tone.PolySynth | null = null;

function playMidiHit(midi: number): void {
  if (!previewSynth) {
    previewSynth = new Tone.PolySynth(Tone.Synth, {
      oscillator: { type: 'square' },
      envelope: { attack: 0.001, decay: 0.05, sustain: 0, release: 0.05 }
    }).toDestination();
    previewSynth.volume.value = -14;
  }
  const note = Tone.Frequency(midi, 'midi').toNote();
  void Tone.start();
  previewSynth.triggerAttackRelease(note, 0.04);
}

interface DrumMachinePanelProps {
  audioState: AudioPlaybackState;
  currentProject: MusicProject | null;
  updateProject: (
    updater: (project: MusicProject) => MusicProject,
    options?: { historyLabel?: string; preserveStatusLine?: boolean }
  ) => Promise<boolean>;
}

export function DrumMachinePanel({ audioState, currentProject, updateProject }: DrumMachinePanelProps) {
  const selectedTrackId = useTimelineStore((s) => s.selectedTrackId);
  const [stepCount, setStepCount] = useState<16 | 32>(16);
  const [swing, setSwing] = useState(0);
  const [grid, setGrid] = useState<Cell[][]>(() => emptyGrid(DRUM_ROWS.length, 16));
  const [fillCells, setFillCells] = useState<Set<string>>(() => new Set());
  const [velEditor, setVelEditor] = useState<{ r: number; s: number } | null>(null);
  const [aiBusy, setAiBusy] = useState(false);
  const skipPushRef = useRef(false);

  const selectedTrack = useMemo(
    () => currentProject?.tracks.find((t) => t.id === selectedTrackId),
    [currentProject, selectedTrackId]
  );

  const playhead1Based = Math.max(1, Math.floor(audioState.currentPlayhead) + 1);
  const patternBars = stepCount / 16;

  const targetClip = useMemo(() => {
    if (!selectedTrack || !isDrumTrack(selectedTrack)) {
      return null;
    }
    const clips = [...(selectedTrack.midiData?.clips ?? [])].sort((a, b) => a.startBar - b.startBar);
    return (
      clips.find(
        (c) => playhead1Based >= c.startBar && playhead1Based < c.startBar + c.lengthBars
      ) ?? null
    );
  }, [playhead1Based, selectedTrack]);

  useEffect(() => {
    if (!isDrumTrack(selectedTrack)) {
      skipPushRef.current = true;
      setGrid(emptyGrid(DRUM_ROWS.length, stepCount));
      setFillCells(new Set());
      return;
    }
    if (!targetClip) {
      skipPushRef.current = true;
      setGrid(emptyGrid(DRUM_ROWS.length, stepCount));
      setFillCells(new Set());
      return;
    }
    skipPushRef.current = true;
    setGrid(loadGridFromClip(targetClip, stepCount));
    setFillCells(new Set());
  }, [selectedTrack?.id, targetClip?.id, stepCount, selectedTrack, targetClip]);

  const pushGridToProject = useCallback(async () => {
    if (!currentProject || !selectedTrackId || !isDrumTrack(selectedTrack)) {
      return;
    }

    const channel = midiChannelForTrackType(selectedTrack!.type);
    const notes = notesFromGrid(grid, stepCount, swing, channel);

    await updateProject(
      (project) => {
        const track = project.tracks.find((t) => t.id === selectedTrackId);
        if (!track) {
          return project;
        }

        const clips = [...(track.midiData?.clips ?? [])].sort((a, b) => a.startBar - b.startBar);
        let clip = clips.find(
          (c) => playhead1Based >= c.startBar && playhead1Based < c.startBar + c.lengthBars
        );

        const section = findSectionAtBar(project, playhead1Based);

        if (!clip) {
          const fresh = syncClipFields({
            id: crypto.randomUUID(),
            trackId: track.id,
            startBar: playhead1Based,
            length: Math.max(1, patternBars),
            section: section?.type ?? 'verse',
            ...(section?.id ? { sectionId: section.id } : {}),
            pattern: 'drum-machine',
            notes,
            updatedAt: new Date().toISOString()
          });
          return {
            ...project,
            tracks: project.tracks.map((tr) =>
              tr.id !== track.id
                ? tr
                : {
                    ...tr,
                    midiData: {
                      ...(tr.midiData ?? {}),
                      clips: [...clips, fresh].sort((a, b) => a.startBar - b.startBar)
                    }
                  }
            ),
            updatedAt: new Date().toISOString()
          };
        }

        const lenNeeded = Math.max(clip.lengthBars, patternBars);
        const updated = syncClipFields({
          ...clip,
          notes,
          length: lenNeeded,
          pattern: 'drum-machine',
          section: section?.type ?? clip.section,
          ...(section?.id ? { sectionId: section.id } : {}),
          updatedAt: new Date().toISOString()
        });

        return {
          ...project,
          tracks: project.tracks.map((tr) =>
            tr.id !== track.id
              ? tr
              : {
                  ...tr,
                  midiData: {
                    ...(tr.midiData ?? {}),
                    clips: clips.map((c) => (c.id === clip!.id ? updated : c))
                  }
                }
          ),
          updatedAt: new Date().toISOString()
        };
      },
      { historyLabel: 'Drum machine pattern', preserveStatusLine: true }
    );
  }, [
    currentProject,
    grid,
    patternBars,
    playhead1Based,
    selectedTrack,
    selectedTrackId,
    stepCount,
    swing,
    updateProject
  ]);

  useEffect(() => {
    if (skipPushRef.current) {
      skipPushRef.current = false;
      return;
    }
    if (!isDrumTrack(selectedTrack)) {
      return;
    }
    if (!targetClip && grid.every((row) => row.every((c) => !c.on))) {
      return;
    }
    const t = window.setTimeout(() => {
      void pushGridToProject();
    }, 80);
    return () => window.clearTimeout(t);
  }, [grid, swing, stepCount, selectedTrack, pushGridToProject, targetClip]);

  const toggleCell = (r: number, s: number) => {
    setGrid((prev) => {
      const next = prev.map((row) => row.map((c) => ({ ...c })));
      const cell = next[r]?.[s];
      if (cell) {
        cell.on = !cell.on;
      }
      return next;
    });
  };

  const aiFill = useCallback(async () => {
    if (!currentProject || !isDrumTrack(selectedTrack)) {
      return;
    }
    if (!hasElectronBridge()) {
      useToastStore.getState().pushToast('AI fill requires the desktop app.');
      return;
    }

    const startStep = stepCount - 4;
    const snapshot = grid.map((row) =>
      row.slice(startStep, stepCount).map((c) => (c.on ? 1 : 0))
    );

    const prompt = `You generate drum machine fills as JSON only (no markdown).
Context: ${DRUM_ROWS.map((d) => d.label).join(', ')} rows; steps are 16th notes; fill ONLY the last 4 steps (indices ${startStep}..${
      stepCount - 1
    }) in the full ${stepCount}-step grid.
Current pattern tail (8 rows x last 4 steps, 1=hit): ${JSON.stringify(snapshot)}
Task: generate a drum fill for the last 4 steps that leads into the next section.
Return shape:
{"hits":[{"r":0,"s":${startStep},"v":110},...]}
where r is 0-7 row index, s is absolute step index ${startStep}..${
      stepCount - 1
    }, v is 1-127. Use 3-10 hits total.`;

    setAiBusy(true);
    try {
      const result = await getDesktopApi().ai.copilotRound(currentProject, [
        { role: 'user', content: prompt }
      ]);
      if (!result.success || !result.data?.assistantText) {
        useToastStore.getState().pushToast(result.message ?? 'AI failed.');
        return;
      }
      const m = result.data.assistantText.match(/\{[\s\S]*\}/);
      if (!m) {
        useToastStore.getState().pushToast('No fill JSON.');
        return;
      }
      const data = JSON.parse(m[0]) as { hits?: { r: number; s: number; v: number }[] };
      if (!Array.isArray(data.hits)) {
        return;
      }
      const fill = new Set<string>();
      setGrid((prev) => {
        const next = prev.map((row) => row.map((c) => ({ ...c })));
        for (const h of data.hits ?? []) {
          if (
            typeof h.r !== 'number' ||
            typeof h.s !== 'number' ||
            h.r < 0 ||
            h.r >= DRUM_ROWS.length ||
            h.s < startStep ||
            h.s >= stepCount
          ) {
            continue;
          }
          const cell = next[h.r]?.[h.s];
          if (cell) {
            cell.on = true;
            cell.v = Math.max(1, Math.min(127, Math.round(h.v)));
            fill.add(`${h.r}-${h.s}`);
          }
        }
        return next;
      });
      setFillCells(fill);
    } catch {
      useToastStore.getState().pushToast('AI fill failed.');
    } finally {
      setAiBusy(false);
    }
  }, [currentProject, grid, selectedTrack, stepCount]);

  if (!currentProject) {
    return <div className="p-3 text-xs text-muted-foreground">Open a project for the drum machine.</div>;
  }

  if (!isDrumTrack(selectedTrack)) {
    return (
      <div className="p-3 text-xs text-muted-foreground">
        Select a drum, kick, snare, hi-hat, clap, or percussion track.
      </div>
    );
  }

  return (
    <div className="flex h-full min-h-0 flex-col gap-2 overflow-hidden p-3 text-xs text-foreground">
      <div className="flex items-center gap-2 border-b border-white/8 pb-2">
        <Drum className="size-4 text-accent" />
        <span className="font-semibold">Drum Machine</span>
      </div>

      <div className="flex flex-wrap items-center gap-2">
        <label className="flex items-center gap-1 text-[10px] text-muted-foreground">
          Steps
          <select
            className="rounded border border-white/10 bg-black/30 px-1 py-0.5 text-foreground"
            value={stepCount}
            onChange={(e) => setStepCount(Number(e.target.value) as 16 | 32)}
          >
            <option value={16}>16</option>
            <option value={32}>32</option>
          </select>
        </label>
        <label className="flex items-center gap-1 text-[10px] text-muted-foreground">
          Swing {swing}%
          <input
            type="range"
            min={0}
            max={100}
            value={swing}
            onChange={(e) => setSwing(Number(e.target.value))}
          />
        </label>
        <span className="text-[10px] text-muted-foreground">{currentProject.bpm} BPM</span>
      </div>

      <div className="min-h-0 flex-1 overflow-auto">
        <div
          className="grid gap-px bg-white/10 p-px"
          style={{
            gridTemplateColumns: `100px repeat(${stepCount}, minmax(0, 1fr))`
          }}
        >
          <div />
          {Array.from({ length: stepCount }, (_, s) => (
            <div key={s} className="bg-[#1a1d24] px-0.5 py-1 text-center text-[9px] text-muted-foreground">
              {s + 1}
            </div>
          ))}
          {DRUM_ROWS.map((row, r) => (
            <Fragment key={row.midi}>
              <div className="flex items-center bg-[#1f232a] px-1 text-[10px] text-muted-foreground">
                {row.label}
              </div>
              {Array.from({ length: stepCount }, (_, s) => {
                const cell = grid[r]?.[s];
                const on = cell?.on ?? false;
                const isFill = fillCells.has(`${r}-${s}`);
                return (
                  <button
                    key={`${row.midi}-${s}`}
                    type="button"
                    className={`h-7 min-w-0 border border-white/5 ${
                      isFill ? 'bg-amber-500/35' : on ? 'bg-accent/40' : 'bg-[#252830]'
                    }`}
                    onClick={(e) => {
                      if (isFill && e.shiftKey) {
                        e.preventDefault();
                        playMidiHit(row.midi);
                        return;
                      }
                      toggleCell(r, s);
                    }}
                    onContextMenu={(e) => {
                      e.preventDefault();
                      setVelEditor({ r, s });
                    }}
                    title="Click: toggle · Shift+click: preview (fill steps) · Right-click: velocity"
                  />
                );
              })}
            </Fragment>
          ))}
        </div>
      </div>

      {velEditor !== null && (
        <div className="rounded-md border border-white/10 bg-[#1f232a] p-2">
          <div className="mb-1 flex justify-between text-[10px] text-muted-foreground">
            <span>
              Velocity row {velEditor.r + 1} step {velEditor.s + 1}
            </span>
            <button type="button" className="text-foreground" onClick={() => setVelEditor(null)}>
              ×
            </button>
          </div>
          <input
            type="range"
            min={1}
            max={127}
            value={grid[velEditor.r]?.[velEditor.s]?.v ?? 100}
            onChange={(e) => {
              const v = Number(e.target.value);
              setGrid((prev) => {
                const next = prev.map((row) => row.map((c) => ({ ...c })));
                const c = next[velEditor.r]?.[velEditor.s];
                if (c) {
                  c.v = v;
                  c.on = true;
                }
                return next;
              });
            }}
          />
        </div>
      )}

      <Button type="button" size="sm" disabled={aiBusy} onClick={() => void aiFill()}>
        {aiBusy ? 'AI…' : 'AI Fill (last 4 steps)'}
      </Button>
    </div>
  );
}
