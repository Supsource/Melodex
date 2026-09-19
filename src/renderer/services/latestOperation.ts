export interface OperationLease {
  readonly id: number;
  isCurrent(): boolean;
}

/** Assigns ownership of async side effects to the most recently started operation. */
export class LatestOperation {
  private generation = 0;

  begin(): OperationLease {
    const id = ++this.generation;
    return {
      id,
      isCurrent: () => this.generation === id
    };
  }

  invalidate(): void {
    this.generation += 1;
  }
}

/** A non-queuing lock for user actions that must never overlap. */
export class ExclusiveOperation {
  private active = false;

  isActive(): boolean {
    return this.active;
  }

  async run(task: () => Promise<void>): Promise<boolean> {
    if (this.active) {
      return false;
    }
    this.active = true;
    try {
      await task();
      return true;
    } finally {
      this.active = false;
    }
  }
}
