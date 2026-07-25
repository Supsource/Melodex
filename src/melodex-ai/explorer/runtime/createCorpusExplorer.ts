import type { CorpusDocument } from '../../corpus/document/types';
import type { MusicalRole } from '../../knowledge/roles/types';
import type {
  CorpusExplorer,
  CreateCorpusExplorerOptions,
  PrettyPrintOptions,
} from '../api/types';
import type { DiagnosticsSummary } from '../diagnostics/types';
import type { CorpusDiff } from '../diff/types';
import { buildCorpusIndex, asClipKey, asNoteKey, asTrackKey } from './indexDocument';
import {
  inspectClip,
  inspectHarmony,
  inspectKnowledgeRefs,
  inspectMetadata,
  inspectNote,
  inspectProject,
  inspectTimeline,
  inspectTrack,
} from './inspect';
import { buildNavigationTree } from './navigation';
import { resolveDiagnostics } from './diagnostics';
import { diffCorpusDocuments } from './diff';
import { prettyPrintCorpus } from './prettyPrint';

/**
 * Create a Corpus Explorer bound to a single document.
 * Internal developer tooling—not part of the Melodex UI.
 */
export function createCorpusExplorer(
  options: CreateCorpusExplorerOptions
): CorpusExplorer {
  const { document } = options;
  const index = buildCorpusIndex(document);

  const diagnostics: DiagnosticsSummary = resolveDiagnostics({
    document,
    ...(options.knowledge ? { knowledge: options.knowledge } : {}),
    ...(options.diagnostics ? { input: options.diagnostics } : {}),
    liveValidation: options.liveValidation === true,
    liveAnalytics: options.liveAnalytics === true,
  });

  const explorer: CorpusExplorer = {
    document,

    inspectProject: () => inspectProject(document, index),
    inspectMetadata: () => inspectMetadata(document),
    inspectTimeline: () => inspectTimeline(document),
    inspectHarmony: () => inspectHarmony(document),
    inspectKnowledgeRefs: () => inspectKnowledgeRefs(document),
    inspectTrack: (trackId) => inspectTrack(index, asTrackKey(trackId)),
    inspectClip: (clipId) => inspectClip(index, asClipKey(clipId)),
    inspectNote: (noteId) => inspectNote(index, asNoteKey(noteId)),

    findNoteById: (noteId) => index.notesById.get(asNoteKey(noteId)),
    findClipById: (clipId) => index.clipsById.get(asClipKey(clipId)),
    findTrackById: (trackId) => index.tracksById.get(asTrackKey(trackId)),

    findInstrumentUsage(instrumentId) {
      const key =
        instrumentId === null ? 'null' : String(instrumentId);
      return document.tracks
        .map((t) => index.tracksById.get(asTrackKey(t.id)))
        .filter((loc): loc is NonNullable<typeof loc> => {
          if (!loc) return false;
          const id = loc.instrumentId === null ? 'null' : String(loc.instrumentId);
          return id === key;
        });
    },

    findRoleUsage(role) {
      const key = String(role) as MusicalRole;
      return document.tracks
        .map((t) => index.tracksById.get(asTrackKey(t.id)))
        .filter((loc): loc is NonNullable<typeof loc> => loc?.role === key);
    },

    navigationTree: () => buildNavigationTree(document, index),

    diagnostics: () => diagnostics,

    print(printOptions?: PrettyPrintOptions) {
      return prettyPrintCorpus(
        document,
        index,
        inspectProject(document, index),
        diagnostics,
        printOptions ?? {}
      );
    },

    diff(other: CorpusDocument): CorpusDiff {
      return diffCorpusDocuments(document, other);
    },
  };

  return explorer;
}

/** Standalone diff helper (same as explorer.diff). */
export { diffCorpusDocuments } from './diff';
export { prettyPrintDiff } from './prettyPrint';
