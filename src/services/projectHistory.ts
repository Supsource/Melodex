import type { MusicProject } from '../common/types';

const MAX_HISTORY_ENTRIES = 30;

export interface ProjectHistoryEntry {
  id: string;
  label: string;
  project: MusicProject;
  timestamp: string;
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

function createEntry(project: MusicProject, label: string): ProjectHistoryEntry {
  return {
    id: crypto.randomUUID(),
    label,
    project: cloneProject(project),
    timestamp: new Date().toISOString()
  };
}

function sameProject(left: MusicProject | null, right: MusicProject | null): boolean {
  if (!left || !right) {
    return left === right;
  }

  return JSON.stringify(left) === JSON.stringify(right);
}

class ProjectHistory {
  private current: ProjectHistoryEntry | null = null;

  private future: ProjectHistoryEntry[] = [];

  private past: ProjectHistoryEntry[] = [];

  private listeners = new Set<HistoryListener>();

  private notify(): void {
    const state = this.getState();
    this.listeners.forEach((listener) => listener(state));
  }

  reset(project: MusicProject | null, label = 'Project loaded'): void {
    this.past = [];
    this.future = [];
    this.current = project ? createEntry(project, label) : null;
    this.notify();
  }

  clear(): void {
    this.reset(null);
  }

  pushState(project: MusicProject, _label = 'Edit project'): void {
    if (!this.current) {
      this.current = createEntry(project, 'Initial state');
      this.notify();
      return;
    }

    if (!sameProject(this.current.project, project)) {
      this.current = createEntry(project, this.current.label);
      this.future = [];
      this.notify();
      return;
    }

    const lastPast = this.past[this.past.length - 1] ?? null;

    if (lastPast && sameProject(lastPast.project, project)) {
      return;
    }

    this.past = [...this.past, createEntry(project, this.current.label)].slice(-MAX_HISTORY_ENTRIES);
    this.future = [];
    this.notify();
  }

  replaceCurrent(project: MusicProject, label = 'Project updated'): void {
    this.current = createEntry(project, label);
    this.notify();
  }

  /**
   * When a Copilot command fails before mutating the project, remove the last past
   * entry if it still matches `current` (undo would otherwise be a no-op clutter).
   */
  discardLastUndoPointIfUnchanged(): void {
    if (this.past.length === 0 || !this.current) {
      return;
    }

    const last = this.past[this.past.length - 1] ?? null;

    if (last && sameProject(last.project, this.current.project)) {
      this.past = this.past.slice(0, -1);
      this.notify();
    }
  }

  undo(): MusicProject | null {
    if (!this.current || this.past.length === 0) {
      return null;
    }

    const previous = this.past[this.past.length - 1] ?? null;

    if (!previous) {
      return null;
    }

    this.past = this.past.slice(0, -1);
    this.future = [createEntry(this.current.project, this.current.label), ...this.future].slice(0, MAX_HISTORY_ENTRIES);
    this.current = previous;
    this.notify();

    return cloneProject(previous.project);
  }

  redo(): MusicProject | null {
    if (!this.current || this.future.length === 0) {
      return null;
    }

    const [next, ...remainingFuture] = this.future;

    if (!next) {
      return null;
    }

    this.future = remainingFuture;
    this.past = [...this.past, createEntry(this.current.project, this.current.label)].slice(-MAX_HISTORY_ENTRIES);
    this.current = next;
    this.notify();

    return cloneProject(next.project);
  }

  getState(): ProjectHistoryState {
    return {
      canUndo: this.past.length > 0,
      canRedo: this.future.length > 0,
      current: this.current ? { ...this.current, project: cloneProject(this.current.project) } : null,
      past: this.past.map((entry) => ({ ...entry, project: cloneProject(entry.project) })),
      future: this.future.map((entry) => ({ ...entry, project: cloneProject(entry.project) }))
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

// Future: switch to efficient delta-based history instead of full snapshots.
export const projectHistory = new ProjectHistory();
