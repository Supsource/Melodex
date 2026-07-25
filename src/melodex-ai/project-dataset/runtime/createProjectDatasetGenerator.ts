import type { CorpusDocument } from '../../corpus/document/types';
import { createRulePromptProvider } from '../providers/rulePromptProvider';
import { createTemplatePromptProvider } from '../providers/templatePromptProvider';
import { PROJECT_DATASET_SCHEMA_VERSION } from '../schema/version';
import type {
  AddProjectDocumentOptions,
  CreateProjectDatasetGeneratorOptions,
  ProjectDatasetBuild,
  ProjectDatasetGenerator,
} from '../api/types';
import type { ProjectExample, PromptProvider } from '../types/example';
import { serializeProjectExamplesJsonl } from './serialize';

interface QueuedDocument {
  readonly document: CorpusDocument;
  readonly split?: string;
  readonly tags?: readonly string[];
}

function defaultProviders(): PromptProvider[] {
  return [createTemplatePromptProvider(), createRulePromptProvider()];
}

function exampleId(
  datasetId: string,
  documentId: string,
  providerId: string,
  promptSpecId: string
): string {
  return `${datasetId}:${documentId}:${providerId}:${promptSpecId}`;
}

/**
 * Create a deterministic Project Dataset Generator.
 *
 * CorpusDocument → ProjectExample { prompt, project, metadata }
 * Stored as JSONL. Does not train. Does not call LLMs by default.
 */
export function createProjectDatasetGenerator(
  options: CreateProjectDatasetGeneratorOptions
): ProjectDatasetGenerator {
  if (!options.datasetId || options.datasetId.trim().length === 0) {
    throw new Error('datasetId is required');
  }
  if (!options.createdAt || options.createdAt.trim().length === 0) {
    throw new Error(
      'createdAt is required (use a fixed ISO timestamp for reproducibility)'
    );
  }

  const providers = [...(options.providers ?? defaultProviders())].sort((a, b) =>
    a.id.localeCompare(b.id)
  );
  if (providers.length === 0) {
    throw new Error('At least one prompt provider is required');
  }

  const queue: QueuedDocument[] = [];

  const generator: ProjectDatasetGenerator = {
    get size() {
      return queue.length;
    },

    add(document: CorpusDocument, addOptions: AddProjectDocumentOptions = {}) {
      queue.push({
        document,
        ...(addOptions.split ? { split: addOptions.split } : {}),
        ...(addOptions.tags ? { tags: addOptions.tags } : {}),
      });
      return generator;
    },

    generate(): ProjectDatasetBuild {
      const ordered = [...queue].sort((a, b) =>
        String(a.document.id).localeCompare(String(b.document.id))
      );

      const examples: ProjectExample[] = [];
      let exampleIndex = 0;

      for (const item of ordered) {
        const { document } = item;
        for (const provider of providers) {
          const generation = provider.generate(document, {
            datasetId: options.datasetId,
            createdAt: options.createdAt,
            exampleIndex,
            ...(item.split ? { split: item.split } : {}),
          });

          const metadataTags = [
            ...new Set([...(item.tags ?? []), ...(document.metadata.tags ?? [])]),
          ].sort((a, b) => a.localeCompare(b));

          examples.push({
            schema: {
              projectDatasetSchemaVersion: PROJECT_DATASET_SCHEMA_VERSION,
            },
            id: exampleId(
              options.datasetId,
              String(document.id),
              provider.id,
              generation.promptSpecId
            ),
            prompt: generation.prompt,
            project: document,
            metadata: {
              documentId: document.id,
              source: document.provenance.source,
              ...(document.provenance.sourceItemId
                ? { sourceItemId: document.provenance.sourceItemId }
                : {}),
              promptProvider: provider.id,
              promptSpecId: generation.promptSpecId,
              datasetId: options.datasetId,
              createdAt: options.createdAt,
              ...(item.split ? { split: item.split } : {}),
              ...(metadataTags.length > 0 ? { tags: metadataTags } : {}),
            },
          });
          exampleIndex += 1;
        }
      }

      // Stable order by example id
      examples.sort((a, b) => a.id.localeCompare(b.id));

      const build: ProjectDatasetBuild = {
        datasetId: options.datasetId,
        createdAt: options.createdAt,
        examples,
        serialize() {
          return serializeProjectExamplesJsonl(examples);
        },
      };
      return build;
    },
  };

  return generator;
}
