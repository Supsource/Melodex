import type { TypedOperation } from '../contracts';
import { InMemoryOperationGraph } from '../ai-action-engine/operationGraph';

export interface BranchSnapshot {
  branchId: string;
  headOperationId?: string;
  operationCount: number;
}

export class BranchHistoryEngine {
  private readonly opGraph = new InMemoryOperationGraph();

  private branchCounts = new Map<string, number>();

  commit(operation: TypedOperation, parentOperationIds: string[]): void {
    this.opGraph.addOperation(operation, parentOperationIds);
    this.branchCounts.set(operation.branchId, (this.branchCounts.get(operation.branchId) ?? 0) + 1);
  }

  snapshot(branchId: string): BranchSnapshot {
    const headOperationId = this.opGraph.branchHead(branchId);
    return {
      branchId,
      ...(headOperationId ? { headOperationId } : {}),
      operationCount: this.branchCounts.get(branchId) ?? 0
    };
  }

  undo(branchId: string): TypedOperation | null {
    const head = this.opGraph.branchHead(branchId);
    if (!head) {
      return null;
    }
    return this.opGraph.invert(head);
  }
}
