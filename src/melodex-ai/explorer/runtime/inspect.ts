import type { CorpusDocument } from '../../corpus/document/types';
import type { ChordId, GenreId, KeyId, MoodId, ScaleId, TechniqueId, TimeSignatureId } from '../../knowledge/primitives/ids';
import type { MusicalRole } from '../../knowledge/roles/types';
import type { InstrumentId } from '../../knowledge/primitives/ids';
import { EXPLORER_SCHEMA_VERSION } from '../schema/version';
import type {
  ClipInspection,
  HarmonyInspection,
  KnowledgeRefsInspection,
  MetadataInspection,
  NoteInspection,
  ProjectInspection,
  TimelineInspection,
  TrackInspection,
} from '../inspection/types';
import type { CorpusIndex } from './indexDocument';
import { asClipKey, asNoteKey, asTrackKey } from './indexDocument';

function uniqueSorted<T extends string>(values: Iterable<T>): T[] {
  return [...new Set(values)].sort() as T[];
}

export function inspectProject(
  document: CorpusDocument,
  index: CorpusIndex
): ProjectInspection {
  return {
    schemaVersion: EXPLORER_SCHEMA_VERSION,
    documentId: document.id,
    schema: document.schema,
    trackCount: document.tracks.length,
    clipCount: document.clips.length,
    noteCount: index.noteCount,
    harmonySpanCount: document.harmony.spans.length,
    automationLaneCount: document.automation.length,
    relationshipCount: document.relationships.length,
    durationTicks: document.timeline.lengthTicks,
    ppq: document.timeline.ppq,
  };
}

export function inspectMetadata(document: CorpusDocument): MetadataInspection {
  return {
    metadata: document.metadata,
    provenance: document.provenance,
    genreIds: document.metadata.genreIds ?? [],
    moodIds: document.metadata.moodIds ?? [],
    tags: document.metadata.tags ?? [],
  };
}

export function inspectTimeline(document: CorpusDocument): TimelineInspection {
  const kinds = uniqueSorted(
    document.timeline.regions.map((r) => r.kind)
  );
  return {
    timeline: document.timeline,
    tempoSpanCount: document.timeline.tempoSpans.length,
    meterSpanCount: document.timeline.meterSpans.length,
    regionCount: document.timeline.regions.length,
    regionKinds: kinds,
  };
}

export function inspectHarmony(document: CorpusDocument): HarmonyInspection {
  const chordIds: ChordId[] = [];
  const keyIds: KeyId[] = [];
  const scaleIds: ScaleId[] = [];
  for (const span of document.harmony.spans) {
    if (span.chordId) chordIds.push(span.chordId);
    if (span.keyId) keyIds.push(span.keyId);
    if (span.scaleId) scaleIds.push(span.scaleId);
  }
  return {
    harmony: document.harmony,
    chordIds: uniqueSorted(chordIds.map(String)) as ChordId[],
    keyIds: uniqueSorted(keyIds.map(String)) as KeyId[],
    scaleIds: uniqueSorted(scaleIds.map(String)) as ScaleId[],
  };
}

export function inspectKnowledgeRefs(document: CorpusDocument): KnowledgeRefsInspection {
  const instrumentIds: (InstrumentId | 'null')[] = [];
  const roles: MusicalRole[] = [];
  for (const track of document.tracks) {
    instrumentIds.push(track.instrumentId === null ? 'null' : track.instrumentId);
    roles.push(track.role);
  }

  const techniqueIds: TechniqueId[] = [];
  for (const clip of document.clips) {
    if (clip.content.kind === 'midi' || clip.content.kind === 'hybrid') {
      for (const t of clip.content.techniqueIds ?? []) {
        techniqueIds.push(t);
      }
    }
  }

  const timeSignatureIds: TimeSignatureId[] = document.timeline.meterSpans.map(
    (m) => m.timeSignatureId
  );

  const harmony = inspectHarmony(document);

  return {
    instrumentIds: uniqueSorted(instrumentIds.map(String)) as (InstrumentId | 'null')[],
    roles: uniqueSorted(roles.map(String)) as MusicalRole[],
    genreIds: uniqueSorted((document.metadata.genreIds ?? []).map(String)) as GenreId[],
    moodIds: uniqueSorted((document.metadata.moodIds ?? []).map(String)) as MoodId[],
    chordIds: harmony.chordIds,
    keyIds: harmony.keyIds,
    scaleIds: harmony.scaleIds,
    timeSignatureIds: uniqueSorted(timeSignatureIds.map(String)) as TimeSignatureId[],
    techniqueIds: uniqueSorted(techniqueIds.map(String)) as TechniqueId[],
  };
}

export function inspectTrack(
  index: CorpusIndex,
  trackId: string
): TrackInspection | undefined {
  const location = index.tracksById.get(asTrackKey(trackId));
  if (!location) return undefined;
  const clips = index.clipsByTrackId.get(asTrackKey(trackId)) ?? [];
  return { location, clips };
}

export function inspectClip(
  index: CorpusIndex,
  clipId: string
): ClipInspection | undefined {
  const location = index.clipsById.get(asClipKey(clipId));
  if (!location) return undefined;
  const notes = index.notesByClipId.get(asClipKey(clipId)) ?? [];
  const techniqueIds = index.techniquesByClipId.get(asClipKey(clipId)) ?? [];
  return { location, notes, techniqueIds };
}

export function inspectNote(
  index: CorpusIndex,
  noteId: string
): NoteInspection | undefined {
  const location = index.notesById.get(asNoteKey(noteId));
  if (!location) return undefined;
  return { location };
}
