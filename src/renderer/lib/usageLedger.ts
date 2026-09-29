/**
 * Usage metering that follows what the agent's tools ACTUALLY did.
 *
 * Nothing here reads the user's message. A tool that runs maps to an operation,
 * the operation is reserved once per turn before the first such tool executes,
 * and the reservations are completed if the turn committed or released if not.
 */
import { allowanceBlock, type UsageMeter } from '@common/planCatalog';
import { getDesktopApi, hasElectronBridge } from './ipc';
import { useAppStore } from '../hooks/useAppStore';

export type UsageOperationKind = 'midi_generation' | 'project_edit';

/** Tools that write new musical material with the MIDI engine. */
const MIDI_GENERATION_TOOLS = new Set([
  'generateMIDI',
  'build_project_skeleton',
  'regenerateRange',
  'regenerateTrackLayer'
]);

/** Tools that change existing clips/notes/arrangement content. */
const PROJECT_EDIT_TOOLS = new Set([
  'insertLibraryMidi',
  'replaceClipNotes',
  'editClipNotes',
  'transform_midi',
  'deleteClips',
  'moveClip',
  'resizeClip',
  'duplicateSection',
  'addSection',
  'deleteSection',
  'removeTrack'
]);

export function operationForTool(toolName: string): UsageOperationKind | null {
  if (MIDI_GENERATION_TOOLS.has(toolName)) return 'midi_generation';
  if (PROJECT_EDIT_TOOLS.has(toolName)) return 'project_edit';
  return null;
}

const METER_FOR: Record<UsageOperationKind, UsageMeter> = {
  midi_generation: 'midi',
  project_edit: 'edit'
};

export class UsageLedger {
  private readonly jobs = new Map<UsageOperationKind, string>();
  private settled = false;

  constructor(private readonly turnId: string) {}

  /** Reserve the operation once per turn. Throws a user-readable message if the allowance is exhausted. */
  async ensure(operation: UsageOperationKind, toolName: string): Promise<void> {
    if (this.jobs.has(operation) || this.settled) return;
    const blocked = allowanceBlock(useAppStore.getState().entitlement, METER_FOR[operation]);
    if (blocked) throw new Error(blocked);
    if (!hasElectronBridge()) {
      this.jobs.set(operation, '');
      return;
    }
    const started = await getDesktopApi().controlPlane.beginGeneration({
      prompt: `tool:${toolName}`,
      provider: 'local',
      operation,
      ...(operation === 'midi_generation' ? { generationMode: 'midi' } : {}),
      idempotencyKey: `${this.turnId}:${operation}`
    });
    if (!started.ok) throw new Error(started.message);
    this.jobs.set(operation, started.data.id);
  }

  /** Complete reservations when the turn committed, release them otherwise. Safe to call twice. */
  async settle(committed: boolean): Promise<void> {
    if (this.settled) return;
    this.settled = true;
    if (!hasElectronBridge()) return;
    const api = getDesktopApi();
    for (const id of this.jobs.values()) {
      if (!id) continue;
      try {
        const res = committed
          ? await api.controlPlane.completeGeneration(id)
          : await api.controlPlane.failGeneration(id, 'no_committed_change');
        if (!res.ok) {
          void (committed ? api.controlPlane.completeGeneration(id) : api.controlPlane.failGeneration(id));
        }
      } catch {
        // Reservation expiry on the server is the backstop.
      }
    }
  }
}
