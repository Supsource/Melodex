import type { OperationGraph, TypedOperation } from '../contracts';

function byTime(left: TypedOperation, right: TypedOperation): number {
  return left.createdAt.localeCompare(right.createdAt);
}

export class InMemoryOperationGraph {
  private graph: OperationGraph = {
    operations: {},
    parents: {},
    children: {},
    branchHeads: {}
  };

  addOperation(operation: TypedOperation, parentIds: string[]): void {
    this.graph.operations[operation.operationId] = operation;
    this.graph.parents[operation.operationId] = [...parentIds];
    this.graph.children[operation.operationId] = this.graph.children[operation.operationId] ?? [];

    for (const parentId of parentIds) {
      this.graph.children[parentId] = this.graph.children[parentId] ?? [];
      this.graph.children[parentId]!.push(operation.operationId);
    }

    this.graph.branchHeads[operation.branchId] = operation.operationId;
  }

  getOperation(operationId: string): TypedOperation | undefined {
    return this.graph.operations[operationId];
  }

  branchHead(branchId: string): string | undefined {
    return this.graph.branchHeads[branchId];
  }

  listBranchOperations(branchId: string): TypedOperation[] {
    return Object.values(this.graph.operations)
      .filter((operation) => operation.branchId === branchId)
      .sort(byTime);
  }

  preview(operation: TypedOperation): { operationId: string; changedPaths: string[]; reversible: boolean } {
    return {
      operationId: operation.operationId,
      changedPaths: operation.patchChunks.map((chunk) => chunk.path),
      reversible: operation.patchChunks.every((chunk) => chunk.op !== 'remove' || Boolean(chunk.value))
    };
  }

  invert(operationId: string): TypedOperation | null {
    const target = this.graph.operations[operationId];
    if (!target) {
      return null;
    }

    return {
      ...target,
      operationId: `${operationId}:revert`,
      intent: `Revert ${target.intent}`,
      patchChunks: [...target.patchChunks].reverse().map((chunk) => {
        if (chunk.op === 'add') {
          return { ...chunk, op: 'remove' as const };
        }
        if (chunk.op === 'remove') {
          return { ...chunk, op: 'add' as const };
        }
        if (chunk.op === 'move') {
          return { ...chunk, from: chunk.path, path: chunk.from ?? chunk.path };
        }
        return chunk;
      })
    };
  }
}
