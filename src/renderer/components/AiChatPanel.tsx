import { useEffect, useRef, type ReactNode } from 'react';
import { Check, ExternalLink, Loader2, RotateCcw, Wand2, X } from 'lucide-react';

import type { AIResponse, ChatMessage, GenerationStage, MusicProject } from '@common/types';
import { Button } from '@/components/ui/button';
import { useAppStore } from '@/hooks/useAppStore';

const SUGGESTED_PROMPTS = [
  'Add bass to the verse',
  'Make the chorus more energetic',
  'Generate chord progression in C major',
  'Create a chill lo-fi beat',
  'Make the chorus more intense'
];

interface AiChatPanelProps {
  draft: string;
  generationStage: GenerationStage;
  isBusy: boolean;
  isGenerating: boolean;
  lastAIResponse: AIResponse | null;
  messages: ChatMessage[];
  currentProject: MusicProject | null;
  onDraftChange: (value: string) => void;
  onClose: () => void;
  onRegenerate: () => Promise<void>;
  onSend: () => Promise<void>;
  onRetryPrompt: (prompt: string) => Promise<void>;
  projectName?: string;
}

function statusLabel(stage: GenerationStage, isBusy: boolean): string {
  if (stage === 'error') {
    return 'Needs attention';
  }

  if (isBusy) {
    switch (stage) {
      case 'interpreting':
        return 'Understanding request';
      case 'applying':
        return 'Updating project';
      case 'generating':
        return 'Generating MIDI';
      case 'loading_audio':
        return 'Preparing audio';
      default:
        return 'Working';
    }
  }

  return 'Ready';
}

function renderInlineBold(text: string): ReactNode {
  const parts = text.split(/(\*\*.+?\*\*)/g);
  return parts.map((part, index) => {
    const bold = part.match(/^\*\*(.+)\*\*$/);
    if (bold?.[1]) {
      return (
        <strong key={index} className="font-semibold text-white/90">
          {bold[1]}
        </strong>
      );
    }
    return part;
  });
}

function projectIsEffectivelyEmpty(project: MusicProject | null): boolean {
  if (!project) {
    return true;
  }
  return project.tracks.length === 0;
}

