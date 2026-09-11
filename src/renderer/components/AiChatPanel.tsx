import { useEffect, useRef, type ReactNode } from 'react';
import { Check, ExternalLink, Loader2, Sparkles, X } from 'lucide-react';

import type { AIResponse, ChatMessage, GenerationStage, MusicProject } from '@common/types';
import { formatMeterFraction, usageMeterView } from '@common/planCatalog';
import { Button } from '@/components/ui/button';
import { MusicalAttachmentChip } from '@/components/copilot/MusicalAttachmentChip';
import { EditProposalCard } from '@/components/EditProposalCard';
import { CopilotComposer } from '@/components/CopilotComposer';
import { useAppStore } from '@/hooks/useAppStore';
import { getDesktopApi, hasElectronBridge } from '@/lib/ipc';
import { buildProposalCardSummary } from '../../music-ops/proposalSummary';
import { currentUserRequestText } from '../../music-ops/scope';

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
  onApply: () => Promise<void>;
  onDismiss: () => void;
  projectName?: string;
}

function statusLabel(stage: GenerationStage, isBusy: boolean): string {
  if (stage === 'error') {
    return 'Needs attention';
  }

  if (isBusy) {
    switch (stage) {
      case 'interpreting':
        return 'Understanding your project';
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

function isLegacyCopilotWelcome(message: ChatMessage): boolean {
  if (message.role !== 'assistant') {
    return false;
  }
  return (
    message.content.startsWith('Welcome to Melodex Studio') ||
    message.content.startsWith('Fresh canvas ready.')
  );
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
  onApply,
  onDismiss,
  projectName: _projectName
}: AiChatPanelProps) {
  const scrollRef = useRef<HTMLDivElement>(null);
  const endRef = useRef<HTMLDivElement>(null);
  const visibleMessages = messages.filter((message) => !isLegacyCopilotWelcome(message));
  const providerLabel = lastAIResponse?.provider?.toUpperCase() ?? 'AUTO';

  const copilotStreamText = useAppStore((s) => s.copilotStreamText);
  const copilotAwaitingFirstToken = useAppStore((s) => s.copilotAwaitingFirstToken);
  const copilotToolsWorking = useAppStore((s) => s.copilotToolsWorking);
  const copilotActiveToolCards = useAppStore((s) => s.copilotActiveToolCards);
  const pendingEdit = useAppStore((s) => s.pendingEdit);
  const previewPendingEdit = useAppStore((s) => s.previewPendingEdit);
  const audioState = useAppStore((s) => s.audioState);
  const entitlement = useAppStore((s) => s.entitlement);
  const meters = usageMeterView(entitlement);
  const gensLow = meters.generationsRemaining === 0;
  const editsLow = meters.editsRemaining === 0;
  const renewsLabel = meters.periodEnd
    ? new Date(meters.periodEnd).toLocaleDateString(undefined, { month: 'short', day: 'numeric' })
    : null;

  useEffect(() => {
    endRef.current?.scrollIntoView({ behavior: 'smooth', block: 'end' });
  }, [messages.length, isGenerating, copilotStreamText, copilotActiveToolCards.length]);

  return (
    <div className="flex h-full min-h-0 flex-col bg-[#141414]">
      <div className="studio-panel-header justify-between px-3">
        <div className="flex min-w-0 items-center gap-2">
          <Sparkles className="size-3.5 shrink-0 text-white/40" aria-hidden />
          <div className="min-w-0 truncate text-[10px] font-medium uppercase tracking-wider text-muted-foreground">
            {_projectName?.trim() || 'Copilot'}
          </div>
        </div>
        <button
          type="button"
          className="flex size-7 items-center justify-center rounded-none text-white/45 hover:bg-white/[0.06] hover:text-white/80"
          onClick={onClose}
          aria-label="Close Copilot panel"
        >
          <X className="size-4" />
        </button>
      </div>

      {(copilotToolsWorking || copilotAwaitingFirstToken) && isGenerating ? (
        <div className="h-0.5 w-full overflow-hidden bg-white/[0.06]">
          <div className="h-full w-full animate-pulse bg-white/35" />
        </div>
      ) : null}

      <div ref={scrollRef} className="min-h-0 flex-1 space-y-6 overflow-y-auto px-4 py-5">
        {visibleMessages.map((message) => (
          <div key={message.id} className="w-full">
            {message.role === 'user' ? (
              <div className="ml-6 rounded-none bg-white/[0.06] px-3.5 py-2.5 text-[13px] leading-relaxed text-white/90">
                {message.musicalAttachments && message.musicalAttachments.length > 0 ? (
                  <div className="mb-2 flex flex-wrap gap-1">
                    {message.musicalAttachments.map((attachment, index) => (
                      <MusicalAttachmentChip
                        key={`${attachment.source}:${attachment.id}:${index}`}
                        attachment={attachment}
                      />
                    ))}
                  </div>
                ) : null}
                <div className="whitespace-pre-wrap">{renderInlineBold(message.content)}</div>
              </div>
            ) : (
              <div className="space-y-2 text-[13px] leading-relaxed text-white/78">
              {pendingEdit && pendingEdit.messageId === message.id ? null : (
              <div className="whitespace-pre-wrap">{renderInlineBold(message.content)}</div>
              )}
              {(message.webSearchQuery || (message.webSearchResults && message.webSearchResults.length > 0) || message.webSearchError) ? (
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
              {pendingEdit && pendingEdit.messageId === message.id ? (
                <EditProposalCard
                  summary={buildProposalCardSummary(
                    currentProject ?? pendingEdit.proposedProject,
                    pendingEdit.proposedProject,
                    pendingEdit.proposal,
                    pendingEdit.mutations,
                    pendingEdit.affected,
                    currentUserRequestText(pendingEdit.prompt)
                  )}
                  verification={pendingEdit.verification}
                  status={pendingEdit.status}
                  busy={isBusy}
                  previewing={audioState.playbackMode === 'previewing_proposal'}
                  clarification={pendingEdit.proposal.clarificationQuestion ?? pendingEdit.proposal.explanation}
                  commitFailure={pendingEdit.commitFailure}
                  onAccept={() => void onApply()}
                  onReject={onDismiss}
                  onPreview={() => void previewPendingEdit()}
                  onRegenerate={() => void useAppStore.getState().sendMutationPrompt(pendingEdit.prompt)}
                />
              ) : message.projectDiffSummary && message.projectDiffSummary.length > 0 && !message.pendingApply ? (
                <div className="mt-2 rounded-lg border border-[#4d9bff]/25 bg-[#4d9bff]/[0.07] px-2.5 py-2">
                  <div className="text-[10px] font-medium uppercase tracking-[0.14em] text-[#4d9bff]/85">
                    Applied
                  </div>
                  <ul className="mt-1 list-inside list-disc space-y-0.5 text-[12px] text-white/72">
                    {message.projectDiffSummary.map((line, i) => (
                      <li key={`${message.id}-diff-${i}`}>{line}</li>
                    ))}
                  </ul>
                </div>
              ) : null}
              {message.pendingApply && !isBusy && !(pendingEdit && pendingEdit.messageId === message.id) ? (
                <div className="mt-2 flex gap-2">
                  <Button
                    type="button"
                    size="sm"
                    className="h-8 rounded-none border border-white/[0.12] bg-white/[0.08] text-[11px] text-white/90 hover:bg-white/[0.12]"
                    onClick={() => void onApply()}
                  >
                    Apply
                  </Button>
                  <Button
                    type="button"
                    variant="ghost"
                    size="sm"
                    className="h-8 rounded-none text-[11px] text-white/60 hover:text-white/85"
                    onClick={onDismiss}
                  >
                    Dismiss
                  </Button>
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
            )}
          </div>
        ))}

        {isGenerating &&
        (copilotStreamText !== null ||
          copilotAwaitingFirstToken ||
          copilotActiveToolCards.length > 0) ? (
          <div className="w-full space-y-2 text-[13px] leading-relaxed text-white/78">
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
        ) : null}

        {isGenerating &&
        copilotStreamText === null &&
        !copilotAwaitingFirstToken &&
        copilotActiveToolCards.length === 0 ? (
          <div className="flex items-center gap-2 text-[13px] text-white/45">
            <Loader2 className="size-3.5 animate-spin text-white/40" aria-hidden />
            <span>Understanding your project…</span>
          </div>
        ) : null}

        <div ref={endRef} />
      </div>

      <div className="shrink-0 border-t border-white/[0.06] px-3 py-1.5">
        <div className="flex items-center justify-between gap-2 text-[11px] text-white/45">
          <div className="min-w-0 truncate">
            <span className={gensLow ? 'text-amber-200/90' : undefined}>
              Generations {formatMeterFraction(meters.generationsRemaining, meters.generationLimit)}
            </span>
            <span className="text-white/20"> · </span>
            <span className={editsLow ? 'text-amber-200/90' : undefined}>
              Edits {formatMeterFraction(meters.editsRemaining, meters.editLimit)}
            </span>
            {renewsLabel ? (
              <>
                <span className="text-white/20"> · </span>
                <span>Renews {renewsLabel}</span>
              </>
            ) : null}
          </div>
          {hasElectronBridge() && (meters.planId === 'free' || gensLow || editsLow) ? (
            <button
              type="button"
              className="shrink-0 text-[11px] text-[#b28735] hover:text-[#d4a84a]"
              onClick={() => {
                void getDesktopApi().entitlements.manageBilling();
              }}
            >
              Upgrade
            </button>
          ) : null}
        </div>
      </div>
      <div className="shrink-0 pt-1">
        <CopilotComposer
          draft={draft}
          isBusy={isBusy}
          statusText={`${statusLabel(generationStage, isBusy)}${providerLabel !== 'AUTO' ? ` · ${providerLabel}` : ''}`}
          onDraftChange={onDraftChange}
          onSend={onSend}
          onRegenerate={onRegenerate}
        />
      </div>
    </div>
  );
}
