import type {
  ProjectOperationKind,
  ProjectOperationToken,
  ProjectRevision
} from '../../common/types';

export interface ProjectRevisionTransition {
  transactionId: number;
  before: ProjectRevision | null;
  after: ProjectRevision;
}

function nextSafeInteger(value: number, label: string): number {
  if (!Number.isSafeInteger(value) || value >= Number.MAX_SAFE_INTEGER) {
    throw new Error(`${label} counter exhausted.`);
  }
  return value + 1;
}

/**
 * Issues process-local transaction identities and compares revision tokens.
 * Project data deliberately remains owned by Zustand.
 */
export class ProjectTransactionCoordinator {
  private revisionCounter = 0;

  private operationCounter = 0;

  private transactionCounter = 0;

  adopt(projectId: string, before: ProjectRevision | null): ProjectRevisionTransition {
    return this.advance(before, projectId);
  }

  clear(): void {
    this.revisionCounter = nextSafeInteger(this.revisionCounter, 'Project revision');
    this.transactionCounter = nextSafeInteger(this.transactionCounter, 'Project transaction');
  }

  commitMutation(current: ProjectRevision, candidateProjectId: string): ProjectRevisionTransition {
    if (candidateProjectId !== current.projectId) {
      throw new Error(
        `Project identity cannot change during mutation (${current.projectId} -> ${candidateProjectId}).`
      );
    }
    return this.advance(current, current.projectId);
  }

  beginOperation(current: ProjectRevision, kind: ProjectOperationKind): ProjectOperationToken {
    this.operationCounter = nextSafeInteger(this.operationCounter, 'Project operation');
    return {
      projectId: current.projectId,
      revision: current.revision,
      operationId: this.operationCounter,
      kind
    };
  }

  isCurrent(current: ProjectRevision | null, token: ProjectRevision): boolean {
    return current !== null
      && token.projectId === current.projectId
      && token.revision === current.revision;
  }

  private advance(
    before: ProjectRevision | null,
    projectId: string
  ): ProjectRevisionTransition {
    if (!projectId) {
      throw new Error('A committed project must have an identity.');
    }
    this.revisionCounter = nextSafeInteger(this.revisionCounter, 'Project revision');
    this.transactionCounter = nextSafeInteger(this.transactionCounter, 'Project transaction');
    return {
      transactionId: this.transactionCounter,
      before,
      after: {
        projectId,
        revision: this.revisionCounter
      }
    };
  }
}
