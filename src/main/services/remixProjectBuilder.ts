import { randomUUID } from 'node:crypto';
import { resolve } from 'node:path';
import { existsSync } from 'node:fs';
import { app } from 'electron';

import type {
  AudioImportResult,
  Clip,
  MusicProject,
  Section,
  Track,
  TrackType
} from '../../common/types';
import { syncProjectTracks } from '../../common/tracks';
import type {
  AudioAnalysisResult,
  MidiTranscriptionResult,
  ProgressCallback,
  StemSeparationResult
} from './pipelineTypes';

export class RemixProjectBuilder {
  private readonly PROGRESS_START = 75;
  private readonly PROGRESS_END = 99;

  constructor(private emitProgress: ProgressCallback) {}

  async build(
    input: AudioImportResult,
    analysis: AudioAnalysisResult,
    stems: StemSeparationResult,
    transcription: MidiTranscriptionResult,
    musicProject: MusicProject
  ): Promise<MusicProject> {
    console.log("[RemixProjectBuilder] Building project from stems");
    console.log("[RemixProjectBuilder] Audio duration:", input.duration, "seconds");
    console.log("[RemixProjectBuilder] Stem paths:", stems);

    const totalBars = this.calculateTotalBars(input.duration, analysis.bpm);
    console.log("[RemixProjectBuilder] Total bars:", totalBars);

    this.emitStep('Creating project structure...', this.PROGRESS_START);
    await this.delay(50);

    const arrangement = this.generateArrangement(totalBars);
    console.log("[RemixProjectBuilder] Generated arrangement:", arrangement.map(s => `${s.type}(bar ${s.startBar}-${s.startBar + s.length - 1})`).join(', '));

    const projectWithArrangement: MusicProject = {
      ...musicProject,
      arrangement,
      durationBars: totalBars
    };

    this.emitStep('Adding tracks...', 80);
    const tracks = this.createTracks(stems, projectWithArrangement);

    this.emitStep('Arranging sections...', 85);
    await this.delay(50);

    this.emitStep('Applying detected tempo...', 90);
    await this.delay(50);

    this.emitStep('Finalizing project...', 95);

    const builtProject: MusicProject = {
      ...projectWithArrangement,
      tracks,
      updatedAt: new Date().toISOString()
    };

    const normalizedProject = syncProjectTracks(builtProject);

    console.log("[RemixProjectBuilder] Created project with tracks:", normalizedProject.tracks.length);
    for (const track of normalizedProject.tracks) {
      console.log(`  Track: ${track.name} (${track.type})`, {
        id: track.id,
        userCreated: track.userCreated,
        source: track.source,
        clips: track.clips?.length ?? 0,
        midiData: track.midiData ? {
          clips: track.midiData.clips?.length ?? 0,
          hasSections: !!track.midiData.sections
        } : null
      });
    }

    this.emitStep(`Project built: ${normalizedProject.tracks.length} tracks`, this.PROGRESS_END);

    return normalizedProject;
  }

  private calculateTotalBars(durationSeconds: number, bpm: number): number {
    const beatsPerBar = 4;
    const totalBeats = (durationSeconds * bpm) / 60;
    const totalBars = Math.ceil(totalBeats / beatsPerBar);
    return Math.max(totalBars, 8);
  }

  private generateArrangement(totalBars: number): Section[] {
    const sections: Section[] = [];
    let currentBar = 1;

    const introLength = Math.min(8, Math.ceil(totalBars * 0.1));
    sections.push({
      id: randomUUID(),
      type: 'intro',
      startBar: currentBar,
      length: introLength
    });
    currentBar += introLength;

    const verseLength = Math.min(16, Math.ceil(totalBars * 0.2));
    while (currentBar + verseLength <= totalBars && currentBar < totalBars) {
      sections.push({
        id: randomUUID(),
        type: 'verse',
        startBar: currentBar,
        length: Math.min(verseLength, totalBars - currentBar)
      });
      currentBar += verseLength;
      if (currentBar >= totalBars) break;

      const chorusLength = Math.min(16, Math.ceil(totalBars * 0.25));
      sections.push({
        id: randomUUID(),
        type: 'chorus',
        startBar: currentBar,
        length: Math.min(chorusLength, totalBars - currentBar)
      });
      currentBar += chorusLength;
    }

    if (currentBar < totalBars) {
      sections.push({
        id: randomUUID(),
        type: 'outro',
        startBar: currentBar,
        length: totalBars - currentBar + 1
      });
    }

    return sections;
  }

  private createTracks(
    stems: StemSeparationResult,
    project: MusicProject
  ): Track[] {
    const tracks: Track[] = [];

    if (stems.drumsPath && existsSync(stems.drumsPath)) {
      tracks.push(this.createStemTrack('Drums', 'drums', stems.drumsPath, '#ff7a59', project));
    }

    if (stems.bassPath && existsSync(stems.bassPath)) {
      tracks.push(this.createStemTrack('Bass', 'bass', stems.bassPath, '#58d5ff', project));
    }

    if (stems.otherPath && existsSync(stems.otherPath)) {
      tracks.push(this.createStemTrack('Piano', 'piano', stems.otherPath, '#ffd166', project));
    }

    if (stems.vocalsPath && existsSync(stems.vocalsPath)) {
      tracks.push(this.createStemTrack('Vocals', 'vocals', stems.vocalsPath, '#ff9ecf', project));
    }

    return tracks;
  }

  private createStemTrack(
    name: string,
    type: TrackType,
    stemPath: string,
    color: string,
    project: MusicProject
  ): Track {
    const trackId = randomUUID();
    const introSection = project.arrangement.find((s) => s.type === 'intro');
    const totalLength = project.arrangement.reduce((sum, s) => sum + s.length, 0);

    const sections: Record<string, { enabled: boolean }> = {};
    for (const section of project.arrangement) {
      sections[section.type] = { enabled: true };
    }

    const clip: Clip = {
      id: randomUUID(),
      trackId,
      sectionId: introSection?.id ?? 'section-intro',
      startBar: 1,
      length: totalLength,
      lengthBars: totalLength,
      barStart: 1,
      barLength: totalLength,
      section: 'intro',
      pattern: 'audio',
      notes: [],
      updatedAt: new Date().toISOString()
    };

    return {
      id: trackId,
      name,
      type,
      clips: [clip],
      source: stemPath,
      color,
      volume: 1,
      pan: 0,
      muted: false,
      solo: false,
      userCreated: false,
      midiData: {
        clips: [clip],
        sections
      }
    };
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
