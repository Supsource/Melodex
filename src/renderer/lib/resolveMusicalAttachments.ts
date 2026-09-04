import type { MusicalPromptAttachment, ResolvedMusicalAttachment } from '@common/musicalContext';
import { resolveTimelineClipAttachment } from '@common/musicalContext';
import type { MusicProject } from '@common/types';
import { getDesktopApi, hasElectronBridge } from '@/lib/ipc';
import { createMidiNotesFromPattern, getPatternById } from '../../music/midiPatterns';

export async function resolveMusicalAttachments(
  attachments: readonly MusicalPromptAttachment[],
  project: MusicProject | null
): Promise<{ resolved: ResolvedMusicalAttachment[]; failed: MusicalPromptAttachment[] }> {
  const resolved: ResolvedMusicalAttachment[] = [];
  const failed: MusicalPromptAttachment[] = [];

  for (const attachment of attachments) {
    if (attachment.source === 'timeline') {
      const live = resolveTimelineClipAttachment(attachment, project);
      if (!live) {
        failed.push(attachment);
        continue;
      }
      resolved.push(live);
      continue;
    }

    const pack = hasElectronBridge() ? await getDesktopApi().content.midi.getClip(attachment.id) : null;
    if (pack) {
      resolved.push({
        ...attachment,
        bars: pack.clip.bars,
        notes: pack.notes.map((note) => ({ ...note }))
      });
      continue;
    }

    const pattern = getPatternById(attachment.id);
    if (pattern) {
      resolved.push({
        ...attachment,
        bars: pattern.durationBars,
        notes: createMidiNotesFromPattern(pattern, 1)
      });
      continue;
    }

    failed.push(attachment);
  }

  return { resolved, failed };
}
