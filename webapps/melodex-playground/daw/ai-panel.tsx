"use client";

import { useEffect, useRef } from "react";
import { ArrowUp, Loader2 } from "lucide-react";

import { cn } from "@/lib/utils";
import { useProjectStore } from "@/store/project-store";

export const PLAYGROUND_SUGGESTIONS = [
  {
    label: "Dark trap beat",
    prompt: "Create a dark trap beat at 140 BPM with deep 808s",
  },
  {
    label: "Punchier drums",
    prompt: "Make the drums punchier",
  },
  {
    label: "Chorus melody",
    prompt: "Add a melody to the chorus",
  },
  {
    label: "Less repetitive piano",
    prompt: "Make the piano less repetitive",
  },
] as const;

type AiPanelProps = {
  onSend: (prompt: string) => void;
};

export function AiPanel({ onSend }: AiPanelProps) {
  const project = useProjectStore((state) => state.project);
  const draft = useProjectStore((state) => state.aiDraft);
  const setDraft = useProjectStore((state) => state.setAiDraft);
  const messages = useProjectStore((state) => state.messages);
  const status = useProjectStore((state) => state.aiStatus);
  const error = useProjectStore((state) => state.aiError);
  const busy = status === "generating" || status === "editing";
  const listRef = useRef<HTMLDivElement>(null);
  const fieldRef = useRef<HTMLTextAreaElement>(null);
  const canSend = draft.trim().length > 0 && !busy;
  const showSuggestions = messages.length === 0 && !busy;

  useEffect(() => {
    const node = listRef.current;
    if (node) node.scrollTop = node.scrollHeight;
  }, [messages, status]);

  useEffect(() => {
    const field = fieldRef.current;
    if (!field) return;
    field.style.height = "auto";
    field.style.height = `${Math.min(120, Math.max(44, field.scrollHeight))}px`;
  }, [draft]);

  function submit() {
    if (!canSend) return;
    onSend(draft.trim());
  }

  return (
    <aside className="flex h-full min-h-0 min-w-0 flex-col border-l border-[var(--panel-divider)] bg-[#141416]">
      <div className="flex h-11 shrink-0 items-center justify-between border-b border-[var(--panel-divider)] px-3">
        <span className="text-[13px] font-medium text-white/90">Copilot</span>
        <span className="text-[11px] text-white/35">{project ? "Edit" : "Generate"}</span>
      </div>
      <div ref={listRef} className="min-h-0 flex-1 overflow-y-auto px-3 py-3">
        {showSuggestions ? (
          <p className="mb-3 text-[13px] leading-5 text-white/45">Describe a song, then keep editing from here.</p>
        ) : null}
        {messages.map((message) => (
          <div
            key={message.id}
            className={cn("mb-2.5 flex", message.role === "user" ? "justify-end" : "justify-start")}
          >
            <div
              className={cn(
                "max-w-[92%] rounded-2xl px-3 py-2 text-[13px] leading-5",
                message.role === "user"
                  ? "bg-white/[0.08] text-white/90"
                  : "bg-transparent px-0.5 text-white/75"
              )}
            >
              {message.content}
            </div>
          </div>
        ))}
        {busy ? (
          <div className="flex items-center gap-2 text-[12px] text-white/45">
            <Loader2 className="size-3.5 animate-spin" />
            {status === "editing" ? "Editing…" : "Generating…"}
          </div>
        ) : null}
        {error ? <p className="mt-2 text-[12px] text-red-300">{error}</p> : null}
      </div>
      <div className="shrink-0 px-3 pb-3 pt-1">
        {showSuggestions ? (
          <div className="mb-2 flex flex-wrap gap-1.5">
            {PLAYGROUND_SUGGESTIONS.map((suggestion) => (
              <button
                key={suggestion.prompt}
                type="button"
                onClick={() => setDraft(suggestion.prompt)}
                className="rounded-full border border-white/[0.08] bg-white/[0.04] px-2.5 py-1 text-[11px] text-white/65 hover:bg-white/[0.08] hover:text-white/85"
              >
                {suggestion.label}
              </button>
            ))}
          </div>
        ) : null}
        <div className="flex items-end gap-2 rounded-2xl border border-white/[0.08] bg-black/30 px-2.5 py-2 focus-within:border-white/20">
          <textarea
            ref={fieldRef}
            value={draft}
            onChange={(event) => setDraft(event.target.value)}
            onKeyDown={(event) => {
              if (event.key === "Enter" && !event.shiftKey) {
                event.preventDefault();
                submit();
              }
            }}
            rows={1}
            disabled={busy}
            placeholder="Describe an edit…"
            className="max-h-[120px] min-h-[44px] flex-1 resize-none bg-transparent text-[13px] leading-5 text-white outline-none placeholder:text-white/30"
            aria-label="Copilot prompt"
          />
          <button
            type="button"
            onClick={submit}
            disabled={!canSend}
            className="mb-0.5 flex size-8 shrink-0 items-center justify-center rounded-full bg-[#4d9bff] text-[#08101b] hover:bg-[#5fa8ff] disabled:opacity-35"
            aria-label="Send"
          >
            <ArrowUp className="size-3.5" />
          </button>
        </div>
      </div>
    </aside>
  );
}
