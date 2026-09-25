import { useEffect, useRef, useState, type ComponentProps } from 'react';
import { MessageSquarePlus } from 'lucide-react';
import { Group, Panel, Separator, useGroupRef } from 'react-resizable-panels';

import { resolveEditableClipNotes } from '@common/clipEditorNotes';
import { hasPlayableContent } from '@common/playback';
import { getProjectLength } from '@common/project';
import { getTrackClips } from '@common/tracks';
import type { ArrangementSection, MidiClip } from '@common/types';
import { clipIsPatternLinked, detachPatternRef } from '@common/patterns';
import { secondsToBars } from '@common/timeCoordinates';
import { TransportBar } from '@/components/layout/TransportBar';
import { StatusBar } from '@/components/layout/StatusBar';
import { TrackSidebar } from '@/components/layout/TrackSidebar';
import { EditorDock } from '@/components/layout/EditorDock';
import { AiChatPanel } from '@/components/AiChatPanel';
import { MixerPanel } from '@/components/MixerPanel';
import { PluginBrowserPanel } from '@/components/PluginBrowserPanel';
import { TimelinePanel } from '@/components/timeline/TimelinePanel';
import { gridStepBars, parseTimeSignature } from '@/components/timeline/timelineMath';
import { Button } from '@/components/ui/button';
import { SignInScreen } from '@/components/auth/SignInScreen';
import { LibraryPanel } from '@/components/LibraryPanel';
import { MissingAssetsModal } from '@/components/project/MissingAssetsModal';
import { ProjectBrowserModal } from '@/components/ProjectBrowser';
import { SaveOnExitModal } from '@/components/SaveOnExitModal';
import { VersionHistoryModal } from '@/components/project/VersionHistoryModal';
import { ExportDialog } from '@/components/ExportDialog';
import { ChordAssistantPanel } from '@/components/ChordAssistantPanel';
import { DrumMachinePanel } from '@/components/DrumMachinePanel';
import { SettingsScreen } from '@/components/settings/SettingsScreen';
import { STUDIO_LAYOUT_RESET_EVENT } from '@/components/settings/pages/AppearanceSettingsPage';
import { ToastHost } from '@/components/ToastHost';
import { UpdateBanner } from '@/components/UpdateBanner';
import { useAppStore } from '@/hooks/useAppStore';
import { useTimelineStore } from '@/hooks/useTimelineStore';
import { useToastStore } from '@/hooks/useToastStore';
import { audioEngine } from '@/services/audioEngine';
import { shouldHandleArrangementClipShortcuts, clearArrangementSelection } from '@/lib/arrangementShortcuts';
import {
  applyTakeToTrack,
  beginMidiCapture,
  finishMidiCapture,
  isMidiCapturing,
  setCaptureArmedTrack
} from '@/services/midiRecorder';
import { requestMidiAccess } from '@/services/midiInput';
import { getDesktopApi } from '@/lib/ipc';
import { useLibraryStore } from '@/hooks/useLibraryStore';
import { hasElectronBridge } from '@/lib/ipc';
import {
  addClipToProject,
  moveOneClipInProject,
  moveClipGroupInProject,
  resizeClipInProject,
  splitClipInProject,
  splitClipsAtPlayheadInProject,
  duplicateClipsDeltaInProject,
  deleteClipsInProject,
  updateClipNotesInProject,
  pasteClipInProject,
  pasteClipsBundleInProject,
} from '../services/projectMutation';
import { insertLibraryMidiClip, trackTypeForMidiLibraryCategory } from '@common/libraryMidiInsert';
import { isInstrumentId } from '../audio/instruments/instrumentRegistry';
import { getPatternById, createMidiNotesFromPattern } from '../music/midiPatterns';
const COPILOT_VISIBILITY_STORAGE_KEY = 'melodex-studio.copilot.open.v1';
const COPILOT_WIDTH_STORAGE_KEY = 'melodex-studio.copilot.width.v1';
const COPILOT_WIDTH_MIN = 280;
const COPILOT_WIDTH_MAX = 900;
const COPILOT_WIDTH_DEFAULT = 320;
const TRACK_SIDEBAR_WIDTH_STORAGE_KEY = 'melodex-studio.tracks.width.v1';
const TRACK_SIDEBAR_WIDTH_MIN = 180;
const TRACK_SIDEBAR_WIDTH_MAX = 520;
const TRACK_SIDEBAR_WIDTH_DEFAULT = 220;

function readCopilotVisibility(): boolean {
  if (typeof window === 'undefined') {
    return true;
  }

  try {
    const rawValue = window.localStorage.getItem(COPILOT_VISIBILITY_STORAGE_KEY);
    return rawValue === null ? true : rawValue === 'true';
  } catch {
    return true;
  }
}

function clampCopilotWidth(value: number): number {
  return Math.max(COPILOT_WIDTH_MIN, Math.min(COPILOT_WIDTH_MAX, Math.round(value)));
}

function clampTrackSidebarWidth(value: number): number {
  return Math.max(
    TRACK_SIDEBAR_WIDTH_MIN,
    Math.min(TRACK_SIDEBAR_WIDTH_MAX, Math.round(value))
  );
}

function readTrackSidebarWidth(): number {
  if (typeof window === 'undefined') {
    return TRACK_SIDEBAR_WIDTH_DEFAULT;
  }
  try {
    const value = Number(window.localStorage.getItem(TRACK_SIDEBAR_WIDTH_STORAGE_KEY));
    return Number.isFinite(value) ? clampTrackSidebarWidth(value) : TRACK_SIDEBAR_WIDTH_DEFAULT;
  } catch {
    return TRACK_SIDEBAR_WIDTH_DEFAULT;
  }
}

function readCopilotWidth(): number {
  if (typeof window === 'undefined') {
    return COPILOT_WIDTH_DEFAULT;
  }
  try {
    const value = Number(window.localStorage.getItem(COPILOT_WIDTH_STORAGE_KEY));
    return Number.isFinite(value) ? clampCopilotWidth(value) : COPILOT_WIDTH_DEFAULT;
  } catch {
    return COPILOT_WIDTH_DEFAULT;
  }
}

function ConnectedTransportBar(
  props: Omit<ComponentProps<typeof TransportBar>, 'currentPlayhead' | 'isPlaying'>
) {
  const currentPlayhead = useAppStore((state) => state.audioState.currentPlayhead);
  const isPlaying = useAppStore((state) => state.audioState.isPlaying);
  return <TransportBar {...props} currentPlayhead={currentPlayhead} isPlaying={isPlaying} />;
}

function ConnectedTimelinePanel(
  props: Omit<ComponentProps<typeof TimelinePanel>, 'currentPlayhead' | 'isPlaying'>
) {
  const currentPlayhead = useAppStore((state) => state.audioState.currentPlayhead);
  const isPlaying = useAppStore((state) => state.audioState.isPlaying);
  return <TimelinePanel {...props} currentPlayhead={currentPlayhead} isPlaying={isPlaying} />;
}

