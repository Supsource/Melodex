import { describe, expect, it } from 'vitest';

import { ExclusiveOperation, LatestOperation } from '../src/renderer/services/latestOperation';

describe('LatestOperation', () => {
  it('allows only the newest async owner to commit', () => {
    const operations = new LatestOperation();
    const oldLoad = operations.begin();
    expect(oldLoad.isCurrent()).toBe(true);

    const newLoad = operations.begin();
    expect(oldLoad.isCurrent()).toBe(false);
    expect(newLoad.isCurrent()).toBe(true);
  });

  it('invalidates an in-flight owner during disposal', () => {
    const operations = new LatestOperation();
    const load = operations.begin();
    operations.invalidate();
    expect(load.isCurrent()).toBe(false);
  });
});

describe('ExclusiveOperation', () => {
  it('rejects a second turn before asynchronous preflight completes', async () => {
    const operation = new ExclusiveOperation();
    let release!: () => void;
    const blocked = new Promise<void>((resolve) => {
      release = resolve;
    });
    let executions = 0;

    const first = operation.run(async () => {
      executions += 1;
      await blocked;
    });
    const secondStarted = await operation.run(async () => {
      executions += 1;
    });

    expect(secondStarted).toBe(false);
    expect(executions).toBe(1);
    release();
    expect(await first).toBe(true);
    expect(operation.isActive()).toBe(false);
  });

  it('releases ownership after a failed turn', async () => {
    const operation = new ExclusiveOperation();
    await expect(operation.run(async () => {
      throw new Error('failed');
    })).rejects.toThrow('failed');
    expect(await operation.run(async () => undefined)).toBe(true);
  });
});
