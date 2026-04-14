import { spawn } from 'node:child_process';
import { join, resolve } from 'node:path';
import { app } from 'electron';

import type { AudioImportResult } from '../../common/types';
import type { AudioAnalysisResult, ProgressCallback, PythonAnalysisResult } from './pipelineTypes';

export class AudioAnalysisService {
  private readonly PROGRESS_START = 0;
  private readonly PROGRESS_END = 25;

  constructor(private emitProgress: ProgressCallback) {}

  async analyze(input: AudioImportResult): Promise<AudioAnalysisResult> {
    this.emitStep('Starting audio analysis...', this.PROGRESS_START);
    await this.delay(150);

    const absolutePath = this.resolveFilePath(input.filePath);
    this.emitStep('Loading audio file...', 5);
    await this.delay(100);

    this.emitStep('Running Python analysis service...', 8);
    
    const pythonResult = await this.runPythonAnalysis(absolutePath);

    this.emitStep(`Tempo: ${pythonResult.bpm} BPM`, 15);
    await this.delay(80);

    this.emitStep(`Key: ${pythonResult.key}`, 18);
    await this.delay(80);

    this.emitStep(`Detected ${pythonResult.beats.length} beats`, 21);
    await this.delay(80);

    const waveformData = this.generateWaveformData(pythonResult.duration);
    this.emitStep('Analysis complete', this.PROGRESS_END);

    return {
      bpm: pythonResult.bpm,
      key: pythonResult.key,
      beats: pythonResult.beats,
      bars: pythonResult.bars,
      duration: pythonResult.duration,
      sampleRate: pythonResult.sampleRate,
      waveformData
    };
  }

  private resolveFilePath(relativePath: string): string {
    const documentsPath = app.getPath('documents');
    return resolve(documentsPath, 'Melodex', relativePath);
  }

  private getPythonScriptPath(): string {
    const isDev = !app.isPackaged;
    return isDev
      ? join(process.cwd(), 'services', 'audio-analysis', 'main.py')
      : join(process.resourcesPath ?? '', 'services', 'audio-analysis', 'main.py');
  }

  private runPythonAnalysis(filePath: string): Promise<PythonAnalysisResult> {
    return new Promise((resolve, reject) => {
      const pythonScript = this.getPythonScriptPath();
      const python = spawn('python3', [pythonScript], {
        stdio: ['pipe', 'pipe', 'pipe']
      });

      let stdout = '';
      let stderr = '';

      python.stdout.on('data', (data) => { stdout += data.toString(); });
      python.stderr.on('data', (data) => { stderr += data.toString(); });

      python.on('error', (error) => {
        reject(new Error(`Failed to spawn Python: ${error.message}`));
      });

      python.on('close', (code) => {
        if (code !== 0 && stderr) {
          console.error('[AudioAnalysisService] Python stderr:', stderr);
        }

        if (code !== 0) {
          reject(new Error(`Python process exited with code ${code}`));
          return;
        }

        const trimmed = stdout.trim();
        if (!trimmed) {
          reject(new Error('Python returned empty output'));
          return;
        }

        try {
          const result = JSON.parse(trimmed) as PythonAnalysisResult;
          if ('error' in result) {
            reject(new Error(`Python error: ${JSON.stringify(result)}`));
            return;
          }
          resolve(result);
        } catch (parseError) {
          reject(new Error(`Failed to parse Python output: ${parseError}`));
        }
      });

      python.stdin.write(JSON.stringify({ filePath }));
      python.stdin.end();
    });
  }

  private generateWaveformData(duration: number): number[] {
    const samplesPerSecond = 10;
    const totalSamples = Math.ceil(duration * samplesPerSecond);
    const data: number[] = [];

    for (let i = 0; i < totalSamples; i++) {
      const t = i / totalSamples;
      const envelope = Math.sin(Math.PI * t);
      const noise = Math.random() * 0.3 + 0.7;
      data.push(roundTo(envelope * noise, 2));
    }

    return data;
  }

  private emitStep(message: string, progress: number): void {
    this.emitProgress({
      stage: 'analysis',
      message,
      progress: Math.min(progress, this.PROGRESS_END)
    });
  }

  private delay(ms: number): Promise<void> {
    return new Promise((resolve) => setTimeout(resolve, ms));
  }
}

function roundTo(value: number, decimals: number): number {
  const factor = Math.pow(10, decimals);
  return Math.round(value * factor) / factor;
}
