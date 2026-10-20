import { readdirSync, readFileSync, statSync } from 'node:fs';
import { join } from 'node:path';
import { describe, expect, it } from 'vitest';
import { COPILOT_TOOL_SYSTEM_PROMPT, DAW_TOOLS } from '../src/common/aiCopilotShared';

const root = join(__dirname, '..', 'src');

function walk(dir: string, out: string[] = []): string[] {
  for (const name of readdirSync(dir)) {
    if (name === '_archive' || name === 'node_modules') continue;
    const full = join(dir, name);
    if (statSync(full).isDirectory()) walk(full, out);
    else if (/\.(ts|tsx)$/.test(name)) out.push(full);
  }
  return out;
}

describe('the chat path never interprets the user\'s words before the agent', () => {
  const files = walk(root);

  it('no source reads the user prompt with a regex or substring test', () => {
    const offenders: string[] = [];
    const pattern = /\b(prompt|userPrompt|userText|userMessage|utterance)\s*\.\s*(match|matchAll|includes|startsWith|endsWith|search)\s*\(|\.test\(\s*(prompt|userPrompt|userText|userMessage|utterance)\s*\)/;
    for (const file of files) {
      const text = readFileSync(file, 'utf8');
      text.split('\n').forEach((line, i) => {
        if (line.trim().startsWith('//') || line.trim().startsWith('*')) return;
        if (pattern.test(line)) offenders.push(`${file.replace(root, 'src')}:${i + 1}: ${line.trim()}`);
      });
    }
    expect(offenders).toEqual([]);
  });

  it('the pre-agent routing, question, planner and classifier layers are gone', () => {
    const forbidden = [
      'routeUserCommand',
      'isProjectQuestion',
      'answerProjectQuestion',
      'skipCopilotForResolvedFollowUp',
      'prepareStudioLibrary',
      'classifyPrompt',
      'isGenerateInstrumentPrompt',
      'isFullArrangementPrompt',
      'shouldUseLyriaGeneration',
      'extractConstraintsFromPrompt'
    ];
    const hits: string[] = [];
    for (const file of files) {
      const text = readFileSync(file, 'utf8');
      for (const name of forbidden) if (text.includes(name)) hits.push(`${file.replace(root, 'src')} mentions ${name}`);
    }
    expect(hits).toEqual([]);
  });

  it('tool descriptions and the system prompt describe capabilities, not phrase-to-tool rules', () => {
    const corpus = [COPILOT_TOOL_SYSTEM_PROMPT, ...DAW_TOOLS.map((t) => `${t.name}: ${t.description}`)].join('\n');
    expect(corpus).not.toMatch(/when the user (says|asks|mentions)|if the user (says|asks|mentions)|whenever the user/i);
    expect(corpus).not.toMatch(/\b(boring|less repetitive|more movement|more interesting|punchier|darker)\b/i);
    expect(corpus).not.toMatch(/use (it|this|transform_midi|\w+) when/i);
  });

  it('billing is derived from executed operations, never from prompt text', () => {
    const ledger = readFileSync(join(root, 'renderer/lib/usageLedger.ts'), 'utf8');
    expect(ledger).not.toMatch(/classify|prompt\.(match|includes)/i);
    const store = readFileSync(join(root, 'renderer/hooks/useAppStore.ts'), 'utf8');
    expect(store).toMatch(/operationForTool\(/);
  });
});
