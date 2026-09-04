import { FileMusic, X } from 'lucide-react';

import type { MusicalPromptAttachment } from '@common/musicalContext';

interface MusicalAttachmentChipProps {
  attachment: MusicalPromptAttachment;
  onRemove?: () => void;
}

export function MusicalAttachmentChip({ attachment, onRemove }: MusicalAttachmentChipProps) {
  const detail =
    attachment.source === 'timeline' ? 'Project clip' : 'MIDI';

  return (
    <span className="inline-flex max-w-full items-center gap-1 rounded-md border border-white/10 bg-white/[0.06] py-0.5 pl-1.5 pr-1 text-[11px] text-white/80">
      <FileMusic className="size-3 shrink-0 text-white/45" aria-hidden />
      <span className="min-w-0 truncate">{attachment.name}</span>
      <span className="shrink-0 text-white/35">· {detail}</span>
      {onRemove ? (
        <button
          type="button"
          aria-label={`Remove ${attachment.name}`}
          className="flex size-4 shrink-0 items-center justify-center rounded text-white/40 hover:bg-white/10 hover:text-white/80"
          onClick={onRemove}
        >
          <X className="size-3" />
        </button>
      ) : null}
    </span>
  );
}
