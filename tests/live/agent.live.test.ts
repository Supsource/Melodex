/**
 * Live agent evaluation (opt-in). Runs the real AIRouter model against the real
 * DAW tool executor on an in-memory project, mirroring the store's agent loop.
 *
 *   MELODEX_LIVE=1 npx vitest run tests/live/agent.live.test.ts
 *   MELODEX_LIVE_TURNS="Create a dark R&B beat|The bass feels boring" ...
 *
 * It judges nothing from chat text: it prints tool trace, verified diff and project state.
 */
import fs from 'node:fs';
import { describe, it } from 'vitest';
import { runCopilotRound } from '../../src/services/aiCopilotAirouter';
import { executeDawTool, toolResultsForInvocations, type DawToolContext } from '../../src/renderer/services/dawToolExecutor';
import { createProject } from '../../src/services/aiPlan';
import { CommandHistory, snapshotCommand } from '../../src/services/projectHistory';
import { computeVerifiedDiff } from '../../src/services/verifiedDiff';
import { getTrackClips } from '../../src/common/tracks';
import type { CopilotApiMessage, MusicProject } from '../../src/common/types';

const LIVE = process.env.MELODEX_LIVE === '1';
const MAX_ROUNDS = 30;

const DEFAULT_TURNS = [
  'Create a dark R&B beat around 90 BPM.',
  'The low end feels too static.',
  'Keep the groove but make the bass move more.',
  'The keys are getting predictable.',
  'Make the second half evolve.',
  "Don't touch the drums.",
  "I don't like what you just did. Take a completely different approach.",
  'Undo that.'
];

