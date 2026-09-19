"use client";

import { Loader2, Sparkles } from "lucide-react";

const SUGGESTIONS = [
  "Make the drums punchier",
  "Make the bass warmer",
  "Add a melody",
  "Make it more energetic",
];

type EditDockProps = {
  value: string;
  busy: boolean;
  disabled?: boolean;
  onChange: (value: string) => void;
  onSubmit: () => void;
};

export function EditDock({ value, busy, disabled, onChange, onSubmit }: EditDockProps) {
  return (
    <div className="border-t border-white/10 bg-[#0e1218] p-3">
      <div className="mb-2 flex items-center gap-1.5 text-[11px] uppercase tracking-wide text-white/40">
        <Sparkles className="size-3 text-cyan-300" />
        Ask Melodex to change your music…
      </div>
      <textarea
        className="min-h-16 w-full resize-none border border-white/10 bg-black/30 p-3 text-sm text-white outline-none focus:border-cyan-400/60"
        value={value}
        onChange={(event) => onChange(event.target.value)}
        placeholder="Make the drums punchier"
        disabled={disabled || busy}
        aria-label="Edit prompt"
      />
      <div className="mt-2 flex flex-wrap items-center gap-2">
        {SUGGESTIONS.map((suggestion) => (
          <button
            key={suggestion}
            type="button"
            className="border border-white/10 px-2 py-1 text-[11px] text-white/60 hover:border-white/25 hover:text-white"
            onClick={() => onChange(suggestion)}
            disabled={disabled || busy}
          >
            {suggestion}
          </button>
        ))}
        <button
          type="button"
          className="ml-auto inline-flex h-8 items-center gap-2 bg-cyan-400 px-3 text-xs font-medium text-slate-950 hover:bg-cyan-300 disabled:opacity-40"
          onClick={onSubmit}
          disabled={disabled || busy}
        >
          {busy ? <Loader2 className="size-3.5 animate-spin" /> : null}
          Edit
        </button>
      </div>
    </div>
  );
}
