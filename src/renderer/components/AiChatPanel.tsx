import { useEffect, useRef, type ReactNode } from 'react';
import { Loader2, RotateCcw, Sparkles, Wand2, X } from 'lucide-react';

import type { AIResponse, ChatMessage, GenerationStage, MusicProject } from '@common/types';
import { Button } from '@/components/ui/button';

const SUGGESTED_PROMPTS = [
  'Create a chill lo-fi beat',
  'Make a cinematic orchestral track',
  'Generate a hip-hop beat at 90 BPM',
  'Create an ambient pad track',
  'Create a lo-fi beat at 85 BPM',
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
  projectName
}: AiChatPanelProps) {
  const scrollRef = useRef<HTMLDivElement>(null);
  const endRef = useRef<HTMLDivElement>(null);
  const providerLabel = lastAIResponse?.provider?.toUpperCase() ?? 'AUTO';
  const showChips = projectIsEffectivelyEmpty(currentProject) && !isGenerating;

  useEffect(() => {
    endRef.current?.scrollIntoView({ behavior: 'smooth', block: 'end' });
  }, [messages.length, isGenerating]);

  return (
    <div className="flex h-full min-h-0 flex-col bg-[#121720]">
      <div className="flex items-center justify-between border-b border-white/[0.06] px-4 py-3">
        <div className="min-w-0">
          <div className="flex items-center gap-2 text-[10px] uppercase tracking-[0.24em] text-muted-foreground/70">
            <Sparkles className="size-3 text-[#4d9bff]" />
            Copilot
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
            aria-label="Close Copilot panel"
          >
            <X className="size-4" />
          </Button>
        </div>
      </div>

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

        {isGenerating ? (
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
                className="rounded-full border border-white/[0.1] bg-black/35 px-3 py-1.5 text-left text-[11px] text-white/75 transition-colors hover:border-[#4d9bff]/40 hover:bg-[#4d9bff]/10 disabled:opacity-40"
              >
                {label}
              </button>
            ))}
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
            placeholder="Ask Copilot to create, edit, or control playback…"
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
                Send
              </Button>
            </div>
          </div>
        </div>
      </div>
    </div>
  );
}
