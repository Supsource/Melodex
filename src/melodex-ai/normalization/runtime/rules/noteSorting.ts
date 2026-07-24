import type { NoteEvent } from '../../../corpus/clips/events';
import type { ClipContent } from '../../../corpus/clips/content';
import type { CorpusClip } from '../../../corpus/clips/types';
import type { CorpusDocument } from '../../../corpus/document/types';
import type { NormalizationContext } from '../../context/types';
import type { NormalizationTransform } from '../../transform/types';
import type { NormalizationRule } from '../../rules/types';
import { CoreNormalizationRuleId } from '../../rules/ruleIds';
import { arraysEqualShallow, changed, cmpStr, transform, unchanged } from '../helpers';

function sortNotes(notes: readonly NoteEvent[]): NoteEvent[] {
  return [...notes].sort((a, b) => {
    if (a.startTick !== b.startTick) return a.startTick - b.startTick;
    if (a.pitch !== b.pitch) return a.pitch - b.pitch;
    return cmpStr(String(a.id), String(b.id));
  });
}

function normalizeContent(content: ClipContent): { content: ClipContent; changed: boolean } {
  if (content.kind !== 'midi' && content.kind !== 'hybrid') {
    return { content, changed: false };
  }
  const sorted = sortNotes(content.notes);
  if (arraysEqualShallow(content.notes, sorted)) {
    return { content, changed: false };
  }
  if (content.kind === 'midi') {
    return { content: { ...content, notes: sorted }, changed: true };
  }
  return { content: { ...content, notes: sorted }, changed: true };
}

export const noteSortingRule: NormalizationRule = {
  id: CoreNormalizationRuleId.NoteSorting,
  description: 'Sort notes within each MIDI/hybrid clip by startTick, pitch, id.',
  tags: ['clips', 'notes'],
  normalize(ctx: NormalizationContext) {
    const clips = ctx.document.clips;
    const transforms: NormalizationTransform[] = [];
    let any = false;
    const next: CorpusClip[] = new Array(clips.length);

    for (let i = 0; i < clips.length; i++) {
      const clip = clips[i]!;
      const result = normalizeContent(clip.content);
      if (!result.changed) {
        next[i] = clip;
        continue;
      }
      any = true;
      next[i] = { ...clip, content: result.content };
      const before =
        clip.content.kind === 'midi' || clip.content.kind === 'hybrid'
          ? clip.content.notes.map((n) => String(n.id))
          : [];
      const after =
        result.content.kind === 'midi' || result.content.kind === 'hybrid'
          ? result.content.notes.map((n) => String(n.id))
          : [];
      transforms.push(
        transform(
          this.id,
          `/clips/${i}/content/notes`,
          before,
          after,
          'Sorted notes by startTick, pitch, then id.'
        )
      );
    }

    if (!any) {
      return unchanged(ctx.document);
    }
    const doc: CorpusDocument = { ...ctx.document, clips: next };
    return changed(doc, transforms);
  },
};
