import { RotateCcw, Sparkles, Wand2, X } from 'lucide-react';

import type { AIResponse, ChatMessage, GenerationStage } from '@common/types';
import { Button } from '@/components/ui/button';
import { Textarea } from '@/components/ui/textarea';

interface ChatPanelProps {
  draft: string;
  generationStage: GenerationStage;
  isBusy: boolean;
  lastAIResponse: AIResponse | null;
  messages: ChatMessage[];
  onDraftChange: (value: string) => void;
  onClose: () => void;
  onRegenerate: () => Promise<void>;
  onSend: () => Promise<void>;
  projectName?: string;
}

function statusLabel(stage: GenerationStage, isBusy: boolean): string {
  if (stage === 'error') {
    return 'Generation stopped';
  }

  if (isBusy) {
    switch (stage) {
      case 'interpreting':
        return 'Analyzing prompt';
      case 'applying':
        return 'Planning arrangement';
      case 'generating':
        return 'Generating clips';
      case 'loading_audio':
        return 'Preparing playback';
      default:
        return 'Working';
    }
  }

  return 'Ready';
}

export function ChatPanel({
  draft,
  generationStage,
  isBusy,
  lastAIResponse,
  messages,
  onDraftChange,
  onClose,
  onRegenerate,
  onSend,
  projectName
}: ChatPanelProps) {
  const latestUserPrompt = [...messages].reverse().find((message) => message.role === 'user')?.content;
  const providerLabel = lastAIResponse?.provider?.toUpperCase() ?? 'AUTO';

  return (
    <div className="flex h-full min-h-0 flex-col bg-[linear-gradient(180deg,#1c2025,#111317)]">
      <div className="border-b border-white/6 px-4 py-3">
        <div className="flex items-center justify-between gap-3">
          <div className="min-w-0">
            <div className="flex items-center gap-2 text-[10px] uppercase tracking-[0.24em] text-muted-foreground">
              <Sparkles className="size-3 text-[#9ccf74]" />
              Prompt
            </div>
            <div className="mt-1 truncate text-sm text-foreground/88">
              {projectName ?? 'New session'}
            </div>
          </div>
          <div className="flex items-center gap-2">
            <div className="rounded-md border border-white/8 bg-black/18 px-2 py-1 text-[10px] uppercase tracking-[0.18em] text-muted-foreground">
              {providerLabel}
            </div>
            <Button
              type="button"
              variant="ghost"
              size="sm"
              className="size-8 rounded-lg border border-white/8 bg-black/14 px-0 text-muted-foreground hover:bg-white/[0.06]"
              onClick={onClose}
              aria-label="Close prompt panel"
            >
              <X className="size-4" />
            </Button>
          </div>
        </div>
      </div>

      <div className="flex flex-1 flex-col px-4 py-4">
        <div className="rounded-2xl border border-white/8 bg-[#0e1115] p-3 shadow-[inset_0_1px_0_rgba(255,255,255,0.03)]">
          <Textarea
            value={draft}
            onChange={(event) => onDraftChange(event.target.value)}
            placeholder="Describe the music you want to create or change..."
            className="min-h-[180px] resize-none border-0 bg-transparent px-0 py-0 text-sm leading-6 text-foreground placeholder:text-muted-foreground/70 focus-visible:ring-0"
          />
        </div>

        <div className="mt-3 flex items-center justify-between gap-3">
          <div className="min-w-0 text-[11px] text-muted-foreground">
            {statusLabel(generationStage, isBusy)}
          </div>
          <div className="flex shrink-0 items-center gap-2">
            <Button
              type="button"
              variant="secondary"
              disabled={isBusy}
              onClick={() => void onRegenerate()}
              className="h-9 rounded-xl px-3"
            >
              <RotateCcw className="size-3.5" />
              Retry
            </Button>
            <Button
              type="button"
              disabled={isBusy || draft.trim().length === 0}
              onClick={() => void onSend()}
              className="h-9 rounded-xl px-3"
            >
              <Wand2 className="size-3.5" />
              {isBusy ? 'Generating…' : 'Generate'}
            </Button>
          </div>
        </div>

        {latestUserPrompt ? (
          <div className="mt-4 rounded-xl border border-white/7 bg-black/14 px-3 py-2">
            <div className="text-[10px] uppercase tracking-[0.18em] text-muted-foreground">
              Last prompt
            </div>
            <p className="mt-1 line-clamp-3 text-sm leading-5 text-foreground/78">
              {latestUserPrompt}
            </p>
          </div>
        ) : null}
      </div>
    </div>
  );
}