function ConnectedEditorDock(
  props: Omit<ComponentProps<typeof EditorDock>, 'audioState' | 'isPreviewPlaying'> & {
    activeClipId: string | null;
  }
) {
  const audioState = useAppStore((state) => state.audioState);
  const { activeClipId, ...dockProps } = props;
  const isPreviewPlaying = Boolean(
    activeClipId && activeClipId === audioState.clipPreviewClipId && audioState.isPlaying
  );
  return <EditorDock {...dockProps} audioState={audioState} isPreviewPlaying={isPreviewPlaying} />;
}

function ConnectedChordAssistantPanel(
  props: Omit<ComponentProps<typeof ChordAssistantPanel>, 'audioState'>
) {
  const audioState = useAppStore((state) => state.audioState);
  return <ChordAssistantPanel {...props} audioState={audioState} />;
}

function ConnectedDrumMachinePanel(props: Omit<ComponentProps<typeof DrumMachinePanel>, 'audioState'>) {
  const audioState = useAppStore((state) => state.audioState);
  return <DrumMachinePanel {...props} audioState={audioState} />;
}

export default function App() {
  const addTrack = useAppStore((state) => state.addTrack);
  const removeTrack = useAppStore((state) => state.removeTrack);
  const audioIsPlaying = useAppStore((state) => state.audioState.isPlaying);
  const currentProject = useAppStore((state) => state.currentProject);
  const draft = useAppStore((state) => state.draft);
  const generationStage = useAppStore((state) => state.generationStage);
  const initializeApp = useAppStore((state) => state.initializeApp);
  const isExporting = useAppStore((state) => state.isExporting);
  const isGenerating = useAppStore((state) => state.isGenerating);
  const aiJob = useAppStore((state) => state.aiJob);
  const cancelActiveAiJob = useAppStore((state) => state.cancelActiveAiJob);
  const aiRunning = aiJob?.status === 'running' || aiJob?.status === 'cancelling';
  const isInitializing = useAppStore((state) => state.isInitializing);
  const isLoading = useAppStore((state) => state.isLoading);
  const isSaving = useAppStore((state) => state.isSaving);
  const isDirty = useAppStore((state) => state.isDirty);
  const saveCurrentProject = useAppStore((state) => state.saveCurrentProject);
  const messages = useAppStore((state) => state.messages);
  const regenerateLastPrompt = useAppStore((state) => state.regenerateLastPrompt);
  const runProjectAction = useAppStore((state) => state.runProjectAction);
  const missingAssets = useAppStore((state) => state.missingAssets);
  const dismissMissingAssets = useAppStore((state) => state.dismissMissingAssets);
  const versionHistoryOpen = useAppStore((state) => state.versionHistoryOpen);
  const setVersionHistoryOpen = useAppStore((state) => state.setVersionHistoryOpen);
  const exportDialogOpen = useAppStore((state) => state.exportDialogOpen);
  const setExportDialogOpen = useAppStore((state) => state.setExportDialogOpen);
  const isMixerOpen = useAppStore((state) => state.isMixerOpen);
  const toggleMixer = useAppStore((state) => state.toggleMixer);
  const armedTrackId = useAppStore((state) => state.armedTrackId);
  const isRecording = useAppStore((state) => state.isRecording);
  const setRecording = useAppStore((state) => state.setRecording);
  const pluginPanelTrackId = useAppStore((state) => state.pluginPanelTrackId);
  const setPluginPanelTrackId = useAppStore((state) => state.setPluginPanelTrackId);
  const seekPlayback = useAppStore((state) => state.seekPlayback);
  const sendChatMessage = useAppStore((state) => state.sendChatMessage);
  const applyPendingAIPlan = useAppStore((state) => state.applyPendingAIPlan);
  const dismissPendingAIPlan = useAppStore((state) => state.dismissPendingAIPlan);
  const sendMutationPrompt = useAppStore((state) => state.sendMutationPrompt);
  const setDraft = useAppStore((state) => state.setDraft);
  const setStatusLine = useAppStore((state) => state.setStatusLine);
  const stopPlayback = useAppStore((state) => state.stopPlayback);
  const subscribeToMenu = useAppStore((state) => state.subscribeToMenu);
  const togglePlayback = useAppStore((state) => state.togglePlayback);
  const toggleClipEditorPlayback = useAppStore((state) => state.toggleClipEditorPlayback);
  const undo = useAppStore((state) => state.undo);
  const updateProject = useAppStore((state) => state.updateProject);
  const redo = useAppStore((state) => state.redo);
  const clipClipboard = useTimelineStore((state) => state.clipboard);
  const selectedClipIds = useAppStore((state) => state.selectedClipIds);
  const selectOneClip = useAppStore((state) => state.selectOneClip);
  const toggleClipInSelection = useAppStore((state) => state.toggleClipInSelection);
  const clearClipSelection = useAppStore((state) => state.clearClipSelection);
  const applyMarqueeClipSelection = useAppStore((state) => state.applyMarqueeClipSelection);
  const activeClipId = useTimelineStore((state) => state.activeClipId);
  const activeClipTrackId = useTimelineStore((state) => state.activeClipTrackId);
  const openClipEditor = useTimelineStore((state) => state.openClipEditor);
  const editorDockOpen = useTimelineStore((state) => state.editorDockOpen);
  const selectAllClips = useAppStore((state) => state.selectAllClips);
  const setClipboard = useTimelineStore((state) => state.setClipboard);
  const lastAIResponse = useAppStore((state) => state.lastAIResponse);
  const [isCopilotOpen, setIsCopilotOpen] = useState(readCopilotVisibility);
  const [copilotWidth, setCopilotWidth] = useState(readCopilotWidth);
  const copilotDragRef = useRef<{ startX: number; startWidth: number } | null>(null);
  const [trackSidebarWidth, setTrackSidebarWidth] = useState(readTrackSidebarWidth);
  const trackSidebarDragRef = useRef<{ startX: number; startWidth: number } | null>(null);
  const [isMetronomeOn, setIsMetronomeOn] = useState(false);
  const [isCountInOn, setIsCountInOn] = useState(false);
  const [settingsOpen, setSettingsOpen] = useState(false);
  const [toolsMode, setToolsMode] = useState<'chord' | 'drum' | null>(null);
  const studioSplitRef = useGroupRef();
  const [editorFocused, setEditorFocused] = useState(false);
  const layoutBeforeEditorFocusRef = useRef<{ arrangement: number; editor: number } | null>(null);
  const isLibraryOpen = useLibraryStore((s) => s.isLibraryOpen);
  const setProjectBrowserOpen = useLibraryStore((s) => s.setProjectBrowserOpen);
  const isProjectBrowserOpen = useLibraryStore((s) => s.isProjectBrowserOpen);
  const [exitPrompt, setExitPrompt] = useState<{ quit: boolean } | null>(null);
  const isDirtyRef = useRef(isDirty);
  isDirtyRef.current = isDirty;
  const loadRecentProjects = useLibraryStore((s) => s.loadRecentProjects);
  const playbackLoop = useTimelineStore((s) => s.playbackLoop);
  const isAuthenticated = useAppStore((state) => state.isAuthenticated);
  const user = useAppStore((state) => state.user);
  const entitlement = useAppStore((state) => state.entitlement);
  const login = useAppStore((state) => state.login);
  const logout = useAppStore((state) => state.logout);

  useEffect(() => {
    audioEngine.applyTransportLoop(
      playbackLoop !== null,
      playbackLoop?.startBar ?? 1,
      playbackLoop?.endBar ?? 2
    );
  }, [playbackLoop, currentProject?.id]);

  useEffect(() => {
    if (!editorDockOpen) {
      setEditorFocused(false);
      return;
    }
    const id = window.requestAnimationFrame(() => {
      studioSplitRef.current?.setLayout({ arrangement: 58, editor: 42 });
    });
    return () => window.cancelAnimationFrame(id);
  }, [editorDockOpen]);

  const setCopilotOpen = (nextValue: boolean) => {
    setIsCopilotOpen(nextValue);

    try {
      window.localStorage.setItem(COPILOT_VISIBILITY_STORAGE_KEY, String(nextValue));
    } catch {
      // Copilot visibility persistence is best-effort only.
    }
  };

  const handleRecord = async () => {
    if (!currentProject) {
      setStatusLine('Open a project before recording.');
      return;
    }
    const track =
      currentProject.tracks.find((t) => t.id === armedTrackId) ??
      currentProject.tracks.find((t) => t.recordArmed) ??
      currentProject.tracks[0];
    if (!track) {
      setStatusLine('Add a track before recording MIDI.');
      return;
    }
    if (isRecording || isMidiCapturing()) {
      const ts = parseTimeSignature(currentProject.timeSignature ?? '4/4');
      const grid = useTimelineStore.getState().gridSize;
      const stepBars = gridStepBars(grid, ts.beatsPerBar, ts.beatUnit);
      const take = finishMidiCapture(
        currentProject,
        track,
        stepBars > 0 ? stepBars : 1 / (ts.beatsPerBar * 480)
      );
      setRecording(false);
      await updateProject((project) => applyTakeToTrack(project, take), {
        historyLabel: 'Recorded MIDI take',
        statusLine: `Recorded ${take.notes.length} notes on ${track.name}.`
      });
      stopPlayback();
      return;
    }
    try {
      await requestMidiAccess();
    } catch (error) {
      setStatusLine(error instanceof Error ? error.message : 'MIDI access denied.');
      return;
    }
    setCaptureArmedTrack(track.id);
    beginMidiCapture();
    setRecording(true);
    setStatusLine(`Recording MIDI on ${track.name}…`);
    if (!audioIsPlaying) {
      await togglePlayback();
    }
  };

  const isBusy = isInitializing || isLoading || isSaving || isExporting || isGenerating;
  const canPlayProject = hasPlayableContent(currentProject);
  const playbackHint = currentProject && !canPlayProject
    ? 'No clips yet. Generate music or add MIDI to hear playback.'
    : null;
  const activeClipTrack = activeClipTrackId
    ? currentProject?.tracks.find((track) => track.id === activeClipTrackId) ?? null
    : null;
  const activeClip =
    activeClipId && activeClipTrack
      ? getTrackClips(activeClipTrack).find((c) => c.id === activeClipId) ?? null
      : null;
  const activeClipEditorNotes =
    currentProject && activeClip
      ? resolveEditableClipNotes(
          activeClip,
          currentProject,
          parseTimeSignature(currentProject.timeSignature ?? '4/4').beatsPerBar
        )
      : [];

  const selectEditorTargetTrack = (trackId: string) => {
    if (trackId === activeClipTrackId) {
      return;
    }
    const target = currentProject?.tracks.find((t) => t.id === trackId);
    if (!target) {
      return;
    }
    const clips = getTrackClips(target);
    if (clips.length === 0) {
      return;
    }
    openClipEditor(clips[0]!.id, target.id);
  };

  const handleAddClip = async (trackId: string, barStart: number) => {
    const beforeIds = new Set(
      (currentProject?.tracks.find((t) => t.id === trackId)
        ? getTrackClips(currentProject.tracks.find((t) => t.id === trackId)!)
        : []
      ).map((c) => c.id)
    );
    const changed = await updateProject(
      (project) => addClipToProject(project, trackId, barStart),
      { historyLabel: 'Added MIDI clip', preserveStatusLine: true }
    );
    if (changed) {
      const track = useAppStore.getState().currentProject?.tracks.find((t) => t.id === trackId);
      const added = track ? getTrackClips(track).find((c) => !beforeIds.has(c.id)) : undefined;
      if (added) {
        selectOneClip(added.id, trackId);
        openClipEditor(added.id, trackId);
      }
      useToastStore.getState().pushToast('Clip added');
    }
  };

  const ensureTrackForMidiClip = async (
    patternId: string,
    options: { droppedTrackId?: string | null; useSelectionFallback?: boolean } = {}
  ): Promise<string | null> => {
    const project = useAppStore.getState().currentProject;
    if (!project) {
      useToastStore.getState().pushToast('Open a project first');
      return null;
    }

    const { droppedTrackId, useSelectionFallback } = options;

    if (droppedTrackId && project.tracks.some((track) => track.id === droppedTrackId)) {
      return droppedTrackId;
    }

    if (useSelectionFallback) {
      const selectedTrackId = useTimelineStore.getState().selectedTrackId;
      if (selectedTrackId && project.tracks.some((track) => track.id === selectedTrackId)) {
        return selectedTrackId;
      }
      if (project.tracks[0]?.id) {
        return project.tracks[0].id;
      }
    }

    const packClip = hasElectronBridge() ? await getDesktopApi().content.midi.getClip(patternId) : null;
    const pattern = packClip ? null : getPatternById(patternId);
    const category = packClip?.clip.category ?? pattern?.category ?? 'Other';
    const name = packClip?.clip.name ?? pattern?.name ?? 'MIDI';
    const instrumentId = packClip?.clip.instrumentId;

    await addTrack({
      type: trackTypeForMidiLibraryCategory(category),
      name,
      ...(instrumentId && isInstrumentId(instrumentId) ? { instrumentId } : {})
    });

    return useAppStore.getState().currentProject?.tracks.at(-1)?.id ?? null;
  };

  const handleDropMidiClip = async (patternId: string, trackId: string | null, barStart: number) => {
    const resolvedTrackId = await ensureTrackForMidiClip(patternId, { droppedTrackId: trackId });
    if (!resolvedTrackId) {
      return;
    }

    const packClip = hasElectronBridge() ? await getDesktopApi().content.midi.getClip(patternId) : null;
    if (packClip) {
      const changed = await updateProject(
        (project) =>
          insertLibraryMidiClip(project, {
            clip: packClip.clip,
            notes: packClip.notes,
            trackId: resolvedTrackId,
            barStart
          }),
        {
          historyLabel: `Added ${packClip.clip.name}`,
          preserveStatusLine: true
        }
      );
      if (changed) {
        useToastStore.getState().pushToast(`Added ${packClip.clip.name}`);
      } else {
        useToastStore.getState().pushToast('Could not place clip there (overlap or invalid bar)');
      }
      return;
    }

    const pattern = getPatternById(patternId);
    if (!pattern) return;

    const changed = await updateProject((project) => {
      const targetTrack = project.tracks.find((track) => track.id === resolvedTrackId);

      if (!targetTrack) {
        return project;
      }

      const clips = [...(targetTrack.midiData?.clips ?? [])].sort((a, b) => a.startBar - b.startBar);
      const overlapsExistingClip = clips.some(
        (clip) => barStart >= clip.startBar && barStart < clip.startBar + clip.lengthBars
      );

      if (overlapsExistingClip) {
        return project;
      }

      const nextClip = clips.find((clip) => clip.startBar > barStart);
      const maxBarLength = nextClip
        ? Math.max(1, nextClip.startBar - barStart)
        : Math.max(1, getProjectLength(project) - barStart + 1);
      const clipLength = Math.min(pattern.durationBars, maxBarLength);

      const newClip: MidiClip = {
        id: crypto.randomUUID(),
        trackId: resolvedTrackId,
        startBar: barStart,
        section: 'verse' as ArrangementSection,
        lengthBars: clipLength,
        barStart: barStart,
        barLength: clipLength,
        pattern: patternId,
        notes: createMidiNotesFromPattern(pattern, barStart),
        updatedAt: new Date().toISOString()
      };

      return {
        ...project,
        tracks: project.tracks.map((track) =>
          track.id !== resolvedTrackId
            ? track
            : {
                ...track,
                midiData: {
                  ...(track.midiData ?? {}),
                  clips: [...clips, newClip].sort((a, b) => a.startBar - b.startBar)
                }
              }
        )
      };
    }, {
      historyLabel: `Added ${pattern.name}`,
      preserveStatusLine: true
    });
    if (changed) {
      useToastStore.getState().pushToast(`Added ${pattern.name}`);
    } else {
      useToastStore.getState().pushToast('Could not place clip there (overlap or invalid bar)');
    }
  };

  const handleAddMidiClip = async (clipId: string) => {
    const trackId = await ensureTrackForMidiClip(clipId, { useSelectionFallback: true });
    if (!trackId) {
      return;
    }
    const playhead = useAppStore.getState().audioState?.currentPlayhead ?? 0;
    const barStart = Math.max(1, Math.floor(playhead) + 1);
    await handleDropMidiClip(clipId, trackId, barStart);
  };

  const handleDropSample = async (
    sample: { id: string; filePath: string; name: string; duration: number },
    trackId: string,
    barStart: number
  ) => {
    const changed = await updateProject((project) => {
      const targetTrack = project.tracks.find((track) => track.id === trackId);
      if (!targetTrack) {
        return project;
      }

      const clips = [...(targetTrack.midiData?.clips ?? [])].sort((a, b) => a.startBar - b.startBar);
      const overlapsExistingClip = clips.some(
        (clip) => barStart >= clip.startBar && barStart < clip.startBar + clip.lengthBars
      );
      if (overlapsExistingClip) {
        return project;
      }

      const nextClip = clips.find((clip) => clip.startBar > barStart);
      const maxBarLength = nextClip
        ? Math.max(1, nextClip.startBar - barStart)
        : Math.max(1, getProjectLength(project) - barStart + 1);
      const lengthFromDuration = Math.max(1, Math.ceil(secondsToBars(sample.duration, project.bpm)));
      const clipLength = Math.min(lengthFromDuration, maxBarLength);

      const newClip: MidiClip = {
        id: crypto.randomUUID(),
        trackId,
        startBar: barStart,
        section: 'verse' as ArrangementSection,
        lengthBars: clipLength,
        barStart: barStart,
        barLength: clipLength,
        pattern: 'audio',
        name: sample.name,
        notes: [],
        kind: 'audio',
        audioSource: sample.filePath,
        audioOffsetSec: 0,
        audioDurationSec: sample.duration,
        updatedAt: new Date().toISOString()
      };

      return {
        ...project,
        tracks: project.tracks.map((track) =>
          track.id !== trackId
            ? track
            : {
                ...track,
                midiData: {
                  ...(track.midiData ?? {}),
                  clips: [...clips, newClip].sort((a, b) => a.startBar - b.startBar)
                }
              }
        )
      };
    }, {
      historyLabel: `Added sample ${sample.name}`,
      preserveStatusLine: true
    });
    if (changed) {
      useToastStore.getState().pushToast(`Added ${sample.name}`);
    }
  };


  const handleDropPattern = async (patternId: string, trackId: string, barStart: number) => {
    const changed = await updateProject((project) => {
      const pattern = (project.patterns ?? []).find((p) => p.id === patternId);
      if (!pattern) return project;

      const targetTrack = project.tracks.find((track) => track.id === trackId);
      if (!targetTrack) return project;

      const clips = [...(targetTrack.midiData?.clips ?? [])].sort((a, b) => a.startBar - b.startBar);
      const overlapsExistingClip = clips.some(
        (clip) => barStart >= clip.startBar && barStart < clip.startBar + clip.lengthBars
      );
      if (overlapsExistingClip) return project;

      const nextClip = clips.find((clip) => clip.startBar > barStart);
      const maxBarLength = nextClip
        ? Math.max(1, nextClip.startBar - barStart)
        : Math.max(1, getProjectLength(project) - barStart + 1);
      const clipLength = Math.min(Math.max(1, pattern.lengthBars), maxBarLength);

      const newClip = {
        id: crypto.randomUUID(),
        trackId,
        startBar: barStart,
        section: 'verse' as const,
        lengthBars: clipLength,
        barStart: barStart,
        barLength: clipLength,
        pattern: pattern.name,
        patternRef: pattern.id,
        notes: [],
        updatedAt: new Date().toISOString()
      };

      return {
        ...project,
        tracks: project.tracks.map((track) =>
          track.id !== trackId
            ? track
            : {
                ...track,
                midiData: {
                  ...(track.midiData ?? {}),
                  clips: [...clips, newClip].sort((a, b) => a.startBar - b.startBar)
                }
              }
        )
      };
    }, {
      historyLabel: 'Added pattern instance',
      preserveStatusLine: true
    });
    if (changed) {
      useToastStore.getState().pushToast('Pattern placed on timeline');
    }
  };

  const handlePasteClip = async (trackId: string, barStart: number, toastMessage = 'Pasted clip') => {
    if (!clipClipboard || clipClipboard.items.length === 0) return;

    const changed = await updateProject(
      (project) => pasteClipsBundleInProject(project, clipClipboard.items, barStart, trackId),
      { historyLabel: clipClipboard.items.length > 1 ? 'Pasted MIDI clips' : 'Pasted MIDI clip', preserveStatusLine: true }
    );
    if (changed) {
      useToastStore.getState().pushToast(
        clipClipboard.items.length > 1 && toastMessage === 'Pasted clip' ? 'Clips pasted' : toastMessage
      );
    }
  };

  const handleResizeClip = async (
    trackId: string,
    clipId: string,
    nextBarStart: number,
    nextBarLength: number
  ) => {
    const changed = await updateProject(
      (project) => resizeClipInProject(project, trackId, clipId, nextBarStart, nextBarLength),
      { historyLabel: 'Resized MIDI clip', preserveStatusLine: true }
    );
    if (changed) {
      useToastStore.getState().pushToast('Clip resized');
    }
  };

  const handleMoveClip = async (trackId: string, clipId: string, nextBarStart: number, destinationTrackId?: string) => {
    const changed = await updateProject(
      (project) => moveOneClipInProject(project, trackId, clipId, nextBarStart, destinationTrackId),
      { historyLabel: 'Moved MIDI clip', preserveStatusLine: true }
    );
    if (changed) {
      useToastStore.getState().pushToast('Clip moved');
    }
  };

  const handleMoveClipGroup = async (
    moves: Array<{ trackId: string; clipId: string; nextBarStart: number; destinationTrackId?: string }>
  ) => {
    if (moves.length === 0) return;
    const changed = await updateProject(
      (project) => moveClipGroupInProject(project, moves),
      {
        historyLabel: moves.length > 1 ? `Moved ${moves.length} clips` : 'Moved MIDI clip',
        preserveStatusLine: true,
      }
    );
    if (changed) {
      useToastStore.getState().pushToast(moves.length > 1 ? 'Clips moved' : 'Clip moved');
    }
  };

  const handleDuplicateClipsDelta = async (
    specs: { trackId: string; clipId: string; originStartBar: number }[],
    deltaBars: number
  ) => {
    if (specs.length === 0 || deltaBars === 0) return;
    const changed = await updateProject(
      (project) => duplicateClipsDeltaInProject(project, specs, deltaBars),
      { historyLabel: specs.length > 1 ? `Duplicated ${specs.length} clips` : 'Duplicated clip', preserveStatusLine: true }
    );
    if (changed) {
      useToastStore.getState().pushToast(specs.length > 1 ? 'Clips duplicated' : 'Clip duplicated');
    }
  };

  const handleSplitClip = async (trackId: string, clipId: string, splitBar?: number) => {
    const changed = await updateProject(
      (project) => splitClipInProject(project, trackId, clipId, splitBar),
      { historyLabel: 'Split MIDI clip', preserveStatusLine: true }
    );
    if (changed) {
      useToastStore.getState().pushToast('Clip split');
    }
  };

  const handleUpdateClipNotes = async (
    trackId: string,
    clipId: string,
    notes: MidiClip['notes'],
    options?: { historyLabel?: string }
  ) => {
    await updateProject(
      (project) => updateClipNotesInProject(project, trackId, clipId, notes),
      {
        historyLabel: options?.historyLabel ?? 'Updated clip notes',
        preserveStatusLine: true,
        keepVoicesReschedule: true
      }
    );
  };

  const handleClipAction = async (
    action: 'copy' | 'cut' | 'delete' | 'duplicate' | 'paste' | 'makeUnique',
    trackId: string,
    clipId: string,
    barStart?: number
  ) => {
    if (action === 'makeUnique') {
      const track = currentProject?.tracks.find((candidate) => candidate.id === trackId);
      const clip = track ? getTrackClips(track).find((candidate) => candidate.id === clipId) : undefined;
      const wasLinked = clipIsPatternLinked(clip);
      const changed = await updateProject(
        (project) => detachPatternRef(project, trackId, clipId),
        { historyLabel: 'Make clip unique', preserveStatusLine: true }
      );
      if (wasLinked && changed) {
        useToastStore.getState().pushToast('Clip made unique');
      } else {
        useToastStore.getState().pushToast('Clip is already unique');
      }
      return;
    }

    if (action === 'paste') {
      if (typeof barStart === 'number') {
        await handlePasteClip(trackId, barStart);
      }
      return;
    }

    const track = currentProject?.tracks.find((candidate) => candidate.id === trackId);
    const clip = track?.midiData?.clips.find((candidate) => candidate.id === clipId);

    if ((action === 'copy' || action === 'cut') && clip) {
      const selected = [...selectedClipIds];
      const items =
        selected.length > 1
          ? selected.flatMap((id) => {
              const owning = currentProject?.tracks.find((t) => getTrackClips(t).some((c) => c.id === id));
              const found = owning ? getTrackClips(owning).find((c) => c.id === id) : undefined;
              return owning && found ? [{ clip: found, trackId: owning.id }] : [];
            })
          : [{ clip, trackId }];
      setClipboard({
        items: items.map((item) => ({
          trackId: item.trackId,
          clip: {
            ...item.clip,
            notes: item.clip.notes.map((note) => ({
              ...note,
              id: crypto.randomUUID()
            }))
          }
        }))
      });
    }

    if (action === 'copy') {
      return;
    }

    if (action === 'duplicate') {
      if (!clip) {
        return;
      }
      const ids = selectedClipIds.size > 1 ? [...selectedClipIds] : [clipId];
      await updateProject(
        (project) => {
          let next = project;
          for (const id of ids) {
            const owning = next.tracks.find((t) => getTrackClips(t).some((c) => c.id === id));
            const found = owning ? getTrackClips(owning).find((c) => c.id === id) : undefined;
            if (!owning || !found) {
              continue;
            }
            next = pasteClipInProject(
              next,
              owning.id,
              Math.min(getProjectLength(next), found.startBar + found.lengthBars),
              found
            );
          }
          return next;
        },
        { historyLabel: ids.length > 1 ? 'Duplicated clips' : 'Duplicated clip', preserveStatusLine: true }
      );
      useToastStore.getState().pushToast(ids.length > 1 ? 'Clips duplicated' : 'Clip duplicated');
      return;
    }

    if (action === 'cut' || action === 'delete') {
      const ids = selectedClipIds.size > 1 ? [...selectedClipIds] : [clipId];
      clearClipSelection();
      const changed = await updateProject(
        (project) => deleteClipsInProject(project, ids),
        {
          historyLabel:
            action === 'cut'
              ? ids.length > 1
                ? 'Cut MIDI clips'
                : 'Cut MIDI clip'
              : ids.length > 1
                ? `Deleted ${ids.length} clips`
                : 'Deleted MIDI clip',
          preserveStatusLine: true
        }
      );
      if (changed && action === 'cut') {
        useToastStore.getState().pushToast(ids.length > 1 ? 'Clips cut' : 'Clip cut');
      } else if (changed && action === 'delete') {
        useToastStore.getState().pushToast(ids.length > 1 ? 'Clips deleted' : 'Clip deleted');
      }
    }
  };

  const handleDeleteSelectedClips = async () => {
    const ids = [...selectedClipIds];
    if (ids.length === 0 || !currentProject) return;

    const changed = await updateProject(
      (project) => deleteClipsInProject(project, ids),
      { historyLabel: ids.length > 1 ? `Deleted ${ids.length} clips` : 'Deleted MIDI clip', preserveStatusLine: true }
    );
    if (changed) {
      clearClipSelection();
      useToastStore.getState().pushToast(ids.length > 1 ? 'Clips deleted' : 'Clip deleted');
    }
  };

  const handleSplitSelectedAtPlayhead = async () => {
    if (!currentProject || selectedClipIds.size === 0) return;

    const playhead1Based = (useAppStore.getState().audioState.currentPlayhead ?? 0) + 1;
    const changed = await updateProject(
      (project) => splitClipsAtPlayheadInProject(project, selectedClipIds, playhead1Based),
      { historyLabel: 'Split clips at playhead', preserveStatusLine: true }
    );
    if (changed) {
      clearClipSelection();
      useToastStore.getState().pushToast('Clip(s) split');
    }
  };

  const hideEditorDock = () => {
    setEditorFocused(false);
    useTimelineStore.getState().setEditorDockOpen(false);
    if (useAppStore.getState().audioState.clipPreviewClipId) {
      void stopPlayback();
    }
  };

  const deselectArrangement = () => {
    setEditorFocused(false);
    clearArrangementSelection();
  };

  useEffect(() => {
    void initializeApp();
  }, [initializeApp]);

  useEffect(() => {
    if (!isInitializing && !currentProject && isAuthenticated) {
      setProjectBrowserOpen(true);
    }
  }, [isInitializing, currentProject, setProjectBrowserOpen, isAuthenticated]);

  useEffect(() => {
    const onReset = () => {
      setIsCopilotOpen(true);
      setCopilotWidth(COPILOT_WIDTH_DEFAULT);
      setTrackSidebarWidth(TRACK_SIDEBAR_WIDTH_DEFAULT);
    };
    window.addEventListener(STUDIO_LAYOUT_RESET_EVENT, onReset);
    return () => window.removeEventListener(STUDIO_LAYOUT_RESET_EVENT, onReset);
  }, []);

  useEffect(() => subscribeToMenu(), [subscribeToMenu]);

  useEffect(() => {
    const api = getDesktopApi();
    if (!hasElectronBridge() || !api.app.onCloseRequest) {
      return undefined;
    }
    return api.app.onCloseRequest((quit) => {
      if (!isDirtyRef.current) {
        void api.app.confirmClose?.(quit);
        return;
      }
      setExitPrompt({ quit });
    });
  }, []);

  useEffect(() => {
    return getDesktopApi().menu.onAction((action) => {
      if (action === 'app:settings') {
        setSettingsOpen(true);
      }
    });
  }, []);

  useEffect(() => {
    const handleKeyDown = (event: KeyboardEvent) => {
      const target = event.target as HTMLElement | null;
      const isEditingTarget =
        target instanceof HTMLTextAreaElement ||
        target instanceof HTMLInputElement ||
        target?.isContentEditable;

      if ((event.metaKey || event.ctrlKey) && event.key.toLowerCase() === 'z' && !isEditingTarget) {
        event.preventDefault();

        if (event.shiftKey) {
          void redo();
        } else {
          void undo();
        }

        return;
      }

      if ((event.metaKey || event.ctrlKey) && event.key.toLowerCase() === 'y' && !isEditingTarget) {
        event.preventDefault();
        void redo();
        return;
      }

      if (
        (event.metaKey || event.ctrlKey) &&
        event.key.toLowerCase() === 'a' &&
        !isEditingTarget &&
        shouldHandleArrangementClipShortcuts(event)
      ) {
        event.preventDefault();
        selectAllClips();
        return;
      }

      const arrangementClipKeys = !isEditingTarget && shouldHandleArrangementClipShortcuts(event);

      if ((event.key === 'Backspace' || event.key === 'Delete') && arrangementClipKeys && selectedClipIds.size > 0 && currentProject) {
        event.preventDefault();
        void handleDeleteSelectedClips();
        return;
      }

      if ((event.key === 'Backspace' || event.key === 'Delete') && arrangementClipKeys && selectedClipIds.size === 0 && currentProject) {
        const selectedTrackId = useTimelineStore.getState().selectedTrackId;
        if (selectedTrackId && currentProject.tracks.some((track) => track.id === selectedTrackId)) {
          event.preventDefault();
          void removeTrack(selectedTrackId);
        }
        return;
      }

      if (event.key === 's' && arrangementClipKeys && !event.metaKey && !event.ctrlKey && selectedClipIds.size > 0 && currentProject) {
        event.preventDefault();
        void handleSplitSelectedAtPlayhead();
        return;
      }

      if ((event.key === 'm' || event.key === 'M') && !isEditingTarget && !event.metaKey && !event.ctrlKey) {
        event.preventDefault();
        toggleMixer();
        return;
      }

      const firstSelectedId = [...selectedClipIds][0];
      const owningTrackForSelection =
        firstSelectedId && currentProject
          ? currentProject.tracks.find((track) => getTrackClips(track).some((clip) => clip.id === firstSelectedId))
          : undefined;

      if (event.key === 'd' && arrangementClipKeys && !event.metaKey && !event.ctrlKey && owningTrackForSelection && firstSelectedId) {
        event.preventDefault();
        void handleClipAction('duplicate', owningTrackForSelection.id, firstSelectedId);
        return;
      }

      if ((event.metaKey || event.ctrlKey) && event.key.toLowerCase() === 'c' && arrangementClipKeys && owningTrackForSelection && firstSelectedId) {
        event.preventDefault();
        void handleClipAction('copy', owningTrackForSelection.id, firstSelectedId);
        return;
      }

      if ((event.metaKey || event.ctrlKey) && event.key.toLowerCase() === 'x' && arrangementClipKeys && owningTrackForSelection && firstSelectedId) {
        event.preventDefault();
        void handleClipAction('cut', owningTrackForSelection.id, firstSelectedId);
        return;
      }

      if ((event.metaKey || event.ctrlKey) && event.key.toLowerCase() === 'v' && arrangementClipKeys && clipClipboard && clipClipboard.items.length > 0 && currentProject) {
        event.preventDefault();
        const playheadBar = audioEngine.getPlayheadBars() + 1;
        void handleClipAction('paste', clipClipboard.items[0]!.trackId, '', playheadBar);
        return;
      }

      if (event.code !== 'Space') {
        return;
      }

      if (isEditingTarget) {
        return;
      }

      event.preventDefault();
      void togglePlayback();
    };

    window.addEventListener('keydown', handleKeyDown);
    return () => {
      window.removeEventListener('keydown', handleKeyDown);
    };
  }, [
    clipClipboard,
    currentProject,
    handleClipAction,
    handleDeleteSelectedClips,
    handleSplitSelectedAtPlayhead,
    redo,
    removeTrack,
    selectAllClips,
    selectedClipIds,
    toggleMixer,
    togglePlayback,
    undo
  ]);

  if (hasElectronBridge() && !isInitializing && !isAuthenticated) {
    return <SignInScreen onSignIn={() => void login()} />;
  }

  return (
    <div className="flex h-screen flex-col overflow-hidden bg-background text-foreground">
      <ToastHost />
      <UpdateBanner />
      <ConnectedTransportBar
        project={currentProject}
        canPlay={canPlayProject}
        playbackHint={playbackHint}
        isBusy={isBusy}
        isMetronomeOn={isMetronomeOn}
        isCountInOn={isCountInOn}
        onToggleMetronome={() => {
          setIsMetronomeOn((prev) => {
            const next = !prev;
            audioEngine.setMetronome(next);
            setStatusLine(next ? 'Metronome enabled.' : 'Metronome disabled.');
            return next;
          });
        }}
        onToggleCountIn={() => {
          setIsCountInOn((prev) => {
            const next = !prev;
            audioEngine.setCountIn(next);
            setStatusLine(next ? 'Count-in enabled.' : 'Count-in disabled.');
            return next;
          });
        }}
        onPlayPause={() => void togglePlayback()}
        onStop={stopPlayback}
        onRecord={() => void handleRecord()}
        isRecording={isRecording}
        onExport={() => void runProjectAction('project:export')}
        onOpenSettings={() => setSettingsOpen((open) => !open)}
        settingsOpen={settingsOpen}
      />

      <div className="relative flex min-h-0 flex-1">
        {settingsOpen ? (
          <SettingsScreen
            onClose={() => setSettingsOpen(false)}
            userEmail={user?.email ?? null}
            isAuthenticated={isAuthenticated}
            entitlement={entitlement}
            {...(hasElectronBridge() && isAuthenticated
              ? {
                  onSignOut: () => {
                    void logout();
                  },
                  onManageBilling: () => {
                    void getDesktopApi().entitlements.manageBilling();
                  }
                }
              : {})}
          />
        ) : (
        <div className="flex h-full w-full min-w-0">
          {isLibraryOpen && (
            <>
              <LibraryPanel
                onAddTrack={(request) => {
                  void addTrack(request);
                }}
                onAddMidiClip={(clipId) => {
                  void handleAddMidiClip(clipId);
                }}
              />
              <div className="h-full w-px bg-[var(--panel-divider)]" />
            </>
          )}

          <div
            className="flex h-full min-h-0 shrink-0 flex-col overflow-hidden"
            style={{ width: trackSidebarWidth }}
          >
            <TrackSidebar
              project={currentProject}
              onAddTrack={(request) => void addTrack(request)}
              toolsMode={toolsMode}
              onToggleChord={() => setToolsMode((prev) => (prev === 'chord' ? null : 'chord'))}
              onToggleDrum={() => setToolsMode((prev) => (prev === 'drum' ? null : 'drum'))}
            />
          </div>
          <div
            role="separator"
            aria-orientation="vertical"
            aria-label="Resize tracks panel"
            title="Drag to resize"
            className="relative z-20 w-px shrink-0 cursor-col-resize self-stretch bg-[var(--panel-divider)]"
            onPointerDown={(event) => {
              event.preventDefault();
              trackSidebarDragRef.current = { startX: event.clientX, startWidth: trackSidebarWidth };
              const target = event.currentTarget;
              target.setPointerCapture(event.pointerId);
              let latest = trackSidebarWidth;
              const onMove = (moveEvent: PointerEvent) => {
                const drag = trackSidebarDragRef.current;
                if (!drag) {
                  return;
                }
                latest = clampTrackSidebarWidth(drag.startWidth + (moveEvent.clientX - drag.startX));
                setTrackSidebarWidth(latest);
              };
              const onUp = (upEvent: PointerEvent) => {
                target.releasePointerCapture(upEvent.pointerId);
                target.removeEventListener('pointermove', onMove);
                target.removeEventListener('pointerup', onUp);
                trackSidebarDragRef.current = null;
                try {
                  window.localStorage.setItem(TRACK_SIDEBAR_WIDTH_STORAGE_KEY, String(latest));
                } catch {
                  /* ignore */
                }
              };
              target.addEventListener('pointermove', onMove);
              target.addEventListener('pointerup', onUp);
            }}
          >
            <div className="absolute inset-y-0 -left-1.5 -right-1.5 cursor-col-resize touch-none" />
          </div>

          <div className="flex min-h-0 min-w-0 flex-1 flex-col">
            <Group
              orientation="vertical"
              className="h-full w-full"
              id="studio-split"
              groupRef={studioSplitRef}
            >
              <Panel id="arrangement" defaultSize={editorDockOpen ? 58 : 100} minSize={12} className="min-h-0">
                <ConnectedTimelinePanel
                  hideTrackHeaders
                  compactChrome
                  selectedClipIds={selectedClipIds}
                  headerAction={
                    !isCopilotOpen ? (
                      <Button
                        type="button"
                        variant="secondary"
                        size="sm"
                        onClick={() => setCopilotOpen(true)}
                        title="Open Copilot"
                        aria-label="Open Copilot"
                        className="size-7 rounded-none px-0"
                      >
                        <MessageSquarePlus className="size-3.5 text-white/55" />
                      </Button>
                    ) : null
                  }
                  onAddTrack={(request) => void addTrack(request)}
                  onAddClip={handleAddClip}
                  onDropMidiClip={handleDropMidiClip}
                  onDropSample={handleDropSample}
                  onDropPattern={handleDropPattern}
                  onPasteClip={handlePasteClip}
                  onPlayPause={() => void togglePlayback()}
                  onMoveClip={handleMoveClip}
                  onMoveClipGroup={handleMoveClipGroup}
                  onDuplicateClipsDelta={handleDuplicateClipsDelta}
                  onRequestClipAction={handleClipAction}
                  onResizeClip={handleResizeClip}
                  onSelectClip={(clipId, trackId, ev) => {
                    if (clipId === null) {
                      deselectArrangement();
                      return;
                    }
                    const affected = useTimelineStore.getState().aiAffectedClipIds;
                    if (affected.length > 0 && !affected.includes(clipId)) {
                      deselectArrangement();
                      return;
                    }
                    if (ev?.shiftKey) {
                      toggleClipInSelection(clipId);
                    } else {
                      selectOneClip(clipId, trackId ?? null);
                    }
                    if (clipId && trackId) {
                      openClipEditor(clipId, trackId);
                    }
                  }}
                  onSeek={seekPlayback}
                  onSplitClip={handleSplitClip}
                  onSplitSelectedAtPlayhead={handleSplitSelectedAtPlayhead}
                  onStartFromPrompt={() => {
                    setCopilotOpen(true);
                    setStatusLine('Describe the project you want to generate in the prompt panel.');
                  }}
                />
              </Panel>
              {editorDockOpen ? (
                <>
              <Separator className="group flex h-px items-center justify-center bg-white/10 hover:bg-white/25 data-[resize-handle-active]:bg-white/35">
                <div className="h-px w-full bg-inherit" />
              </Separator>
              <Panel id="editor" defaultSize={42} minSize={18} className="min-h-0">
                <ConnectedEditorDock
                  project={currentProject}
                  activeClipId={activeClip?.id ?? null}
                  activeClip={activeClip}
                  activeClipTrack={activeClipTrack}
                  onUpdateNotes={handleUpdateClipNotes}
                  onSelectTargetTrack={selectEditorTargetTrack}
                  onPlayClipPreview={() => {
                    if (currentProject && activeClip && activeClipTrack) {
                      void toggleClipEditorPlayback(currentProject, activeClipTrack, activeClip);
                    }
                  }}
                  playDisabled={
                    !currentProject ||
                    isGenerating ||
                    !activeClip ||
                    activeClipEditorNotes.length === 0
                  }
                  playTitle={
                    !activeClip || activeClipEditorNotes.length === 0
                      ? 'Add at least one note in this clip to hear it.'
                      : 'Play this clip in isolation (this track’s instrument only)'
                  }
                  editorFocused={editorFocused}
                  onClose={hideEditorDock}
                  onToggleEditorFocus={() => {
                    const handle = studioSplitRef.current;
                    if (!handle) {
                      return;
                    }
                    if (!editorFocused) {
                      const layout = handle.getLayout();
                      layoutBeforeEditorFocusRef.current = {
                        arrangement: layout.arrangement ?? 58,
                        editor: layout.editor ?? 42
                      };
                      handle.setLayout({ arrangement: 18, editor: 82 });
                      setEditorFocused(true);
                      return;
                    }
                    const prev = layoutBeforeEditorFocusRef.current ?? { arrangement: 58, editor: 42 };
                    handle.setLayout(prev);
                    setEditorFocused(false);
                  }}
                  updateProject={updateProject}
                />
              </Panel>
                </>
              ) : null}
            </Group>
          </div>

          {toolsMode !== null && (
            <>
              <div className="h-full w-px bg-[var(--panel-divider)]" />
              <div className="flex h-full w-[min(320px,40vw)] shrink-0 flex-col overflow-hidden border-l border-white/6 bg-[#14161b]">
                {toolsMode === 'chord' ? (
                  <ConnectedChordAssistantPanel
                    currentProject={currentProject}
                    updateProject={updateProject}
                  />
                ) : (
                  <ConnectedDrumMachinePanel
                    currentProject={currentProject}
                    updateProject={updateProject}
                  />
                )}
              </div>
            </>
          )}

          {isCopilotOpen && (
            <>
              <div
                role="separator"
                aria-orientation="vertical"
                aria-label="Resize Copilot panel"
                title="Drag to resize"
                className="relative z-20 w-px shrink-0 self-stretch cursor-col-resize bg-[var(--panel-divider)]"
                onPointerDown={(event) => {
                  event.preventDefault();
                  copilotDragRef.current = { startX: event.clientX, startWidth: copilotWidth };
                  const target = event.currentTarget;
                  target.setPointerCapture(event.pointerId);
                  let latest = copilotWidth;
                  const onMove = (moveEvent: PointerEvent) => {
                    const drag = copilotDragRef.current;
                    if (!drag) {
                      return;
                    }
                    latest = clampCopilotWidth(drag.startWidth - (moveEvent.clientX - drag.startX));
                    setCopilotWidth(latest);
                  };
                  const onUp = (upEvent: PointerEvent) => {
                    target.releasePointerCapture(upEvent.pointerId);
                    target.removeEventListener('pointermove', onMove);
                    target.removeEventListener('pointerup', onUp);
                    copilotDragRef.current = null;
                    try {
                      window.localStorage.setItem(COPILOT_WIDTH_STORAGE_KEY, String(latest));
                    } catch {
                      /* ignore */
                    }
                  };
                  target.addEventListener('pointermove', onMove);
                  target.addEventListener('pointerup', onUp);
                }}
              >
                <div className="absolute inset-y-0 -left-1.5 -right-1.5 cursor-col-resize touch-none" />
              </div>
              <div className="flex h-full min-h-0 shrink-0 flex-col overflow-hidden" style={{ width: copilotWidth }}>
                <AiChatPanel
                  draft={draft}
                  generationStage={generationStage}
                  isBusy={isBusy}
                  isGenerating={isGenerating}
                  aiRunning={aiRunning}
                  onStop={cancelActiveAiJob}
                  lastAIResponse={lastAIResponse}
                  messages={messages}
                  currentProject={currentProject}
                  onClose={() => setCopilotOpen(false)}
                  onDraftChange={setDraft}
                  onRegenerate={regenerateLastPrompt}
                  onSend={sendChatMessage}
                  onRetryPrompt={sendMutationPrompt}
                  onApply={applyPendingAIPlan}
                  onDismiss={dismissPendingAIPlan}
                  {...(currentProject?.name ? { projectName: currentProject.name } : {})}
                />
              </div>
            </>
          )}
        </div>
        )}
      </div>

      <StatusBar />

      {isProjectBrowserOpen && (
        <ProjectBrowserModal
          onClose={() => setProjectBrowserOpen(false)}
          onNewProject={async () => {
            const created = await runProjectAction('project:new');
            if (created) {
              setProjectBrowserOpen(false);
            }
          }}
          onOpenProject={async () => {
            const opened = await runProjectAction('project:open');
            if (opened) {
              setProjectBrowserOpen(false);
            }
          }}
        />
      )}

      {exitPrompt ? (
        <SaveOnExitModal
          saving={isSaving}
          onCancel={() => setExitPrompt(null)}
          onDiscard={() => {
            const quit = exitPrompt.quit;
            setExitPrompt(null);
            void getDesktopApi().app.confirmClose?.(quit);
          }}
          onSave={() => {
            void (async () => {
              const saved = await saveCurrentProject();
              if (!saved) {
                useToastStore.getState().pushToast('Save failed. The app will stay open.');
                return;
              }
              const quit = exitPrompt.quit;
              setExitPrompt(null);
              void getDesktopApi().app.confirmClose?.(quit);
            })();
          }}
        />
      ) : null}

      {missingAssets && missingAssets.length > 0 && currentProject?.filePath ? (
        <MissingAssetsModal
          items={missingAssets}
          projectPath={currentProject.filePath}
          onClose={() => dismissMissingAssets()}
        />
      ) : null}

      <VersionHistoryModal open={versionHistoryOpen} onClose={() => setVersionHistoryOpen(false)} />

      {exportDialogOpen && currentProject ? (
        <ExportDialog project={currentProject} onClose={() => setExportDialogOpen(false)} />
      ) : null}

      {isMixerOpen && !settingsOpen ? <MixerPanel /> : null}
      {pluginPanelTrackId && !settingsOpen ? (
        <PluginBrowserPanel
          targetTrackId={pluginPanelTrackId}
          onClose={() => setPluginPanelTrackId(null)}
          onInsertPlugin={(trackId, plugin) => {
            const slot = {
              id: `plug-${Date.now().toString(16)}`,
              pluginId: plugin.id,
              format: plugin.format,
              path: plugin.path,
              params: {},
              bypass: false,
              name: plugin.name,
              vendor: plugin.vendor,
              isInstrument: plugin.isInstrument
            };
            void getDesktopApi().plugins.load(trackId, slot).then((result) => {
              const loaded = result.data?.slot ?? slot;
              void updateProject(
                (project) => ({
                  ...project,
                  tracks: project.tracks.map((track) =>
                    track.id === trackId
                      ? { ...track, pluginChain: [...(track.pluginChain ?? []), loaded] }
                      : track
                  )
                }),
                {
                  historyLabel: `Inserted ${plugin.name}`,
                  statusLine: result.data?.success
                    ? `Loaded ${plugin.name}`
                    : result.data?.error ?? result.message ?? 'Plugin insert stored (host unavailable).'
                }
              );
            });
          }}
        />
      ) : null}
    </div>
  );
}
