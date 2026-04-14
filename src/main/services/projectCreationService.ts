import type { MusicProject } from '../../common/types';
import type { AudioAnalysisResult, ProgressCallback } from './pipelineTypes';
import { createNewProject } from '../../services/projectService';

export class ProjectCreationService {
  private readonly PROGRESS_START = 26;
  private readonly PROGRESS_END = 30;

  constructor(private emitProgress: ProgressCallback) {}

  async createProject(analysis: AudioAnalysisResult, originalFilePath: string): Promise<MusicProject> {
    this.emitStep(`Creating project: ${analysis.bpm} BPM in ${analysis.key}`, this.PROGRESS_START);
    await this.delay(100);

    const projectName = this.extractProjectName(originalFilePath);
    const project = await createNewProject(projectName, analysis.bpm, analysis.key);

    this.emitStep('Project created with detected settings', this.PROGRESS_END);

    return project;
  }

  private extractProjectName(filePath: string): string {
    const fileName = filePath.split('/').pop() ?? 'Imported Audio';
    const nameWithoutExt = fileName.replace(/\.[^.]+$/, '');
    const formatted = nameWithoutExt
      .replace(/[_-]+/g, ' ')
      .replace(/\b\w/g, (c) => c.toUpperCase())
      .trim();
    return formatted || 'Imported Audio';
  }

  private emitStep(message: string, progress: number): void {
    this.emitProgress({
      stage: 'project_build',
      message,
      progress: Math.min(progress, this.PROGRESS_END)
    });
  }

  private delay(ms: number): Promise<void> {
    return new Promise((resolve) => setTimeout(resolve, ms));
  }
}
