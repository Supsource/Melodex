import { useEffect, useRef } from 'react';
import { RotateCcw, Sparkles, Wand2, X } from 'lucide-react';

import type { AIResponse, ChatMessage, GenerationStage } from '@common/types';
import { Button } from '@/components/ui/button';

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

interface CommandHistoryEntry {
  id: string;
  prompt?: ChatMessage;
  result?: ChatMessage;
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

function formatTracks(tracks: string[] | undefined): string {
  if (!tracks || tracks.length === 0) {
    return 'None';
  }

  return tracks.join(', ');
}

function formatBars(bars: number[] | undefined): string {
  if (!bars || bars.length === 0) {
    return 'Not specified';
  }

  const ranges: string[] = [];
  let start = bars[0] ?? 0;
  let previous = bars[0] ?? 0;

  for (let index = 1; index < bars.length; index += 1) {
    const current = bars[index];

    if (current === undefined) {
      continue;
    }

    if (current === previous + 1) {
      previous = current;
      continue;
    }

    ranges.push(start === previous ? `${start}` : `${start}-${previous}`);
    start = current;
    previous = current;
  }

  ranges.push(start === previous ? `${start}` : `${start}-${previous}`);
  return ranges.join(', ');
}

function buildCommandHistory(messages: ChatMessage[]): CommandHistoryEntry[] {
  const history: CommandHistoryEntry[] = [];
  let currentEntry: CommandHistoryEntry | null = null;

  for (const message of messages) {
    if (message.role === 'user') {
      currentEntry = {
        id: `${message.id}-command`,
        prompt: message
      };
      history.push(currentEntry);
      continue;
    }

    if (currentEntry && !currentEntry.result) {
      currentEntry.result = message;
      continue;
    }

    history.push({
      id: `${message.id}-result`,
      result: message
    });
    currentEntry = null;
  }

  return history;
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
  const historyRef = useRef<HTMLDivElement>(null);
  const providerLabel = lastAIResponse?.provider?.toUpperCase() ?? 'AUTO';
  const commandHistory = buildCommandHistory(messages).slice().reverse();

  useEffect(() => {
    if (historyRef.current) {
      historyRef.current.scrollTop = 0;
    }
  }, [messages.length]);

  return (
    <div className="flex h-full min-h-0 flex-col bg-[#121720]">
      <div className="flex items-center justify-between border-b border-white/[0.06] px-4 py-3">
        <div className="min-w-0">
          <div className="flex items-center gap-2 text-[10px] uppercase tracking-[0.24em] text-muted-foreground/70">
            <Sparkles className="size-3 text-[#4d9bff]" />
            Melodex
          </div>
          <div className="mt-1 truncate text-sm text-foreground/88">
            {projectName ?? 'New session'}
          </div>
        </div>
        <div className="flex items-center gap-2">
          <div className="rounded border border-white/[0.08] bg-black/20 px-2 py-1 text-[10px] uppercase tracking-[0.18em] text-muted-foreground/70">
            {providerLabel}
          </div>
          <Button
            type="button"
            variant="ghost"
            size="sm"
            className="size-8 rounded-lg border border-white/[0.08] bg-black/20 px-0 text-muted-foreground/70 hover:bg-white/[0.06]"
            onClick={onClose}
            aria-label="Close prompt panel"
          >
            <X className="size-4" />
          </Button>
        </div>
      </div>

      <div 
        ref={historyRef}
        className="min-h-0 flex-1 space-y-5 overflow-y-auto px-4 py-4"
      >
        {commandHistory.map((entry) => (
          <div key={entry.id} className="space-y-3">
            {entry.prompt ? (
              <div className="space-y-1">
                <div className="text-[10px] uppercase tracking-[0.18em] text-muted-foreground/50">
                  Prompt
                </div>
                <p className="whitespace-pre-wrap text-[13px] font-medium leading-relaxed text-white/85">
                  {entry.prompt.content}
                </p>
              </div>
            ) : null}

            {entry.result ? (
              <div className="space-y-3">
                <div className="h-px bg-white/[0.08]" />
                <div className="text-[10px] uppercase tracking-[0.22em] text-[#4d9bff]/80">
                  Melodex
                </div>
                <p className="whitespace-pre-wrap text-[13px] leading-relaxed text-white/65">
                  {entry.result.explanation ?? entry.result.content}
                </p>
                {entry.result.thinkingSummary ? (
                  <div className="rounded-md border border-white/[0.08] bg-black/25 px-2.5 py-2">
                    <div className="text-[10px] font-medium uppercase tracking-[0.14em] text-muted-foreground/65">
                      What the AI decided
                    </div>
                    <p className="mt-1 text-[12px] leading-relaxed text-white/72">
                      {entry.result.thinkingSummary}
                    </p>
                  </div>
                ) : null}
                {entry.result.changes && entry.result.changes.length > 0 && (
                  <div className="space-y-1.5 pt-1">
                    <div className="text-[11px] font-medium uppercase tracking-[0.14em] text-muted-foreground/60">
                      Changes
                    </div>
                    <div className="space-y-0.5 text-[12px] leading-relaxed text-white/60">
                      {entry.result.changes.map((change, index) => (
                        <div key={`${entry.result?.id}-change-${index}`}>{`Δ ${change}`}</div>
                      ))}
                    </div>
                  </div>
                )}
                <div className="space-y-0.5 text-[11px] leading-relaxed text-muted-foreground/50">
                  <div>Applied actions: {entry.result.actions?.length ?? 0}</div>
                  <div>Tracks: {formatTracks(entry.result.affectedTracks)}</div>
                  <div>Bars: {formatBars(entry.result.affectedBars)}</div>
                </div>
              </div>
            ) : null}
          </div>
        ))}
      </div>

      <div className="border-t border-white/[0.06] px-4 py-3">
        <div className="flex flex-col gap-3">
          <textarea
            value={draft}
            onChange={(event) => onDraftChange(event.target.value)}
            onKeyDown={(event) => {
              if (event.key === 'Enter' && !event.shiftKey && draft.trim().length > 0 && !isBusy) {
                event.preventDefault();
                void onSend();
              }
            }}
            placeholder="Type a music command..."
            className="min-h-[80px] w-full resize-none rounded-md border border-white/[0.08] bg-black/35 px-3 py-2.5 text-[13px] leading-relaxed text-white/85 placeholder:text-white/30 focus:border-white/[0.15] focus:outline-none focus:ring-0"
          />
          
          <div className="flex items-center justify-between gap-3">
            <div className="min-w-0 text-[11px] text-muted-foreground/60">
              {statusLabel(generationStage, isBusy)}
            </div>
            <div className="flex shrink-0 items-center gap-2">
              <Button
                type="button"
                variant="ghost"
                size="sm"
                disabled={isBusy}
                onClick={() => void onRegenerate()}
                className="h-8 rounded-md border border-white/[0.08] bg-black/20 px-3 text-[11px] text-muted-foreground/70 hover:bg-white/[0.06]"
              >
                <RotateCcw className="mr-1.5 size-3" />
                Again
              </Button>
              <Button
                type="button"
                disabled={isBusy || draft.trim().length === 0}
                onClick={() => void onSend()}
                className="h-8 rounded-md bg-[#4d9bff] px-4 text-[11px] font-medium text-[#08101b] hover:bg-[#5fa8ff]"
              >
                <Wand2 className="mr-1.5 size-3" />
                Run
              </Button>
            </div>
          </div>
        </div>
      </div>
    </div>
  );
}
