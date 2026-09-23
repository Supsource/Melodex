import { FileMusic, X } from 'lucide-react';

import type { MusicalPromptAttachment } from '@common/musicalContext';
import { timelineAttachmentChipLabel } from '@common/musicalContext';
import { useAppStore } from '@/hooks/useAppStore';

interface MusicalAttachmentChipProps {
  attachment: MusicalPromptAttachment;
  onRemove?: () => void;
}

export function MusicalAttachmentChip({ attachment, onRemove }: MusicalAttachmentChipProps) {
  const project = useAppStore((s) => s.currentProject);
  const label =
    attachment.source === 'timeline'
      ? timelineAttachmentChipLabel(attachment, project)
      : attachment.name;
  const prefix = attachment.source === 'timeline' ? '🎵 ' : '';

  return (
    <span className="inline-flex max-w-full items-center gap-1 rounded-md border border-white/10 bg-white/[0.06] py-0.5 pl-1.5 pr-1 text-[11px] text-white/80">
      {attachment.source === 'library' ? (
        <FileMusic className="size-3 shrink-0 text-white/45" aria-hidden />
      ) : null}
      <span className="min-w-0 truncate">{`${prefix}${label}`}</span>
      {onRemove ? (
        <button
          type="button"
          aria-label={`Remove ${label}`}
          className="flex size-4 shrink-0 items-center justify-center rounded text-white/40 hover:bg-white/10 hover:text-white/80"
          onClick={onRemove}
        >
          <X className="size-3" />
        </button>
      ) : null}
    </span>
  );
}
