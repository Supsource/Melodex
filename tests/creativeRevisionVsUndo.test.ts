import { describe, expect, it } from 'vitest';
import { executeDawTool, type DawToolContext } from '../src/renderer/services/dawToolExecutor';
import { CommandHistory, snapshotCommand } from '../src/services/projectHistory';
import { createProject } from '../src/services/aiPlan';
import { computeVerifiedDiff } from '../src/services/verifiedDiff';
import { placeTrackNotes } from '../src/services/midiAnalysis';
import type { MusicProject } from '../src/common/types';

function newTrack(): never {
  return { id: 'sit', name: 'Rock Sitar', type: 'piano', clips: [], volume: -6, pan: 0, muted: false, solo: false, midiData: { clips: [] } } as never;
}

function session(initial: MusicProject) {
  const history = new CommandHistory();
  let committed = initial;
  const notesOn = (p: MusicProject, a: number, b: number) => {
    const t = p.tracks.find((x) => x.id === 'sit');
    return t ? placeTrackNotes(p, t, { startBar: a, endBar: b }).length : 0;
  };
  /** One agent turn: same commit rule as the store (one snapshot command, baseline -> final). */
  async function turn(run: (ctx: DawToolContext) => Promise<void>) {
    const baseline = committed;
    let working = baseline;
    let postNav: MusicProject | null = null;
    let net = 0;
    const ctx = {
      getProject: () => working,
      getTurnBaseline: () => baseline,
      getLastCommittedEntry: () => history.peekLastCommitted(),
      updateProject: async (fn: (p: MusicProject) => MusicProject) => { working = fn(working); return true; },
      undoLastOperation: async () => {
        const prev = history.undo(working);
        if (!prev) return false;
        working = prev;
        postNav = prev;
        net += 1;
        return true;
      },
      getSelectedClipIds: () => new Set<string>(),
      getStatusLine: () => ''
    } as unknown as DawToolContext;
    await run(ctx);
    const same = (a: MusicProject | null, b: MusicProject | null) => JSON.stringify(a) === JSON.stringify(b);
    if (!same(working, baseline)) {
      if (postNav && same(working, postNav)) committed = working; // pure navigation: stack already describes it
      else {
        while (net > 0) { history.redo(baseline); net -= 1; }
        committed = history.execute(snapshotCommand('turn', baseline, working), baseline);
      }
    } else committed = working;
    return { baseline, after: committed };
  }
  return { history, turn, get: () => committed, notesOn };
}

describe('creative revision is not undo', () => {
  it('revert_previous_operation + new material replaces the old material; undo then walks history exactly', async () => {
    const start = { ...createProject({ name: 's' }), tracks: [newTrack()] } as MusicProject;
    const s = session(start);

    // Turn 1: write 2 notes in bars 7-14.
    const t1 = await s.turn(async (ctx) => {
      await executeDawTool('write_midi', { trackId: 'sit', startBar: 7, lengthBars: 8, notes: [{ bar: 7, beat: 1, pitch: 60, durationBeats: 1 }, { bar: 8, beat: 1, pitch: 62, durationBeats: 1 }] }, ctx);
    });
    expect(s.notesOn(s.get(), 7, 14)).toBe(2);

    // Turn 2 (creative revision): revert the previous operation, then write something different.
    const t2 = await s.turn(async (ctx) => {
      await executeDawTool('revert_previous_operation', {}, ctx);
      await executeDawTool('write_midi', { trackId: 'sit', startBar: 15, lengthBars: 4, notes: [{ bar: 15, beat: 1, pitch: 69, durationBeats: 4 }] }, ctx);
    });
    expect(s.notesOn(s.get(), 7, 14)).toBe(0);
    expect(s.notesOn(s.get(), 15, 18)).toBe(1);
    const diff = computeVerifiedDiff(t2.baseline, t2.after).lines.join(' ');
    expect(diff).toMatch(/2 note\(s\) removed/);
    expect(diff).toMatch(/1 added/);

    // Turn 3 (exact undo): restores the state before turn 2, no new history entry.
    const depthBefore = s.history.getState().past.length;
    await s.turn(async (ctx) => { await executeDawTool('undo_last_agent_op', {}, ctx); });
    expect(s.notesOn(s.get(), 7, 14)).toBe(2);
    expect(s.notesOn(s.get(), 15, 18)).toBe(0);
    expect(JSON.stringify(s.get())).toBe(JSON.stringify(t2.baseline));
    expect(s.history.canRedo()).toBe(true);
    expect(s.history.getState().past.length).toBeLessThan(depthBefore + 1);
    void t1;
  });

  it('undo followed by new edits in one turn is ONE step; undoing it restores the pre-turn state exactly', async () => {
    const start = { ...createProject({ name: 's' }), tracks: [newTrack()] } as MusicProject;
    const s = session(start);
    await s.turn(async (ctx) => {
      await executeDawTool('write_midi', { trackId: 'sit', startBar: 1, lengthBars: 4, notes: [{ bar: 1, beat: 1, pitch: 60, durationBeats: 1 }] }, ctx);
    });
    const afterA = s.get();
    await s.turn(async (ctx) => {
      await executeDawTool('write_midi', { trackId: 'sit', startBar: 5, lengthBars: 4, notes: [{ bar: 5, beat: 1, pitch: 61, durationBeats: 1 }] }, ctx);
    });
    const afterB = s.get();
    // Revision turn: undo the last step, then do something else.
    await s.turn(async (ctx) => {
      await executeDawTool('undo_last_agent_op', {}, ctx);
      await executeDawTool('write_midi', { trackId: 'sit', startBar: 9, lengthBars: 4, notes: [{ bar: 9, beat: 1, pitch: 72, durationBeats: 1 }] }, ctx);
    });
    expect(s.notesOn(s.get(), 5, 8)).toBe(0);
    expect(s.notesOn(s.get(), 9, 12)).toBe(1);
    // One undo returns exactly to the state before the revision turn (step B intact).
    const prev = s.history.undo(s.get())!;
    expect(JSON.stringify(prev)).toBe(JSON.stringify(afterB));
    expect(s.notesOn(prev, 5, 8)).toBe(1);
    // And the one before that is step A.
    expect(JSON.stringify(s.history.undo(prev))).toBe(JSON.stringify(afterA));
  });
});
