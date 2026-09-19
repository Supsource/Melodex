"use client";

import { useEffect, useRef } from "react";
import { ArrowUp, Loader2 } from "lucide-react";

import { cn } from "@/lib/utils";
import { useProjectStore } from "@/store/project-store";

export const PLAYGROUND_SUGGESTIONS = [
  "Create a dark trap beat at 140 BPM with deep 808s",
  "Make the drums punchier",
  "Add a melody to the chorus",
  "Make the piano less repetitive",
];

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
  const canSend = draft.trim().length > 0 && !busy;

  useEffect(() => {
    const node = listRef.current;
    if (node) node.scrollTop = node.scrollHeight;
  }, [messages, status]);

  function submit() {
    if (!canSend) return;
    onSend(draft.trim());
  }

  return (
    <aside className="flex h-full min-h-0 min-w-0 flex-col border-l border-[var(--panel-divider)] bg-[#161618]">
      <div className="flex h-[var(--studio-panel-header-h)] shrink-0 items-center border-b border-[var(--panel-divider)] px-3 text-[10px] font-medium uppercase tracking-[0.16em] text-white/45">
        Copilot
        <span className="ml-auto normal-case tracking-normal text-white/30">{project ? "Edit" : "Generate"}</span>
      </div>
      <div ref={listRef} className="min-h-0 flex-1 overflow-y-auto px-3 py-3">
        {messages.length === 0 && !busy ? (
          <p className="text-[12px] leading-5 text-white/40">Describe a song, then keep editing from here.</p>
        ) : null}
        {messages.map((message) => (
          <div
            key={message.id}
            className={cn(
              "mb-2 px-3 py-2 text-[12px] leading-5",
              message.role === "user" ? "ml-6 bg-white/[0.06] text-white/90" : "mr-2 text-white/75"
            )}
          >
            {message.content}
          </div>
        ))}
        {busy ? (
          <div className="flex items-center gap-2 text-[12px] text-[#4d9bff]">
            <Loader2 className="size-3.5 animate-spin" />
            {status === "editing" ? "Editing project…" : "Generating project…"}
          </div>
        ) : null}
        {error ? <p className="mt-2 text-[12px] text-red-300">{error}</p> : null}
      </div>
      <div className="shrink-0 border-t border-[var(--panel-divider)] px-3 pb-3 pt-2">
        <div className="mb-2 flex flex-wrap gap-1">
          {PLAYGROUND_SUGGESTIONS.map((suggestion) => (
            <button
              key={suggestion}
              type="button"
              onClick={() => setDraft(suggestion)}
              className="border border-[#4d9bff]/20 bg-[#4d9bff]/[0.05] px-2 py-1 text-left text-[11px] text-white/70 hover:bg-[#4d9bff]/10"
            >
              {suggestion}
            </button>
          ))}
        </div>
        <div className="flex items-end gap-2 border border-white/[0.08] bg-black/30 px-2 py-1.5">
          <textarea
            value={draft}
            onChange={(event) => setDraft(event.target.value)}
            onKeyDown={(event) => {
              if (event.key === "Enter" && !event.shiftKey) {
                event.preventDefault();
                submit();
              }
            }}
            rows={2}
            disabled={busy}
            placeholder="Describe an edit…"
            className="min-h-[44px] max-h-[96px] flex-1 resize-none bg-transparent text-[12px] text-white outline-none"
            aria-label="Copilot prompt"
          />
          <button
            type="button"
            onClick={submit}
            disabled={!canSend}
            className="flex size-7 shrink-0 items-center justify-center bg-[#4d9bff] text-[#08101b] hover:bg-[#5fa8ff] disabled:opacity-40"
            aria-label="Send"
          >
            <ArrowUp className="size-3.5" />
          </button>
        </div>
      </div>
    </aside>
  );
}
