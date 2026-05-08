import { syncProjectTracks } from '@common/tracks';
import type { Clip, MusicProject } from '@common/types';
import type { LegacyProjectAdapter, ProjectGraphDocument } from '../contracts';
import { buildProjectGraphDocument } from '../project-graph/document';

function cloneProject(project: MusicProject): MusicProject {
  return JSON.parse(JSON.stringify(project)) as MusicProject;
}

export class DualWriteProjectAdapter implements LegacyProjectAdapter {
  toGraph(project: MusicProject, revision = 1): ProjectGraphDocument {
    const normalized = syncProjectTracks(cloneProject(project));
    return buildProjectGraphDocument(normalized, revision);
  }

  toLegacy(graph: ProjectGraphDocument, base: MusicProject): MusicProject {
    const project = cloneProject(base);

    for (const track of project.tracks) {
      const clipIds = Object.values(graph.edges)
        .filter((edge) => edge.kind === 'contains' && edge.from === track.id)
        .map((edge) => edge.to);

      const graphClips = clipIds
        .map((clipId) => graph.nodes[clipId])
        .filter((node) => node?.kind === 'clip_midi')
        .map((node) => node!.payload as Clip);

      if (graphClips.length > 0) {
        track.clips = graphClips;
        track.midiData = {
          ...(track.midiData ?? {}),
          clips: graphClips
        };
      }
    }

    project.updatedAt = new Date().toISOString();
    return syncProjectTracks(project);
  }
}
