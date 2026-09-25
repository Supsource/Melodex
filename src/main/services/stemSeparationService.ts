import { spawn } from 'node:child_process';
import { existsSync } from 'node:fs';
import { join, resolve } from 'node:path';
import { app } from 'electron';

import type { AudioImportResult } from '../../common/types';
import type { ProgressCallback, PythonSeparationResult, StemSeparationResult } from './pipelineTypes';

interface PythonProgressEvent {
  type: 'progress' | 'complete' | 'error';
  message: string;
  progress: number;
  stems?: PythonSeparationResult;
}

export class StemSeparationService {
  private readonly PROGRESS_START = 25;
  private readonly PROGRESS_END = 50;

  constructor(private emitProgress: ProgressCallback) {}

  async separate(
    input: AudioImportResult,
    outputDir: string
  ): Promise<StemSeparationResult> {
    this.emitStep('Loading audio for separation...', this.PROGRESS_START);

    const absolutePath = this.resolveFilePath(input.filePath);
    const absoluteOutputDir = this.resolveOutputPath(outputDir);

    console.log('[StemSeparationService] Input file:', absolutePath);
    console.log('[StemSeparationService] Output directory:', absoluteOutputDir);
    console.log('[StemSeparationService] File exists:', existsSync(absolutePath));

    if (!existsSync(absolutePath)) {
      throw new Error(`Input file not found: ${absolutePath}`);
    }

    await this.checkDemucsInstalled();

    this.emitStep('Starting Demucs separation...', 5);

    const pythonResult = await this.runDemucs(absolutePath, absoluteOutputDir);
    console.log('[StemSeparationService] Demucs result:', pythonResult);

    this.validateStemPaths(pythonResult);

    this.emitStep('Separation complete', this.PROGRESS_END);

    return {
      drumsPath: pythonResult.drums,
      bassPath: pythonResult.bass,
      vocalsPath: pythonResult.vocals,
      otherPath: pythonResult.other
    };
  }

  /** Six-stem Demucs. Remix keeps `separate()`, which stays on htdemucs. */
  async separateSix(filePath: string, outputDir: string): Promise<PythonSeparationResult> {
    const absolutePath = this.resolveFilePath(filePath);
    const absoluteOutputDir = this.resolveOutputPath(outputDir);
    if (!existsSync(absolutePath)) {
      throw new Error(`Input file not found: ${absolutePath}`);
    }
    await this.checkDemucsInstalled();
    const pythonResult = await this.runDemucs(absolutePath, absoluteOutputDir, 'htdemucs_6s');
    this.validateSixStemPaths(pythonResult);
    return pythonResult;
  }

  private async checkDemucsInstalled(): Promise<void> {
    return new Promise((resolve, reject) => {
      const python = spawn('python3', ['-c', 'import demucs; print(demucs.__version__)'], {
        stdio: ['pipe', 'pipe', 'pipe']
      });

      let stderr = '';
      let stdout = '';

      python.stdout.on('data', (data) => {
        stdout += data.toString();
      });

      python.stderr.on('data', (data) => {
        stderr += data.toString();
      });

      python.on('error', (error) => {
        reject(new Error(
          `Demucs is not installed. Please install it with:\n` +
          `  pip install demucs\n` +
          `Error: ${error.message}`
        ));
      });

      python.on('close', (code) => {
        if (code !== 0) {
          reject(new Error(
            `Demucs is not installed or failed to import.\n` +
            `Please install with: pip install demucs\n` +
            `Error: ${stderr.trim() || 'Unknown error'}`
          ));
        } else {
          console.log('[StemSeparationService] Demucs version:', stdout.trim());
          resolve();
        }
      });
    });
  }

  private validateStemPaths(result: PythonSeparationResult): void {
    const missing: string[] = [];
    const checks: [string, string | undefined][] = [
      ['drums', result.drums],
      ['bass', result.bass],
      ['vocals', result.vocals],
      ['other', result.other]
    ];

    for (const [name, path] of checks) {
      if (!path) {
        missing.push(name);
      } else if (!existsSync(path)) {
        missing.push(`${name} (file not found: ${path})`);
      }
    }

    if (missing.length > 0) {
      throw new Error(
        `Stem separation completed but some stems are missing: ${missing.join(', ')}\n` +
        `Please check that Demucs generated the files correctly.`
      );
    }

    console.log('[StemSeparationService] All stems validated:', {
      drums: result.drums,
      bass: result.bass,
      vocals: result.vocals,
      other: result.other
    });
  }

