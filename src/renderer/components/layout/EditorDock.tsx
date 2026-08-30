import { useMemo, useState } from 'react';
import { Eraser, MousePointer2, Pencil, Scissors } from 'lucide-react';

import { getTrackClips, shouldDisplayTrack } from '@common/tracks';
import type { AudioPlaybackState, MidiClip, MusicProject, Track } from '@common/types';
import { ClipEditorPanel } from '@/components/timeline/ClipEditorPanel';
import { DrumMachinePanel } from '@/components/DrumMachinePanel';
import { GridSizeSelector } from '@/components/timeline/GridSizeSelector';
import { useTimelineStore, type EditorTool } from '@/hooks/useTimelineStore';

type EditorTab = 'piano' | 'score' | 'step';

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
  updateProject
}: EditorDockProps) {
  const [tab, setTab] = useState<EditorTab>('piano');
  const gridSize = useTimelineStore((s) => s.gridSize);
  const editorTool = useTimelineStore((s) => s.editorTool);
  const setEditorTool = useTimelineStore((s) => s.setEditorTool);
  const tracksForPicker = useMemo(
    () =>
      (project?.tracks ?? [])
        .filter(shouldDisplayTrack)
        .filter((t) => getTrackClips(t).length > 0),
    [project]
  );

  const snapLabel =
    gridSize === 1
      ? '1 Bar'
      : gridSize === 0.5
        ? '1/2'
        : gridSize === 0.25
          ? '1/4'
          : gridSize === 0.125
            ? '1/8'
            : '1/16';

  return (
    <div
      className="flex h-full min-h-0 flex-col bg-[#121214]"
      data-editor-dock="true"
      tabIndex={-1}
    >
      <div className="flex shrink-0 items-center justify-between border-b border-white/[0.07] bg-[#161618] px-2">
        <div className="flex items-center">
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
              className={`px-3 py-2 text-[10px] font-semibold uppercase tracking-[0.14em] ${
                tab === id
                  ? 'border-b-2 border-white/80 text-white'
                  : 'text-white/40 hover:text-white/70'
              }`}
            >
              {label}
            </button>
          ))}
        </div>
        <div className="flex items-center gap-1.5 py-1">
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
          <div className="mx-1 h-4 w-px bg-white/10" />
          <span className="mr-1 text-[9px] uppercase tracking-[0.12em] text-white/40">Snap {snapLabel}</span>
          <GridSizeSelector />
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
            onClose={() => {
              /* docked — stay open */
            }}
            onPlayClipPreview={onPlayClipPreview}
            playDisabled={playDisabled}
            playTitle={playTitle}
            onUpdateNotes={(notes, opts) =>
              onUpdateNotes(activeClipTrack.id, activeClip.id, notes, opts)
            }
            onSelectTargetTrack={onSelectTargetTrack}
            timeSignature={project.timeSignature ?? '4/4'}
            track={activeClipTrack}
            currentKey={project.key}
            tracksForPicker={tracksForPicker}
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
      className={`flex size-7 items-center justify-center rounded border ${
        active
          ? 'border-white/20 bg-white/[0.1] text-white'
          : 'border-transparent text-white/45 hover:bg-white/[0.06]'
      }`}
    >
      <Icon className="size-3.5" />
    </button>
  );
}
