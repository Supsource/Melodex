import { useEffect, useState } from 'react';
import {
  Circle,
  Clock3,
  Download,
  FolderOpen,
  Guitar,
  Drum,
  Library,
  MessageSquarePlus,
  Timer,
  Pause,
  Play,
  Save,
  Sparkles,
  Square,
  Upload,
  Settings
} from 'lucide-react';

import { filterValidNotes } from '@common/midiViewLayout';
import { hasPlayableContent } from '@common/playback';
import { getProjectLength } from '@common/project';
import { getTrackClips, shouldDisplayTrack } from '@common/tracks';
import type { ArrangementSection, MenuAction, MidiClip, MusicProject, TrackType } from '@common/types';
import { AppHeader } from '@/components/layout/AppHeader';
import { PanelSurface } from '@/components/layout/PanelSurface';
import { AiChatPanel } from '@/components/AiChatPanel';
import { MixerPanel } from '@/components/MixerPanel';
import { ClipEditorPanel } from '@/components/timeline/ClipEditorPanel';
import { TimelinePanel } from '@/components/timeline/TimelinePanel';
import { Button } from '@/components/ui/button';
import { MelodexLogo } from '@/components/ui/MelodexLogo';
import { LibraryPanel } from '@/components/LibraryPanel';
import { MissingAssetsModal } from '@/components/project/MissingAssetsModal';
import { ProjectBrowserModal } from '@/components/ProjectBrowser';
import { VersionHistoryModal } from '@/components/project/VersionHistoryModal';
import { ExportDialog } from '@/components/ExportDialog';
import { ChordAssistantPanel } from '@/components/ChordAssistantPanel';
import { DrumMachinePanel } from '@/components/DrumMachinePanel';
import { SettingsPanel } from '@/components/SettingsPanel';
import { ToastHost } from '@/components/ToastHost';
import { useAppStore } from '@/hooks/useAppStore';
import { useTimelineStore } from '@/hooks/useTimelineStore';
import { useToastStore } from '@/hooks/useToastStore';
import { audioEngine } from '@/services/audioEngine';
import { useLibraryStore } from '@/hooks/useLibraryStore';
import { hasElectronBridge } from '@/lib/ipc';
import { createManualMidiClip, moveMidiClip, resizeMidiClip, splitMidiClip } from '../services/clipEditor';
import { syncClipFields } from '@common/clips';
import { getPatternById, createMidiNotesFromPattern } from '../music/midiPatterns';
const QUICK_ACTIONS: Array<{
  action: MenuAction;
  label: string;
  icon: typeof Sparkles;
}> = [
  { action: 'project:new', label: 'New', icon: Sparkles },
  { action: 'project:open', label: 'Open', icon: FolderOpen },
  { action: 'project:save', label: 'Save', icon: Save },
  { action: 'project:export', label: 'Export', icon: Download },
  { action: 'audio:import', label: 'Import Audio', icon: Upload }
];

const COPILOT_VISIBILITY_STORAGE_KEY = 'melodex-studio.copilot.open.v1';

function applyMoveOneClipInProject(
  project: MusicProject,
  trackId: string,
  clipId: string,
  nextBarStart: number,
  destinationTrackId?: string
): MusicProject {
  const sourceTrack = project.tracks.find((track) => track.id === trackId);
  const targetTrack = project.tracks.find((track) => track.id === (destinationTrackId ?? trackId));

  if (!sourceTrack || !targetTrack) {
    return project;
  }

  const sourceClips = [...(sourceTrack.midiData?.clips ?? [])].sort((a, b) => a.startBar - b.startBar);
  const targetClips = [...(targetTrack.midiData?.clips ?? [])]
    .filter((candidate) => candidate.id !== clipId)
    .sort((a, b) => a.startBar - b.startBar);
  const clipIndex = sourceClips.findIndex((clip) => clip.id === clipId);

  if (clipIndex === -1) {
    return project;
  }

  const clip = sourceClips[clipIndex];

  if (!clip) {
    return project;
  }

  const previousClip = [...targetClips].reverse().find((candidate) => candidate.startBar <= nextBarStart);
  const nextClip = targetClips.find((candidate) => candidate.startBar > nextBarStart);
  const safeBarStart = Math.max(
    previousClip ? previousClip.startBar + previousClip.lengthBars : 1,
    Math.min(
      nextBarStart,
      Math.max(1, (nextClip ? nextClip.startBar : getProjectLength(project) + 1) - clip.lengthBars)
    )
  );
  const movedClip = moveMidiClip(project, targetTrack, clip, safeBarStart);
  const isSameTrackMove = sourceTrack.id === targetTrack.id;

  return {
    ...project,
    tracks: project.tracks.map((track) =>
      isSameTrackMove && track.id === sourceTrack.id
        ? {
            ...track,
            midiData: {
              ...(track.midiData ?? {}),
              clips: [...targetClips, movedClip].sort((a, b) => a.startBar - b.startBar)
            }
          }
        : track.id === sourceTrack.id
          ? {
              ...track,
              midiData: {
                ...(track.midiData ?? {}),
                clips: (track.midiData?.clips ?? []).filter((currentClip) => currentClip.id !== clipId)
              }
            }
          : track.id === targetTrack.id
            ? {
                ...track,
                midiData: {
                  ...(track.midiData ?? {}),
                  clips: [...targetClips, movedClip].sort((a, b) => a.startBar - b.startBar)
                }
              }
            : track
    )
  };
}

