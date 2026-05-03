import { useCallback, useEffect, useMemo, useState } from 'react';
import { Guitar } from 'lucide-react';

import { barsToTicks, midiChannelForTrackType, syncClipFields } from '@common/clips';
import { findSectionAtBar } from '@common/project';
import type { AudioPlaybackState, MidiNoteEvent, MusicProject, Track, TrackType } from '@common/types';
import { Button } from '@/components/ui/button';
import { getDiatonicChords, matchRomanToDegree, voiceCloseChordMidis } from '../../musicTheory/diatonicChords';
import { getScalePitchClasses, parseProjectKey, type ScaleType } from '../../music/harmonicContext';
import { hasElectronBridge, getDesktopApi } from '@/lib/ipc';
import { useTimelineStore } from '@/hooks/useTimelineStore';
import { useToastStore } from '@/hooks/useToastStore';

const SCALE_OPTIONS: { value: ScaleType; label: string }[] = [
  { value: 'major', label: 'Major' },
  { value: 'minor', label: 'Minor' },
  { value: 'dorian', label: 'Dorian' },
  { value: 'phrygian', label: 'Phrygian' },
  { value: 'lydian', label: 'Lydian' }
];

const TONICS = ['C', 'C#', 'D', 'D#', 'E', 'F', 'F#', 'G', 'G#', 'A', 'A#', 'B'] as const;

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

function buildProjectKey(tonic: string, scale: ScaleType): string {
  if (scale === 'major') {
    return `${tonic} Major`;
  }
  if (scale === 'minor') {
    return `${tonic} Minor`;
  }
  return `${tonic} ${scale.charAt(0).toUpperCase()}${scale.slice(1)}`;
}

const DRUMISH: TrackType[] = ['drums', 'kick', 'snare', 'hihat', 'clap', 'percussion'];

function isHarmonyFriendlyTrack(track: Track | undefined): boolean {
  if (!track) {
    return false;
  }
  return !DRUMISH.includes(track.type) && track.type !== 'audio';
}

interface ChordAssistantPanelProps {
  audioState: AudioPlaybackState;
  currentProject: MusicProject | null;
  updateProject: (
    updater: (project: MusicProject) => MusicProject,
    options?: { historyLabel?: string; preserveStatusLine?: boolean }
  ) => Promise<boolean>;
}