  private validateSixStemPaths(result: PythonSeparationResult): void {
    const missing: string[] = [];
    const checks: [string, string | undefined][] = [
      ['drums', result.drums],
      ['bass', result.bass],
      ['piano', result.piano],
      ['guitar', result.guitar],
      ['other', result.other],
      ['vocals', result.vocals]
    ];
    for (const [name, path] of checks) {
      if (!path) {
        missing.push(name);
      } else if (!existsSync(path)) {
        missing.push(`${name} (file not found: ${path})`);
      }
    }
    if (missing.length > 0) {
      throw new Error(
        `Stem separation completed but some stems are missing: ${missing.join(', ')}`
      );
    }
  }

  private resolveFilePath(relativePath: string): string {
    if (relativePath.startsWith('/')) {
      return relativePath;
    }
    if (relativePath.includes(':')) {
      return relativePath;
    }
    const cwdPath = resolve(process.cwd(), relativePath);
    if (existsSync(cwdPath)) {
      return cwdPath;
    }
    const documentsPath = app.getPath('documents');
    return resolve(documentsPath, 'Melodex', relativePath);
  }

  private resolveOutputPath(outputDir: string): string {
    if (outputDir.startsWith('/')) {
      return outputDir;
    }
    return resolve(process.cwd(), outputDir);
  }

  private getPythonScriptPath(): string {
    const isDev = !app.isPackaged;
    return isDev
      ? join(process.cwd(), 'services', 'stem-separation', 'main.py')
      : join(process.resourcesPath ?? '', 'services', 'stem-separation', 'main.py');
  }

  private runDemucs(
    filePath: string,
    outputDir: string,
    model: 'htdemucs' | 'htdemucs_6s' = 'htdemucs'
  ): Promise<PythonSeparationResult> {
    return new Promise((resolve, reject) => {
      const pythonScript = this.getPythonScriptPath();
      console.log('[StemSeparationService] Python script:', pythonScript);
      
      const python = spawn('python3', [pythonScript], {
        stdio: ['pipe', 'pipe', 'pipe']
      });

      let stdout = '';
      let stderr = '';
      let lastProgress = 0;

      python.stdout.on('data', (data) => {
        const lines = data.toString().split('\n');

        for (const line of lines) {
          const trimmed = line.trim();
          if (!trimmed || !trimmed.startsWith('{')) continue;

          try {
            const event: PythonProgressEvent = JSON.parse(trimmed);
            console.log('[StemSeparationService] Python event:', event.type, event.message);

            if (event.type === 'progress') {
              const mappedProgress = this.mapProgress(event.progress);
              if (mappedProgress > lastProgress) {
                this.emitStep(event.message, mappedProgress);
                lastProgress = mappedProgress;
              }
            } else if (event.type === 'complete' && event.stems) {
              stdout = JSON.stringify(event.stems);
            } else if (event.type === 'error') {
              console.error('[StemSeparationService] Python error:', event.message);
              reject(new Error(`Demucs separation failed: ${event.message}`));
            }
          } catch {
            // Skip invalid JSON lines
          }
        }
      });

      python.stderr.on('data', (data) => {
        const chunk = data.toString();
        stderr += chunk;
        console.log('[StemSeparationService] Python stderr:', chunk.trim().substring(0, 200));
      });

      python.on('error', (error) => {
        reject(new Error(`Failed to spawn Python: ${error.message}`));
      });

      python.on('close', (code) => {
        console.log('[StemSeparationService] Python process closed with code:', code);
        
        if (code !== 0) {
          const errorMsg = stderr || `Python process exited with code ${code}`;
          console.error('[StemSeparationService] Python stderr output:', errorMsg.substring(0, 500));
          reject(new Error(`Demucs separation failed with code ${code}: ${errorMsg.substring(0, 300)}`));
          return;
        }

        if (!stdout) {
          reject(new Error('No stem results received from Python. Stderr: ' + stderr.substring(0, 200)));
          return;
        }

        try {
          const result = JSON.parse(stdout) as PythonSeparationResult;
          resolve(result);
        } catch (parseError) {
          reject(new Error(`Failed to parse stem results: ${parseError}. Stdout: ${stdout.substring(0, 200)}`));
        }
      });

      const request = JSON.stringify({
        filePath,
        outputDir,
        model
      });

      console.log('[StemSeparationService] Sending request to Python');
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
      stage: 'separation',
      message,
      progress: Math.min(progress, this.PROGRESS_END)
    });
  }
}