function applyDuplicateClipsDelta(
  project: MusicProject,
  specs: { trackId: string; clipId: string; originStartBar: number }[],
  deltaBars: number
): MusicProject {
  if (specs.length === 0 || deltaBars === 0) {
    return project;
  }

  let next = project;
  for (const { trackId, clipId, originStartBar } of specs) {
    const track = next.tracks.find((t) => t.id === trackId);
    if (!track) continue;
    const clips = [...(track.midiData?.clips ?? [])].sort((a, b) => a.startBar - b.startBar);
    const clip = clips.find((c) => c.id === clipId);
    if (!clip) continue;

    const nextStart = originStartBar + deltaBars;
    const dup = syncClipFields({
      ...clip,
      id: crypto.randomUUID(),
      trackId: track.id,
      startBar: nextStart,
      length: clip.lengthBars,
      notes: clip.notes.map((n) => ({
        ...n,
        id: crypto.randomUUID()
      })),
      updatedAt: new Date().toISOString()
    });

    next = {
      ...next,
      tracks: next.tracks.map((t) =>
        t.id !== trackId
          ? t
          : {
              ...t,
              midiData: {
                ...(t.midiData ?? {}),
                clips: [...clips, dup].sort((a, b) => a.startBar - b.startBar)
              }
            }
      )
    };
  }

  return next;
}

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

