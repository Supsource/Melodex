"use client";

import { useEffect, useRef, useState } from "react";
import { createPortal } from "react-dom";
import { Download, Loader2, MessageSquare, Music2, Pause, Play, Square, User } from "lucide-react";

import { GridZoomControls } from "@/daw/grid-zoom-controls";
import { formatClock } from "@/daw/math/timeline-math";
import { playgroundPlayer, type PlaygroundPlayerStatus } from "@/playback/player";
import { useProjectStore } from "@/store/project-store";
import { cn } from "@/lib/utils";

type TransportBarProps = {
  playerStatus: PlaygroundPlayerStatus;
  quotaLabel: string;
  downloadUrl: string;
  playDisabled: boolean;
  onPlay: () => void;
  onPause: () => void;
  onStop: () => void;
  onNewProject: () => void;
  onSignOut: () => void;
};

function instrumentMessage(status: PlaygroundPlayerStatus): string | null {
  if (status.message) return status.message;
  const total = status.bankBytesTotal ?? 0;
  const loaded = status.bankBytesLoaded ?? 0;
  if (total > 0 && loaded < total && status.diagnostics.soundfont === "loading") {
    return `Loading instruments ${Math.round((loaded / total) * 100)}%…`;
  }
  return null;
}

export function TransportBar({
  playerStatus,
  quotaLabel,
  downloadUrl,
  playDisabled,
  onPlay,
  onPause,
  onStop,
  onNewProject,
  onSignOut,
}: TransportBarProps) {
  const project = useProjectStore((state) => state.project);
  const aiPanelOpen = useProjectStore((state) => state.aiPanelOpen);
  const setAiPanelOpen = useProjectStore((state) => state.setAiPanelOpen);
  const pianoRollOpen = useProjectStore((state) => state.pianoRollOpen);
  const setPianoRollOpen = useProjectStore((state) => state.setPianoRollOpen);
  const elapsedRef = useRef<HTMLSpanElement>(null);
  const buttonRef = useRef<HTMLButtonElement>(null);
  const menuRef = useRef<HTMLDivElement>(null);
  const [menuOpen, setMenuOpen] = useState(false);
  const [menuPos, setMenuPos] = useState<{ top: number; right: number } | null>(null);
  const playing = playerStatus.state === "playing";
  const loading = playerStatus.state === "loading";
  const keyLabel = (project?.key ?? "—").replace("Major", "maj").replace("Minor", "min");
  const statusMessage = instrumentMessage(playerStatus);

  useEffect(() => {
    let frame = 0;
    const tick = () => {
      const node = elapsedRef.current;
      if (node) {
        node.textContent = formatClock(playgroundPlayer.getPosition());
      }
      frame = window.requestAnimationFrame(tick);
    };
    frame = window.requestAnimationFrame(tick);
    return () => window.cancelAnimationFrame(frame);
  }, []);

  useEffect(() => {
    function onPointerDown(event: PointerEvent) {
      const target = event.target as Node;
      if (buttonRef.current?.contains(target) || menuRef.current?.contains(target)) {
        return;
      }
      setMenuOpen(false);
    }
    window.addEventListener("pointerdown", onPointerDown);
    return () => window.removeEventListener("pointerdown", onPointerDown);
  }, []);

  useEffect(() => {
    if (!menuOpen) return;
    function onResize() {
      const rect = buttonRef.current?.getBoundingClientRect();
      if (!rect) return;
      setMenuPos({ top: rect.bottom + 6, right: window.innerWidth - rect.right });
    }
    window.addEventListener("resize", onResize);
    return () => window.removeEventListener("resize", onResize);
  }, [menuOpen]);

  function toggleMenu() {
    const rect = buttonRef.current?.getBoundingClientRect();
    if (!rect) return;
    const next = !menuOpen;
    if (next) {
      setMenuPos({ top: rect.bottom + 6, right: window.innerWidth - rect.right });
    }
    setMenuOpen(next);
  }

  return (
    <header className="relative z-40 flex h-[var(--studio-chrome-h)] shrink-0 items-center overflow-visible border-b border-[var(--panel-divider)] bg-[var(--studio-chrome)] px-2">
      <div className="flex h-7 items-center gap-px border border-white/[0.07] bg-black/25">
        <button
          type="button"
          onClick={playing ? onPause : onPlay}
          disabled={playDisabled && !playing}
          aria-label={playing ? "Pause" : "Play"}
          title={playing ? "Pause" : "Play"}
          className={cn(
            "flex size-8 items-center justify-center rounded-none",
            playing ? "bg-white/[0.12] text-white" : "bg-white/[0.06] text-white hover:bg-white/[0.1]"
          )}
        >
          {loading ? (
            <Loader2 className="size-3.5 animate-spin" />
          ) : playing ? (
            <Pause className="size-3.5 fill-current" />
          ) : (
            <Play className="size-3.5 fill-current" />
          )}
        </button>
        <button
          type="button"
          onClick={onStop}
          disabled={!project}
          aria-label="Stop"
          title="Stop"
          className="flex size-8 items-center justify-center rounded-none text-red-300/90 hover:bg-white/[0.03] disabled:opacity-40"
        >
          <Square className="size-3 fill-current" />
        </button>
      </div>

      <div className="pointer-events-none absolute inset-0 flex items-center justify-center">
        <div className="pointer-events-auto flex items-center gap-2">
          <div
            className="flex h-7 min-w-[7.5rem] items-center gap-1.5 border border-white/[0.08] bg-black/35 px-2"
            title="Elapsed / duration"
          >
            <span className="text-[8px] font-medium uppercase tracking-[0.16em] text-white/40">Time</span>
            <div className="font-mono text-[12px] font-light leading-none tabular-nums text-white/88">
              <span ref={elapsedRef}>{formatClock(playerStatus.positionSeconds)}</span>
              <span className="text-white/30"> / </span>
              <span className="text-white/55">{formatClock(playerStatus.durationSeconds)}</span>
            </div>
          </div>
          <label className="flex h-7 items-center gap-1.5 border border-white/[0.07] bg-black/20 px-2">
            <span className="text-[8px] font-medium uppercase tracking-[0.16em] text-white/40">Tempo</span>
            <span className="font-mono text-[12px] tabular-nums text-white/90">{project?.bpm ?? "—"}</span>
          </label>
          <label className="flex h-7 items-center gap-1.5 border border-white/[0.07] bg-black/20 px-2">
            <span className="text-[8px] font-medium uppercase tracking-[0.16em] text-white/40">Key</span>
            <span className="font-mono text-[12px] text-white/90">{keyLabel}</span>
          </label>
          <GridZoomControls />
        </div>
      </div>

      {statusMessage ? (
        <p className="ml-3 max-w-[14rem] truncate text-[11px] text-white/45">{statusMessage}</p>
      ) : null}

      <div className="relative z-30 ml-auto flex items-center gap-1">
        <button
          type="button"
          onClick={() => setPianoRollOpen(!pianoRollOpen)}
          aria-pressed={pianoRollOpen}
          title="Piano roll"
          className={cn(
            "flex size-7 items-center justify-center rounded-none border",
            pianoRollOpen
              ? "border-[#4d9bff]/40 bg-[#4d9bff]/10 text-[#4d9bff]"
              : "border-white/[0.08] bg-black/20 text-white/70 hover:bg-white/[0.06]"
          )}
        >
          <Music2 className="size-3.5" />
        </button>
        <button
          type="button"
          onClick={() => setAiPanelOpen(!aiPanelOpen)}
          aria-pressed={aiPanelOpen}
          title="Copilot"
          className={cn(
            "flex size-7 items-center justify-center rounded-none border",
            aiPanelOpen
              ? "border-[#4d9bff]/40 bg-[#4d9bff]/10 text-[#4d9bff]"
              : "border-white/[0.08] bg-black/20 text-white/70 hover:bg-white/[0.06]"
          )}
        >
          <MessageSquare className="size-3.5" />
        </button>
        <a
          href={downloadUrl}
          title="Download Melodex Studio"
          className="flex size-7 items-center justify-center rounded-none border border-white/[0.08] bg-black/20 text-white/70 hover:bg-white/[0.06]"
        >
          <Download className="size-3.5" />
        </a>
        <button
          ref={buttonRef}
          type="button"
          onClick={toggleMenu}
          aria-haspopup="menu"
          aria-expanded={menuOpen}
          title="Account"
          className="flex size-7 items-center justify-center rounded-none border border-white/[0.08] bg-black/20 text-white/70 hover:bg-white/[0.06]"
        >
          <User className="size-3.5" />
        </button>
        {menuOpen && menuPos && typeof document !== "undefined"
          ? createPortal(
              <div
                ref={menuRef}
                role="menu"
                className="w-44 rounded-md border border-white/[0.08] bg-[#161618] py-1 shadow-[0_8px_24px_rgba(0,0,0,0.45)]"
                style={{ position: "fixed", top: menuPos.top, right: menuPos.right, zIndex: 80 }}
              >
                <p className="px-3 py-1.5 font-mono text-[10px] text-white/40">{quotaLabel}</p>
                <button
                  type="button"
                  role="menuitem"
                  className="flex w-full px-3 py-1.5 text-left text-[12px] text-white/80 hover:bg-white/[0.06]"
                  onClick={() => {
                    setMenuOpen(false);
                    onNewProject();
                  }}
                >
                  New project
                </button>
                <button
                  type="button"
                  role="menuitem"
                  className="flex w-full px-3 py-1.5 text-left text-[12px] text-white/80 hover:bg-white/[0.06]"
                  onClick={() => {
                    setMenuOpen(false);
                    onSignOut();
                  }}
                >
                  Sign out
                </button>
              </div>,
              document.body
            )
          : null}
      </div>
    </header>
  );
}
