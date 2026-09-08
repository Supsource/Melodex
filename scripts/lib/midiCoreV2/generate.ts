import { generateAllCandidates } from './candidates';
import { selectCatalog } from './catalog';
import { assertQualityGate } from './qualityGate';
import type { GenerateMidiCoreV2Options, MidiCoreDraft } from './types';

export interface GenerateMidiCoreV2Result {
  drafts: MidiCoreDraft[];
  stats: ReturnType<typeof selectCatalog>['stats'];
}

export function generateMidiCoreV2Catalog(options: GenerateMidiCoreV2Options = {}): GenerateMidiCoreV2Result {
  const fixture = options.fixture ?? false;
  const requestedCount = options.requestedCount ?? (fixture ? 12 : 1600);
  const candidates = generateAllCandidates(fixture);
  const { drafts, stats } = selectCatalog(candidates, requestedCount, fixture);
  assertQualityGate(stats, fixture, drafts.map((draft) => draft.meta.id));
  return { drafts, stats };
}
