import { Bot, CornerDownLeft, MessagesSquare, RotateCcw, Sparkles } from 'lucide-react';

import type { ChatMessage, GenerationStage } from '@common/types';
import { Button } from '@/components/ui/button';
import { ScrollArea } from '@/components/ui/scroll-area';
import { Separator } from '@/components/ui/separator';
import { Textarea } from '@/components/ui/textarea';
import { formatTimestamp } from '@/lib/utils';

interface ChatPanelProps {
  draft: string;
  generationStage: GenerationStage;
  isBusy: boolean;
  messages: ChatMessage[];
  onDraftChange: (value: string) => void;
  onRegenerate: () => Promise<void>;
  onSend: () => Promise<void>;
  projectName?: string;
}

function stageLabel(stage: GenerationStage): string {
  switch (stage) {
    case 'interpreting':
      return 'Interpreting';
    case 'applying':
      return 'Applying Actions';
    case 'generating':
      return 'Generating MIDI';
    case 'loading_audio':
      return 'Loading Audio';
    case 'ready':
      return 'Ready';
    case 'error':
      return 'Error';
    default:
      return 'Idle';
  }
}

export function ChatPanel({
  draft,
  generationStage,
  isBusy,
  messages,
  onDraftChange,
  onRegenerate,
  onSend,
  projectName
}: ChatPanelProps) {
  return (
    <div className="flex h-full min-h-0 flex-col bg-[linear-gradient(180deg,#212327,#17181b)]">
      <div className="border-b border-white/6 px-4 py-3">
        <div className="flex items-center justify-between gap-3">
          <div>
            <div className="flex items-center gap-2 text-[10px] uppercase tracking-[0.28em] text-muted-foreground">
              <Sparkles className="size-3 text-foreground/45" />
              AI Chat
            </div>
            <h2 className="mt-1 font-display text-[1.05rem] font-medium text-foreground">
              Composition Copilot
            </h2>
          </div>
          <div className="rounded-md border border-white/8 bg-black/18 px-2 py-1 text-[10px] uppercase tracking-[0.2em] text-muted-foreground">
            {stageLabel(generationStage)}
          </div>
        </div>

        <div className="mt-3 rounded-lg border border-white/8 bg-[#17181b] px-3 py-2">
          <div className="flex items-center gap-2 text-[10px] uppercase tracking-[0.22em] text-muted-foreground">
            <MessagesSquare className="size-3 text-foreground/50" />
            Active Context
          </div>
          <div className="mt-1 text-sm text-foreground/90">{projectName ?? 'No project loaded'}</div>
        </div>
      </div>

      <div className="min-h-0 flex-1">
        <ScrollArea className="h-full px-3 py-3">
          <div className="space-y-3">
            {messages.map((message) => {
              const isAssistant = message.role === 'assistant';

              return (
                <div
                  key={message.id}
                  className={`rounded-xl border ${
                    isAssistant
                      ? 'border-white/8 bg-[#2a2c31]'
                      : 'border-white/6 bg-[#17181b]'
                  }`}
                >
                  <div className="flex items-center justify-between border-b border-white/6 px-3 py-2">
                    <div className="flex items-center gap-2 text-[10px] uppercase tracking-[0.22em] text-muted-foreground">
                      {isAssistant ? (
                        <Bot className="size-3.5 text-foreground/60" />
                      ) : (
                        <CornerDownLeft className="size-3.5 text-foreground/60" />
                      )}
                      {isAssistant ? 'AI Music OS' : 'You'}
                    </div>
                    <span className="font-mono text-[10px] text-muted-foreground">
                      {formatTimestamp(message.createdAt)}
                    </span>
                  </div>
                  <p className="whitespace-pre-wrap px-3 py-3 text-sm leading-6 text-foreground/88">
                    {message.content}
                  </p>
                </div>
              );
            })}
          </div>
        </ScrollArea>
      </div>

      <Separator />

      <div className="space-y-3 px-4 py-3">
        <Textarea
          value={draft}
          onChange={(event) => onDraftChange(event.target.value)}
          placeholder="Create a chill lo-fi beat at 85 BPM..."
          className="min-h-[88px] rounded-lg border-white/8 bg-[#131416] px-3 py-3 text-sm text-foreground placeholder:text-muted-foreground focus-visible:border-white/20 focus-visible:ring-white/8"
        />
        <div className="flex items-end justify-between gap-3">
          <p className="max-w-[180px] text-[11px] leading-5 text-muted-foreground">
            Prompt into arrangement, clips, and playback.
          </p>
          <div className="flex items-center gap-2">
            <Button
              type="button"
              variant="secondary"
              disabled={isBusy}
              onClick={() => void onRegenerate()}
              className="rounded-md px-3"
            >
              <RotateCcw className="size-3.5" />
              Regenerate
            </Button>
            <Button
              type="button"
              disabled={isBusy || draft.trim().length === 0}
              onClick={() => void onSend()}
              className="rounded-md px-4"
            >
              Send
            </Button>
          </div>
        </div>
      </div>
    </div>
  );
}
