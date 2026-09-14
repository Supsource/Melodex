import type { SongIntent } from '../types/song';
import type { GenNote, GenSong, GenTrack } from '../types/note';
import type { ProductionElement } from '../types/production';
import type { MusicProject, Track } from '../../common/types';
import { barsToTicks, type AutomationLane } from '../../common/automation';

function notesToGenNotes(
  notes: Array<{ pitch: number; startBeat: number; duration: number; velocity: number }>,
  channel: number,
  token: string
): GenNote[] {
  return notes.map((n, i) => ({
    pitch: n.pitch,
    startBeat: n.startBeat,
    duration: n.duration,
    velocity: n.velocity,
    channel,
    id: `${token}-${i}`,
  }));
}

function isDrumTrack(track: GenTrack): boolean {
  return track.type === 'drums' || track.type === 'kick' || track.type === 'perc' || track.type === 'percussion';
}

function isFxTrack(track: GenTrack): boolean {
  return track.type === 'fx' || track.type === 'riser' || track.type === 'noise' || track.type === 'impact';
}

function targetTrackForElement(tracks: GenTrack[], element: ProductionElement): GenTrack | undefined {
  if (element.type === 'riser' || element.type === 'filter_sweep' || element.type === 'automation') {
    return tracks.find(isFxTrack) ?? tracks.find((t) => t.type === 'pads' || t.type === 'pad' || t.type === 'lead');
  }
  return tracks.find(isDrumTrack) ?? tracks.find(isFxTrack);
}

export function applyProductionElementsToSong(song: GenSong, intent: SongIntent, token: string): GenSong {
  const plan = intent.productionPlan;
  if (!plan?.transitions.length) return song;

  const tracks = song.tracks.map((track) => ({ ...track, clips: [...track.clips] }));

  for (const transition of plan.transitions) {
    for (const element of transition.elements) {
      if (!element.notes?.length) continue;
      if (element.type === 'silence_before_drop' || element.type === 'filter_sweep' || element.type === 'automation') {
        continue;
      }
      const track = targetTrackForElement(tracks, element);
      if (!track) continue;
      const channel = track.channel;
      track.clips.push({
        trackId: track.id,
        sectionId: `prod-${element.id}`,
        startBar: Math.max(1, element.startBar),
        length: Math.max(1, Math.ceil(element.durationBars)),
        notes: notesToGenNotes(element.notes, channel, `${token}:${element.id}`),
        type: 'midi',
      });
    }
  }

  return { ...song, tracks };
}

function isPadOrLeadTrack(track: Track): boolean {
  return ['pads', 'ambient', 'ambient_pad', 'choir_pad', 'lead', 'synth_lead', 'synth'].includes(track.type)
    || track.role === 'texture'
    || track.role === 'lead';
}

export function applyProductionAutomationToProject(project: MusicProject, intent: SongIntent): MusicProject {
  const plan = intent.productionPlan;
  if (!plan?.transitions.length) return project;

  const targets = project.tracks.filter(isPadOrLeadTrack);
  if (targets.length === 0) return project;

  const lanes: AutomationLane[] = [...(project.automationLanes ?? [])];

  for (const transition of plan.transitions) {
    for (const element of transition.elements) {
      const automation = element.automation;
      if (!automation || automation.targetParam !== 'filterCutoff') continue;
      const startTick = barsToTicks(Math.max(0, element.startBar - 1));
      const endTick = barsToTicks(Math.max(0, element.startBar - 1 + element.durationBars));
      for (const track of targets) {
        const existing = lanes.find((lane) => lane.trackId === track.id && lane.target === 'filterCutoff');
        const points = [
          ...(existing?.points ?? [{ tick: 0, value: 1 }]),
          { tick: startTick, value: automation.startVal },
          { tick: endTick, value: automation.endVal },
        ].sort((a, b) => a.tick - b.tick);
        const next: AutomationLane = {
          id: existing?.id ?? `auto-${track.id}-filterCutoff`,
          trackId: track.id,
          target: 'filterCutoff',
          interpolation: automation.curve === 'linear' ? 'linear' : 'linear',
          points,
        };
        if (existing) {
          const idx = lanes.findIndex((lane) => lane.id === existing.id);
          lanes[idx] = next;
        } else {
          lanes.push(next);
        }
      }
    }
  }

  if (lanes.length === (project.automationLanes?.length ?? 0)) return project;

  return {
    ...project,
    automationLanes: lanes,
    metadata: {
      ...project.metadata,
      productionAutomationApplied: true,
    },
  };
}
