import { describe, expect, it } from 'vitest';

import { ProjectTransactionCoordinator } from '../src/renderer/services/projectTransactionCoordinator';

describe('ProjectTransactionCoordinator', () => {
  it('compares project identity and revision together', () => {
    const coordinator = new ProjectTransactionCoordinator();
    const first = coordinator.adopt('project-a', null).after;
    const operation = coordinator.beginOperation(first, 'ai');

    const projectB = coordinator.adopt('project-b', first).after;
    const projectAAgain = coordinator.adopt('project-a', projectB).after;

    expect(projectAAgain.projectId).toBe(operation.projectId);
    expect(projectAAgain.revision).not.toBe(operation.revision);
    expect(coordinator.isCurrent(projectAAgain, operation)).toBe(false);
  });

  it('rejects project identity changes during a normal mutation', () => {
    const coordinator = new ProjectTransactionCoordinator();
    const current = coordinator.adopt('project-a', null).after;

    expect(() => coordinator.commitMutation(current, 'project-b')).toThrow(
      'Project identity cannot change during mutation'
    );
  });

  it('advances exactly once for each committed transition', () => {
    const coordinator = new ProjectTransactionCoordinator();
    const adopted = coordinator.adopt('project-a', null);
    const mutated = coordinator.commitMutation(adopted.after, 'project-a');

    expect(adopted.after.revision).toBe(1);
    expect(mutated.after.revision).toBe(2);
    expect(mutated.transactionId).toBe(adopted.transactionId + 1);
  });

  it('does not treat operation identity as project validity', () => {
    const coordinator = new ProjectTransactionCoordinator();
    const current = coordinator.adopt('project-a', null).after;
    const first = coordinator.beginOperation(current, 'save');
    const second = coordinator.beginOperation(current, 'save');

    expect(first.operationId).not.toBe(second.operationId);
    expect(coordinator.isCurrent(current, first)).toBe(true);
    expect(coordinator.isCurrent(current, second)).toBe(true);
  });
});
