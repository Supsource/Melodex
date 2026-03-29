import { Bot, CornerDownLeft, Sparkles } from 'lucide-react';

import type { ChatMessage } from '@common/types';
import { Button } from '@/components/ui/button';
import { ScrollArea } from '@/components/ui/scroll-area';
import { Separator } from '@/components/ui/separator';
import { Textarea } from '@/components/ui/textarea';
import { formatTimestamp } from '@/lib/utils';

interface ChatPanelProps {
  draft: string;
  isBusy: boolean;
  messages: ChatMessage[];
  onDraftChange: (value: string) => void;
  onSend: () => Promise<void>;
  projectName?: string;
}

export function ChatPanel({
  draft,
  isBusy,
  messages,
  onDraftChange,
  onSend,
  projectName
}: ChatPanelProps) {
  return (
    <div className="flex h-full min-h-0 flex-col">
      <div className="flex items-start justify-between gap-3 px-5 py-4">
        <div>
          <div className="flex items-center gap-2 text-[11px] uppercase tracking-[0.3em] text-muted-foreground">
            <Sparkles className="size-3.5 text-accent" />
            AI Chat
          </div>
          <h2 className="mt-2 font-display text-lg font-medium text-foreground">Composition Copilot</h2>
        </div>
        <div className="rounded-full border border-white/8 bg-muted px-2.5 py-1 text-[10px] uppercase tracking-[0.24em] text-muted-foreground">
          Context aware
        </div>
      </div>

      <Separator className="mx-5" />

      <ScrollArea className="min-h-0 flex-1 px-3">
        <div className="space-y-3 px-2 py-4">
          {messages.map((message) => {
            const isAssistant = message.role === 'assistant';

            return (
              <div
                key={message.id}
                className={`rounded-2xl border px-3.5 py-3 ${
                  isAssistant
                    ? 'border-accent/25 bg-[linear-gradient(180deg,rgba(125,92,255,0.16),rgba(255,255,255,0.02))]'
                    : 'border-white/8 bg-white/[0.03]'
                }`}
              >
                <div className="mb-2 flex items-center justify-between gap-3">
                  <div className="flex items-center gap-2 text-[11px] uppercase tracking-[0.24em] text-muted-foreground">
                    {isAssistant ? (
                      <Bot className="size-3.5 text-accent-secondary" />
                    ) : (
                      <CornerDownLeft className="size-3.5 text-foreground/75" />
                    )}
                    {isAssistant ? 'AI Music OS' : 'You'}
                  </div>
                  <span className="font-mono text-[10px] text-muted-foreground">
                    {formatTimestamp(message.createdAt)}
                  </span>
                </div>
                <p className="whitespace-pre-wrap text-sm leading-6 text-foreground/92">{message.content}</p>
              </div>
            );
          })}
        </div>
      </ScrollArea>

      <div className="border-t border-white/8 px-4 py-4">
        <form
          className="space-y-3"
          onSubmit={(event) => {
            event.preventDefault();
            void onSend();
          }}
        >
          <Textarea
            value={draft}
            onChange={(event) => onDraftChange(event.target.value)}
            placeholder="Describe the mood, genre, or edit you want..."
            className="rounded-2xl border-white/8 bg-black/20 px-4 text-sm text-foreground placeholder:text-muted-foreground focus-visible:border-accent/40 focus-visible:ring-accent/20"
          />
          <div className="flex items-center justify-between gap-3">
            <p className="text-xs leading-5 text-muted-foreground">
              {projectName
                ? `Project context armed for ${projectName}. Audio generation and timeline edits can plug into this real project next.`
                : 'Prompt-aware layout is ready. Create or open a project to attach timeline and track context.'}
            </p>
            <Button
              type="submit"
              disabled={isBusy || draft.trim().length === 0}
              className="rounded-full px-4"
            >
              Send
            </Button>
          </div>
        </form>
      </div>
    </div>
  );
}