function loadEnv(): void {
  try {
    for (const line of fs.readFileSync('.env', 'utf8').split('\n')) {
      const m = /^([A-Z0-9_]+)=(.*)$/.exec(line.trim());
      if (m && !process.env[m[1]]) process.env[m[1]] = m[2].replace(/^["']|["']$/g, '');
    }
  } catch {
    /* no .env */
  }
}

function summarize(p: MusicProject): string {
  return p.tracks
    .map((t) => {
      const clips = getTrackClips(t);
      const notes = clips.reduce((n, c) => n + (c.notes?.length ?? 0), 0);
      return `${t.name}(${t.type}) clips=${clips.length} notes=${notes} inst=${t.instrumentId ?? '-'}`;
    })
    .join(' | ');
}

describe.skipIf(!LIVE)('live agent', () => {
  it('runs a natural conversation', { timeout: 30 * 60_000 }, async () => {
    loadEnv();
    const turns = (process.env.MELODEX_LIVE_TURNS ?? '').split('|').filter(Boolean);
    const prompts = turns.length ? turns : DEFAULT_TURNS;

    let committed: MusicProject = createProject({ name: 'Live' });
    const history = new CommandHistory();
    const conversation: CopilotApiMessage[] = [];
    const recentUser: string[] = [];
    let lastOp = '';

    for (const prompt of prompts) {
      console.log(`\n\n=== USER: ${prompt}`);
      const baseline = committed;
      let working = committed;
      recentUser.push(prompt);
      let postNav: MusicProject | null = null;
      let net = 0;
      const ctx = {
        getProject: () => working,
        getStatusLine: () => '',
        getTurnBaseline: () => baseline,
        getLastCommittedEntry: () => history.peekLastCommitted(),
        updateProject: async (fn: (p: MusicProject) => MusicProject) => {
          working = fn(working);
          return true;
        },
        addTrack: async (req?: { type?: string; name?: string; instrumentId?: string } | string) => {
          const r = typeof req === 'string' ? { type: req } : (req ?? {});
          const type = (r.type ?? 'other') as never;
          working = {
            ...working,
            tracks: [
              ...working.tracks,
              {
                id: `track-${working.tracks.length}-${Date.now().toString(36)}`,
                name: r.name || 'Track',
                type,
                clips: [],
                instrumentId: r.instrumentId,
                volume: -6,
                pan: 0,
                muted: false,
                solo: false,
                userCreated: true,
                midiData: { clips: [], template: 'lofi' }
              } as never
            ]
          };
        },
        exportStems: async () => '',
        getSelectedClipIds: () => new Set<string>(),
        getSelectedTrackId: () => null,
        getFocusedSectionId: () => null,
        getPlayheadBar: () => 1,
        getLastAiOperation: () => null,
        undoLastOperation: async () => {
          const prev = history.undo(working);
          if (!prev) return false;
          working = prev;
          postNav = prev;
          net += 1;
          return true;
                }
      } as unknown as DawToolContext;

      conversation.push({ role: 'user', content: prompt });
      let finalText = '';
      let rounds = 0;
      const tot = { p: 0, c: 0, o: 0, n: 0 };
      for (; rounds < MAX_ROUNDS; rounds += 1) {
        const enriched: MusicProject = {
          ...working,
          metadata: {
            ...working.metadata,
            copilotPlayheadBar: 1,
            copilotRecentUserMessages: recentUser.slice(-6) as never,
            copilotRecentOperation: lastOp
          }
        };
        const r = await runCopilotRound({ project: enriched, messages: conversation, onStream: () => {} });
        if (r.usage) {
          tot.n += 1; tot.p += r.usage.promptTokens; tot.c += r.usage.cachedTokens ?? 0; tot.o += r.usage.completionTokens;
          console.log(`  [round ${rounds + 1}] tools=[${r.toolUses.map((t) => t.name).join(', ') || 'none'}] in=${r.usage.promptTokens} cached=${r.usage.cachedTokens ?? 0} out=${r.usage.completionTokens}`);
        }
        if (r.content.content || r.content.tool_calls) conversation.push(r.content);
        finalText = r.assistantText.trim() || finalText;
        if (r.stopReason === 'tool_use' && r.toolUses.length > 0) {
          const outs: string[] = [];
          for (const tu of r.toolUses) {
            let out: string;
            try {
              out = await executeDawTool(tu.name, tu.input, ctx);
            } catch (e) {
              out = `ERROR: ${e instanceof Error ? e.message : String(e)}`;
            }
            outs.push(out);
            console.log(`  [r${rounds}] ${tu.name} ${JSON.stringify(tu.input).slice(0, 160)}\n      -> ${out.replace(/\s+/g, ' ').slice(0, 220)}`);
          }
          conversation.push(...toolResultsForInvocations(r.toolUses, outs));
          continue;
        }
        break;
      }
      if (rounds >= MAX_ROUNDS) console.log('  !! hit round limit');

      const diff = computeVerifiedDiff(baseline, working).lines;
      const pureNav = postNav !== null && JSON.stringify(working) === JSON.stringify(postNav);
      if (!pureNav && JSON.stringify(working) !== JSON.stringify(baseline)) {
        while (net > 0) { history.redo(baseline); net -= 1; }
        history.execute(snapshotCommand(prompt.slice(0, 40), baseline, working), baseline);
        lastOp = `previous user request: ${prompt}\n${diff.join('\n')}`;
      }
      committed = working;
      console.log(`  HISTORY: undo entries=${history.getState().past.length + (history.canUndo() ? 1 : 0)} canUndo=${history.canUndo()} canRedo=${history.canRedo()}`);
      console.log(`  rounds=${rounds + 1}`);
      console.log(`  USAGE rounds=${tot.n} input=${tot.p} cached=${tot.c} uncached=${tot.p - tot.c} output=${tot.o} approxCost=$${(((tot.p - tot.c) * 3 + tot.c * 0.3 + tot.o * 15) / 1e6).toFixed(4)}`);
      console.log(`  AGENT: ${finalText.slice(0, 500)}`);
      console.log(`  VERIFIED DIFF: ${diff.join(' / ') || '(none)'}`);
      console.log(`  PROJECT: bpm=${committed.bpm} key=${committed.key} | ${summarize(committed)}`);
    }
  });
});
