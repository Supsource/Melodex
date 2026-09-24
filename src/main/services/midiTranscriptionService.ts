import { spawn } from 'node:child_process';
import { existsSync } from 'node:fs';
import { join, resolve } from 'node:path';
import { app } from 'electron';

import type { AudioImportResult } from '../../common/types';
import type {
  MidiNote,
  MidiTranscriptionResult,
  ProgressCallback,
  PythonTranscriptionResult,
  StemSeparationResult
} from './pipelineTypes';

interface PythonProgressEvent {
  type: 'progress' | 'complete' | 'error';
  message: string;
  progress: number;
  results?: PythonTranscriptionResult;
}

interface PythonResult {
  success: boolean;
  error?: string;
  message?: string;
  results?: PythonTranscriptionResult;
}

export class MidiTranscriptionService {
  private readonly PROGRESS_START = 50;
  private readonly PROGRESS_END = 75;

  constructor(private emitProgress: ProgressCallback) {}

  async transcribe(
    input: AudioImportResult,
    stems: StemSeparationResult
  ): Promise<MidiTranscriptionResult> {
    this.emitStep('Preparing MIDI transcription...', this.PROGRESS_START);
    await this.delay(150);

    const stemsInput: Record<string, string> = {};

    if (stems.drumsPath) stemsInput.drums = this.resolvePath(stems.drumsPath);
    if (stems.bassPath) stemsInput.bass = this.resolvePath(stems.bassPath);
    if (stems.vocalsPath) stemsInput.vocals = this.resolvePath(stems.vocalsPath);
    if (stems.otherPath) stemsInput.other = this.resolvePath(stems.otherPath);

    console.log('[MidiTranscriptionService] Stem paths:');
    for (const [key, path] of Object.entries(stemsInput)) {
      const exists = existsSync(path);
      console.log(`  ${key}: ${path} (exists: ${exists})`);
      if (!exists) {
        throw new Error(`Stem file not found: ${path}`);
      }
    }

    const pythonResult = await this.runPythonTranscription(stemsInput);
    console.log('[MidiTranscriptionService] Received transcription results:', {
      drums: pythonResult?.drums?.length ?? 0,
      bass: pythonResult?.bass?.length ?? 0,
      vocals: pythonResult?.vocals?.length ?? 0,
      other: pythonResult?.other?.length ?? 0
    });

    this.emitStep('Transcription complete', this.PROGRESS_END);

    return {
      drumsNotes: pythonResult.drums ?? [],
      bassNotes: pythonResult.bass ?? [],
      vocalNotes: pythonResult.vocals ?? [],
      harmonyNotes: pythonResult.other ?? []
    };
  }

  async transcribeFile(filePath: string, stemKey: 'bass' | 'other' | 'vocals' | 'drums'): Promise<MidiNote[]> {
    const resolved = this.resolvePath(filePath);
    if (!existsSync(resolved)) {
      throw new Error(`Audio file not found: ${resolved}`);
    }
    const pythonResult = await this.runPythonTranscription({ [stemKey]: resolved });
    if (stemKey === 'bass') {
      return pythonResult.bass ?? [];
    }
    if (stemKey === 'vocals') {
      return pythonResult.vocals ?? [];
    }
    if (stemKey === 'drums') {
      return pythonResult.drums ?? [];
    }
    return pythonResult.other ?? [];
  }

  private resolvePath(stemPath: string): string {
    if (!stemPath) return stemPath;
    if (stemPath.startsWith('/')) return stemPath;
    return resolve(process.cwd(), stemPath);
  }

  private getPythonScriptPath(): string {
    const isDev = !app.isPackaged;
    return isDev
      ? join(process.cwd(), 'services', 'midi-transcription', 'main.py')
      : join(process.resourcesPath ?? '', 'services', 'midi-transcription', 'main.py');
  }

  private async runPythonTranscription(
    stems: Record<string, string>
  ): Promise<PythonTranscriptionResult> {
    return new Promise((resolve, reject) => {
      const pythonScript = this.getPythonScriptPath();
      console.log('[MidiTranscriptionService] Python script path:', pythonScript);
      
      const python = spawn('python3', [pythonScript], {
        stdio: ['pipe', 'pipe', 'pipe']
      });

      let stdout = '';
      let stderr = '';
      let lastProgress = this.PROGRESS_START;
      let finalResult: PythonTranscriptionResult | null = null;

      python.stdout.on('data', (data) => {
        const chunk = data.toString();
        stdout += chunk;
        
        const lines = stdout.split('\n');
        stdout = lines.pop() ?? '';
        
        for (const line of lines) {
          const trimmed = line.trim();
          if (!trimmed) continue;
          
          if (!trimmed.startsWith('{')) {
            console.log('[MidiTranscriptionService] Non-JSON output:', trimmed.substring(0, 100));
            continue;
          }

          try {
            const parsed = JSON.parse(trimmed);
            console.log('[MidiTranscriptionService] Python event:', parsed.type, '-', parsed.message ?? '');

            if (parsed.type === 'progress') {
              const mappedProgress = this.mapProgress(parsed.progress ?? 0);
              if (mappedProgress > lastProgress) {
                this.emitStep(parsed.message ?? 'Processing...', mappedProgress);
                lastProgress = mappedProgress;
              }
            } else if (parsed.type === 'complete' && parsed.results) {
              finalResult = parsed.results;
            } else if (parsed.type === 'error') {
              console.error('[MidiTranscriptionService] Python error event:', parsed.message);
            }
          } catch (parseError) {
            console.warn('[MidiTranscriptionService] Failed to parse JSON:', trimmed.substring(0, 100));
          }
        }
      });

      python.stderr.on('data', (data) => {
        const chunk = data.toString();
        stderr += chunk;
        console.log('[MidiTranscriptionService] Python stderr:', chunk.trim().substring(0, 200));
      });

      python.on('error', (error) => {
        console.error('[MidiTranscriptionService] Failed to spawn Python:', error.message);
        reject(new Error(`Failed to spawn Python: ${error.message}`));
      });

      python.on('close', (code) => {
        console.log('[MidiTranscriptionService] Python process closed with code:', code);
        
        if (stderr) {
          console.log('[MidiTranscriptionService] Python stderr output:', stderr.substring(0, 500));
        }

        if (finalResult) {
          resolve(finalResult);
          return;
        }

        if (code !== 0 || !finalResult) {
          const errorMsg = stderr || `Python process exited with code ${code}`;
          console.error('[MidiTranscriptionService] Transcription failed:', errorMsg);
          reject(new Error(`Transcription failed: ${errorMsg}`));
          return;
        }

        resolve(finalResult);
      });

      const request = JSON.stringify({
        stems,
        outputDir: '/tmp/melodex-midi'
      });

      console.log('[MidiTranscriptionService] Sending request to Python');
      python.stdin.write(request);
      python.stdin.end();
    });
  }

  private mapProgress(pythonProgress: number): number {
    const start = this.PROGRESS_START;
    const range = this.PROGRESS_END - this.PROGRESS_START;
    return Math.round(start + (pythonProgress / 100) * range);
  }

  private emitStep(message: string, progress: number): void {
    this.emitProgress({
      stage: 'transcription',
      message,
      progress: Math.min(progress, this.PROGRESS_END)
    });
  }

  private delay(ms: number): Promise<void> {
    return new Promise((resolve) => setTimeout(resolve, ms));
  }
}
