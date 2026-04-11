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
  const providerLabel = lastAIResponse?.provider?.toUpperCase() ?? 'AUTO';
  const commandHistory = buildCommandHistory(messages);

  return (
    <div className="flex h-full min-h-0 flex-col bg-[linear-gradient(180deg,#1c2025,#111317)]">
      <div className="border-b border-white/6 px-4 py-3">
        <div className="flex items-center justify-between gap-3">
          <div className="min-w-0">
            <div className="flex items-center gap-2 text-[10px] uppercase tracking-[0.24em] text-muted-foreground">
              <Sparkles className="size-3 text-[#9ccf74]" />
              Melodex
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

      <div className="flex flex-1 min-h-0 flex-col px-4 py-4">
        <div className="rounded-2xl border border-white/8 bg-[#0e1115] p-3 shadow-[inset_0_1px_0_rgba(255,255,255,0.03)]">
          <div className="mb-3 text-[10px] uppercase tracking-[0.18em] text-muted-foreground">
            Command
          </div>
          <Textarea
            value={draft}
            onChange={(event) => onDraftChange(event.target.value)}
            placeholder="Type a music command to create or edit the arrangement..."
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
              Run Again
            </Button>
            <Button
              type="button"
              disabled={isBusy || draft.trim().length === 0}
              onClick={() => void onSend()}
              className="h-9 rounded-xl px-3"
            >
              <Wand2 className="size-3.5" />
              {isBusy ? 'Running…' : 'Run'}
            </Button>
          </div>
        </div>

        <div className="mt-4 min-h-0 flex-1 overflow-y-auto pr-1">
          <div className="space-y-3 pb-2">
            {commandHistory.map((entry) => (
              <div
                key={entry.id}
                className="rounded-2xl border border-white/8 bg-[#0d1116] px-4 py-4 shadow-[inset_0_1px_0_rgba(255,255,255,0.03)]"
              >
                {entry.prompt ? (
                  <div>
                    <div className="text-[10px] uppercase tracking-[0.18em] text-muted-foreground">
                      Prompt
                    </div>
                    <p className="mt-2 whitespace-pre-wrap text-sm leading-6 text-foreground/92">
                      {entry.prompt.content}
                    </p>
                  </div>
                ) : null}

                {entry.prompt && entry.result ? (
                  <div className="my-4 border-t border-dashed border-white/10" />
                ) : null}

                {entry.result ? (
                  <div>
                    <div className="text-[10px] uppercase tracking-[0.22em] text-[#9ccf74]">
                      Melodex
                    </div>
                    <p className="mt-2 whitespace-pre-wrap text-sm leading-6 text-foreground/92">
                      {entry.result.explanation ?? entry.result.content}
                    </p>
                    {entry.result.changes && entry.result.changes.length > 0 ? (
                      <div className="mt-4">
                        <div className="text-[11px] font-medium uppercase tracking-[0.14em] text-muted-foreground">
                          Changes
                        </div>
                        <div className="mt-2 space-y-1 text-sm leading-5 text-foreground/80">
                          {entry.result.changes.map((change, index) => (
                            <div key={`${entry.result?.id}-change-${index}`}>• {change}</div>
                          ))}
                        </div>
                      </div>
                    ) : null}
                    <div className="mt-4 space-y-1 text-[11px] leading-5 text-muted-foreground">
                      <div>Applied actions: {entry.result.actions?.length ?? 0}</div>
                      <div>Tracks modified: {formatTracks(entry.result.affectedTracks)}</div>
                      <div>Bars affected: {formatBars(entry.result.affectedBars)}</div>
                    </div>
                  </div>
                ) : null}
              </div>
            ))}
          </div>
        </div>
      </div>
    </div>
  );
}
