"use client";

import { useCallback, useRef, useState, type PointerEvent as ReactPointerEvent } from "react";

import { formatDiagnostics, isPlaybackDev } from "@/playback/diagnostics";
import type { PlaygroundPlayerStatus } from "@/playback/player";
import { useProjectStore } from "@/store/project-store";

import { AiPanel } from "./ai-panel";
import { ArrangementTimeline } from "./arrangement/timeline";
import { EditToolbar } from "./edit-toolbar";
import { PianoRoll } from "./piano-roll/piano-roll";
import { TrackList } from "./track-list";
import { TransportBar } from "./transport-bar";

const TRACK_WIDTH_MIN = 180;
const TRACK_WIDTH_MAX = 520;
const TRACK_WIDTH_DEFAULT = 240;
const COPILOT_WIDTH_MIN = 320;
const COPILOT_WIDTH_MAX = 420;
const COPILOT_WIDTH_DEFAULT = 360;
const EDITOR_HEIGHT_MIN = 180;
const EDITOR_HEIGHT_MAX = 720;

type DawShellProps = {
  playerStatus: PlaygroundPlayerStatus;
  quotaLabel: string;
  downloadUrl: string;
  playDisabled: boolean;
  onPlay: () => void;
  onPause: () => void;
  onStop: () => void;
  onNewProject: () => void;
  onSignOut: () => void;
  onSend: (prompt: string) => void;
  onMuteSoloChange: Parameters<typeof TrackList>[0]["onMuteSoloChange"];
};

function clamp(value: number, min: number, max: number): number {
  return Math.min(max, Math.max(min, value));
}

export function DawShell({
  playerStatus,
  quotaLabel,
  downloadUrl,
  playDisabled,
  onPlay,
  onPause,
  onStop,
  onNewProject,
  onSignOut,
  onSend,
  onMuteSoloChange,
}: DawShellProps) {
  const aiPanelOpen = useProjectStore((state) => state.aiPanelOpen);
  const pianoRollOpen = useProjectStore((state) => state.pianoRollOpen);
  const [trackWidth, setTrackWidth] = useState(TRACK_WIDTH_DEFAULT);
  const [copilotWidth, setCopilotWidth] = useState(COPILOT_WIDTH_DEFAULT);
  const [editorHeight, setEditorHeight] = useState<number | null>(null);
  const dragRef = useRef<{ kind: "track" | "copilot" | "editor"; start: number; value: number } | null>(null);

  const onPointerMove = useCallback((event: PointerEvent) => {
    const drag = dragRef.current;
    if (!drag) return;
    if (drag.kind === "track") {
      setTrackWidth(clamp(drag.value + (event.clientX - drag.start), TRACK_WIDTH_MIN, TRACK_WIDTH_MAX));
    } else if (drag.kind === "copilot") {
      setCopilotWidth(clamp(drag.value - (event.clientX - drag.start), COPILOT_WIDTH_MIN, COPILOT_WIDTH_MAX));
    } else {
      setEditorHeight(clamp(drag.value - (event.clientY - drag.start), EDITOR_HEIGHT_MIN, EDITOR_HEIGHT_MAX));
    }
  }, []);

  const onPointerUp = useCallback(() => {
    dragRef.current = null;
    window.removeEventListener("pointermove", onPointerMove);
    window.removeEventListener("pointerup", onPointerUp);
  }, [onPointerMove]);

  function beginDrag(kind: "track" | "copilot" | "editor", event: ReactPointerEvent<HTMLDivElement>, value: number) {
    event.preventDefault();
    dragRef.current = { kind, start: kind === "editor" ? event.clientY : event.clientX, value };
    window.addEventListener("pointermove", onPointerMove);
    window.addEventListener("pointerup", onPointerUp);
  }

  return (
    <div className="flex h-svh min-h-0 w-full min-w-0 flex-col overflow-hidden bg-[#121214]">
      <TransportBar
        playerStatus={playerStatus}
        quotaLabel={quotaLabel}
        downloadUrl={downloadUrl}
        playDisabled={playDisabled}
        onPlay={onPlay}
        onPause={onPause}
        onStop={onStop}
        onNewProject={onNewProject}
        onSignOut={onSignOut}
      />
      <EditToolbar />
      {isPlaybackDev() ? (
        <p className="shrink-0 border-b border-white/10 px-2 py-0.5 font-mono text-[10px] text-white/35">
          {formatDiagnostics(playerStatus.diagnostics)}
        </p>
      ) : null}
      {playerStatus.state === "error" && playerStatus.error ? (
        <p className="shrink-0 border-b border-red-500/20 bg-red-500/10 px-2 py-1 text-[11px] text-red-200">
          {playerStatus.error}
        </p>
      ) : null}
      <div className="flex min-h-0 min-w-0 flex-1">
        <div className="flex min-h-0 min-w-0 flex-1 flex-col">
          <div className="flex min-h-0 min-w-0 flex-1" data-daw-main="true">
            <div className="min-h-0 shrink-0" style={{ width: trackWidth }}>
              <TrackList onMuteSoloChange={onMuteSoloChange} />
            </div>
            <div
              role="separator"
              aria-orientation="vertical"
              className="w-1 shrink-0 cursor-col-resize bg-white/[0.04] hover:bg-[#4d9bff]/40"
              onPointerDown={(event) => beginDrag("track", event, trackWidth)}
            />
            <ArrangementTimeline />
          </div>
          {pianoRollOpen ? (
            <>
              <div
                role="separator"
                aria-orientation="horizontal"
                className="h-1 shrink-0 cursor-row-resize bg-white/[0.04] hover:bg-[#4d9bff]/40"
                onPointerDown={(event) =>
                  beginDrag("editor", event, editorHeight ?? Math.round((window.innerHeight - 40) * 0.38))
                }
              />
              <div
                className="flex min-h-0 min-w-0 w-full shrink-0 flex-col overflow-hidden"
                style={{ height: editorHeight ?? "38%" }}
              >
                <PianoRoll playerStatus={playerStatus} />
              </div>
            </>
          ) : null}
        </div>
        {aiPanelOpen ? (
          <>
            <div
              role="separator"
              aria-orientation="vertical"
              className="w-1 shrink-0 cursor-col-resize bg-white/[0.04] hover:bg-[#4d9bff]/40"
              onPointerDown={(event) => beginDrag("copilot", event, copilotWidth)}
            />
            <div className="min-h-0 shrink-0" style={{ width: copilotWidth }}>
              <AiPanel onSend={onSend} />
            </div>
          </>
        ) : null}
      </div>
    </div>
  );
}
