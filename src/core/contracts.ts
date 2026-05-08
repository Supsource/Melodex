import type { MusicProject, TrackType } from '@common/types';

export type NodeKind =
  | 'song'
  | 'section'
  | 'region'
  | 'track'
  | 'clip_midi'
  | 'clip_audio'
  | 'motif'
  | 'automation_lane'
  | 'bus'
  | 'plugin_chain';

export type GraphEdgeKind =
  | 'contains'
  | 'arranges_before'
  | 'depends_on'
  | 'routes_to'
  | 'sends_to'
  | 'derived_from';

export type AiOwnershipScope = Record<string, 'ai_owned' | 'user_locked' | 'protected' | 'shared'>;

export type RegenerationStrategy =
  | 'local'
  | 'bounded_context'
  | 'section_plus_transition'
  | 'global_retheme';

export interface GenerationLineage {
  origin: 'ai' | 'user' | 'import' | 'template';
  prompt: string;
  parentGenerationId?: string;
  confidenceScore: number;
  regenStrategy: RegenerationStrategy;
  ownershipScope: AiOwnershipScope;
  modelFingerprint?: string;
}

export interface ProjectGraphNode<TPayload = unknown> {
  id: string;
  kind: NodeKind;
  startBar?: number;
  lengthBars?: number;
  metadata: Record<string, unknown>;
  payload: TPayload;
  lineage?: GenerationLineage;
}

export interface ProjectGraphEdge {
  id: string;
  kind: GraphEdgeKind;
  from: string;
  to: string;
  metadata?: Record<string, unknown>;
}

export interface ProjectGraphDocument {
  projectId: string;
  revision: number;
  nodes: Record<string, ProjectGraphNode>;
  edges: Record<string, ProjectGraphEdge>;
  temporalIndex: Record<number, string[]>;
  harmonicIndex: Record<string, string[]>;
  motifIndex: Record<string, string[]>;
  ownershipIndex: Record<string, string[]>;
  lineageIndex: Record<string, string[]>;
}

export type OperationType =
  | 'note_patch'
  | 'phrase_patch'
  | 'section_patch'
  | 'arrangement_patch'
  | 'automation_patch'
  | 'mix_patch'
  | 'transport_patch';

export interface PatchChunk {
  path: string;
  op: 'add' | 'remove' | 'replace' | 'move';
  value?: unknown;
  from?: string;
}

export interface TypedOperation {
  operationId: string;
  branchId: string;
  type: OperationType;
  targetRef: string;
  intent: string;
  createdAt: string;
  seed: number;
  policyVersion: string;
  preconditions: string[];
  ownershipScope: AiOwnershipScope;
  patchChunks: PatchChunk[];
}

export interface OperationGraph {
  operations: Record<string, TypedOperation>;
  parents: Record<string, string[]>;
  children: Record<string, string[]>;
  branchHeads: Record<string, string>;
}

export interface GenerationRecipe {
  recipeId: string;
  projectId: string;
  trackId: string;
  sectionId: string;
  trackType: TrackType;
  seed: number;
  policyVersion: string;
  contextHash: string;
  prompt: string;
}

export interface GenerationPatchFrame {
  frameType: 'plan_frame' | 'harmony_frame' | 'rhythm_frame' | 'materialization_frame' | 'confidence_frame';
  operationId: string;
  sequence: number;
  chunks: PatchChunk[];
  confidence?: number;
}

export interface GenerationEngine {
  compileRecipe(project: ProjectGraphDocument, operation: TypedOperation): Promise<GenerationRecipe[]>;
  stream(recipe: GenerationRecipe): AsyncIterable<GenerationPatchFrame>;
}

export type PlaybackState =
  | 'idle'
  | 'primed'
  | 'playing'
  | 'seeking'
  | 'looping'
  | 'stopping'
  | 'recovering';

export interface PlaybackEvent {
  eventId: string;
  atSeconds: number;
  trackId: string;
  noteId: string;
  kind: 'attack' | 'release' | 'automation';
  payload: Record<string, unknown>;
}

export interface PlaybackWindow {
  revision: number;
  fromBar: number;
  toBar: number;
  events: PlaybackEvent[];
}

export interface PlaybackScheduler {
  planWindow(project: ProjectGraphDocument, fromBar: number, barsAhead: number): PlaybackWindow;
  commitWindow(window: PlaybackWindow): void;
  clearCommittedEvents(): void;
}

export interface LegacyProjectAdapter {
  toGraph(project: MusicProject, revision?: number): ProjectGraphDocument;
  toLegacy(graph: ProjectGraphDocument, base: MusicProject): MusicProject;
}