export default function App() {
  const addTrack = useAppStore((state) => state.addTrack);
  const appInfo = useAppStore((state) => state.appInfo);
  const audioState = useAppStore((state) => state.audioState);
  const currentProject = useAppStore((state) => state.currentProject);
  const draft = useAppStore((state) => state.draft);
  const generationStage = useAppStore((state) => state.generationStage);
  const initializeApp = useAppStore((state) => state.initializeApp);
  const isExporting = useAppStore((state) => state.isExporting);
  const isGenerating = useAppStore((state) => state.isGenerating);
  const isInitializing = useAppStore((state) => state.isInitializing);
  const isLoading = useAppStore((state) => state.isLoading);
  const isSaving = useAppStore((state) => state.isSaving);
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
  const seekPlayback = useAppStore((state) => state.seekPlayback);
  const sendChatMessage = useAppStore((state) => state.sendChatMessage);
  const sendMutationPrompt = useAppStore((state) => state.sendMutationPrompt);
  const setDraft = useAppStore((state) => state.setDraft);
  const setStatusLine = useAppStore((state) => state.setStatusLine);
  const statusLine = useAppStore((state) => state.statusLine);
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
  const closeClipEditor = useTimelineStore((state) => state.closeClipEditor);
  const openClipEditor = useTimelineStore((state) => state.openClipEditor);
  const setClipboard = useTimelineStore((state) => state.setClipboard);
  const lastAIResponse = useAppStore((state) => state.lastAIResponse);
  const [isCopilotOpen, setIsCopilotOpen] = useState(readCopilotVisibility);
  const [isMetronomeOn, setIsMetronomeOn] = useState(false);
  const [isCountInOn, setIsCountInOn] = useState(false);
  const [settingsOpen, setSettingsOpen] = useState(false);
  const [toolsMode, setToolsMode] = useState<'chord' | 'drum' | null>(null);
  const isLibraryOpen = useLibraryStore((s) => s.isLibraryOpen);
  const setProjectBrowserOpen = useLibraryStore((s) => s.setProjectBrowserOpen);
  const isProjectBrowserOpen = useLibraryStore((s) => s.isProjectBrowserOpen);
  const loadRecentProjects = useLibraryStore((s) => s.loadRecentProjects);
  const playbackLoop = useTimelineStore((s) => s.playbackLoop);
  const isAuthenticated = useAppStore((state) => state.isAuthenticated);
  const user = useAppStore((state) => state.user);
  const login = useAppStore((state) => state.login);
  const logout = useAppStore((state) => state.logout);

  useEffect(() => {
    audioEngine.applyTransportLoop(
      playbackLoop !== null,
      playbackLoop?.startBar ?? 1,
      playbackLoop?.endBar ?? 2
    );
  }, [playbackLoop, currentProject?.id]);

  const setCopilotOpen = (nextValue: boolean) => {
    setIsCopilotOpen(nextValue);

    try {
      window.localStorage.setItem(COPILOT_VISIBILITY_STORAGE_KEY, String(nextValue));
    } catch {
      // Copilot visibility persistence is best-effort only.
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
    console.log('[handleAddClip] Creating clip at track:', trackId, 'bar:', barStart);
    
    const changed = await updateProject((project) => {
      const targetTrack = project.tracks.find((track) => track.id === trackId);

      if (!targetTrack) {
        console.log('[handleAddClip] Track not found:', trackId);
        return project;
      }

      const clips = [...(targetTrack.midiData?.clips ?? [])].sort((a, b) => a.startBar - b.startBar);
      console.log('[handleAddClip] Existing clips:', clips.length);

      const overlapsExistingClip = clips.some(
        (clip) => barStart >= clip.startBar && barStart < clip.startBar + clip.lengthBars
      );

      if (overlapsExistingClip) {
        console.log('[handleAddClip] Overlaps existing clip, skipping');
        return project;
      }

      const nextClip = clips.find((clip) => clip.startBar > barStart);
      const maxBarLength = nextClip
        ? Math.max(1, nextClip.startBar - barStart)
        : Math.max(1, getProjectLength(project) - barStart + 1);
      
      const clipLength = Math.min(4, maxBarLength);
      console.log('[handleAddClip] Creating clip with length:', clipLength, 'bars');
      
      const nextClipDraft = createManualMidiClip(project, targetTrack, barStart, clipLength);

      const updatedProject = {
        ...project,
        tracks: project.tracks.map((track) =>
          track.id !== trackId
            ? track
            : {
                ...track,
                midiData: {
                  ...(track.midiData ?? {}),
                  clips: [...clips, nextClipDraft].sort((a, b) => a.startBar - b.startBar)
                }
              }
        )
      };
      
      console.log('[handleAddClip] Clip created:', nextClipDraft.id);
      return updatedProject;
    }, {
      historyLabel: 'Added MIDI clip',
      preserveStatusLine: true
    });
    if (changed) {
      useToastStore.getState().pushToast('Clip added');
    }
  };

  const handleDropMidiClip = async (patternId: string, trackId: string, barStart: number) => {
    const pattern = getPatternById(patternId);
    if (!pattern) return;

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
      const clipLength = Math.min(pattern.durationBars, maxBarLength);

      const newClip: MidiClip = {
        id: crypto.randomUUID(),
        trackId,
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
      historyLabel: `Added ${pattern.name}`,
      preserveStatusLine: true
    });
    if (changed) {
      useToastStore.getState().pushToast(`Added ${pattern.name}`);
    }
  };

  const handlePasteClip = async (trackId: string, barStart: number, toastMessage = 'Pasted clip') => {
    if (!clipClipboard) {
      return;
    }

    const changed = await updateProject((project) => {
      const targetTrack = project.tracks.find((track) => track.id === trackId);

      if (!targetTrack) {
        return project;
      }

      const clips = [...(targetTrack.midiData?.clips ?? [])].sort((a, b) => a.startBar - b.startBar);
      const nextClip = clips.find((clip) => clip.startBar > barStart);
      const availableLength = nextClip
        ? Math.max(1, nextClip.startBar - barStart)
        : Math.max(1, getProjectLength(project) - barStart + 1);
      const baseClip = clipClipboard.clip;
      const pastedClip: MidiClip = {
        ...baseClip,
        id: crypto.randomUUID(),
        trackId,
        startBar: barStart,
        lengthBars: Math.min(baseClip.lengthBars, availableLength),
        barStart,
        barLength: Math.min(baseClip.lengthBars, availableLength),
        updatedAt: new Date().toISOString(),
        notes: baseClip.notes.map((note) => ({
          ...note,
          id: crypto.randomUUID(),
          time: note.time - (baseClip.startBar - 1) + (barStart - 1)
        }))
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
                  clips: [...clips, pastedClip].sort((a, b) => a.startBar - b.startBar)
                }
              }
        )
      };
    }, {
      historyLabel: 'Pasted MIDI clip',
      preserveStatusLine: true
    });
    if (changed) {
      useToastStore.getState().pushToast(toastMessage);
    }
  };

  const handleResizeClip = async (
    trackId: string,
    clipId: string,
    nextBarStart: number,
    nextBarLength: number
  ) => {
    const changed = await updateProject((project) => {
      const targetTrack = project.tracks.find((track) => track.id === trackId);

      if (!targetTrack) {
        return project;
      }

      const clips = [...(targetTrack.midiData?.clips ?? [])].sort((a, b) => a.startBar - b.startBar);
      const clipIndex = clips.findIndex((clip) => clip.id === clipId);

      if (clipIndex === -1) {
        return project;
      }

      const clip = clips[clipIndex];

      if (!clip) {
        return project;
      }

      const previousClip = clips[clipIndex - 1];
      const nextClip = clips[clipIndex + 1];
      const safeBarStart = Math.max(
        previousClip ? previousClip.startBar + previousClip.lengthBars : 1,
        Math.min(nextBarStart, nextClip ? nextClip.startBar - 1 : getProjectLength(project))
      );
      const maxBarLength = (nextClip ? nextClip.startBar : getProjectLength(project) + 1) - safeBarStart;
      const resizedClip = resizeMidiClip(
        project,
        clip,
        safeBarStart,
        Math.max(1, Math.min(nextBarLength, maxBarLength))
      );

      return {
        ...project,
        tracks: project.tracks.map((track) =>
          track.id !== trackId
            ? track
            : {
                ...track,
                midiData: {
                  ...(track.midiData ?? {}),
                  clips: clips.map((currentClip) => (currentClip.id === clipId ? resizedClip : currentClip))
                }
              }
        )
      };
    }, {
      historyLabel: 'Resized MIDI clip',
      preserveStatusLine: true
    });
    if (changed) {
      useToastStore.getState().pushToast('Clip resized');
    }
  };

  const handleMoveClip = async (trackId: string, clipId: string, nextBarStart: number, destinationTrackId?: string) => {
    const changed = await updateProject(
      (project) => applyMoveOneClipInProject(project, trackId, clipId, nextBarStart, destinationTrackId),
      {
        historyLabel: 'Moved MIDI clip',
        preserveStatusLine: true
      }
    );
    if (changed) {
      useToastStore.getState().pushToast('Clip moved');
    }
  };

  const handleMoveClipGroup = async (
    moves: Array<{ trackId: string; clipId: string; nextBarStart: number; destinationTrackId?: string }>
  ) => {
    if (moves.length === 0) {
      return;
    }
    const ordered = [...moves].sort((a, b) => b.nextBarStart - a.nextBarStart);
    const changed = await updateProject(
      (project) => {
        let next = project;
        for (const m of ordered) {
          next = applyMoveOneClipInProject(next, m.trackId, m.clipId, m.nextBarStart, m.destinationTrackId);
        }
        return next;
      },
      {
        historyLabel: moves.length > 1 ? `Moved ${moves.length} clips` : 'Moved MIDI clip',
        preserveStatusLine: true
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
    if (specs.length === 0 || deltaBars === 0) {
      return;
    }
    const changed = await updateProject((project) => applyDuplicateClipsDelta(project, specs, deltaBars), {
      historyLabel: specs.length > 1 ? `Duplicated ${specs.length} clips` : 'Duplicated clip',
      preserveStatusLine: true
    });
    if (changed) {
      useToastStore.getState().pushToast(specs.length > 1 ? 'Clips duplicated' : 'Clip duplicated');
    }
  };

  const handleSplitClip = async (trackId: string, clipId: string, splitBar?: number) => {
    const changed = await updateProject((project) => {
      const targetTrack = project.tracks.find((track) => track.id === trackId);

      if (!targetTrack) {
        return project;
      }

      const clip = targetTrack.midiData?.clips.find((candidate) => candidate.id === clipId);

      if (!clip) {
        return project;
      }

      const defaultSplitBar = clip.startBar + Math.floor(clip.lengthBars / 2);
      const nextSplitBar = typeof splitBar === 'number' ? splitBar : defaultSplitBar;
      const splitClips = splitMidiClip(project, clip, nextSplitBar);

      if (!splitClips) {
        return project;
      }

      return {
        ...project,
        tracks: project.tracks.map((track) =>
          track.id !== trackId
            ? track
            : {
                ...track,
                midiData: {
                  ...(track.midiData ?? {}),
                  clips: [...(track.midiData?.clips ?? []).filter((candidate) => candidate.id !== clipId), ...splitClips]
                    .sort((a, b) => a.startBar - b.startBar)
                }
              }
        )
      };
    }, {
      historyLabel: 'Split MIDI clip',
      preserveStatusLine: true
    });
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
    const changed = await updateProject((project) => ({
      ...project,
      tracks: project.tracks.map((track) =>
        track.id !== trackId
          ? track
          : {
              ...track,
              midiData: {
                ...(track.midiData ?? {}),
                clips: (track.midiData?.clips ?? []).map((clip) =>
                  clip.id !== clipId
                    ? clip
                    : {
                        ...clip,
                        notes,
                        updatedAt: new Date().toISOString()
                      }
                )
              }
            }
      )
    }), {
      historyLabel: options?.historyLabel ?? 'Updated clip notes',
      preserveStatusLine: true
    });
    if (changed) {
      useToastStore.getState().pushToast('Notes updated');
    }
  };

  const handleClipAction = async (
    action: 'copy' | 'cut' | 'delete' | 'duplicate' | 'paste',
    trackId: string,
    clipId: string,
    barStart?: number
  ) => {
    if (action === 'paste') {
      if (typeof barStart === 'number') {
        await handlePasteClip(trackId, barStart);
      }
      return;
    }

    const track = currentProject?.tracks.find((candidate) => candidate.id === trackId);
    const clip = track?.midiData?.clips.find((candidate) => candidate.id === clipId);

    if ((action === 'copy' || action === 'cut') && clip) {
      setClipboard({
        clip: {
          ...clip,
          notes: clip.notes.map((note) => ({
            ...note,
            id: crypto.randomUUID()
          }))
        },
        trackId
      });
    }

    if (action === 'copy') {
      return;
    }

    if (action === 'duplicate' && clip) {
      await handlePasteClip(
        trackId,
        Math.min(currentProject ? getProjectLength(currentProject) : clip.startBar, clip.startBar + clip.lengthBars),
        'Clip duplicated'
      );
      return;
    }

    if (action === 'cut' || action === 'delete') {
      clearClipSelection();
    }

    const changed = await updateProject((project) => ({
      ...project,
      tracks: project.tracks.map((candidateTrack) =>
        candidateTrack.id !== trackId
          ? candidateTrack
          : {
              ...candidateTrack,
              midiData: {
                ...(candidateTrack.midiData ?? {}),
                clips: (candidateTrack.midiData?.clips ?? []).filter((candidateClip) => candidateClip.id !== clipId)
              }
          }
      )
    }), {
      historyLabel: action === 'cut' ? 'Cut MIDI clip' : 'Deleted MIDI clip',
      preserveStatusLine: true
    });
    if (changed && action === 'cut') {
      useToastStore.getState().pushToast('Clip cut');
    } else if (changed && action === 'delete') {
      useToastStore.getState().pushToast('Clip deleted');
    }
  };

  const handleDeleteSelectedClips = async () => {
    const ids = [...selectedClipIds];
    if (ids.length === 0 || !currentProject) {
      return;
    }
    const idSet = new Set(ids);
    const changed = await updateProject(
      (project) => ({
        ...project,
        tracks: project.tracks.map((candidateTrack) => ({
          ...candidateTrack,
          midiData: {
            ...(candidateTrack.midiData ?? {}),
            clips: (candidateTrack.midiData?.clips ?? []).filter((c) => !idSet.has(c.id))
          }
        }))
      }),
      {
        historyLabel: ids.length > 1 ? `Deleted ${ids.length} clips` : 'Deleted MIDI clip',
        preserveStatusLine: true
      }
    );
    if (changed) {
      clearClipSelection();
      useToastStore.getState().pushToast(ids.length > 1 ? 'Clips deleted' : 'Clip deleted');
    }
  };

  const handleSplitSelectedAtPlayhead = async () => {
    if (!currentProject || selectedClipIds.size === 0) {
      return;
    }
    const playhead1Based = audioState.currentPlayhead + 1;
    const changed = await updateProject((project) => {
      let next = project;
      for (const clipId of selectedClipIds) {
        const track = next.tracks.find((tr) => (tr.midiData?.clips ?? []).some((c) => c.id === clipId));
        if (!track) continue;
        const clip = (track.midiData?.clips ?? []).find((c) => c.id === clipId);
        if (!clip) continue;
        if (playhead1Based <= clip.startBar || playhead1Based >= clip.startBar + clip.lengthBars) {
          continue;
        }
        const parts = splitMidiClip(next, clip, playhead1Based);
        if (!parts) continue;
        next = {
          ...next,
          tracks: next.tracks.map((t) =>
            t.id !== track.id
              ? t
              : {
                  ...t,
                  midiData: {
                    ...(t.midiData ?? {}),
                    clips: [...(t.midiData?.clips ?? []).filter((c) => c.id !== clipId), ...parts].sort(
                      (a, b) => a.startBar - b.startBar
                    )
                  }
                }
          )
        };
      }
      return next;
    }, {
      historyLabel: 'Split clips at playhead',
      preserveStatusLine: true
    });
    if (changed) {
      clearClipSelection();
      useToastStore.getState().pushToast('Clip(s) split');
    }
  };

  useEffect(() => {
    void initializeApp();
  }, [initializeApp]);

  useEffect(() => {
    if (!isInitializing && !currentProject && isAuthenticated) {
      setProjectBrowserOpen(true);
    }
  }, [isInitializing, currentProject, setProjectBrowserOpen, isAuthenticated]);

  useEffect(() => subscribeToMenu(), [subscribeToMenu]);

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

      if ((event.key === 'Backspace' || event.key === 'Delete') && !isEditingTarget && !activeClipId && selectedClipIds.size > 0 && currentProject) {
        event.preventDefault();
        void handleDeleteSelectedClips();
        return;
      }

      if (event.key === 's' && !isEditingTarget && !activeClipId && !event.metaKey && !event.ctrlKey && selectedClipIds.size > 0 && currentProject) {
        event.preventDefault();
        void handleSplitSelectedAtPlayhead();
        return;
      }

      if ((event.key === 'm' || event.key === 'M') && !isEditingTarget && !event.metaKey && !event.ctrlKey) {
        event.preventDefault();
        toggleMixer();
        return;
      }

      if (event.key === 'd' && !isEditingTarget && !activeClipId && !event.metaKey && !event.ctrlKey && selectedClipIds.size > 0 && currentProject) {
        const firstId = [...selectedClipIds][0];
        const owningTrack = currentProject.tracks.find((track) =>
          (track.midiData?.clips ?? []).some((clip) => clip.id === firstId)
        );

        if (owningTrack && firstId) {
          event.preventDefault();
          void handleClipAction('duplicate', owningTrack.id, firstId);
          return;
        }
      }

      if ((event.key === 'm' || event.key === 'M') && !isEditingTarget && !event.metaKey && !event.ctrlKey) {
        event.preventDefault();
        toggleMixer();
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
    activeClipId,
    clearClipSelection,
    currentProject,
    handleDeleteSelectedClips,
    handleSplitSelectedAtPlayhead,
    redo,
    selectedClipIds,
    toggleMixer,
    togglePlayback,
    undo
  ]);

  if (hasElectronBridge() && !isInitializing && !isAuthenticated) {
    return (
      <div className="flex min-h-screen flex-col items-center justify-center bg-[#0a0a0a] text-foreground">
        <ToastHost />
        <div className="max-w-md rounded-xl border border-white/10 bg-black/35 px-10 py-12 text-center shadow-2xl backdrop-blur-md">
          <div className="flex justify-center">
            <MelodexLogo size={48} className="text-white" />
          </div>
          <h1 className="mt-5 font-display text-xl font-semibold tracking-tight text-white">Melodex Studio</h1>
          <p className="mt-3 text-sm leading-relaxed text-muted-foreground">
            Sign in with your Melodex account in your browser. After Google sign-in the site must open this app via{' '}
            <code className="rounded bg-white/10 px-1 py-0.5 font-mono text-[11px] text-white/80">melodex://</code>{' '}
            with your session token.
          </p>
          <p className="mt-3 text-xs leading-relaxed text-muted-foreground/85">
            If you end up on the web dashboard instead, the melodexstudio.com app is not performing that redirect yet: the
            server should redirect to{' '}
            <code className="rounded bg-white/10 px-1 py-0.5 font-mono text-[10px]">melodex://auth?token=…</code> (or{' '}
            <code className="rounded bg-white/10 px-1 py-0.5 font-mono text-[10px]">#token=…</code>
            ) after login when opened from the desktop app.
          </p>
          <Button className="mt-8 h-11 w-full text-[13px] font-medium" type="button" onClick={() => void login()}>
            Sign in
          </Button>
        </div>
      </div>
    );
  }

  return (
    <div className="flex h-screen flex-col overflow-hidden bg-background text-foreground">
      <ToastHost />
      <div className="pointer-events-none absolute inset-0 bg-white/[0.01]" />
      {typeof navigator !== 'undefined' && /Mac/.test(navigator.platform) && <div className="h-8 shrink-0" style={{ WebkitAppRegion: 'drag' } as React.CSSProperties} />}
      <AppHeader
        appInfo={appInfo}
        project={currentProject}
        statusLine={statusLine}
        quickActions={
          <div className="flex items-center gap-1.5 whitespace-nowrap">
            <div className="flex items-center gap-1 rounded-[10px] border border-white/6 bg-black/12 px-1.5 py-1 shadow-[inset_0_1px_0_rgba(255,255,255,0.02)]">
              <Button
                variant="secondary"
                size="sm"
                onClick={() => setStatusLine('Record is stubbed for the MVP. Composition capture is coming next.')}
                title="Record"
                aria-label="Record"
                className="size-8 rounded-[8px] border-[#d46d6d]/20 bg-[#d46d6d]/10 px-0 text-[#f0b0b0] hover:bg-[#d46d6d]/16"
              >
                <Circle className="size-3 fill-current" />
              </Button>
              <Button
                variant={audioState.isPlaying ? 'default' : 'secondary'}
                size="sm"
                onClick={() => void togglePlayback()}
                disabled={!currentProject || isGenerating || (!audioState.isPlaying && !canPlayProject)}
                aria-label={audioState.isPlaying ? 'Pause' : 'Play'}
                title={playbackHint ?? undefined}
                className="size-8 rounded-[8px] border-white/8 bg-black/10 px-0 text-foreground/88 hover:bg-white/[0.08]"
              >
                {audioState.isPlaying ? <Pause className="size-3" /> : <Play className="size-3" />}
              </Button>
              <Button
                variant="secondary"
                size="sm"
                onClick={stopPlayback}
                disabled={!audioState.isReady}
                title="Stop"
                aria-label="Stop"
                className="size-8 rounded-[8px] border-white/8 bg-black/10 px-0 text-foreground/88 hover:bg-white/[0.08]"
              >
                <Square className="size-3" />
              </Button>
              <Button
                variant="secondary"
                size="sm"
                onClick={() => {
                  setIsMetronomeOn((prev) => {
                    const next = !prev;
                    setStatusLine(next ? 'Metronome enabled.' : 'Metronome disabled.');
                    return next;
                  });
                }}
                title={isMetronomeOn ? 'Metronome On' : 'Metronome Off'}
                aria-label={isMetronomeOn ? 'Metronome On' : 'Metronome Off'}
                className={`size-8 rounded-[8px] border-white/8 px-0 text-foreground/88 hover:bg-white/[0.08] ${
                  isMetronomeOn ? 'bg-white/[0.12]' : 'bg-black/10'
                }`}
              >
                <Clock3 className="size-3" />
              </Button>
              <Button
                variant="secondary"
                size="sm"
                onClick={() => {
                  setIsCountInOn((prev) => {
                    const next = !prev;
                    setStatusLine(next ? 'Count-in enabled.' : 'Count-in disabled.');
                    return next;
                  });
                }}
                title={isCountInOn ? 'Count-in On' : 'Count-in Off'}
                aria-label={isCountInOn ? 'Count-in On' : 'Count-in Off'}
                className={`size-8 rounded-[8px] border-white/8 px-0 text-foreground/88 hover:bg-white/[0.08] ${
                  isCountInOn ? 'bg-white/[0.12]' : 'bg-black/10'
                }`}
              >
                <Timer className="size-3" />
              </Button>
              <div className="mx-0.5 h-4 w-px bg-white/10" />
              <Button
                variant="secondary"
                size="sm"
                onClick={() => setSettingsOpen(true)}
                title="Settings"
                aria-label="Open settings"
                className="size-8 rounded-[8px] border-white/8 bg-black/10 px-0 text-foreground/88 hover:bg-white/[0.08]"
              >
                <Settings className="size-3" />
              </Button>
              <Button
                variant="secondary"
                size="sm"
                onClick={() => useLibraryStore.getState().toggleLibrary()}
                title={isLibraryOpen ? 'Close Library' : 'Open Library'}
                aria-label={isLibraryOpen ? 'Close Library' : 'Open Library'}
                className={`size-8 rounded-[8px] border-white/8 px-0 text-foreground/88 hover:bg-white/[0.08] ${isLibraryOpen ? 'bg-white/[0.08]' : 'bg-black/10'}`}
              >
                <Library className={`size-3 ${isLibraryOpen ? 'text-accent' : ''}`} />
              </Button>
              <Button
                variant="secondary"
                size="sm"
                onClick={() =>
                  setToolsMode((prev) => {
                    if (prev === 'chord') {
                      return null;
                    }
                    return 'chord';
                  })
                }
                title="Chord assistant"
                aria-label="Chord assistant"
                className={`size-8 rounded-[8px] border-white/8 px-0 text-foreground/88 hover:bg-white/[0.08] ${
                  toolsMode === 'chord' ? 'bg-white/[0.08]' : 'bg-black/10'
                }`}
                disabled={Boolean(activeClip && activeClipTrack)}
              >
                <Guitar className={`size-3 ${toolsMode === 'chord' ? 'text-accent' : ''}`} />
              </Button>
              <Button
                variant="secondary"
                size="sm"
                onClick={() =>
                  setToolsMode((prev) => {
                    if (prev === 'drum') {
                      return null;
                    }
                    return 'drum';
                  })
                }
                title="Drum machine"
                aria-label="Drum machine"
                className={`size-8 rounded-[8px] border-white/8 px-0 text-foreground/88 hover:bg-white/[0.08] ${
                  toolsMode === 'drum' ? 'bg-white/[0.08]' : 'bg-black/10'
                }`}
                disabled={Boolean(activeClip && activeClipTrack)}
              >
                <Drum className={`size-3 ${toolsMode === 'drum' ? 'text-accent' : ''}`} />
              </Button>
            </div>
            <div className="flex items-center gap-1 rounded-[10px] border border-white/6 bg-black/12 px-1.5 py-1 shadow-[inset_0_1px_0_rgba(255,255,255,0.02)]">
              {QUICK_ACTIONS.map(({ action, icon: Icon, label }) => (
                <Button
                  key={action}
                  variant="secondary"
                  size="sm"
                  onClick={() => void runProjectAction(action)}
                  disabled={isBusy}
                  title={label}
                  aria-label={label}
                  className="size-8 rounded-[8px] border-white/8 bg-black/10 px-0 text-foreground/88 hover:bg-white/[0.08]"
                >
                  <Icon className="size-3" />
                </Button>
              ))}
            </div>
          </div>
        }
      />

      <div
        className={`relative flex min-h-0 flex-1 pt-1 pb-2 ${
          activeClip && activeClipTrack ? 'px-0' : 'px-2'
        }`}
      >
        <div
          className={`absolute top-0 h-px bg-gradient-to-r from-transparent via-white/8 to-transparent ${
            activeClip && activeClipTrack ? 'inset-x-0' : 'inset-x-2'
          }`}
        />
        
        <div className="flex h-full w-full gap-0">
          {isLibraryOpen && (
            <>
              <LibraryPanel
                onAddTrack={(type) => {
                  void addTrack(type);
                }}
              />
              <div className="h-full w-px bg-[var(--panel-divider)]" />
            </>
          )}

          <div className="flex min-h-0 min-w-0 flex-1 flex-col">
            {activeClip && activeClipTrack && currentProject ? (
              <div className="flex min-h-0 min-w-0 flex-1 flex-col">
                <ClipEditorPanel
                  clip={activeClip}
                  isPreviewPlaying={
                    Boolean(
                      currentProject &&
                        activeClip.id === audioState.clipPreviewClipId &&
                        audioState.isPlaying
                    )
                  }
                  onClose={() => {
                    if (audioState.clipPreviewClipId) {
                      stopPlayback();
                    }
                    closeClipEditor();
                  }}
                  onPlayClipPreview={() =>
                    void toggleClipEditorPlayback(currentProject, activeClipTrack, activeClip)
                  }
                  playDisabled={
                    !currentProject ||
                    isGenerating ||
                    filterValidNotes(activeClip.notes).length === 0
                  }
                  playTitle={
                    filterValidNotes(activeClip.notes).length === 0
                      ? 'Add at least one note in this clip to hear it.'
                      : 'Play this clip in isolation (this track’s instrument only)'
                  }
                  onUpdateNotes={(notes, opts) => handleUpdateClipNotes(activeClipTrack.id, activeClip.id, notes, opts)}
                  onSelectTargetTrack={selectEditorTargetTrack}
                  timeSignature={currentProject.timeSignature ?? '4/4'}
                  track={activeClipTrack}
                  currentKey={currentProject.key}
                  tracksForPicker={currentProject.tracks
                    .filter(shouldDisplayTrack)
                    .filter((t) => getTrackClips(t).length > 0)}
                />
              </div>
            ) : (
              <div className="flex min-h-0 min-w-0 flex-1 flex-col">
                <TimelinePanel
                  selectedClipIds={selectedClipIds}
                  currentPlayhead={audioState.currentPlayhead}
                  headerAction={
                    <div className="flex items-center gap-2">
                      {!isCopilotOpen && (
                        <Button
                          type="button"
                          variant="secondary"
                          size="sm"
                          onClick={() => setCopilotOpen(true)}
                          className="h-8 rounded-[6px] border-white/8 bg-black/12 px-3 text-[10px] uppercase tracking-[0.18em] text-foreground/88"
                        >
                          <MessageSquarePlus className="size-3.5 text-[#4d9bff]" />
                          Prompt
                        </Button>
                      )}
                    </div>
                  }
                  isPlaying={audioState.isPlaying}
                  onAddTrack={(request) => void addTrack(request)}
                  onAddClip={handleAddClip}
                  onDropMidiClip={handleDropMidiClip}
                  onPasteClip={handlePasteClip}
                  onPlayPause={() => void togglePlayback()}
                  onMoveClip={handleMoveClip}
                  onMoveClipGroup={handleMoveClipGroup}
                  onDuplicateClipsDelta={handleDuplicateClipsDelta}
                  onRequestClipAction={handleClipAction}
                  onResizeClip={handleResizeClip}
                  onSelectClip={(clipId, trackId, ev) => {
                    if (clipId === null) {
                      clearClipSelection();
                      return;
                    }
                    if (ev?.shiftKey) {
                      toggleClipInSelection(clipId);
                    } else {
                      selectOneClip(clipId, trackId ?? null);
                    }
                  }}
                  onSeek={seekPlayback}
                  onSplitClip={handleSplitClip}
                  onStartFromPrompt={() => {
                    setCopilotOpen(true);
                    setStatusLine('Describe the project you want to generate in the prompt panel.');
                  }}
                />
              </div>
            )}
          </div>

          {toolsMode !== null && !(activeClip && activeClipTrack) && (
            <>
              <div className="h-full w-px bg-[var(--panel-divider)]" />
              <div className="flex h-full w-[min(320px,40vw)] shrink-0 flex-col overflow-hidden border-l border-white/6 bg-[#14161b]">
                {toolsMode === 'chord' ? (
                  <ChordAssistantPanel
                    audioState={audioState}
                    currentProject={currentProject}
                    updateProject={updateProject}
                  />
                ) : (
                  <DrumMachinePanel
                    audioState={audioState}
                    currentProject={currentProject}
                    updateProject={updateProject}
                  />
                )}
              </div>
            </>
          )}

          <div className="h-full w-px bg-[var(--panel-divider)]" />

          {isCopilotOpen && (
            <div className="flex h-full w-[360px] shrink-0 flex-col">
              <AiChatPanel
                draft={draft}
                generationStage={generationStage}
                isBusy={isBusy}
                isGenerating={isGenerating}
                lastAIResponse={lastAIResponse}
                messages={messages}
                currentProject={currentProject}
                onClose={() => setCopilotOpen(false)}
                onDraftChange={setDraft}
                onRegenerate={regenerateLastPrompt}
                onSend={sendChatMessage}
                onRetryPrompt={sendMutationPrompt}
                {...(currentProject?.name ? { projectName: currentProject.name } : {})}
              />
            </div>
          )}
        </div>
      </div>

      {isProjectBrowserOpen && (
        <ProjectBrowserModal
          onClose={() => setProjectBrowserOpen(false)}
          onNewProject={() => void runProjectAction('project:new')}
          onOpenProject={() => void runProjectAction('project:open')}
        />
      )}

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

      <SettingsPanel
        open={settingsOpen}
        onClose={() => setSettingsOpen(false)}
        userEmail={user?.email ?? null}
        isAuthenticated={isAuthenticated}
        {...(hasElectronBridge() && isAuthenticated
          ? {
              onSignOut: () => {
                void logout();
              }
            }
          : {})}
      />

      {isMixerOpen ? <MixerPanel /> : null}
    </div>
  );
}
