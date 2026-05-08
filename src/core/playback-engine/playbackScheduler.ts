import type { PlaybackEvent, PlaybackScheduler, PlaybackWindow, ProjectGraphDocument } from '../contracts';

function isNoteNodeKind(kind: string): boolean {
  return kind === 'clip_midi';
}

export class DeterministicPlaybackScheduler implements PlaybackScheduler {
  private committed = new Map<string, PlaybackEvent>();

  planWindow(project: ProjectGraphDocument, fromBar: number, barsAhead: number): PlaybackWindow {
    const toBar = fromBar + barsAhead;
    const events: PlaybackEvent[] = [];

    for (let bar = fromBar; bar < toBar; bar += 1) {
      const nodeIds = project.temporalIndex[bar] ?? [];
      for (const nodeId of nodeIds) {
        const node = project.nodes[nodeId];
        if (!node || !isNoteNodeKind(node.kind)) {
          continue;
        }

        const trackEdge = Object.values(project.edges).find(
          (edge) => edge.kind === 'contains' && edge.to === node.id && project.nodes[edge.from]?.kind === 'track'
        );
        const trackId = trackEdge?.from;
        if (!trackId) {
          continue;
        }

        events.push({
          eventId: `${project.revision}:${trackId}:${node.id}:${bar}`,
          atSeconds: bar * 0.5,
          trackId,
          noteId: node.id,
          kind: 'attack',
          payload: { bar }
        });
      }
    }

    return {
      revision: project.revision,
      fromBar,
      toBar,
      events
    };
  }

  commitWindow(window: PlaybackWindow): void {
    for (const event of window.events) {
      this.committed.set(event.eventId, event);
    }
  }

  clearCommittedEvents(): void {
    this.committed.clear();
  }
}
