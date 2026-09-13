import { useEffect, useMemo, useState } from 'react';
import { Eraser, Maximize2, Minimize2, MousePointer2, Pencil, Scissors, X } from 'lucide-react';

import { getTrackClips, shouldDisplayTrack } from '@common/tracks';
import type { AudioPlaybackState, MidiClip, MusicProject, Track } from '@common/types';
import { ClipEditorPanel } from '@/components/timeline/ClipEditorPanel';
import { DrumMachinePanel } from '@/components/DrumMachinePanel';
import { GridSizeSelector } from '@/components/timeline/GridSizeSelector';
import { useTimelineStore, type EditorTool } from '@/hooks/useTimelineStore';
import { parseProjectKey, type ScaleType } from '../../../music/harmonicContext';
import {
  DEFAULT_VERTICAL_ZOOM_PCT,
  nextVerticalZoomPct,
  type VerticalZoomPct
} from '@/components/timeline/pianoRoll/pianoRollLayout';

type EditorTab = 'piano' | 'score' | 'step';

const ROLL_TONICS = ['C', 'C#', 'D', 'D#', 'E', 'F', 'F#', 'G', 'G#', 'A', 'A#', 'B'] as const;

interface EditorDockProps {
  project: MusicProject | null;
  audioState: AudioPlaybackState;
  activeClip: MidiClip | null;
  activeClipTrack: Track | null;
  onUpdateNotes: (
    trackId: string,
    clipId: string,
    notes: MidiClip['notes'],
    options?: { historyLabel?: string }
  ) => Promise<void>;
  onSelectTargetTrack: (trackId: string) => void;
  onPlayClipPreview: () => void;
  playDisabled: boolean;
  playTitle: string;
  isPreviewPlaying: boolean;
  editorFocused: boolean;
  onToggleEditorFocus: () => void;
  onClose: () => void;
  updateProject: (
    updater: (project: MusicProject) => MusicProject,
    options?: { historyLabel?: string; preserveStatusLine?: boolean; statusLine?: string }
  ) => Promise<boolean>;
}

