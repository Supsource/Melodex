import type { RemixAnalysisStage } from '../../common/types';

export interface ProgressEvent {
  stage: RemixAnalysisStage;
  message: string;
  progress: number;
}

export type ProgressCallback = (event: ProgressEvent) => void;

export interface PythonAnalysisResult {
  bpm: number;
  key: string;
  beats: number[];
  bars: number;
  duration: number;
  sampleRate: number;
}

export interface AudioAnalysisResult extends PythonAnalysisResult {
  waveformData: number[];
}

export interface StemSeparationResult {
  drumsPath: string;
  bassPath: string;
  vocalsPath: string;
  otherPath: string;
}

export interface PythonSeparationResult {
  drums: string;
  bass: string;
  vocals: string;
  other: string;
  piano?: string;
  guitar?: string;
}

export interface Stem {
  name: string;
  filePath: string;
  duration: number;
  energy: number;
}

export interface TranscriptionResult {
  tracks: Track[];
}

export interface Track {
  name: string;
  notes: MidiNote[];
}

export interface MidiNote {
  pitch: number | string;
  midi: number;
  name?: string;
  time: number;
  duration: number;
  velocity: number;
}

export interface MidiTranscriptionResult {
  drumsNotes: MidiNote[];
  bassNotes: MidiNote[];
  vocalNotes: MidiNote[];
  harmonyNotes: MidiNote[];
}

export interface PythonTranscriptionResult {
  drums: MidiNote[];
  bass: MidiNote[];
  vocals: MidiNote[];
  other: MidiNote[];
}

export interface ProjectBuildResult {
  projectId: string;
  projectPath: string;
  trackCount: number;
  sectionCount: number;
  bpm: number;
  key: string;
}

export interface RemixPipelineInput {
  filePath: string;
  duration: number;
  sampleRate: number;
}

export interface RemixPipelineOutput {
  projectId: string;
  bpm: number;
  key: string;
  trackCount: number;
}
