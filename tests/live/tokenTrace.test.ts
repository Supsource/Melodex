/** Offline token-flow trace (no network). MELODEX_TRACE=1 npx vitest run tests/live/tokenTrace.test.ts */
import { describe, it } from 'vitest';
import { toAirouterMessages, toOpenAiTools } from '../../src/ai/airouter/client';
import { buildProjectSnapshot, COPILOT_TOOL_SYSTEM_PROMPT, DAW_TOOLS } from '../../src/common/aiCopilotShared';
import { executeDawTool, toolResultsForInvocations, type DawToolContext } from '../../src/renderer/services/dawToolExecutor';
import { createProject } from '../../src/services/aiPlan';
import type { CopilotApiMessage, MusicProject } from '../../src/common/types';

const tok = (s: string) => Math.round(s.length / 3.6);

describe.skipIf(process.env.MELODEX_TRACE !== '1')('token trace', () => {
  it('measures each component of each round', async () => {
    let project: MusicProject = createProject({ name: 't' });
    const ctx = {
      getProject: () => project,
      getStatusLine: () => '',
      getTurnBaseline: () => project,
      updateProject: async (fn: (p: MusicProject) => MusicProject) => { project = fn(project); return true; },
      addTrack: async () => {},
      getSelectedClipIds: () => new Set<string>(),
      getSelectedTrackId: () => null,
      getFocusedSectionId: () => null,
      getPlayheadBar: () => 1,
      getLastAiOperation: () => null
    } as unknown as DawToolContext;

    const tools = toOpenAiTools(DAW_TOOLS.map((t) => ({ name: t.name, ...(t.description ? { description: t.description } : {}), input_schema: t.input_schema as Record<string, unknown> })));
    const toolsTok = tok(JSON.stringify(tools));
    const perTool = DAW_TOOLS.map((t) => ({ n: t.name, t: tok(JSON.stringify(t)) })).sort((a, b) => b.t - a.t);
    console.log(`TOOLS: ${DAW_TOOLS.length} defs = ${toolsTok} tok; top: ${perTool.slice(0, 8).map((x) => `${x.n}:${x.t}`).join(' ')}`);
    console.log(`SYSTEM PROMPT = ${tok(COPILOT_TOOL_SYSTEM_PROMPT)} tok`);

    const convo: CopilotApiMessage[] = [];
    let n = 0;
    const roundReport = (label: string) => {
      const snap = buildProjectSnapshot(project);
      const hist = tok(JSON.stringify(toAirouterMessages(convo)));
      const total = tok(COPILOT_TOOL_SYSTEM_PROMPT) + tok(snap) + toolsTok + hist;
      console.log(`  req#${++n} ${label}: system=${tok(COPILOT_TOOL_SYSTEM_PROMPT)} tools=${toolsTok} snapshot=${tok(snap)} history=${hist} => ~${total} in`);
    };
    const call = async (name: string, input: Record<string, unknown>) => {
      const id = `c${convo.length}`;
      roundReport(`before ${name}`);
      convo.push({ role: 'assistant', content: null, tool_calls: [{ id, type: 'function', function: { name, arguments: JSON.stringify(input) } }] });
      let out: string;
      try { out = await executeDawTool(name, input, ctx); } catch (e) { out = `ERROR: ${(e as Error).message}`; }
      console.log(`      tool ${name} result = ${tok(out)} tok`);
      convo.push(...toolResultsForInvocations([{ id, name, input }], [out]));
    };

    convo.push({ role: 'user', content: 'lets make a sad beat' });
    await call('build_project_skeleton', { intent: 'sad', style: 'lofi', mood: 'emotional', key: 'A', scale: 'minor' });
    roundReport('final text');
    convo.push({ role: 'assistant', content: 'Perfect! I built a sad lofi beat: drums, bass, keys, pad.' });
    convo.push({ role: 'user', content: 'The bass is boring' });
    const bass = project.tracks.find((t) => t.type === 'bass')!;
    await call('inspect_track', { trackId: bass.id });
    await call('analyze_track_repetition', { trackId: bass.id });
    await call('inspect_midi', { trackId: bass.id, startBar: 1, endBar: 12 });
    await call('inspect_midi', { trackId: bass.id, startBar: 13, endBar: 24 });
    await call('inspect_project', {});
    await call('compare_sections', { sectionAQuery: 'verse', sectionBQuery: 'chorus' });
    roundReport('final text');
  });
});
