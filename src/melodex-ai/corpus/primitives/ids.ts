/**
 * Branded corpus entity identifiers.
 *
 * Corpus IDs are document-scoped opaque strings. They must not be derived from
 * display names. Prefer stable prefixes when minting new IDs:
 *
 * - `doc.…` — corpus document
 * - `trk.…` — track
 * - `clp.…` — clip
 * - `rgn.…` — arrangement region
 * - `hrm.…` — harmony span
 * - `aut.…` — automation lane
 * - `evt.…` — note / control event
 * - `ast.…` — asset reference
 *
 * Knowledge Layer IDs (`instrument.…`, `role.…`, `chord.…`, …) are imported
 * from `melodex-ai/knowledge` and are never redefined here.
 */

declare const __brand: unique symbol;

type Brand<T, B extends string> = T & { readonly [__brand]: B };

export type CorpusDocumentId = Brand<string, 'CorpusDocumentId'>;
export type TrackId = Brand<string, 'TrackId'>;
export type ClipId = Brand<string, 'ClipId'>;
export type RegionId = Brand<string, 'RegionId'>;
export type HarmonySpanId = Brand<string, 'HarmonySpanId'>;
export type AutomationLaneId = Brand<string, 'AutomationLaneId'>;
export type NoteEventId = Brand<string, 'NoteEventId'>;
export type ControlEventId = Brand<string, 'ControlEventId'>;
export type AssetId = Brand<string, 'AssetId'>;
export type CorpusEdgeId = Brand<string, 'CorpusEdgeId'>;

export function asCorpusDocumentId(value: string): CorpusDocumentId {
  return value as CorpusDocumentId;
}

export function asTrackId(value: string): TrackId {
  return value as TrackId;
}

export function asClipId(value: string): ClipId {
  return value as ClipId;
}

export function asRegionId(value: string): RegionId {
  return value as RegionId;
}

export function asHarmonySpanId(value: string): HarmonySpanId {
  return value as HarmonySpanId;
}

export function asAutomationLaneId(value: string): AutomationLaneId {
  return value as AutomationLaneId;
}

export function asNoteEventId(value: string): NoteEventId {
  return value as NoteEventId;
}

export function asControlEventId(value: string): ControlEventId {
  return value as ControlEventId;
}

export function asAssetId(value: string): AssetId {
  return value as AssetId;
}

export function asCorpusEdgeId(value: string): CorpusEdgeId {
  return value as CorpusEdgeId;
}
