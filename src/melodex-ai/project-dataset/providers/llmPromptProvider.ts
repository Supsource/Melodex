import type { CorpusDocument } from '../../corpus/document/types';
import type {
  PromptContext,
  PromptGeneration,
  PromptProvider,
} from '../types/example';

/**
 * Placeholder for a future LLM prompt provider.
 * Registered in the type system only — calling `generate` throws.
 */
export function createLlmPromptProvider(): PromptProvider {
  return {
    id: 'llm',
    generate(_document: CorpusDocument, _context: PromptContext): PromptGeneration {
      throw new Error(
        'LLM prompt provider is not implemented in this milestone (reserved for later)'
      );
    },
  };
}
