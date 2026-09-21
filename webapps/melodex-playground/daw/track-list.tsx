"use client";

import { instrumentLabel, RULER_HEIGHT_PX, TRACK_ROW_HEIGHT_PX } from "@/daw/math/timeline-math";
import { cn } from "@/lib/utils";
import { useProjectStore } from "@/store/project-store";
import type { MusicProject, Track } from "../../../src/common/types";

type TrackListProps = {
  onMuteSoloChange: (project: MusicProject) => void;
};

export function TrackList({ onMuteSoloChange }: TrackListProps) {
  const project = useProjectStore((state) => state.project);
  const selectedTrackId = useProjectStore((state) => state.selectedTrackId);
  const selectTrack = useProjectStore((state) => state.selectTrack);
  const patchProject = useProjectStore((state) => state.patchProject);
  const setEditorFocus = useProjectStore((state) => state.setEditorFocus);
  const tracks = project?.tracks ?? [];

  function patchTrack(trackId: string, patch: Partial<Pick<Track, "muted" | "solo">>) {
    if (!project) return;
    const next: MusicProject = {
      ...project,
      tracks: project.tracks.map((track) => (track.id === trackId ? { ...track, ...patch } : track)),
    };
    patchProject(next);
    onMuteSoloChange(next);
  }

  return (
    <div
      className="flex h-full min-h-0 flex-col border-r border-[var(--panel-divider)] bg-[var(--studio-chrome)]"
      onPointerDownCapture={() => setEditorFocus("arrangement")}
    >
      <div
        className="flex shrink-0 items-end border-b border-[var(--panel-divider)] px-2 pb-2 text-[9px] uppercase tracking-[0.14em] text-white/35"
        style={{ height: RULER_HEIGHT_PX }}
      >
        Tracks
      </div>
      <div
        className="min-h-0 flex-1 overflow-y-auto"
        data-track-list-scroll="true"
        onScroll={(event) => {
          const arrangement = event.currentTarget
            .closest("[data-daw-main]")
            ?.querySelector<HTMLElement>("[data-arrangement-scroll]");
          if (arrangement && arrangement.scrollTop !== event.currentTarget.scrollTop) {
            arrangement.scrollTop = event.currentTarget.scrollTop;
          }
        }}
      >
        {tracks.length === 0 ? (
          <p className="px-3 py-4 text-[11px] text-white/35">{project ? "No tracks" : "No project"}</p>
        ) : (
          tracks.map((track) => {
            const selected = track.id === selectedTrackId;
            return (
              <div
                key={track.id}
                role="button"
                tabIndex={0}
                onClick={() => selectTrack(track.id)}
                onKeyDown={(event) => {
                  if (event.key === "Enter" || event.key === " ") {
                    event.preventDefault();
                    selectTrack(track.id);
                  }
                }}
                className={cn(
                  "flex w-full cursor-pointer items-stretch border-b border-white/[0.05] text-left",
                  selected ? "bg-white/[0.06]" : "hover:bg-white/[0.03]"
                )}
                style={{ height: TRACK_ROW_HEIGHT_PX }}
              >
                <span className="w-1 shrink-0" style={{ background: track.color || "#4d9bff" }} />
                <span className="flex min-w-0 flex-1 flex-col justify-center gap-1 px-2 py-1.5">
                  <span className="block truncate text-[12px] font-medium text-white/90">{track.name}</span>
                  <span className="flex items-center gap-1">
                    <span className="min-w-0 flex-1 truncate text-[10px] capitalize text-white/40">
                      {instrumentLabel(track)}
                    </span>
                  <button
                    type="button"
                    aria-pressed={track.muted}
                    onClick={(event) => {
                      event.stopPropagation();
                      patchTrack(track.id, { muted: !track.muted });
                    }}
                    className={cn(
                      "h-5 w-5 rounded-none text-[9px] font-semibold",
                      track.muted
                        ? "bg-amber-500/25 text-amber-200"
                        : "bg-white/[0.06] text-white/55 hover:bg-white/[0.1]"
                    )}
                  >
                    M
                  </button>
                  <button
                    type="button"
                    aria-pressed={track.solo}
                    onClick={(event) => {
                      event.stopPropagation();
                      patchTrack(track.id, { solo: !track.solo });
                    }}
                    className={cn(
                      "h-5 w-5 rounded-none text-[9px] font-semibold",
                      track.solo
                        ? "bg-yellow-500/25 text-yellow-200"
                        : "bg-white/[0.06] text-white/55 hover:bg-white/[0.1]"
                    )}
                  >
                    S
                  </button>
                  </span>
                </span>
              </div>
            );
          })
        )}
      </div>
    </div>
  );
}
