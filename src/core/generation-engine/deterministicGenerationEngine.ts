import type {
  GenerationEngine,
  GenerationPatchFrame,
  GenerationRecipe,
  ProjectGraphDocument,
  TypedOperation
} from '../contracts';

function hashContext(targetRef: string, seed: number, policyVersion: string): string {
  return `${targetRef}:${seed}:${policyVersion}`;
}

export class DeterministicGenerationEngine implements GenerationEngine {
  async compileRecipe(project: ProjectGraphDocument, operation: TypedOperation): Promise<GenerationRecipe[]> {
    const targetNode = project.nodes[operation.targetRef];
    if (!targetNode) {
      return [];
    }

    return [
      {
        recipeId: `${operation.operationId}:r0`,
        projectId: project.projectId,
        trackId: targetNode.metadata.trackId as string ?? operation.targetRef,
        sectionId: targetNode.metadata.sectionId as string ?? operation.targetRef,
        trackType: (targetNode.metadata.trackType as GenerationRecipe['trackType']) ?? 'other',
        seed: operation.seed,
        policyVersion: operation.policyVersion,
        contextHash: hashContext(operation.targetRef, operation.seed, operation.policyVersion),
        prompt: operation.intent
      }
    ];
  }

  async *stream(recipe: GenerationRecipe): AsyncIterable<GenerationPatchFrame> {
    const base = {
      operationId: recipe.recipeId,
      chunks: [{ op: 'replace' as const, path: `/recipes/${recipe.recipeId}/status`, value: 'ready' }]
    };

    yield { ...base, frameType: 'plan_frame', sequence: 0 };
    yield { ...base, frameType: 'harmony_frame', sequence: 1 };
    yield { ...base, frameType: 'rhythm_frame', sequence: 2 };
    yield { ...base, frameType: 'materialization_frame', sequence: 3 };
    yield { ...base, frameType: 'confidence_frame', sequence: 4, confidence: 0.82 };
  }
}
