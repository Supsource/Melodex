import type { Clip, MidiClip, MusicProject, Track } from './types';
import { buildProjectGraphDocument } from '../core/project-graph/document';

export function getTrackClipsFromProjectGraph(project: MusicProject, track: Track): MidiClip[] {
  const graph = buildProjectGraphDocument(project);
  const clipIds = Object.values(graph.edges)
    .filter((edge) => edge.kind === 'contains' && edge.from === track.id)
    .map((edge) => edge.to);

  const graphClips = clipIds
    .map((clipId) => graph.nodes[clipId])
    .filter((node) => node?.kind === 'clip_midi')
    .map((node) => node!.payload as Clip);

  return graphClips as MidiClip[];
}