export function ChordAssistantPanel({ audioState, currentProject, updateProject }: ChordAssistantPanelProps) {
  const selectedTrackId = useTimelineStore((s) => s.selectedTrackId);
  const [jazz7, setJazz7] = useState(false);
  const [tonic, setTonic] = useState('C');
  const [scaleType, setScaleType] = useState<ScaleType>('major');
  const [aiDegree, setAiDegree] = useState<number | null>(null);
  const [aiBusy, setAiBusy] = useState(false);

  useEffect(() => {
    if (!currentProject?.key) {
      return;
    }
    const { tonic: tk } = parseProjectKey(currentProject.key);
    setTonic(tk);
    setScaleType(inferScaleTypeFromKey(currentProject.key));
  }, [currentProject?.id, currentProject?.key]);

  const effectiveTonic = TONICS.includes(tonic as (typeof TONICS)[number]) ? tonic : 'C';

  const chords = useMemo(
    () => getDiatonicChords(effectiveTonic, scaleType),
    [effectiveTonic, scaleType]
  );

  const selectedTrack = useMemo(
    () => currentProject?.tracks.find((t) => t.id === selectedTrackId),
    [currentProject, selectedTrackId]
  );

  const applyKeyToProject = useCallback(async () => {
    if (!currentProject) {
      return;
    }
    const nextKey = buildProjectKey(effectiveTonic, scaleType);
    if (nextKey === currentProject.key) {
      return;
    }
    await updateProject(
      (p) => ({
        ...p,
        key: nextKey,
        updatedAt: new Date().toISOString()
      }),
      { historyLabel: 'Changed key / scale', preserveStatusLine: true }
    );
  }, [currentProject, effectiveTonic, scaleType, updateProject]);

  const insertChord = useCallback(
    async (degree: number) => {
      if (!currentProject || !selectedTrackId || !isHarmonyFriendlyTrack(selectedTrack)) {
        useToastStore.getState().pushToast('Select a non-drum MIDI track.');
        return;
      }

      const def = chords[degree];
      if (!def) {
        return;
      }

      const midis = voiceCloseChordMidis(
        def.rootPc,
        def.thirdPc,
        def.fifthPc,
        jazz7 ? def.seventhPc : null
      );

      const playhead1Based = Math.max(1, Math.floor(audioState.currentPlayhead) + 1);
      const channel = midiChannelForTrackType(selectedTrack!.type);
      const durationTicks = barsToTicks(1);

      const noteEvents: MidiNoteEvent[] = midis.map((pitch) => ({
        id: crypto.randomUUID().slice(0, 16),
        pitch,
        startTick: 0,
        durationTicks,
        velocity: 90,
        channel
      }));

      const changed = await updateProject(
        (project) => {
          const track = project.tracks.find((t) => t.id === selectedTrackId);
          if (!track) {
            return project;
          }

          const clips = [...(track.midiData?.clips ?? [])].sort((a, b) => a.startBar - b.startBar);
          const overlap = clips.find(
            (c) => playhead1Based >= c.startBar && playhead1Based < c.startBar + c.lengthBars
          );

          if (overlap) {
            const localBarOffset = playhead1Based - overlap.startBar;
            const startTick = barsToTicks(localBarOffset);
            const placed = noteEvents.map((n) => ({
              ...n,
              startTick: startTick + n.startTick
            }));
            const mergedNotes = [...overlap.notes, ...placed].sort((a, b) => a.startTick - b.startTick);
            const endTick = Math.max(
              barsToTicks(overlap.lengthBars),
              ...mergedNotes.map((n) => n.startTick + n.durationTicks)
            );
            const lengthBars = Math.max(overlap.lengthBars, Math.ceil(endTick / barsToTicks(1)));

            const section = findSectionAtBar(project, playhead1Based);

            const updatedClip = syncClipFields({
              ...overlap,
              notes: mergedNotes,
              length: lengthBars,
              section: section?.type ?? overlap.section,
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
                        clips: clips.map((c) => (c.id === overlap.id ? updatedClip : c))
                      }
                    }
              ),
              updatedAt: new Date().toISOString()
            };
          }

          const section = findSectionAtBar(project, playhead1Based);
          const newClip = syncClipFields({
            id: crypto.randomUUID(),
            trackId: track.id,
            startBar: playhead1Based,
            length: 1,
            section: section?.type ?? 'verse',
            ...(section?.id ? { sectionId: section.id } : {}),
            pattern: 'chord-assistant',
            notes: noteEvents,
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
                      clips: [...clips, newClip].sort((a, b) => a.startBar - b.startBar)
                    }
                  }
            ),
            updatedAt: new Date().toISOString()
          };
        },
        { historyLabel: `Chord ${def.roman}`, preserveStatusLine: true }
      );

      if (changed) {
        useToastStore.getState().pushToast(`Inserted ${def.roman}`);
      }
    },
    [audioState.currentPlayhead, chords, currentProject, jazz7, selectedTrack, selectedTrackId, updateProject]
  );

  const suggestNext = useCallback(async () => {
    if (!currentProject) {
      return;
    }
    if (!hasElectronBridge()) {
      useToastStore.getState().pushToast('AI suggest requires the desktop app.');
      return;
    }

    const prog =
      selectedTrack?.midiData?.chordProgression?.join(' → ') ??
      selectedTrack?.midiData?.chordProgressionBase?.join(' → ') ??
      '(no progression on track)';

    const scalePcs = getScalePitchClasses(effectiveTonic, scaleType).join(',');

    const prompt = `You are a harmony assistant. Project key string: "${currentProject.key}" (scale degrees PC: ${scalePcs}). Current track chord loop: ${prog}.
Suggest the single best next chord in this key. Reply with JSON only, no markdown:
{"roman":"ii","reason":"one short phrase"}
Use Roman numerals appropriate for ${scaleType} mode (major-style I–VII or minor-style i–VII as applicable).`;

    setAiBusy(true);
    setAiDegree(null);
    try {
      const result = await getDesktopApi().ai.copilotRound(currentProject, [
        { role: 'user', content: prompt }
      ]);
      if (!result.success || !result.data?.assistantText) {
        useToastStore.getState().pushToast(result.message ?? 'AI unavailable.');
        return;
      }
      const text = result.data.assistantText;
      const jsonMatch = text.match(/\{[\s\S]*\}/);
      if (!jsonMatch) {
        useToastStore.getState().pushToast('Could not parse chord suggestion.');
        return;
      }
      const parsedJson = JSON.parse(jsonMatch[0]) as { roman?: string };
      const roman = typeof parsedJson.roman === 'string' ? parsedJson.roman : null;
      if (!roman) {
        return;
      }
      const deg = matchRomanToDegree(roman, scaleType);
      if (deg === null) {
        useToastStore.getState().pushToast(`Unknown roman: ${roman}`);
        return;
      }
      setAiDegree(deg);
    } catch {
      useToastStore.getState().pushToast('Suggest chord failed.');
    } finally {
      setAiBusy(false);
    }
  }, [currentProject, effectiveTonic, scaleType, selectedTrack]);

  if (!currentProject) {
    return (
      <div className="p-3 text-xs text-muted-foreground">
        Open a project to use Chord Assistant.
      </div>
    );
  }

  return (
    <div className="flex h-full min-h-0 flex-col gap-3 p-3 text-xs text-foreground">
      <div className="flex items-center gap-2 border-b border-white/8 pb-2">
        <Guitar className="size-4 text-accent" />
        <span className="font-semibold">Chord Assistant</span>
      </div>

      <div className="grid grid-cols-2 gap-2">
        <label className="flex flex-col gap-1 text-[10px] uppercase tracking-wider text-muted-foreground">
          Tonic
          <select
            className="rounded-md border border-white/10 bg-black/30 px-2 py-1.5 text-foreground"
            value={TONICS.includes(tonic as (typeof TONICS)[number]) ? tonic : 'C'}
            onChange={(e) => setTonic(e.target.value)}
          >
            {TONICS.map((t) => (
              <option key={t} value={t}>
                {t}
              </option>
            ))}
          </select>
        </label>
        <label className="flex flex-col gap-1 text-[10px] uppercase tracking-wider text-muted-foreground">
          Scale
          <select
            className="rounded-md border border-white/10 bg-black/30 px-2 py-1.5 text-foreground"
            value={scaleType}
            onChange={(e) => setScaleType(e.target.value as ScaleType)}
          >
            {SCALE_OPTIONS.map((o) => (
              <option key={o.value} value={o.value}>
                {o.label}
              </option>
            ))}
          </select>
        </label>
      </div>

      <Button type="button" variant="secondary" size="sm" className="w-full" onClick={() => void applyKeyToProject()}>
        Apply key to project ({buildProjectKey(effectiveTonic, scaleType)})
      </Button>

      <label className="flex cursor-pointer items-center gap-2 text-[11px] text-muted-foreground">
        <input type="checkbox" checked={jazz7} onChange={(e) => setJazz7(e.target.checked)} />
        Jazz voicing (7th)
      </label>

      <div className="grid grid-cols-1 gap-1.5 overflow-y-auto">
        {chords.map((c: (typeof chords)[number]) => {
          const label = jazz7 ? c.symbolWith7 : c.symbol;
          const suggested = aiDegree === c.degree;
          return (
            <button
              key={c.roman}
              type="button"
              onClick={() => void insertChord(c.degree)}
              className={`rounded-lg border px-2 py-2 text-left transition-colors ${
                suggested
                  ? 'border-accent bg-accent/15 text-foreground'
                  : 'border-white/10 bg-white/[0.03] hover:bg-white/[0.07]'
              }`}
            >
              <span className="font-medium">{c.roman}</span>
              <span className="text-muted-foreground"> — {label}</span>
            </button>
          );
        })}
      </div>

      <Button type="button" size="sm" disabled={aiBusy} onClick={() => void suggestNext()}>
        {aiBusy ? 'Suggesting…' : 'Suggest next chord'}
      </Button>

      {!isHarmonyFriendlyTrack(selectedTrack) && (
        <p className="text-[11px] text-amber-200/90">Select a melodic or harmony track on the timeline.</p>
      )}
    </div>
  );
}
