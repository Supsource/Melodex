import { Fragment, useCallback, useEffect, useMemo, useRef, useState } from 'react';
import { Drum } from 'lucide-react';
import * as Tone from 'tone';

import { barsToTicks, midiChannelForTrackType, syncClipFields } from '@common/clips';
import { duplicatePattern, resolveClipNotes, upsertPattern } from '@common/patterns';
import { findSectionAtBar } from '@common/project';
import type {
  AudioPlaybackState,
  MidiNoteEvent,
  MusicProject,
  Pattern,
  Track,
  TrackType
} from '@common/types';
import { isInstrumentId } from '../../audio/instruments/instrumentRegistry';
import { getDrumKits } from '../../music/instrumentRegistry';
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

function isDrumTrack(track: Track | undefined): track is Track {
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
    if (!row) continue;
    for (let s = 0; s < stepCount; s += 1) {
      const cell = row[s];
      if (!cell?.on) continue;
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

function loadGridFromNotes(notes: MidiNoteEvent[] | null | undefined, steps: number): Cell[][] {
  const g = emptyGrid(DRUM_ROWS.length, steps);
  if (!notes?.length) return g;
  const stepTicks = barsToTicks(1 / 16);
  for (const n of notes) {
    const rowIdx = MIDI_TO_ROW.get(n.pitch);
    if (rowIdx === undefined) continue;
    const step = Math.round(n.startTick / Math.max(1, stepTicks));
    if (step < 0 || step >= steps) continue;
    const row = g[rowIdx];
    if (row?.[step]) {
      row[step]!.on = true;
      row[step]!.v = Math.max(1, Math.min(127, n.velocity));
    }
  }
  return g;
}

let previewSynth: Tone.PolySynth | null = null;
let kickSynth: Tone.MembraneSynth | null = null;
let noiseSynth: Tone.NoiseSynth | null = null;

function ensureDrumPreviewSynths(): void {
  if (!previewSynth) {
    previewSynth = new Tone.PolySynth(Tone.Synth, {
      oscillator: { type: 'triangle' },
      envelope: { attack: 0.001, decay: 0.08, sustain: 0, release: 0.05 }
    }).toDestination();
    previewSynth.volume.value = -12;
  }
  if (!kickSynth) {
    kickSynth = new Tone.MembraneSynth({
      pitchDecay: 0.05,
      octaves: 4,
      envelope: { attack: 0.001, decay: 0.25, sustain: 0, release: 0.1 }
    }).toDestination();
    kickSynth.volume.value = -8;
  }
  if (!noiseSynth) {
    noiseSynth = new Tone.NoiseSynth({
      noise: { type: 'white' },
      envelope: { attack: 0.001, decay: 0.12, sustain: 0, release: 0.05 }
    }).toDestination();
    noiseSynth.volume.value = -14;
  }
}

function playMidiHit(midi: number): void {
  ensureDrumPreviewSynths();
  void Tone.start();
  if (midi <= 37) {
    kickSynth!.triggerAttackRelease('C1', 0.2);
    return;
  }
  if (midi === 38 || midi === 40 || midi === 39) {
    noiseSynth!.triggerAttackRelease(0.08);
    return;
  }
  if (midi === 42 || midi === 44 || midi === 46 || midi === 54) {
    noiseSynth!.envelope.decay = midi === 46 ? 0.25 : 0.05;
    noiseSynth!.triggerAttackRelease(midi === 46 ? 0.2 : 0.04);
    return;
  }
  const note = Tone.Frequency(midi, 'midi').toNote();
  previewSynth!.triggerAttackRelease(note, 0.05);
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
  const [selectedPatternId, setSelectedPatternId] = useState<string | null>(null);
  const [renamingId, setRenamingId] = useState<string | null>(null);
  const [renameDraft, setRenameDraft] = useState('');
  const skipPushRef = useRef(false);

  const selectedTrack = useMemo(
    () => currentProject?.tracks.find((t) => t.id === selectedTrackId),
    [currentProject, selectedTrackId]
  );

  const drumPatterns = useMemo(() => {
    const all = currentProject?.patterns ?? [];
    return all.filter(
      (p) =>
        p.trackType === 'drums' ||
        p.trackType === 'kick' ||
        p.trackType === 'snare' ||
        p.trackType === 'hihat' ||
        p.trackType === 'clap' ||
        p.trackType === 'percussion' ||
        (selectedTrack ? p.trackType === selectedTrack.type : false)
    );
  }, [currentProject?.patterns, selectedTrack]);

  const playhead1Based = Math.max(1, Math.floor(audioState.currentPlayhead) + 1);
  const patternBars = stepCount / 16;

  const targetClip = useMemo(() => {
    if (!selectedTrack || !isDrumTrack(selectedTrack)) return null;
    const clips = [...(selectedTrack.midiData?.clips ?? [])].sort((a, b) => a.startBar - b.startBar);
    return (
      clips.find((c) => playhead1Based >= c.startBar && playhead1Based < c.startBar + c.lengthBars) ??
      null
    );
  }, [playhead1Based, selectedTrack]);

  useEffect(() => {
    if (!isDrumTrack(selectedTrack)) {
      skipPushRef.current = true;
      setGrid(emptyGrid(DRUM_ROWS.length, stepCount));
      setFillCells(new Set());
      return;
    }

    const linkedId = targetClip?.patternRef ?? null;
    if (linkedId && linkedId !== selectedPatternId) {
      setSelectedPatternId(linkedId);
      return;
    }

    const pattern =
      (selectedPatternId ? drumPatterns.find((p) => p.id === selectedPatternId) : null) ??
      (linkedId ? drumPatterns.find((p) => p.id === linkedId) : null);

    skipPushRef.current = true;
    if (pattern) {
      setGrid(loadGridFromNotes(pattern.notes, stepCount));
      if (typeof pattern.swing === 'number') setSwing(pattern.swing);
    } else if (targetClip) {
      setGrid(loadGridFromNotes(resolveClipNotes(targetClip, currentProject), stepCount));
    } else {
      setGrid(emptyGrid(DRUM_ROWS.length, stepCount));
    }
    setFillCells(new Set());
  }, [
    selectedTrack?.id,
    targetClip?.id,
    targetClip?.patternRef,
    stepCount,
    selectedTrack,
    targetClip,
    selectedPatternId,
    drumPatterns,
    currentProject
  ]);

  const pushGridToProject = useCallback(async () => {
    if (!currentProject || !selectedTrackId || !isDrumTrack(selectedTrack)) return;

    const channel = midiChannelForTrackType(selectedTrack.type);
    const notes = notesFromGrid(grid, stepCount, swing, channel);
    const activePatternId = selectedPatternId ?? targetClip?.patternRef ?? null;

    await updateProject(
      (project) => {
        const track = project.tracks.find((t) => t.id === selectedTrackId);
        if (!track) return project;

        if (activePatternId) {
          const existing = (project.patterns ?? []).find((p) => p.id === activePatternId);
          const pattern: Pattern = {
            id: activePatternId,
            name: existing?.name ?? 'Pattern',
            trackType: existing?.trackType ?? track.type,
            lengthBars: Math.max(existing?.lengthBars ?? 1, patternBars),
            notes,
            ...(swing > 0 ? { swing } : {})
          };
          let next = upsertPattern(project, pattern);

          const clips = [...(track.midiData?.clips ?? [])].sort((a, b) => a.startBar - b.startBar);
          const clip = clips.find(
            (c) => playhead1Based >= c.startBar && playhead1Based < c.startBar + c.lengthBars
          );
          if (clip && clip.patternRef !== activePatternId) {
            const section = findSectionAtBar(next, playhead1Based);
            const updated = syncClipFields({
              ...clip,
              notes: [],
              patternRef: activePatternId,
              length: Math.max(clip.lengthBars, patternBars),
              pattern: existing?.name ?? clip.pattern,
              section: section?.type ?? clip.section,
              ...(section?.id ? { sectionId: section.id } : {}),
              updatedAt: new Date().toISOString()
            });
            next = {
              ...next,
              tracks: next.tracks.map((tr) =>
                tr.id !== track.id
                  ? tr
                  : {
                      ...tr,
                      midiData: {
                        ...(tr.midiData ?? {}),
                        clips: clips.map((c) => (c.id === clip.id ? updated : c))
                      }
                    }
              ),
              updatedAt: new Date().toISOString()
            };
          } else {
            next = { ...next, updatedAt: new Date().toISOString() };
          }
          return next;
        }

        const clips = [...(track.midiData?.clips ?? [])].sort((a, b) => a.startBar - b.startBar);
        const clip = clips.find(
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
                    clips: clips.map((c) => (c.id === clip.id ? updated : c))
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
    selectedPatternId,
    selectedTrack,
    selectedTrackId,
    stepCount,
    swing,
    targetClip,
    updateProject
  ]);

  useEffect(() => {
    if (skipPushRef.current) {
      skipPushRef.current = false;
      return;
    }
    if (!isDrumTrack(selectedTrack)) return;
    if (!targetClip && !selectedPatternId && grid.every((row) => row.every((c) => !c.on))) return;
    const t = window.setTimeout(() => {
      void pushGridToProject();
    }, 80);
    return () => window.clearTimeout(t);
  }, [grid, swing, stepCount, selectedTrack, pushGridToProject, targetClip, selectedPatternId]);

  const createPattern = useCallback(async () => {
    if (!selectedTrack || !isDrumTrack(selectedTrack)) return;
    const channel = midiChannelForTrackType(selectedTrack.type);
    const notes = notesFromGrid(grid, stepCount, swing, channel);
    const id = crypto.randomUUID();
    const name = `Pattern ${(currentProject?.patterns?.length ?? 0) + 1}`;
    const pattern: Pattern = {
      id,
      name,
      trackType: selectedTrack.type,
      lengthBars: Math.max(1, patternBars),
      notes,
      ...(swing > 0 ? { swing } : {})
    };
    skipPushRef.current = true;
    await updateProject((project) => upsertPattern(project, pattern), {
      historyLabel: 'Created drum pattern',
      preserveStatusLine: true
    });
    setSelectedPatternId(id);
    useToastStore.getState().pushToast(`Created ${name}`);
  }, [currentProject?.patterns?.length, grid, patternBars, selectedTrack, stepCount, swing, updateProject]);

  const renamePattern = useCallback(
    async (patternId: string, name: string) => {
      const trimmed = name.trim();
      if (!trimmed) {
        setRenamingId(null);
        return;
      }
      await updateProject(
        (project) => {
          const source = (project.patterns ?? []).find((p) => p.id === patternId);
          if (!source) return project;
          return upsertPattern(project, { ...source, name: trimmed });
        },
        { historyLabel: 'Renamed drum pattern', preserveStatusLine: true }
      );
      setRenamingId(null);
    },
    [updateProject]
  );

  const duplicateSelectedPattern = useCallback(async () => {
    if (!selectedPatternId) return;
    let newId: string | null = null;
    await updateProject(
      (project) => {
        const before = new Set((project.patterns ?? []).map((p) => p.id));
        const next = duplicatePattern(project, selectedPatternId);
        newId = (next.patterns ?? []).find((p) => !before.has(p.id))?.id ?? null;
        return next;
      },
      { historyLabel: 'Duplicated drum pattern', preserveStatusLine: true }
    );
    if (newId) setSelectedPatternId(newId);
  }, [selectedPatternId, updateProject]);

  const toggleCell = (r: number, s: number) => {
    setGrid((prev) => {
      const next = prev.map((row) => row.map((c) => ({ ...c })));
      const cell = next[r]?.[s];
      if (cell) cell.on = !cell.on;
      return next;
    });
  };

  const aiFill = useCallback(async () => {
    if (!currentProject || !isDrumTrack(selectedTrack)) return;
    if (!hasElectronBridge()) {
      useToastStore.getState().pushToast('AI fill requires the desktop app.');
      return;
    }

    const startStep = stepCount - 4;
    const snapshot = grid.map((row) => row.slice(startStep, stepCount).map((c) => (c.on ? 1 : 0)));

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
      if (!Array.isArray(data.hits)) return;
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

  const drumTrack = selectedTrack;

  return (
    <div className="flex h-full min-h-0 flex-col gap-2 overflow-hidden p-3 text-xs text-foreground">
      <div className="flex flex-wrap items-center gap-2 border-b border-white/8 pb-2">
        <Drum className="size-4 text-accent" />
        <span className="font-semibold">Drum Machine</span>
        <label className="ml-auto flex items-center gap-1 text-[10px] text-muted-foreground">
          Kit
          <select
            className="max-w-[160px] rounded border border-white/10 bg-black/30 px-1 py-0.5 text-foreground"
            value={drumTrack.instrumentId ?? ''}
            onChange={(e) => {
              const nextId = e.target.value;
              if (!isInstrumentId(nextId)) return;
              void updateProject(
                (project) => ({
                  ...project,
                  tracks: project.tracks.map((t) =>
                    t.id === drumTrack.id ? { ...t, instrumentId: nextId } : t
                  )
                }),
                { historyLabel: 'Changed drum kit', preserveStatusLine: true }
              );
            }}
          >
            {getDrumKits().map((kit) => (
              <option key={kit.id} value={kit.instrumentId}>
                {kit.displayName}
              </option>
            ))}
          </select>
        </label>
      </div>

      <div className="flex flex-col gap-1 rounded-md border border-white/8 bg-black/20 p-2">
        <div className="flex items-center justify-between gap-2">
          <span className="text-[10px] font-semibold uppercase tracking-wide text-muted-foreground">
            Patterns
          </span>
          <div className="flex gap-1">
            <Button type="button" size="sm" className="h-6 px-2 text-[10px]" onClick={() => void createPattern()}>
              New
            </Button>
            <Button
              type="button"
              size="sm"
              className="h-6 px-2 text-[10px]"
              disabled={!selectedPatternId}
              onClick={() => void duplicateSelectedPattern()}
            >
              Dup
            </Button>
          </div>
        </div>
        <div className="flex flex-wrap gap-1">
          {drumPatterns.length === 0 ? (
            <span className="text-[10px] text-muted-foreground">No patterns yet — create one or edit the grid.</span>
          ) : (
            drumPatterns.map((p) => (
              <div
                key={p.id}
                draggable
                onDragStart={(e) => {
                  e.dataTransfer.setData(
                    'application/json',
                    JSON.stringify({ type: 'pattern', id: p.id })
                  );
                  e.dataTransfer.effectAllowed = 'copy';
                }}
                className={`flex items-center gap-1 rounded border px-1.5 py-0.5 ${
                  selectedPatternId === p.id
                    ? 'border-accent/50 bg-accent/20 text-foreground'
                    : 'border-white/10 bg-black/30 text-muted-foreground'
                }`}
              >
                {renamingId === p.id ? (
                  <input
                    autoFocus
                    className="w-24 rounded border border-white/20 bg-black/40 px-1 text-[10px] text-foreground"
                    value={renameDraft}
                    onChange={(e) => setRenameDraft(e.target.value)}
                    onBlur={() => void renamePattern(p.id, renameDraft)}
                    onKeyDown={(e) => {
                      if (e.key === 'Enter') void renamePattern(p.id, renameDraft);
                      if (e.key === 'Escape') setRenamingId(null);
                    }}
                  />
                ) : (
                  <button
                    type="button"
                    className="text-[10px]"
                    onClick={() => setSelectedPatternId(p.id)}
                    onDoubleClick={() => {
                      setRenamingId(p.id);
                      setRenameDraft(p.name);
                    }}
                    title="Click to select · Double-click to rename · Drag onto timeline"
                  >
                    {p.name}
                  </button>
                )}
              </div>
            ))
          )}
        </div>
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
        {selectedPatternId ? (
          <span className="text-[10px] text-accent">Editing pattern</span>
        ) : (
          <span className="text-[10px] text-muted-foreground">Inline clip</span>
        )}
      </div>

      <div className="min-h-0 flex-1 overflow-auto">
        <div
          className="grid gap-px bg-white/10 p-px"
          style={{ gridTemplateColumns: `100px repeat(${stepCount}, minmax(0, 1fr))` }}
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
