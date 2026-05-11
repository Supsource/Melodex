import type { Clip, MusicProject, Section, Track } from '@common/types';
import type { ProjectGraphDocument, ProjectGraphEdge, ProjectGraphNode } from '../contracts';

function sectionNode(section: Section): ProjectGraphNode<Section> {
  return {
    id: section.id,
    kind: 'section',
    startBar: section.startBar,
    lengthBars: section.length,
    metadata: {},
    payload: section
  };
}

function trackNode(track: Track): ProjectGraphNode<Track> {
  return {
    id: track.id,
    kind: 'track',
    metadata: {
      trackType: track.type
    },
    payload: track
  };
}

function clipNode(clip: Clip): ProjectGraphNode<Clip> {
  return {
    id: clip.id,
    kind: 'clip_midi',
    startBar: clip.startBar,
    lengthBars: clip.lengthBars,
    metadata: {
      section: clip.section
    },
    payload: clip
  };
}

function makeEdge(kind: ProjectGraphEdge['kind'], from: string, to: string): ProjectGraphEdge {
  return {
    id: `${kind}:${from}:${to}`,
    kind,
    from,
    to
  };
}

export function buildProjectGraphDocument(project: MusicProject, revision = 1): ProjectGraphDocument {
  const songNode: ProjectGraphNode<Pick<MusicProject, 'id' | 'name' | 'bpm' | 'key' | 'timeSignature'>> = {
    id: project.id,
    kind: 'song',
    metadata: {
      name: project.name
    },
    payload: {
      id: project.id,
      name: project.name,
      bpm: project.bpm,
      key: project.key,
      timeSignature: project.timeSignature
    }
  };

  const nodes: Record<string, ProjectGraphNode> = { [songNode.id]: songNode };
  const edges: Record<string, ProjectGraphEdge> = {};
  const temporalIndex: ProjectGraphDocument['temporalIndex'] = {};

  for (const section of project.arrangement) {
    const sectionGraphNode = sectionNode(section);
    nodes[sectionGraphNode.id] = sectionGraphNode;
    const containsEdge = makeEdge('contains', project.id, section.id);
    edges[containsEdge.id] = containsEdge;
    for (let bar = section.startBar; bar < section.startBar + section.length; bar += 1) {
      temporalIndex[bar] = temporalIndex[bar] ?? [];
      temporalIndex[bar]!.push(section.id);
    }
  }

  for (const track of project.tracks) {
    const trackGraphNode = trackNode(track);
    nodes[trackGraphNode.id] = trackGraphNode;
    const songContainsTrack = makeEdge('contains', project.id, track.id);
    edges[songContainsTrack.id] = songContainsTrack;

    for (const clip of track.midiData?.clips ?? track.clips ?? []) {
      const clipGraphNode = clipNode(clip);
      nodes[clipGraphNode.id] = clipGraphNode;

      const trackContainsClip = makeEdge('contains', track.id, clip.id);
      edges[trackContainsClip.id] = trackContainsClip;

      if (clip.sectionId) {
        const sectionContainsClip = makeEdge('contains', clip.sectionId, clip.id);
        edges[sectionContainsClip.id] = sectionContainsClip;
      }
    }
  }

  return {
    projectId: project.id,
    revision,
    nodes,
    edges,
    temporalIndex,
    harmonicIndex: {},
    motifIndex: {},
    ownershipIndex: {},
    lineageIndex: {}
  };
}
