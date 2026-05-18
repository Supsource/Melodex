import type { PatchChunk, ProjectGraphDocument, TypedOperation } from '../contracts';

export type SemanticZoomLevel = 'structure' | 'section' | 'phrase' | 'note' | 'automation';

export interface ViewportWindow {
  startBar: number;
  endBar: number;
  trackIds?: string[];
}

export interface TimelineGhostLayer {
  branchId: string;
  operationId: string;
  confidence: number;
  patchChunks: PatchChunk[];
}

export function semanticZoomForScale(pixelsPerBar: number): SemanticZoomLevel {
  if (pixelsPerBar < 20) {
    return 'structure';
  }
  if (pixelsPerBar < 50) {
    return 'section';
  }
  if (pixelsPerBar < 90) {
    return 'phrase';
  }
  if (pixelsPerBar < 160) {
    return 'note';
  }
  return 'automation';
}

export function selectVisibleNodeIds(project: ProjectGraphDocument, viewport: ViewportWindow): string[] {
  const selected = new Set<string>();
  for (let bar = viewport.startBar; bar <= viewport.endBar; bar += 1) {
    for (const nodeId of project.temporalIndex[bar] ?? []) {
      selected.add(nodeId);
    }
  }
  if (!viewport.trackIds || viewport.trackIds.length === 0) {
    return [...selected];
  }
  return [...selected].filter((nodeId) => {
    const node = project.nodes[nodeId];
    if (!node) {
      return false;
    }
    const parentTrack = Object.values(project.edges).find(
      (edge) => edge.kind === 'contains' && edge.to === nodeId && viewport.trackIds?.includes(edge.from)
    );
    return Boolean(parentTrack);
  });
}

export function buildGhostLayer(operation: TypedOperation): TimelineGhostLayer {
  return {
    branchId: operation.branchId,
    operationId: operation.operationId,
    confidence: operation.patchChunks.length > 0 ? 0.8 : 0,
    patchChunks: operation.patchChunks
  };
}
