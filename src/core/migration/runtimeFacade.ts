import type { MusicProject } from '@common/types';
import { audioEngine } from '@/services/audioEngine';
import { createProject } from '@services/aiPlan';
import type { AudioPlaybackState } from '@common/types';
import { DualWriteProjectAdapter } from './legacyAdapters';

export interface RuntimeFacade {
  createProjectFromPrompt(prompt: string): Promise<MusicProject>;
  applyPrompt(project: MusicProject, prompt: string): Promise<MusicProject>;
  loadForPlayback(project: MusicProject): Promise<void>;
  getPlaybackState(): AudioPlaybackState;
}

/**
 * Anti-corruption façade during migration:
 * - keeps old runtime as execution backend
 * - dual-writes project state into graph representation for deterministic engines
 */
export class LegacyRuntimeFacade implements RuntimeFacade {
  private readonly adapter = new DualWriteProjectAdapter();

  private playbackState: AudioPlaybackState = {
    isReady: false,
    isPlaying: false,
    isInitializing: false,
    isLoadingVoices: false,
    engineMode: 'soundfont',
    currentPlayhead: 0,
    currentTimeSeconds: 0
  };

  constructor() {
    audioEngine.subscribe((state) => {
      this.playbackState = state;
    });
  }

  async createProjectFromPrompt(prompt: string): Promise<MusicProject> {
    const project = createProject({ genre: prompt });
    this.adapter.toGraph(project, 1);
    return project;
  }

  async applyPrompt(project: MusicProject, prompt: string): Promise<MusicProject> {
    void prompt;
    this.adapter.toGraph(project, 1);
    return project;
  }

  async loadForPlayback(project: MusicProject): Promise<void> {
    await audioEngine.loadProject(project);
  }

  getPlaybackState(): AudioPlaybackState {
    return this.playbackState;
  }
}