export function AiChatPanel({
  draft,
  generationStage,
  isBusy,
  isGenerating,
  lastAIResponse,
  messages,
  currentProject,
  onDraftChange,
  onClose,
  onRegenerate,
  onSend,
  onRetryPrompt,
  projectName: _projectName
}: AiChatPanelProps) {
  const scrollRef = useRef<HTMLDivElement>(null);
  const endRef = useRef<HTMLDivElement>(null);
  const providerLabel = lastAIResponse?.provider?.toUpperCase() ?? 'AUTO';
  const showChips = projectIsEffectivelyEmpty(currentProject) && !isGenerating;

  const copilotStreamText = useAppStore((s) => s.copilotStreamText);
  const copilotAwaitingFirstToken = useAppStore((s) => s.copilotAwaitingFirstToken);
  const copilotToolsWorking = useAppStore((s) => s.copilotToolsWorking);
  const copilotActiveToolCards = useAppStore((s) => s.copilotActiveToolCards);

  useEffect(() => {
    endRef.current?.scrollIntoView({ behavior: 'smooth', block: 'end' });
  }, [messages.length, isGenerating, copilotStreamText, copilotActiveToolCards.length]);

  return (
    <div className="flex h-full min-h-0 flex-col bg-[#1a1a1e]">
      <div className="flex shrink-0 border-b border-white/[0.07]">
        <button
          type="button"
          className="flex-1 px-3 py-2 text-[10px] font-semibold uppercase tracking-[0.16em] text-white/35"
          disabled
          title="Use the left inspector for clip/track details"
        >
          Inspector
        </button>
        <button
          type="button"
          className="flex-1 border-b-2 border-white/80 px-3 py-2 text-[10px] font-semibold uppercase tracking-[0.16em] text-white"
        >
          Assistant
        </button>
        <Button
          type="button"
          variant="ghost"
          size="sm"
          className="size-8 shrink-0 rounded-none border-l border-white/[0.07] px-0 text-muted-foreground/70 hover:bg-white/[0.06]"
          onClick={onClose}
          aria-label="Close Copilot panel"
        >
          <X className="size-4" />
        </Button>
      </div>

      <div className="border-b border-white/[0.06] px-4 py-3">
        <div className="text-[13px] font-medium text-white/90">Welcome to your Copilot</div>
        <p className="mt-1 text-[11px] leading-relaxed text-muted-foreground">
          Ask for arrangement changes, new parts, or mix tweaks — Melodex can edit the project for you.
        </p>
      </div>

      {(copilotToolsWorking || copilotAwaitingFirstToken) && isGenerating ? (
        <div className="border-b border-white/[0.06] px-4 pb-3 pt-0">
          <div className="mb-1.5 text-[10px] uppercase tracking-[0.2em] text-muted-foreground/55">
            Working on your project…
          </div>
          <div className="h-1 overflow-hidden rounded-full bg-white/[0.06]">
            <div className="h-full w-full animate-pulse rounded-full bg-[#4d9bff]/55" />
          </div>
        </div>
      ) : null}

      <div ref={scrollRef} className="min-h-0 flex-1 space-y-4 overflow-y-auto px-4 py-4">
        {messages.map((message) => (
          <div
            key={message.id}
            className={`flex ${message.role === 'user' ? 'justify-end' : 'justify-start'}`}
          >
            <div
              className={`max-w-[95%] space-y-2 rounded-xl px-3.5 py-2.5 text-[13px] leading-relaxed ${
                message.role === 'user'
                  ? 'bg-[#1e2a3a] text-white/88'
                  : 'border border-white/[0.08] bg-black/28 text-white/70'
              }`}
            >
              <div className="text-[10px] uppercase tracking-[0.18em] text-muted-foreground/55">
                {message.role === 'user' ? 'You' : 'Melodex'}
              </div>
              <div className="whitespace-pre-wrap">{renderInlineBold(message.content)}</div>
              {message.role === 'user' &&
              (message.webSearchQuery || (message.webSearchResults && message.webSearchResults.length > 0) || message.webSearchError) ? (
                <div className="mt-2 space-y-1.5 rounded-lg border border-[#4d9bff]/20 bg-[#4d9bff]/[0.05] p-2">
                  <div className="text-[10px] font-medium uppercase tracking-[0.14em] text-[#4d9bff]/85">
                    Web{message.webSearchQuery ? ` · ${message.webSearchQuery}` : ''}
                  </div>
                  {message.webSearchError ? (
                    <div className="text-[12px] text-amber-100/85">{message.webSearchError}</div>
                  ) : null}
                  {(message.webSearchResults ?? []).map((hit, i) => (
                    <details
                      key={`${message.id}-web-${i}-${hit.url}`}
                      className="group rounded-md border border-white/[0.08] bg-black/35"
                    >
                      <summary className="flex cursor-pointer list-none items-center gap-1.5 px-2.5 py-1.5 text-[12px] font-medium text-white/88 [&::-webkit-details-marker]:hidden">
                        <span
                          className="inline-flex size-5 shrink-0 items-center justify-center text-[11px] text-white/35 transition-transform duration-150 ease-out group-open:rotate-90"
                          aria-hidden
                        >
                          ▸
                        </span>
                        <span className="min-w-0 flex-1 leading-snug">{hit.title || 'Result'}</span>
                      </summary>
                      <div className="space-y-2 border-t border-white/[0.06] px-2.5 pb-2 pt-1.5 text-[12px] leading-snug text-white/65">
                        {hit.snippet ? <p>{hit.snippet}</p> : null}
                        {hit.url ? (
                          <a
                            href={hit.url}
                            target="_blank"
                            rel="noopener noreferrer"
                            className="inline-flex items-center gap-1 text-[#4d9bff] hover:text-[#78b4ff]"
                          >
                            <ExternalLink className="size-3.5 shrink-0" aria-hidden />
                            Open in browser
                          </a>
                        ) : null}
                      </div>
                    </details>
                  ))}
                </div>
              ) : null}
              {message.copilotToolCards && message.copilotToolCards.length > 0 ? (
                <div className="mt-2 space-y-1.5">
                  {message.copilotToolCards.map((card) => (
                    <div
                      key={card.id}
                      className="flex items-center gap-2 rounded-lg border border-white/[0.08] bg-black/25 px-2.5 py-1.5 text-[12px] text-white/78"
                    >
                      <span className="shrink-0" aria-hidden>
                        {card.status === 'running' ? '⚡' : ''}
                      </span>
                      <span className="min-w-0 flex-1">
                        {card.status === 'running' ? `Running: ${card.label}` : card.label}
                      </span>
                      {card.status === 'running' ? (
                        <Loader2 className="size-3.5 shrink-0 animate-spin text-[#4d9bff]" aria-hidden />
                      ) : card.status === 'error' ? (
                        <span className="shrink-0 text-amber-400" aria-label="Error">
                          !
                        </span>
                      ) : (
                        <Check className="size-3.5 shrink-0 text-emerald-400" aria-hidden />
                      )}
                    </div>
                  ))}
                </div>
              ) : null}
              {message.projectDiffSummary && message.projectDiffSummary.length > 0 ? (
                <div className="mt-2 rounded-lg border border-[#4d9bff]/25 bg-[#4d9bff]/[0.07] px-2.5 py-2">
                  <div className="text-[10px] font-medium uppercase tracking-[0.14em] text-[#4d9bff]/85">
                    Project diff
                  </div>
                  <ul className="mt-1 list-inside list-disc space-y-0.5 text-[12px] text-white/72">
                    {message.projectDiffSummary.map((line, i) => (
                      <li key={`${message.id}-diff-${i}`}>{line}</li>
                    ))}
                  </ul>
                </div>
              ) : null}
              {message.changes && message.changes.length > 0 && !message.projectDiffSummary ? (
                <div className="space-y-0.5 text-[12px] text-white/60">
                  {message.changes.map((c, i) => (
                    <div key={`${message.id}-chg-${i}`}>Δ {c}</div>
                  ))}
                </div>
              ) : null}
              {message.copilotError ? (
                <div className="mt-2 rounded-lg border border-amber-500/30 bg-amber-500/[0.08] px-2.5 py-2 text-[12px] text-amber-100/90">
                  {message.copilotError.failedTrackName ? (
                    <div className="font-medium">
                      Track “{message.copilotError.failedTrackName}” could not be generated.
                    </div>
                  ) : null}
                  <div className="mt-1 text-white/75">{message.copilotError.message}</div>
                  {message.copilotError.retryable &&
                  message.copilotError.retryPrompt &&
                  !isBusy ? (
                    <Button
                      type="button"
                      variant="ghost"
                      size="sm"
                      className="mt-2 h-8 border border-white/[0.12] bg-black/30 text-[11px] text-white/85 hover:bg-white/[0.08]"
                      onClick={() => void onRetryPrompt(message.copilotError!.retryPrompt!)}
                    >
                      Retry generation
                    </Button>
                  ) : null}
                </div>
              ) : null}
            </div>
          </div>
        ))}

        {isGenerating &&
        (copilotStreamText !== null ||
          copilotAwaitingFirstToken ||
          copilotActiveToolCards.length > 0) ? (
          <div className="flex justify-start">
            <div className="max-w-[95%] space-y-2 rounded-xl border border-white/[0.08] bg-black/28 px-3.5 py-2.5 text-[13px] leading-relaxed text-white/70">
              <div className="text-[10px] uppercase tracking-[0.18em] text-muted-foreground/55">Melodex</div>
              <div className="min-h-[1.25rem] whitespace-pre-wrap">
                {copilotAwaitingFirstToken && !copilotStreamText ? (
                  <span className="inline-flex items-center gap-1" aria-label="Copilot is typing">
                    <span className="inline-block size-1.5 animate-bounce rounded-full bg-white/45 [animation-delay:-0.15s]" />
                    <span className="inline-block size-1.5 animate-bounce rounded-full bg-white/45 [animation-delay:-0.075s]" />
                    <span className="inline-block size-1.5 animate-bounce rounded-full bg-white/45" />
                  </span>
                ) : (
                  renderInlineBold(copilotStreamText ?? '')
                )}
              </div>
              {copilotActiveToolCards.length > 0 ? (
                <div className="space-y-1.5">
                  {copilotActiveToolCards.map((card) => (
                    <div
                      key={`live-${card.id}`}
                      className="flex items-center gap-2 rounded-lg border border-[#4d9bff]/20 bg-[#4d9bff]/[0.06] px-2.5 py-1.5 text-[12px] text-white/80"
                    >
                      <span className="shrink-0" aria-hidden>
                        ⚡
                      </span>
                      <span className="min-w-0 flex-1">
                        {card.status === 'running' ? `Running: ${card.label}` : card.label}
                      </span>
                      {card.status === 'running' ? (
                        <Loader2 className="size-3.5 shrink-0 animate-spin text-[#4d9bff]" aria-hidden />
                      ) : card.status === 'error' ? (
                        <span className="shrink-0 text-amber-400">!</span>
                      ) : (
                        <Check className="size-3.5 shrink-0 text-emerald-400" aria-hidden />
                      )}
                    </div>
                  ))}
                </div>
              ) : null}
            </div>
          </div>
        ) : null}

        {isGenerating &&
        copilotStreamText === null &&
        !copilotAwaitingFirstToken &&
        copilotActiveToolCards.length === 0 ? (
          <div className="flex justify-start">
            <div className="flex items-center gap-2 rounded-xl border border-white/[0.08] bg-black/28 px-3.5 py-2.5 text-[12px] text-white/55">
              <Loader2 className="size-4 animate-spin text-[#4d9bff]" aria-hidden />
              <span>Melodex is thinking…</span>
            </div>
          </div>
        ) : null}

        <div ref={endRef} />
      </div>

      <div className="border-t border-white/[0.06] px-4 py-3">
        {showChips ? (
          <div className="mb-3 flex flex-wrap gap-2">
            {SUGGESTED_PROMPTS.map((label) => (
              <button
                key={label}
                type="button"
                disabled={isBusy}
                onClick={() => void onRetryPrompt(label)}
                className="rounded-full border border-white/[0.1] bg-black/35 px-3 py-1.5 text-left text-[11px] text-white/75 transition-colors hover:border-emerald-400/40 hover:bg-emerald-500/10 disabled:opacity-40"
              >
                {label}
              </button>
            ))}
          </div>
        ) : null}
        {currentProject ? (
          <div className="mb-3 rounded-md border border-white/[0.07] bg-black/25 px-3 py-2 text-[11px] text-white/60">
            <div className="mb-1 text-[9px] uppercase tracking-[0.14em] text-white/35">Project notes</div>
            <div className="flex flex-wrap gap-x-3 gap-y-1 font-mono tabular-nums">
              <span>{currentProject.bpm} BPM</span>
              <span>{currentProject.timeSignature}</span>
              <span>{currentProject.key}</span>
            </div>
          </div>
        ) : null}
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
            placeholder="Ask Copilot anything..."
            className="min-h-[72px] w-full resize-none rounded-md border border-white/[0.08] bg-black/35 px-3 py-2.5 text-[13px] leading-relaxed text-white/85 placeholder:text-white/30 focus:border-white/[0.15] focus:outline-none focus:ring-0"
          />

          <div className="flex items-center justify-between gap-3">
            <div className="min-w-0 text-[11px] text-muted-foreground/60">
              {statusLabel(generationStage, isBusy)}
              {providerLabel !== 'AUTO' ? ` · ${providerLabel}` : ''}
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
                className="h-8 rounded-md bg-emerald-500/90 px-4 text-[11px] font-medium text-black hover:bg-emerald-400"
              >
                <Wand2 className="mr-1.5 size-3" />
                Send
              </Button>
            </div>
          </div>
        </div>
      </div>
    </div>
  );
}
