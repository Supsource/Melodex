import type { MusicProject, ProjectRevision } from '../common/types';

const MAX_HISTORY_ENTRIES = 30;

export interface Command {
  label: string;
  apply: (project: MusicProject) => MusicProject;
  undo: (project: MusicProject) => MusicProject;
}

export interface ProjectHistoryEntry {
  id: string;
  label: string;
  project: MusicProject;
  timestamp: string;
  transition?: ProjectHistoryTransition;
}

export interface ProjectHistoryTransition {
  transactionId: number;
  beforeRevision: ProjectRevision | null;
  afterRevision: ProjectRevision;
}

export interface ProjectHistoryState {
  canRedo: boolean;
  canUndo: boolean;
  current: ProjectHistoryEntry | null;
  future: ProjectHistoryEntry[];
  past: ProjectHistoryEntry[];
}

type HistoryListener = (state: ProjectHistoryState) => void;

function cloneProject<T>(value: T): T {
  return JSON.parse(JSON.stringify(value)) as T;
}

function sameProject(left: MusicProject | null, right: MusicProject | null): boolean {
  if (!left || !right) {
    return left === right;
  }
  return JSON.stringify(left) === JSON.stringify(right);
}

function nowIso(): string {
  return new Date().toISOString();
}

/** Pair of snapshots — used for generic edits, AI, save, and timeline ops. */
export function snapshotCommand(label: string, before: MusicProject, after: MusicProject): Command {
  const prev = cloneProject(before);
  const next = cloneProject(after);
  return {
    label,
    apply: () => cloneProject(next),
    undo: () => cloneProject(prev)
  };
}

interface StackEntry {
  label: string;
  command: Command;
  /** State before this command ran (for list / past preview). */
  before: MusicProject;
  /** State after this command ran. */
  after: MusicProject;
  transition?: ProjectHistoryTransition;
}

export class CommandHistory {
  private stack: StackEntry[] = [];

  private cursor = -1;

  private listeners = new Set<HistoryListener>();

  private notify(): void {
    const state = this.getState();
    this.listeners.forEach((listener) => listener(state));
  }

  execute(
    cmd: Command,
    current: MusicProject,
    transition?: ProjectHistoryTransition
  ): MusicProject {
    const before = cloneProject(current);
    const applied = cmd.apply(current);
    const after = cloneProject(applied);

    this.stack = this.stack.slice(0, this.cursor + 1);
    this.stack.push({
      label: cmd.label,
      command: cmd,
      before,
      after,
      ...(transition ? { transition } : {})
    });
    this.cursor = this.stack.length - 1;
    if (this.stack.length > MAX_HISTORY_ENTRIES) {
      const overflow = this.stack.length - MAX_HISTORY_ENTRIES;
      this.stack = this.stack.slice(overflow);
      this.cursor = Math.max(0, this.cursor - overflow);
    }
    this.notify();
    return after;
  }

  undo(current: MusicProject): MusicProject | null {
    if (this.cursor < 0) {
      return null;
    }
    const entry = this.stack[this.cursor];
    if (!entry) {
      return null;
    }
    const prev = entry.command.undo(current);
    this.cursor -= 1;
    this.notify();
    return cloneProject(prev);
  }

  redo(current: MusicProject): MusicProject | null {
    if (this.cursor >= this.stack.length - 1) {
      return null;
    }
    this.cursor += 1;
    const entry = this.stack[this.cursor];
    if (!entry) {
      this.cursor -= 1;
      return null;
    }
    const next = entry.command.apply(current);
    this.notify();
    return cloneProject(next);
  }

  canUndo(): boolean {
    return this.cursor >= 0;
  }

  canRedo(): boolean {
    return this.cursor < this.stack.length - 1;
  }

  /** Clears undo/redo. Project baseline lives only in the app store until the first execute(). */
  reset(_project: MusicProject | null = null, _label = 'Project loaded'): void {
    this.stack = [];
    this.cursor = -1;
    this.notify();
  }

  clear(): void {
    this.stack = [];
    this.cursor = -1;
    this.notify();
  }

  discardLastUndoPointIfUnchanged(): void {
    if (this.cursor < 0) {
      return;
    }
    const entry = this.stack[this.cursor];
    if (!entry) {
      return;
    }
    if (sameProject(entry.before, entry.after)) {
      this.stack = this.stack.slice(0, -1);
      this.cursor = Math.min(this.cursor, this.stack.length - 1);
      this.notify();
    }
  }

  /** @deprecated No-op — use execute(snapshotCommand(before, after)). */
  pushState(_project: MusicProject): void {}

  replaceCurrent(project: MusicProject, label = 'Project updated'): void {
    if (this.cursor < 0) {
      return;
    }
    const entry = this.stack[this.cursor];
    if (!entry) {
      return;
    }
    const next = cloneProject(project);
    const beforeSnap = cloneProject(entry.before);
    entry.after = next;
    entry.label = label;
    entry.command = {
      label,
      apply: () => cloneProject(next),
      undo: () => cloneProject(beforeSnap)
    };
    this.notify();
  }

  getState(): ProjectHistoryState {
    const past: ProjectHistoryEntry[] = [];
    for (let i = 0; i < this.cursor; i += 1) {
      const e = this.stack[i];
      if (!e) continue;
      past.push({
        id: `past-${i}`,
        label: e.label,
        project: cloneProject(e.before),
        timestamp: nowIso(),
        ...(e.transition ? { transition: e.transition } : {})
      });
    }

    const tip = this.cursor >= 0 ? this.stack[this.cursor] : null;
    const current: ProjectHistoryEntry | null = tip
      ? {
          id: 'current',
          label: tip.label,
          project: cloneProject(tip.after),
          timestamp: nowIso(),
          ...(tip.transition ? { transition: tip.transition } : {})
        }
      : null;

    const future: ProjectHistoryEntry[] = [];
    for (let i = this.cursor + 1; i < this.stack.length; i += 1) {
      const e = this.stack[i];
      if (!e) continue;
      future.push({
        id: `future-${i}`,
        label: e.label,
        project: cloneProject(e.after),
        timestamp: nowIso(),
        ...(e.transition ? { transition: e.transition } : {})
      });
    }

    return {
      canUndo: this.canUndo(),
      canRedo: this.canRedo(),
      current,
      past,
      future
    };
  }

  subscribe(listener: HistoryListener): () => void {
    this.listeners.add(listener);
    listener(this.getState());
    return () => {
      this.listeners.delete(listener);
    };
  }
}

export const projectHistory = new CommandHistory();