export function EditorDock({
  project,
  audioState,
  activeClip,
  activeClipTrack,
  onUpdateNotes,
  onSelectTargetTrack,
  onPlayClipPreview,
  playDisabled,
  playTitle,
  isPreviewPlaying,
  editorFocused,
  onToggleEditorFocus,
  onClose,
  updateProject
}: EditorDockProps) {
  const [tab, setTab] = useState<EditorTab>('piano');
  const [verticalZoomPct, setVerticalZoomPct] = useState<VerticalZoomPct>(DEFAULT_VERTICAL_ZOOM_PCT);
  const [frameToken, setFrameToken] = useState(0);
  const editorTool = useTimelineStore((s) => s.editorTool);
  const setEditorTool = useTimelineStore((s) => s.setEditorTool);
  const tracksForPicker = useMemo(
    () =>
      (project?.tracks ?? [])
        .filter(shouldDisplayTrack)
        .filter((t) => getTrackClips(t).length > 0),
    [project]
  );

  const projectKey = project?.key ?? 'C Major';
  const parsedProjectKey = parseProjectKey(projectKey);
  const [rollTonic, setRollTonic] = useState(parsedProjectKey.tonic);
  const [rollScale, setRollScale] = useState<ScaleType>(parsedProjectKey.isMinor ? 'minor' : 'major');
  const [quantizePct, setQuantizePct] = useState(100);

  useEffect(() => {
    const parsed = parseProjectKey(project?.key ?? 'C Major');
    setRollTonic(parsed.tonic);
    setRollScale(parsed.isMinor ? 'minor' : 'major');
  }, [project?.id, project?.key]);

  const rollKeyLabel = `${rollTonic} ${rollScale === 'minor' ? 'Minor' : 'Major'}`;

  return (
    <div
      className="flex h-full min-h-0 flex-col bg-[#121214]"
      data-editor-dock="true"
      tabIndex={-1}
    >
      <div className="shrink-0 border-b border-[var(--panel-divider)] bg-[#161618]">
        <div className="flex h-8 items-center gap-0 px-2">
          {(
            [
              ['piano', 'Piano Roll'],
              ['score', 'Score'],
              ['step', 'Step Sequencer']
            ] as const
          ).map(([id, label]) => (
            <button
              key={id}
              type="button"
              onClick={() => setTab(id)}
              className={`h-8 shrink-0 whitespace-nowrap px-3 text-[10px] font-medium uppercase tracking-[0.12em] ${
                tab === id
                  ? 'border-b border-white/80 text-white'
                  : 'border-b border-transparent text-white/40 hover:text-white/70'
              }`}
            >
              {label}
            </button>
          ))}
          <button
            type="button"
            className="ml-auto flex size-7 shrink-0 items-center justify-center rounded-none text-white/45 hover:bg-white/[0.06] hover:text-white/90"
            title="Hide piano roll"
            aria-label="Hide piano roll"
            onClick={onClose}
          >
            <X className="size-3.5" />
          </button>
        </div>
        <div className="flex h-8 items-center gap-1.5 overflow-x-auto border-t border-[var(--panel-divider)] px-2 scrollbar-none">
          {(
            [
              ['select', MousePointer2, 'Select'],
              ['draw', Pencil, 'Draw'],
              ['erase', Eraser, 'Erase'],
              ['split', Scissors, 'Split']
            ] as const
          ).map(([id, icon, title]) => (
            <ToolIcon
              key={id}
              icon={icon}
              title={title}
              active={editorTool === id}
              onClick={() => setEditorTool(id as EditorTool)}
            />
          ))}
          <div className="mx-1 h-4 w-px shrink-0 bg-white/10" />
          <span className="shrink-0 text-[9px] uppercase tracking-[0.12em] text-white/40">Snap</span>
          <GridSizeSelector className="h-6 shrink-0 rounded-none" />
          <div className="mx-1 h-4 w-px shrink-0 bg-white/10" />
          <label className="flex h-6 shrink-0 items-center gap-1 text-[9px] uppercase tracking-[0.12em] text-white/40" title="Editing context only — does not change project key">
            Scale
            <select
              className="h-6 max-w-[52px] rounded-none border border-white/10 bg-black/40 px-1 text-[10px] text-white/80"
              value={rollTonic}
              onChange={(e) => setRollTonic(e.target.value)}
            >
              {ROLL_TONICS.map((t) => (
                <option key={t} value={t}>
                  {t}
                </option>
              ))}
            </select>
            <select
              className="h-6 max-w-[72px] rounded-none border border-white/10 bg-black/40 px-1 text-[10px] text-white/80"
              value={rollScale === 'minor' ? 'minor' : 'major'}
              onChange={(e) => setRollScale(e.target.value === 'minor' ? 'minor' : 'major')}
            >
              <option value="major">Major</option>
              <option value="minor">Minor</option>
            </select>
          </label>
          <label className="flex h-6 shrink-0 items-center gap-1 text-[9px] uppercase tracking-[0.12em] text-white/40" title="0% leaves timing; 100% snaps to grid">
            Q
            <input
              type="range"
              min={0}
              max={100}
              value={quantizePct}
              className="h-6 w-16 accent-white/40"
              onChange={(e) => setQuantizePct(Number(e.target.value))}
            />
            <span className="w-8 font-mono text-[10px] text-white/55">{quantizePct}%</span>
          </label>
          <div className="mx-1 h-4 w-px shrink-0 bg-white/10" />
          <button
            type="button"
            className="flex size-6 shrink-0 items-center justify-center rounded-none border border-white/10 text-white/70 hover:bg-white/[0.06]"
            title="Zoom out (row height)"
            onClick={() => setVerticalZoomPct((z) => nextVerticalZoomPct(z, -1))}
          >
            −
          </button>
          <span className="w-10 shrink-0 text-center font-mono text-[10px] tabular-nums text-white/70">{verticalZoomPct}%</span>
          <button
            type="button"
            className="flex size-6 shrink-0 items-center justify-center rounded-none border border-white/10 text-white/70 hover:bg-white/[0.06]"
            title="Zoom in (row height)"
            onClick={() => setVerticalZoomPct((z) => nextVerticalZoomPct(z, 1))}
          >
            +
          </button>
          <button
            type="button"
            className="h-6 shrink-0 whitespace-nowrap rounded-none border border-white/10 px-2 text-[9px] uppercase tracking-[0.1em] text-white/65 hover:bg-white/[0.06]"
            title="Scroll so audible clip notes are in view"
            onClick={() => setFrameToken((n) => n + 1)}
          >
            Frame Notes
          </button>
          <button
            type="button"
            className={`flex h-6 shrink-0 items-center gap-1 whitespace-nowrap rounded-none border px-2 text-[9px] uppercase tracking-[0.1em] ${
              editorFocused
                ? 'border-white/20 bg-white/[0.08] text-white'
                : 'border-white/10 text-white/65 hover:bg-white/[0.06]'
            }`}
            title={editorFocused ? 'Restore arrangement / editor split' : 'Give the editor most of the window'}
            onClick={onToggleEditorFocus}
          >
            {editorFocused ? <Minimize2 className="size-3" /> : <Maximize2 className="size-3" />}
            Focus
          </button>
        </div>
      </div>

      <div className="min-h-0 flex-1">
        {tab === 'score' ? (
          <div className="flex h-full flex-col items-center justify-center gap-2 px-6 text-center">
            <div className="text-[11px] uppercase tracking-[0.2em] text-white/40">Score</div>
            <p className="max-w-sm text-sm text-muted-foreground">
              Notation view is stubbed for now. Use Piano Roll or Step Sequencer to edit MIDI.
            </p>
          </div>
        ) : tab === 'step' ? (
          <div className="h-full overflow-hidden">
            <DrumMachinePanel
              audioState={audioState}
              currentProject={project}
              updateProject={updateProject}
            />
          </div>
        ) : activeClip && activeClipTrack && project ? (
          <ClipEditorPanel
            clip={activeClip}
            embedded
            isPreviewPlaying={isPreviewPlaying}
            onClose={onClose}
            onPlayClipPreview={onPlayClipPreview}
            playDisabled={playDisabled}
            playTitle={playTitle}
            onUpdateNotes={(notes, opts) =>
              onUpdateNotes(activeClipTrack.id, activeClip.id, notes, opts)
            }
            onSelectTargetTrack={onSelectTargetTrack}
            timeSignature={project.timeSignature ?? '4/4'}
            track={activeClipTrack}
            currentKey={rollKeyLabel}
            currentScale={rollScale}
            quantizeStrength={quantizePct / 100}
            tracksForPicker={tracksForPicker}
            verticalZoomPct={verticalZoomPct}
            frameToken={frameToken}
          />
        ) : (
          <div className="flex h-full flex-col items-center justify-center gap-2 px-6 text-center">
            <div className="text-[11px] uppercase tracking-[0.2em] text-white/40">Piano Roll</div>
            <p className="max-w-sm text-sm text-muted-foreground">
              Select or double-click a clip in the arrangement to edit notes here.
            </p>
          </div>
        )}
      </div>
    </div>
  );
}

function ToolIcon({
  icon: Icon,
  title,
  active,
  onClick
}: {
  icon: typeof Pencil;
  title: string;
  active?: boolean;
  onClick?: () => void;
}) {
  return (
    <button
      type="button"
      title={title}
      onClick={onClick}
      className={`flex size-6 items-center justify-center rounded-none border ${
        active
          ? 'border-white/20 bg-white/[0.1] text-white'
          : 'border-transparent text-white/45 hover:bg-white/[0.06]'
      }`}
    >
      <Icon className="size-3.5" />
    </button>
  );
}
