import type { BrowserWindow } from 'electron';

import type { AudioImportResult, MusicProject } from '../common/types';
import { IPC_CHANNELS } from '../common/types';
import { AudioAnalysisService } from './services/audioAnalysisService';
import { StemSeparationService } from './services/stemSeparationService';
import { MidiTranscriptionService } from './services/midiTranscriptionService';
import { ProjectCreationService } from './services/projectCreationService';
import { RemixProjectBuilder } from './services/remixProjectBuilder';
import type { ProgressCallback } from './services/pipelineTypes';

export async function runRemixPipeline(
  input: AudioImportResult,
  browserWindow: BrowserWindow
): Promise<MusicProject | null> {
  const emitProgress: ProgressCallback = (event) => {
    browserWindow.webContents.send(IPC_CHANNELS.audioRemixProgress, event);
  };

  try {
    console.log('[Pipeline] Starting remix pipeline for:', input.filePath);
    
    const analysisService = new AudioAnalysisService(emitProgress);
    const analysis = await analysisService.analyze(input);
    console.log('[Pipeline] Analysis complete, bpm:', analysis.bpm, 'key:', analysis.key);

    const projectService = new ProjectCreationService(emitProgress);
    const musicProject = await projectService.createProject(analysis, input.filePath);
    console.log('[Pipeline] Project created, id:', musicProject.id);

    const separationService = new StemSeparationService(emitProgress);
    const stemsOutputDir = 'separated_stems';
    const stems = await separationService.separate(input, stemsOutputDir);
    console.log('[Pipeline] Stems separated');

    const transcriptionService = new MidiTranscriptionService(emitProgress);
    const transcription = await transcriptionService.transcribe(input, stems);
    console.log('[Pipeline] Transcription complete, notes:', {
      drums: transcription.drumsNotes.length,
      bass: transcription.bassNotes.length,
      vocal: transcription.vocalNotes.length,
      harmony: transcription.harmonyNotes.length
    });

    const builderService = new RemixProjectBuilder(emitProgress);
    const builtProject = await builderService.build(input, analysis, stems, transcription, musicProject);
    console.log('[Pipeline] Project built with tracks:', builtProject.tracks.length);

    emitProgress({
      stage: 'project_build',
      message: `Done! ${analysis.bpm} BPM in ${analysis.key}`,
      progress: 100
    });

    return builtProject;
  } catch (error) {
    const message = error instanceof Error ? error.message : 'Pipeline failed';
    console.error('[Pipeline] Error:', message);
    emitProgress({
      stage: 'project_build',
      message: `Error: ${message}`,
      progress: 0
    });
    return null;
  }
}

export { AudioAnalysisService } from './services/audioAnalysisService';
export { StemSeparationService } from './services/stemSeparationService';
export { MidiTranscriptionService } from './services/midiTranscriptionService';
export { ProjectCreationService } from './services/projectCreationService';
export { RemixProjectBuilder } from './services/remixProjectBuilder';
export type {
  ProgressCallback,
  ProgressEvent,
  AudioAnalysisResult,
  StemSeparationResult,
  MidiTranscriptionResult,
  TranscriptionResult,
  ProjectBuildResult,
  RemixPipelineInput,
  RemixPipelineOutput,
  PythonSeparationResult
} from './services/pipelineTypes';
