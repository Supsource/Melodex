import { useCallback, useEffect, useMemo, useState } from 'react';
import { History } from 'lucide-react';

import { getProjectLength } from '@common/project';
import { getTrackClips, shouldDisplayTrack } from '@common/tracks';
import type { MusicProject, ZipHistoryEntry } from '@common/types';
import { Button } from '@/components/ui/button';
import { getDesktopApi } from '@/lib/ipc';
import { useAppStore } from '@/hooks/useAppStore';

const PX_PER_BAR = 8;
const PREVIEW_MAX_BARS = 64;

interface VersionHistoryPanelProps {
  /** When false, only the inner card (no backdrop) — for reuse inside other shells. */
  embedded?: boolean;
  onClose: () => void;
}

export function VersionHistoryPanel({ embedded = false, onClose }: VersionHistoryPanelProps) {
  const currentProject = useAppStore((s) => s.currentProject);
  const commitImmediateProject = useAppStore((s) => s.commitImmediateProject);
  const [entries, setEntries] = useState<ZipHistoryEntry[]>([]);
  const [selected, setSelected] = useState<ZipHistoryEntry | null>(null);
  const [preview, setPreview] = useState<MusicProject | null>(null);
  const [loadingList, setLoadingList] = useState(false);
  const [loadingPreview, setLoadingPreview] = useState(false);

  const filePath = currentProject?.filePath;

  useEffect(() => {
    if (!filePath) {
      setEntries([]);
      setSelected(null);
      setPreview(null);
      return;
    }
    let cancelled = false;
    setLoadingList(true);
    setEntries([]);
    setSelected(null);
    setPreview(null);
    void (async () => {
      const result = await getDesktopApi().project.listZipHistory(filePath);
      if (!cancelled && result.success) {
        setEntries(result.data);
      }
      if (!cancelled) {
        setLoadingList(false);
      }
    })();
    return () => {
      cancelled = true;
    };
  }, [filePath]);

  const selectEntry = useCallback(
    async (entry: ZipHistoryEntry) => {
      if (!filePath) {
        return;
      }
      setSelected(entry);
      setLoadingPreview(true);
      setPreview(null);
      const result = await getDesktopApi().project.readHistorySnapshot(filePath, entry.fileName);
      if (result.success && result.data) {
        setPreview(result.data);
      }
      setLoadingPreview(false);
    },
    [filePath]
  );

  const restore = useCallback(async () => {
    if (!preview) {
      return;
    }
    const ok = window.confirm(
      'Replace the current project with this snapshot? Unsaved changes in the editor will be lost.'
    );
    if (!ok) {
      return;
    }
    commitImmediateProject(preview);
    onClose();
  }, [preview, commitImmediateProject, onClose]);

  const timelineWidth = useMemo(() => {
    if (!preview) {
      return PREVIEW_MAX_BARS * PX_PER_BAR;
    }
    const len = Math.min(PREVIEW_MAX_BARS, Math.max(getProjectLength(preview), 8));
    return len * PX_PER_BAR;
  }, [preview]);

  const inner = (
    <div
      className={`flex flex-col overflow-hidden ${embedded ? '' : 'h-[min(560px,88vh)] w-full max-w-3xl'} rounded-[22px] border border-white/12 bg-[linear-gradient(180deg,#252830,#16181d)] panel-glow`}
    >
      <div className="flex items-center justify-between border-b border-white/8 px-5 py-4">
        <div className="flex items-center gap-2">
          <History className="size-4 text-accent" />
          <h2 className="text-sm font-semibold text-foreground">Version History</h2>
        </div>
        <Button type="button" variant="ghost" size="sm" className="text-muted-foreground" onClick={onClose}>
          Close
        </Button>
      </div>

      <div className="flex min-h-0 flex-1 divide-x divide-white/8">
        <div className="flex w-[220px] shrink-0 flex-col overflow-hidden">
          <div className="border-b border-white/6 px-3 py-2 text-[10px] uppercase tracking-wider text-muted-foreground">
            Snapshots
          </div>
          <div className="flex-1 overflow-auto">
            {loadingList && <p className="px-3 py-2 text-xs text-muted-foreground">Loading…</p>}
            {!loadingList && entries.length === 0 && (
              <p className="px-3 py-2 text-xs text-muted-foreground">No snapshots yet. Save the project (Ctrl+S).</p>
            )}
            {entries.map((entry) => (
              <button
                key={entry.fileName}
                type="button"
                onClick={() => void selectEntry(entry)}
                className={`flex w-full flex-col items-start gap-0.5 border-b border-white/[0.04] px-3 py-2 text-left text-xs transition-colors hover:bg-white/[0.04] ${
                  selected?.fileName === entry.fileName ? 'bg-white/[0.06]' : ''
                }`}
              >
                <span className="font-medium text-foreground">{entry.label}</span>
                <span className="text-[10px] text-muted-foreground">{entry.timestamp}</span>
              </button>
            ))}
          </div>
        </div>

        <div className="flex min-w-0 flex-1 flex-col gap-3 overflow-hidden p-5">
          {!filePath && (
            <p className="text-sm text-muted-foreground">Save the project first to use version history.</p>
          )}
          {!selected && filePath && (
            <p className="text-sm text-muted-foreground">Select a snapshot for a read-only timeline preview.</p>
          )}
          {loadingPreview && <p className="text-sm text-muted-foreground">Loading snapshot…</p>}
          {preview && !loadingPreview && (
            <>
              <div>
                <p className="text-xs uppercase tracking-wider text-muted-foreground">Preview</p>
                <p className="text-lg font-semibold text-foreground">{preview.name}</p>
                <p className="text-sm text-muted-foreground">
                  {preview.bpm} BPM · {preview.key} · {preview.tracks.length} tracks
                </p>
              </div>
              <div className="min-h-0 flex-1 overflow-auto rounded-lg border border-white/8 bg-black/20 p-2">
                <p className="mb-2 text-[10px] uppercase tracking-wider text-muted-foreground">Timeline</p>
                <div className="space-y-1">
                  {preview.tracks.filter(shouldDisplayTrack).map((track) => {
                    const clips = getTrackClips(track);
                    return (
                      <div key={track.id} className="flex items-center gap-2 text-[11px]">
                        <div className="w-24 shrink-0 truncate text-muted-foreground" title={track.name}>
                          {track.name}
                        </div>
                        <div
                          className="relative h-5 shrink-0 rounded bg-white/[0.04]"
                          style={{ width: timelineWidth }}
                        >
                          {clips.map((clip) => (
                            <div
                              key={clip.id}
                              className="absolute top-0.5 h-4 rounded bg-accent/35 ring-1 ring-white/10"
                              style={{
                                left: (clip.startBar - 1) * PX_PER_BAR,
                                width: Math.max(4, clip.lengthBars * PX_PER_BAR)
                              }}
                              title={`Bar ${clip.startBar} · ${clip.lengthBars} bars`}
                            />
                          ))}
                        </div>
                      </div>
                    );
                  })}
                </div>
              </div>
              <p className="text-xs text-muted-foreground">
                Read-only preview. Restoring replaces the open project with this version.
              </p>
              <div className="mt-auto flex justify-end gap-2">
                <Button type="button" variant="secondary" onClick={onClose}>
                  Cancel
                </Button>
                <Button type="button" onClick={() => void restore()}>
                  Restore this version
                </Button>
              </div>
            </>
          )}
        </div>
      </div>
    </div>
  );

  if (embedded) {
    return inner;
  }

  return (
    <div className="fixed inset-0 z-[75] flex items-center justify-center bg-black/60 backdrop-blur-sm">
      {inner}
    </div>
  );
}
