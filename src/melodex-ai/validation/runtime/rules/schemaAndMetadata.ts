import type { ValidationContext } from '../../context/types';
import { ValidationErrorCode } from '../../error/codes';
import type { ValidationError } from '../../error/types';
import type { ValidationRule } from '../../rules/types';
import { CoreValidationRuleId } from '../../rules/ruleIds';
import { issue } from '../helpers';

export const schemaPinsRule: ValidationRule = {
  id: CoreValidationRuleId.SchemaPinsPresent,
  description: 'Corpus and knowledge schema versions are present and plausible.',
  tags: ['schema'],
  check(ctx: ValidationContext): readonly ValidationError[] {
    const out: ValidationError[] = [];
    const { schema } = ctx.document;
    const ruleId = this.id;

    if (!schema || typeof schema.corpusSchemaVersion !== 'string' || schema.corpusSchemaVersion.length === 0) {
      out.push(
        issue(ValidationErrorCode.INVALID_SCHEMA, '/schema/corpusSchemaVersion', 'Missing corpusSchemaVersion.', {
          ruleId,
          suggestion: 'Set schema.corpusSchemaVersion to a semver string (e.g. "1.0.0").',
        })
      );
    }
    if (
      !schema ||
      typeof schema.knowledgeSchemaVersion !== 'string' ||
      schema.knowledgeSchemaVersion.length === 0
    ) {
      out.push(
        issue(
          ValidationErrorCode.INVALID_SCHEMA,
          '/schema/knowledgeSchemaVersion',
          'Missing knowledgeSchemaVersion.',
          {
            ruleId,
            suggestion: 'Set schema.knowledgeSchemaVersion to match the Knowledge Layer (e.g. "2.0.0").',
          }
        )
      );
    }

    const expectedCorpus = ctx.expectedCorpusSchema ?? ctx.options?.expectedCorpusSchema;
    if (
      expectedCorpus &&
      schema?.corpusSchemaVersion &&
      schema.corpusSchemaVersion !== expectedCorpus
    ) {
      out.push(
        issue(
          ValidationErrorCode.INVALID_SCHEMA,
          '/schema/corpusSchemaVersion',
          `Corpus schema ${schema.corpusSchemaVersion} does not match expected ${expectedCorpus}.`,
          { ruleId, severity: 'warning' }
        )
      );
    }

    const expectedKnowledge =
      ctx.expectedKnowledgeSchema ?? ctx.options?.expectedKnowledgeSchema;
    if (
      expectedKnowledge &&
      schema?.knowledgeSchemaVersion &&
      schema.knowledgeSchemaVersion !== expectedKnowledge
    ) {
      out.push(
        issue(
          ValidationErrorCode.INVALID_SCHEMA,
          '/schema/knowledgeSchemaVersion',
          `Knowledge schema ${schema.knowledgeSchemaVersion} does not match expected ${expectedKnowledge}.`,
          { ruleId, severity: 'warning' }
        )
      );
    }

    return out;
  },
};

export const requiredMetadataRule: ValidationRule = {
  id: 'core.required_metadata',
  description: 'Document id, metadata title, and provenance source are present.',
  tags: ['metadata', 'document'],
  check(ctx: ValidationContext): readonly ValidationError[] {
    const out: ValidationError[] = [];
    const ruleId = this.id;
    const doc = ctx.document;

    if (!doc.id || String(doc.id).length === 0) {
      out.push(
        issue(ValidationErrorCode.MISSING_DOCUMENT_ID, '/id', 'Document id is missing.', {
          ruleId,
          suggestion: 'Assign a stable CorpusDocumentId.',
        })
      );
    }
    if (!doc.metadata?.title || doc.metadata.title.trim().length === 0) {
      out.push(
        issue(ValidationErrorCode.UNSPECIFIED, '/metadata/title', 'Metadata title is required.', {
          ruleId,
          suggestion: 'Set metadata.title to a non-empty display name.',
        })
      );
    }
    if (!doc.provenance?.source || doc.provenance.source.trim().length === 0) {
      out.push(
        issue(ValidationErrorCode.MISSING_PROVENANCE, '/provenance/source', 'Provenance source is required.', {
          ruleId,
          suggestion: 'Set provenance.source to a dataset or origin identifier.',
        })
      );
    }
    return out;
  },
};
