<p align="center">
  <img src="../../../assets/images/icon.png" alt="Melodex Studio" width="220" />
</p>

# Melodex AI Analytics Layer

Measures and reports on `CorpusDocument`s and datasets **before** tokenization or training.

| Layer | Responsibility |
|-------|----------------|
| Validation | Correctness |
| Normalization | Consistency |
| **Analytics** | Measurement & quality reporting |

**Schema version:** `1.0.0` (`ANALYTICS_SCHEMA_VERSION`)

Analytics never mutates documents, never invents musical content, and never replaces validation.

## Runtime (Milestone 4)

```ts
import { createAnalyticsRuntime } from '../analytics';

const analytics = createAnalyticsRuntime();
const { report, summary } = analytics.corpus.present({ document });
// report — machine-readable CorpusAnalyticsReport
// summary — human-readable string

const dataset = analytics.dataset.analyze({ documents: [docA, docB] });
```

Register custom metrics:

```ts
analytics.custom.register({
  id: 'custom.my.module',
  description: 'Example',
  analyzeCorpus({ document }) {
    return { moduleId: 'custom.my.module', values: { trackNames: document.tracks.length } };
  },
});
```

## Layout

```
analytics/
  schema/      ANALYTICS_SCHEMA_VERSION
  metrics/     CountDistribution, NumericSummary, CORE_METRIC_CATALOG
  findings/    QualityFinding + QualityReport
  reports/     CorpusAnalyticsReport + DatasetAnalyticsReport
  context/     AnalyticsContext / options
  analyzers/   CorpusAnalyzer + DatasetAnalyzer contracts
  registry/    CustomMetricModule extension points
  summary/     human-readable formatters
  runtime/     createAnalyticsRuntime + core implementations
```

## Corpus metrics

note / track / clip counts, durationTicks, tempo summary, pitch & velocity distributions,
instrument / role / section usage.

## Dataset metrics

averages & totals, genre / mood distributions, instrument / chord / section coverage.

## Quality report

Observational findings (not validation errors): missing metadata, duplicate IDs,
sparse timelines, empty clips, invalid distributions, unusual note ranges.

## Non-goals

- Validation / normalization / tokenization / training
- MIDI parsing or dataset importers
- Mutating corpus documents
