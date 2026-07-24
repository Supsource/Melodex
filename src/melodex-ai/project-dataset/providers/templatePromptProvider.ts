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

export interface PromptTemplate {
  readonly id: string;
  readonly render: (facts: DocumentPromptFacts) => string;
}

const DEFAULT_TEMPLATES: readonly PromptTemplate[] = [
  {
    id: 'template.title_bpm_tracks',
    render: (f) => {
      const bpmPart = f.bpm !== undefined ? ` at ${f.bpm} BPM` : '';
      const tracks =
        f.trackSummaries.length > 0
          ? ` Include tracks: ${joinList(f.trackSummaries)}.`
          : '';
      return `Create a music project titled "${f.title}"${bpmPart}.${tracks}`;
    },
  },
  {
    id: 'template.genre_mood_form',
    render: (f) => {
      const genre = joinList(f.genreLabels, 'general');
      const mood = joinList(f.moodLabels, 'neutral');
      const form =
        f.regionKinds.length > 0
          ? ` Arrange sections: ${joinList(f.regionKinds)}.`
          : '';
      return `Produce a ${genre} project with a ${mood} mood titled "${f.title}".${form}`;
    },
  },
  {
    id: 'template.instrumentation_focus',
    render: (f) => {
      const instruments =
        f.instrumentIds.length > 0
          ? joinList(f.instrumentIds.map((id) => id.split('.').pop() ?? id))
          : 'available instruments';
      const bpmPart = f.bpm !== undefined ? ` Tempo: ${f.bpm} BPM.` : '';
      return `Build a Melodex project "${f.title}" featuring ${instruments}.${bpmPart}`;
    },
  },
];

/**
 * Select a template deterministically from document id + index.
 */
function selectTemplate(
  templates: readonly PromptTemplate[],
  document: CorpusDocument,
  context: PromptContext
): PromptTemplate {
  if (templates.length === 0) {
    throw new Error('Template prompt provider requires at least one template');
  }
  let hash = 0x811c9dc5;
  const key = `${document.id}:${context.exampleIndex}`;
  for (let i = 0; i < key.length; i++) {
    hash ^= key.charCodeAt(i);
    hash = Math.imul(hash, 0x01000193);
  }
  const index = (hash >>> 0) % templates.length;
  return templates[index]!;
}

export interface CreateTemplatePromptProviderOptions {
  readonly templates?: readonly PromptTemplate[];
}

/**
 * Fills fixed natural-language templates from corpus document facts.
 */
export function createTemplatePromptProvider(
  options: CreateTemplatePromptProviderOptions = {}
): PromptProvider {
  const templates = options.templates ?? DEFAULT_TEMPLATES;
  return {
    id: 'template',
    generate(document: CorpusDocument, context: PromptContext): PromptGeneration {
      const facts = extractDocumentPromptFacts(document);
      const template = selectTemplate(templates, document, context);
      return {
        prompt: template.render(facts).trim(),
        promptSpecId: template.id,
      };
    },
  };
}
