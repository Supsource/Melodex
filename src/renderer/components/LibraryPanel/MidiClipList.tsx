import { useCallback, useEffect, useMemo, useState } from 'react';
import { Download, FileMusic, Loader2, Plus, Search } from 'lucide-react';

import {
  MIDI_LIBRARY_CATEGORIES,
  type MidiContentClipMeta,
  type MidiContentDownloadProgress,
  type MidiContentInstallStatus
} from '@common/midiContentPack';
import { getPatternsByCategory, midiPatterns } from '../../../music/midiPatterns';
import { getDesktopApi, hasElectronBridge } from '@/lib/ipc';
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

export function MidiClipList({ onDragStart, onAddClip }: MidiClipListProps) {
  const [query, setQuery] = useState('');
  const [category, setCategory] = useState<string>('ALL');
  const [status, setStatus] = useState<MidiContentInstallStatus | null>(null);
  const [clips, setClips] = useState<MidiContentClipMeta[]>([]);
  const [progress, setProgress] = useState<MidiContentDownloadProgress | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [updateAvailable, setUpdateAvailable] = useState<string | null>(null);
  const [busy, setBusy] = useState(false);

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
      return;
    }
    const api = getDesktopApi();
    const nextStatus = await api.content.midi.status();
    setStatus(nextStatus);
    if (nextStatus.installed) {
      const rows = await api.content.midi.search(query, category === 'ALL' ? null : category);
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
    }
  }, [category, query]);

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

  const previewClip = async (clipId: string, fallbackName?: string) => {
    const api = getDesktopApi();
    const packClip = hasElectronBridge() ? await api.content.midi.getClip(clipId) : null;
    if (packClip) {
      await audioEngine.previewLibraryClip({
        notes: packClip.notes,
        ...(packClip.clip.instrumentId ? { instrumentId: packClip.clip.instrumentId } : {}),
        lengthBars: packClip.clip.bars,
        bpm: packClip.clip.bpm
      });
      return;
    }
    const pattern = midiPatterns.find((entry) => entry.id === clipId);
    if (!pattern) {
      return;
    }
    await audioEngine.previewLibraryClip({
      notes: createMidiNotesFromPattern(pattern, 1),
      lengthBars: pattern.durationBars,
      bpm: 90
    });
    void fallbackName;
  };

  const installed = Boolean(status?.installed);
  const builtin = useMemo(() => {
    if (installed) {
      return [];
    }
    const source =
      category === 'ALL'
        ? midiPatterns
        : getPatternsByCategory(category === 'Melodies' ? 'Lead' : category);
    const needle = query.trim().toLowerCase();
    if (!needle) {
      return source;
    }
    return source.filter((pattern) =>
      `${pattern.name} ${pattern.category} ${pattern.tags.join(' ')}`.toLowerCase().includes(needle)
    );
  }, [installed, category, query]);

  const percent =
    progress && progress.totalBytes > 0
      ? Math.min(100, Math.round((progress.receivedBytes / progress.totalBytes) * 100))
      : progress?.phase === 'install' || progress?.phase === 'verify'
        ? 90
        : 0;

  return (
    <div className="flex flex-col gap-3">
      <div className="relative">
        <Search className="pointer-events-none absolute left-2 top-1/2 size-3 -translate-y-1/2 text-muted-foreground/50" />
        <input
          value={query}
          onChange={(event) => setQuery(event.target.value)}
          placeholder="Search MIDI clips"
          className="h-7 w-full rounded-[6px] border border-white/[0.06] bg-black/20 pl-7 pr-2 text-[11px] text-foreground outline-none placeholder:text-muted-foreground/40"
        />
      </div>
      <div className="flex flex-wrap gap-1">
        <button
          type="button"
          onClick={() => setCategory('ALL')}
          className={`rounded-full px-2 py-0.5 text-[9px] uppercase tracking-wide ${
            category === 'ALL' ? 'bg-white/10 text-white' : 'text-muted-foreground/70 hover:text-white'
          }`}
        >
          All
        </button>
        {MIDI_LIBRARY_CATEGORIES.map((name) => (
          <button
            key={name}
            type="button"
            onClick={() => setCategory(name)}
            className={`rounded-full px-2 py-0.5 text-[9px] uppercase tracking-wide ${
              category === name ? 'bg-white/10 text-white' : 'text-muted-foreground/70 hover:text-white'
            }`}
          >
            {name}
          </button>
        ))}
      </div>

      {installed && status && (
        <p className="px-1 text-[10px] text-muted-foreground/60">
          MIDI Core v{status.packVersion} · {status.clipCount} clips
        </p>
      )}

      {!installed && (
        <div className="rounded-[8px] border border-white/[0.08] bg-white/[0.03] p-3">
          <p className="text-[11px] text-foreground/90">Download the MIDI clip library to browse offline.</p>
          {progress && busy && (
            <div className="mt-2 h-1 overflow-hidden rounded-full bg-white/10">
              <div className="h-full bg-[#22c55e]" style={{ width: `${percent}%` }} />
            </div>
          )}
          {error && <p className="mt-2 text-[10px] text-red-400">{error}</p>}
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
        <div className="rounded-[8px] border border-white/[0.08] bg-white/[0.03] p-2">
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

      {installed && clips.length === 0 && (
        <p className="px-2 text-[10px] text-muted-foreground/50">No clips match your search.</p>
      )}

      {installed &&
        clips.map((clip) => (
          <div
            key={clip.id}
            draggable
            onDragStart={(event) => {
              event.dataTransfer.setData('application/json', JSON.stringify({ type: 'midiclip', id: clip.id }));
              event.dataTransfer.effectAllowed = 'copy';
              onDragStart?.({ type: 'midiclip', id: clip.id });
            }}
            className="group flex w-full items-center gap-2 rounded-[6px] px-2 py-1.5 text-left transition-colors hover:bg-white/[0.04]"
          >
            <button
              type="button"
              className="flex size-6 shrink-0 items-center justify-center rounded-[4px] bg-white/[0.06]"
              title="Preview"
              onClick={() => void previewClip(clip.id)}
            >
              <FileMusic className="size-3 text-muted-foreground/70" />
            </button>
            <div className="min-w-0 flex-1">
              <div className="truncate text-xs text-foreground/90">{clip.name}</div>
              <div className="truncate text-[9px] text-muted-foreground/60">{clipMetaLine(clip)}</div>
              <div className="mt-0.5 flex gap-1">
                {clip.tags.slice(0, 2).map((tag) => (
                  <span key={tag} className="rounded-[3px] bg-white/[0.04] px-1 py-0.5 text-[9px] text-muted-foreground/60">
                    {tag}
                  </span>
                ))}
              </div>
            </div>
            {onAddClip && (
              <button
                type="button"
                title="Add to selected track"
                className="rounded p-1 text-muted-foreground/50 hover:text-white"
                onClick={() => onAddClip(clip.id)}
              >
                <Plus className="size-3.5" />
              </button>
            )}
          </div>
        ))}

      {!installed && builtin.length > 0 && (
        <div className="flex flex-col gap-1">
          <h4 className="px-2 text-[9px] font-medium uppercase tracking-wider text-muted-foreground/50">
            Built-in
          </h4>
          {builtin.map((pattern) => (
            <div
              key={pattern.id}
              draggable
              onDragStart={(event) => {
                event.dataTransfer.setData('application/json', JSON.stringify({ type: 'midiclip', id: pattern.id }));
                event.dataTransfer.effectAllowed = 'copy';
                onDragStart?.({ type: 'midiclip', id: pattern.id });
              }}
              className="group flex w-full items-center gap-2 rounded-[6px] px-2 py-1.5 hover:bg-white/[0.04]"
            >
              <button
                type="button"
                className="flex size-6 shrink-0 items-center justify-center rounded-[4px] bg-white/[0.06]"
                onClick={() => void previewClip(pattern.id, pattern.name)}
              >
                <FileMusic className="size-3 text-muted-foreground/70" />
              </button>
              <div className="min-w-0 flex-1">
                <div className="truncate text-xs text-foreground/90">{pattern.name}</div>
                <div className="text-[9px] text-muted-foreground/60">{pattern.durationBars} bars</div>
              </div>
              {onAddClip && (
                <button type="button" className="rounded p-1 text-muted-foreground/50 hover:text-white" onClick={() => onAddClip(pattern.id)}>
                  <Plus className="size-3.5" />
                </button>
              )}
            </div>
          ))}
        </div>
      )}
    </div>
  );
}
