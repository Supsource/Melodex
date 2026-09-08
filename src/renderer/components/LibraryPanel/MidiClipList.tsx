import { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import { ChevronDown, Download, Loader2, Pause, Play, Plus, Search } from 'lucide-react';

import {
  MIDI_LIBRARY_CATEGORIES,
  type MidiContentClipMeta,
  type MidiContentDownloadProgress,
  type MidiContentInstallStatus,
  type MidiLibraryClipDetail
} from '@common/midiContentPack';
import { midiPatterns } from '../../../music/midiPatterns';
import { trackTypeForMidiLibraryCategory } from '@common/libraryMidiInsert';
import type { MusicalDragPayload } from '@common/musicalContext';
import { getDesktopApi, hasElectronBridge } from '@/lib/ipc';
import { setDragPayload } from '@/lib/dragPayload';
import { useMusicalDragStore } from '@/hooks/useMusicalDragStore';
import { audioEngine } from '@/services/audioEngine';
import { createMidiNotesFromPattern } from '../../../music/midiPatterns';

interface MidiClipListProps {
  onDragStart?: (data: { type: string; id: string }) => void;
  onAddClip?: (clipId: string) => void;
}

function clipMetaLine(clip: MidiContentClipMeta): string {
  return [
    clip.category,
    clip.musicalRole,
    clip.sourceFamily,
    `${clip.bars} bars`,
    `${clip.bpm} BPM`,
    clip.key
  ]
    .filter(Boolean)
    .join(' · ');
}

function groupClipsByCategory<T extends { category: string }>(
  items: readonly T[],
  categories: readonly string[]
): Array<{ category: string; items: T[] }> {
  const byCategory = new Map<string, T[]>();
  for (const name of categories) {
    byCategory.set(name, []);
  }
  for (const item of items) {
    const bucket = byCategory.get(item.category) ?? [];
    bucket.push(item);
    byCategory.set(item.category, bucket);
  }
  return categories
    .map((category) => ({ category, items: byCategory.get(category) ?? [] }))
    .filter((group) => group.items.length > 0);
}

function PreviewLevelMeter() {
  return (
    <span className="flex h-3 items-end gap-px" aria-label="Playing" role="status">
      <span className="h-1 w-[3px] animate-[libraryPreviewBar_0.7s_ease-in-out_infinite] rounded-sm bg-white/80" />
      <span className="h-1 w-[3px] animate-[libraryPreviewBar_0.7s_ease-in-out_0.12s_infinite] rounded-sm bg-white/80" />
      <span className="h-1 w-[3px] animate-[libraryPreviewBar_0.7s_ease-in-out_0.24s_infinite] rounded-sm bg-white/80" />
    </span>
  );
}

function LibraryClipRow({
  clipId,
  name,
  metaLine,
  tags,
  isPreviewing,
  isPreviewLoading,
  onPreview,
  onAdd,
  onDragStart
}: {
  clipId: string;
  name: string;
  metaLine: string;
  tags?: readonly string[];
  isPreviewing: boolean;
  isPreviewLoading: boolean;
  onPreview: () => void;
  onAdd?: () => void;
  onDragStart: (event: React.DragEvent) => void;
}) {
  return (
    <div
      data-clip-id={clipId}
      data-previewing={isPreviewing ? 'true' : 'false'}
      draggable
      onDragStart={onDragStart}
      onDragEnd={() => useMusicalDragStore.getState().setPayload(null)}
      className="group flex w-full cursor-grab items-center gap-2 rounded-[6px] px-2 py-1.5 text-left transition-colors hover:bg-white/[0.04] active:cursor-grabbing"
    >
      <button
        type="button"
        className="flex size-6 shrink-0 items-center justify-center rounded-[4px] bg-white/[0.06]"
        title={isPreviewing ? 'Stop preview' : 'Preview'}
        aria-label={isPreviewing ? `Stop preview of ${name}` : `Preview ${name}`}
        aria-pressed={isPreviewing}
        onClick={() => onPreview()}
      >
        {isPreviewLoading ? (
          <Loader2 className="size-3 animate-spin text-muted-foreground/80" />
        ) : isPreviewing ? (
          <Pause className="size-3 text-muted-foreground/80" />
        ) : (
          <Play className="size-3 text-muted-foreground/80" />
        )}
      </button>
      <div className="min-w-0 flex-1">
        <div className="flex items-center gap-1.5">
          <div className="truncate text-xs text-foreground/90">{name}</div>
          {isPreviewing ? <PreviewLevelMeter /> : null}
        </div>
        <div className="truncate text-[9px] text-muted-foreground/60">{metaLine}</div>
        {tags && tags.length > 0 ? (
          <div className="mt-0.5 flex gap-1">
            {tags.slice(0, 2).map((tag) => (
              <span
                key={tag}
                className="rounded-[3px] bg-white/[0.04] px-1 py-0.5 text-[9px] text-muted-foreground/60"
              >
                {tag}
              </span>
            ))}
          </div>
        ) : null}
      </div>
      {onAdd ? (
        <button
          type="button"
          title="Add to selected track"
          className="rounded p-1 text-muted-foreground/50 hover:text-white"
          onClick={onAdd}
        >
          <Plus className="size-3.5" />
        </button>
      ) : null}
    </div>
  );
}

function beginLibraryMidiDrag(
  event: React.DragEvent,
  payload: MusicalDragPayload,
  onDragStart?: (data: { type: string; id: string }) => void
): void {
  setDragPayload(event.dataTransfer, payload);
  useMusicalDragStore.getState().setPayload(payload);
  onDragStart?.({ type: 'midiclip', id: payload.id });
}

export function MidiClipList({ onDragStart, onAddClip }: MidiClipListProps) {
  const [query, setQuery] = useState('');
  const [expanded, setExpanded] = useState<Set<string>>(
    () => new Set([...MIDI_LIBRARY_CATEGORIES, ...midiPatterns.map((pattern) => pattern.category)])
  );
  const [status, setStatus] = useState<MidiContentInstallStatus | null>(null);
  const [clips, setClips] = useState<MidiContentClipMeta[]>([]);
  const [progress, setProgress] = useState<MidiContentDownloadProgress | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [statusError, setStatusError] = useState<string | null>(null);
  const [updateAvailable, setUpdateAvailable] = useState<string | null>(null);
  const [busy, setBusy] = useState(false);
  const [pendingPreviewId, setPendingPreviewId] = useState<string | null>(null);
  const [enginePreviewId, setEnginePreviewId] = useState<string | null>(null);
  const clipDetailCache = useRef(new Map<string, MidiLibraryClipDetail>());
  const clipDetailCachePackVersion = useRef<number | null>(null);

  const refresh = useCallback(async () => {
    if (!hasElectronBridge()) {
      setStatus({
        installed: false,
        packId: 'midi-core',
        packVersion: null,
        clipCount: 0,
        sha256: null,
        installedAt: null
      });
      setStatusError(null);
      setClips([]);
      setUpdateAvailable(null);
      return;
    }
    try {
      const api = getDesktopApi();
      const nextStatus = await api.content.midi.status();
      setStatus(nextStatus);
      setStatusError(null);
      if (nextStatus.packVersion !== clipDetailCachePackVersion.current) {
        clipDetailCache.current.clear();
        clipDetailCachePackVersion.current = nextStatus.packVersion;
      }
      if (nextStatus.installed) {
        const rows = await api.content.midi.search(query, null);
        setClips(rows);
        const latest = await api.content.midi.latest();
        if (
          latest.success &&
          latest.data &&
          nextStatus.packVersion !== null &&
          latest.data.packVersion > nextStatus.packVersion
        ) {
          setUpdateAvailable(latest.data.changelog || 'MIDI Library update available');
        } else {
          setUpdateAvailable(null);
        }
      } else {
        setClips([]);
        setUpdateAvailable(null);
      }
    } catch (refreshError) {
      setStatus({
        installed: false,
        packId: 'midi-core',
        packVersion: null,
        clipCount: 0,
        sha256: null,
        installedAt: null
      });
      setClips([]);
      setUpdateAvailable(null);
      setStatusError(
        refreshError instanceof Error ? refreshError.message : 'Unable to load MIDI library status.'
      );
    }
  }, [query]);

  useEffect(() => {
    void refresh();
  }, [refresh]);

  useEffect(() => {
    if (!hasElectronBridge()) {
      return;
    }
    return getDesktopApi().content.midi.onProgress((event) => {
      setProgress(event);
      if (event.phase === 'done') {
        void refresh();
      }
      if (event.phase === 'error') {
        setError(event.message);
        setBusy(false);
      }
    });
  }, [refresh]);

  const downloadPack = async () => {
    if (!hasElectronBridge()) {
      setError('MIDI library download requires the desktop app.');
      return;
    }
    setBusy(true);
    setError(null);
    const result = await getDesktopApi().content.midi.download();
    setBusy(false);
    if (!result.success) {
      setError(result.message);
      return;
    }
    setProgress(null);
    await refresh();
  };

  useEffect(() => {
    return audioEngine.subscribe((state) => {
      const nextId = state.isPlaying && state.clipPreviewClipId ? state.clipPreviewClipId : null;
      setEnginePreviewId((prev) => (prev === nextId ? prev : nextId));
      if (nextId) {
        setPendingPreviewId((pending) => (pending === nextId ? null : pending));
      } else if (!state.isPlaying) {
        setPendingPreviewId((pending) => (pending === null ? pending : null));
      }
    });
  }, []);

  const previewingClipId = pendingPreviewId ?? enginePreviewId;

  const previewClip = async (clipId: string, fallbackName?: string) => {
    if (previewingClipId === clipId && !pendingPreviewId) {
      await audioEngine.stopLibraryPreview();
      setEnginePreviewId(null);
      setPendingPreviewId(null);
      return;
    }
    setPendingPreviewId(clipId);
    try {
      const api = getDesktopApi();
      let packClip = clipDetailCache.current.get(clipId) ?? null;
      if (!packClip && hasElectronBridge()) {
        packClip = await api.content.midi.getClip(clipId);
        if (packClip) {
          clipDetailCache.current.set(clipId, packClip);
        }
      }
      if (packClip) {
        await audioEngine.previewLibraryClip({
          clipId,
          notes: packClip.notes,
          ...(packClip.clip.instrumentId ? { instrumentId: packClip.clip.instrumentId } : {}),
          lengthBars: packClip.clip.bars,
          bpm: packClip.clip.bpm
        });
        return;
      }
      const pattern = midiPatterns.find((entry) => entry.id === clipId);
      if (!pattern) {
        setPendingPreviewId(null);
        return;
      }
      await audioEngine.previewLibraryClip({
        clipId,
        notes: createMidiNotesFromPattern(pattern, 1),
        lengthBars: pattern.durationBars,
        bpm: 90
      });
    } catch {
      setPendingPreviewId(null);
    }
    void fallbackName;
  };

  const installed = Boolean(status?.installed);
  const searching = query.trim().length > 0;

  const clipGroups = useMemo(
    () => groupClipsByCategory(clips, MIDI_LIBRARY_CATEGORIES),
    [clips]
  );

  const builtinGroups = useMemo(() => {
    if (installed) {
      return [];
    }
    const needle = query.trim().toLowerCase();
    const source = needle
      ? midiPatterns.filter((pattern) =>
          `${pattern.name} ${pattern.category} ${pattern.tags.join(' ')}`.toLowerCase().includes(needle)
        )
      : midiPatterns;
    const categories = [...new Set(source.map((pattern) => pattern.category))];
    return groupClipsByCategory(source, categories);
  }, [installed, query]);

  const isExpanded = (category: string) => searching || expanded.has(category);

  const toggleCategory = (category: string) => {
    setExpanded((current) => {
      const next = new Set(current);
      if (next.has(category)) {
        next.delete(category);
      } else {
        next.add(category);
      }
      return next;
    });
  };

  const percent =
    progress && progress.totalBytes > 0
      ? Math.min(100, Math.round((progress.receivedBytes / progress.totalBytes) * 100))
      : progress?.phase === 'install' || progress?.phase === 'verify'
        ? 90
        : 0;

  return (
    <div className="flex flex-col gap-1">
      <div className="relative mb-1">
        <Search className="pointer-events-none absolute left-2 top-1/2 size-3 -translate-y-1/2 text-white/35" />
        <input
          type="search"
          value={query}
          onChange={(event) => setQuery(event.target.value)}
          placeholder="Search MIDI clips"
          className="w-full rounded-[6px] border border-white/[0.08] bg-white/[0.03] py-1.5 pl-7 pr-2 text-xs text-foreground outline-none placeholder:text-white/30 focus:border-white/[0.16]"
        />
      </div>

      {installed && status && (
        <p className="mb-1 px-2 text-[10px] text-muted-foreground/60">
          MIDI Core v{status.packVersion} · {status.clipCount} clips
        </p>
      )}

      {!installed && (
        <div className="mb-2 rounded-[8px] border border-white/[0.08] bg-white/[0.03] p-3">
          <p className="text-[11px] text-foreground/90">Download the MIDI clip library to browse offline.</p>
          {progress && busy && (
            <div className="mt-2 h-1 overflow-hidden rounded-full bg-white/10">
              <div className="h-full bg-[#22c55e]" style={{ width: `${percent}%` }} />
            </div>
          )}
          {(error || statusError) && (
            <p className="mt-2 text-[10px] text-red-400">{error ?? statusError}</p>
          )}
          <button
            type="button"
            onClick={() => void downloadPack()}
            disabled={busy}
            className="mt-2 inline-flex items-center gap-1.5 rounded-[6px] bg-white/10 px-2 py-1 text-[11px] text-white hover:bg-white/15 disabled:opacity-50"
          >
            {busy ? <Loader2 className="size-3 animate-spin" /> : <Download className="size-3" />}
            {busy ? progress?.message ?? 'Downloading…' : 'Download MIDI library'}
          </button>
        </div>
      )}

      {updateAvailable && installed && (
        <div className="mb-2 rounded-[8px] border border-white/[0.08] bg-white/[0.03] p-2">
          <p className="text-[10px] text-foreground/80">MIDI Library update available. {updateAvailable}</p>
          <button
            type="button"
            onClick={() => void downloadPack()}
            className="mt-1 text-[10px] text-[#22c55e]"
          >
            Update now
          </button>
        </div>
      )}

      {installed &&
        clipGroups.map((group) => {
          const open = isExpanded(group.category);

          return (
            <div key={group.category}>
              <button
                type="button"
                className="flex w-full items-center justify-between px-2 py-1 text-[9px] font-medium uppercase tracking-wider text-muted-foreground/50"
                onClick={() => toggleCategory(group.category)}
              >
                <span>
                  {group.category}
                  <span className="ml-1 text-white/25">{group.items.length}</span>
                </span>
                <ChevronDown
                  className={`size-3 text-white/30 transition-transform ${open ? 'rotate-180' : ''}`}
                />
              </button>

              {open
                ? group.items.map((clip) => (
                    <LibraryClipRow
                      key={clip.id}
                      clipId={clip.id}
                      name={clip.name}
                      metaLine={clipMetaLine(clip)}
                      tags={clip.tags}
                      isPreviewing={previewingClipId === clip.id}
                      isPreviewLoading={pendingPreviewId === clip.id && enginePreviewId !== clip.id}
                      onPreview={() => void previewClip(clip.id)}
                      {...(onAddClip ? { onAdd: () => onAddClip(clip.id) } : {})}
                      onDragStart={(event) => {
                        beginLibraryMidiDrag(
                          event,
                          {
                            version: 1,
                            kind: 'midi_clip',
                            source: 'library',
                            id: clip.id,
                            name: clip.name,
                            metadata: {
                              bars: clip.bars,
                              libraryCategory: clip.category,
                              trackType: trackTypeForMidiLibraryCategory(clip.category)
                            }
                          },
                          onDragStart
                        );
                      }}
                    />
                  ))
                : null}
            </div>
          );
        })}

      {installed && clipGroups.length === 0 && (
        <p className="px-2 py-3 text-[11px] text-white/40">No clips match that search.</p>
      )}

      {!installed && builtinGroups.length > 0 ? (
        <h3 className="mb-1 mt-2 px-2 text-[10px] font-medium uppercase tracking-wider text-muted-foreground/70">
          Built-in
        </h3>
      ) : null}

      {!installed &&
        builtinGroups.map((group) => {
          const open = isExpanded(group.category);

          return (
            <div key={group.category}>
              <button
                type="button"
                className="flex w-full items-center justify-between px-2 py-1 text-[9px] font-medium uppercase tracking-wider text-muted-foreground/50"
                onClick={() => toggleCategory(group.category)}
              >
                <span>
                  {group.category}
                  <span className="ml-1 text-white/25">{group.items.length}</span>
                </span>
                <ChevronDown
                  className={`size-3 text-white/30 transition-transform ${open ? 'rotate-180' : ''}`}
                />
              </button>

              {open
                ? group.items.map((pattern) => (
                    <LibraryClipRow
                      key={pattern.id}
                      clipId={pattern.id}
                      name={pattern.name}
                      metaLine={`${pattern.durationBars} bars`}
                      isPreviewing={previewingClipId === pattern.id}
                      isPreviewLoading={pendingPreviewId === pattern.id && enginePreviewId !== pattern.id}
                      onPreview={() => void previewClip(pattern.id, pattern.name)}
                      {...(onAddClip ? { onAdd: () => onAddClip(pattern.id) } : {})}
                      onDragStart={(event) => {
                        beginLibraryMidiDrag(
                          event,
                          {
                            version: 1,
                            kind: 'midi_clip',
                            source: 'library',
                            id: pattern.id,
                            name: pattern.name,
                            metadata: {
                              bars: pattern.durationBars,
                              libraryCategory: pattern.category,
                              trackType: trackTypeForMidiLibraryCategory(pattern.category)
                            }
                          },
                          onDragStart
                        );
                      }}
                    />
                  ))
                : null}
            </div>
          );
        })}

      {!installed && builtinGroups.length === 0 && (
        <p className="px-2 py-3 text-[11px] text-white/40">No clips match that search.</p>
      )}
    </div>
  );
}
