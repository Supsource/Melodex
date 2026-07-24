import type { CorpusDocument } from '../../corpus/document/types';
import type {
  PromptContext,
  PromptGeneration,
  PromptProvider,
} from '../types/example';
import {
  extractDocumentPromptFacts,
  joinList,
  type DocumentPromptFacts,
} from '../runtime/documentFacts';

/**
 * Compose an ordered, rule-based prompt from structured document facts.
 * Clause order is fixed so output is deterministic.
 */
function composeRulePrompt(facts: DocumentPromptFacts): string {
  const clauses: string[] = [];

  clauses.push(`Create a Melodex AI project titled "${facts.title}"`);

  if (facts.description) {
    clauses.push(`described as "${facts.description}"`);
  }

  if (facts.bpm !== undefined) {
    clauses.push(`at ${facts.bpm} BPM`);
  }

  if (facts.genreLabels.length > 0) {
    clauses.push(`in the ${joinList(facts.genreLabels)} genre`);
  }

  if (facts.moodLabels.length > 0) {
    clauses.push(`with a ${joinList(facts.moodLabels)} mood`);
  }

  if (facts.regionKinds.length > 0) {
    clauses.push(`using arrangement regions ${joinList(facts.regionKinds)}`);
  }

  if (facts.roles.length > 0) {
    clauses.push(`covering roles ${joinList(facts.roles)}`);
  }

  if (facts.trackSummaries.length > 0) {
    clauses.push(`with instrumentation ${joinList(facts.trackSummaries)}`);
  }

  if (facts.keyHints.length > 0) {
    clauses.push(`in key ${joinList(facts.keyHints)}`);
  }

  if (facts.chordHints.length > 0) {
    clauses.push(`using harmony hints ${joinList(facts.chordHints)}`);
  }

  clauses.push(
    `containing ${facts.trackCount} tracks, ${facts.clipCount} clips, and ${facts.noteCount} notes`
  );

  // Join: first clause stays as-is; subsequent clauses as comma-separated tail.
  const [head, ...rest] = clauses;
  if (rest.length === 0) {
    return `${head}.`;
  }
  return `${head}, ${rest.join(', ')}.`;
}

/**
 * Rule-generated prompts from ordered document facts (no templates, no LLM).
 */
export function createRulePromptProvider(): PromptProvider {
  return {
    id: 'rule',
    generate(document: CorpusDocument, _context: PromptContext): PromptGeneration {
      const facts = extractDocumentPromptFacts(document);
      return {
        prompt: composeRulePrompt(facts),
        promptSpecId: 'rule.compose_v1',
      };
    },
  };
}
