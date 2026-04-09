import { Bot, CornerDownLeft, MessagesSquare, RotateCcw, Sparkles } from 'lucide-react';

import type { AIResponse, ChatMessage, GenerationStage } from '@common/types';
import { Button } from '@/components/ui/button';
import { ScrollArea } from '@/components/ui/scroll-area';
import { Separator } from '@/components/ui/separator';
import { Textarea } from '@/components/ui/textarea';
import { StyleMutationPanel } from '@/components/StyleMutationPanel';
import { formatTimestamp } from '@/lib/utils';

interface ChatPanelProps {
  draft: string;
  generationStage: GenerationStage;
  isBusy: boolean;
  lastAIResponse: AIResponse | null;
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
  lastAIResponse,
  messages,
  onDraftChange,
  onRegenerate,
  onSend,
  projectName
}: ChatPanelProps) {
  const showPromptTips = messages.length <= 1;
  const providerLabel = lastAIResponse
    ? `${lastAIResponse.provider}${lastAIResponse.model ? ` (${lastAIResponse.model})` : ''}`
    : 'auto';
  const fallbackHint = lastAIResponse?.provider === 'fallback'
    ? lastAIResponse.warnings?.[0] ?? 'No AI key found. Add GEMINI_API_KEY to enable Gemini 2.5 Flash.'
    : null;
  const providerHint = !lastAIResponse
    ? 'Provider will switch to Gemini automatically when GEMINI_API_KEY is available.'
    : null;

  return (
    <div className="flex h-full min-h-0 flex-col bg-[linear-gradient(180deg,#1d1f23,#131418)]">
      <div className="border-b border-white/7 px-4 py-3">
        <div className="flex flex-wrap items-center justify-between gap-3">
          <div className="min-w-0">
            <div className="flex items-center gap-2 text-[10px] uppercase tracking-[0.28em] text-muted-foreground">
              <Sparkles className="size-3 text-foreground/45" />
              AI Dock
            </div>
            <div className="mt-1 flex flex-wrap items-center gap-2">
              <h2 className="font-display text-[1rem] font-medium text-foreground">
                Composition Terminal
              </h2>
              <div className="rounded-md border border-white/8 bg-black/18 px-2 py-1 text-[10px] uppercase tracking-[0.2em] text-muted-foreground">
                {stageLabel(generationStage)}
              </div>
              <div className="rounded-md border border-[#8cb45b]/15 bg-[#8cb45b]/8 px-2 py-1 text-[10px] uppercase tracking-[0.2em] text-[#b8d296]">
                Provider: {providerLabel}
              </div>
            </div>
            {fallbackHint || providerHint ? (
              <div className="mt-2 text-[11px] leading-5 text-[#c7b27f]">
                {fallbackHint ?? providerHint}
              </div>
            ) : null}
          </div>

          <div className="flex flex-wrap items-center gap-2">
            <div className="rounded-md border border-white/8 bg-[#16181b] px-3 py-1.5">
              <div className="flex items-center gap-2 text-[10px] uppercase tracking-[0.22em] text-muted-foreground">
                <MessagesSquare className="size-3 text-foreground/50" />
                Context
              </div>
              <div className="mt-1 max-w-[280px] truncate text-sm text-foreground/90">
                {projectName ?? 'No project loaded'}
              </div>
            </div>

            <Button
              type="button"
              variant="secondary"
              disabled={isBusy}
              onClick={() => void onRegenerate()}
              className="h-9 rounded-md px-3"
            >
              <RotateCcw className="size-3.5" />
              Regenerate
            </Button>
          </div>
        </div>
      </div>

      <div className="min-h-0 flex-1">
        <ScrollArea className="h-full">
          <div className="space-y-3 px-4 py-4">
            {showPromptTips ? (
              <div className="rounded-lg border border-white/8 bg-[#17191d] p-4">
                <div className="text-[10px] uppercase tracking-[0.24em] text-muted-foreground">
                  Quick Start Tips
                </div>
                <div className="mt-3 space-y-2 text-sm leading-6 text-foreground/84">
                  <p>Try prompts like “Create a chill lo-fi beat at 85 BPM with jazzy chords.”</p>
                  <p>Then iterate with edits like “make the drums punchier” or “add strings in the chorus.”</p>
                  <p>Use `Space` for play/pause, `Cmd/Ctrl+Z` for undo, and export stems when the arrangement feels right.</p>
                </div>
              </div>
            ) : null}
            {messages.map((message) => {
              const isAssistant = message.role === 'assistant';

              return (
                <div
                  key={message.id}
                  className={`max-w-[min(920px,100%)] rounded-lg border ${isAssistant
                    ? 'border-white/8 bg-[#24262a]'
                    : 'border-white/6 bg-[#15171a]'
                    }`}
                >
                  <div className="flex items-center justify-between border-b border-white/6 px-3 py-2">
                    <div className="flex items-center gap-2 text-[10px] uppercase tracking-[0.22em] text-muted-foreground">
                      {isAssistant ? (
                        <Bot className="size-3.5 text-foreground/60" />
                      ) : (
                        <CornerDownLeft className="size-3.5 text-foreground/60" />
                      )}
                      {isAssistant ? 'Melodex Studio' : 'You'}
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

      <div className="border-t border-white/4 bg-[#121316] px-4 py-3">
        <div className="flex items-end gap-3">
          <div className="min-w-0 flex-1">
            <div className="mb-2 text-[10px] uppercase tracking-[0.22em] text-muted-foreground">
              Prompt
            </div>
            <Textarea
              value={draft}
              onChange={(event) => onDraftChange(event.target.value)}
              placeholder="Create a chill lo-fi beat at 85 BPM with jazzy chords..."
              className="min-h-[82px] rounded-md border-white/8 bg-[#0f1012] px-3 py-3 text-sm text-foreground placeholder:text-muted-foreground focus-visible:border-white/18 focus-visible:ring-white/8"
            />
          </div>

          <div className="flex shrink-0 flex-col items-end gap-2">
            <div className="max-w-[200px] text-right text-[11px] leading-5 text-muted-foreground">
              {isBusy ? 'Working through interpretation, generation, and playback setup…' : 'Prompt into arrangement, clips, and playback.'}
            </div>
            <Button
              type="button"
              disabled={isBusy || draft.trim().length === 0}
              onClick={() => void onSend()}
              className="h-10 rounded-md px-5"
            >
              {isBusy ? 'Working…' : 'Send'}
            </Button>
          </div>
        </div>
        <div className="mt-2.5 border-t border-white/5 pt-2.5">
          <StyleMutationPanel />
        </div>
      </div>
    </div>
  );
}
