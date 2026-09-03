import { useEffect, useMemo, useRef, useState } from 'react';
import { ChevronDown } from 'lucide-react';

import { getTrackClips, shouldDisplayTrack } from '@common/tracks';
import { sortTracksForTimeline } from '@common/timelineRoles';
import type { AddTrackRequest, MusicProject, Track, TrackType } from '@common/types';
import { InstrumentPicker } from '@/components/tracks/InstrumentPicker';
import { ProducerBrainInspector } from '@/components/layout/ProducerBrainInspector';
import { useAppStore } from '@/hooks/useAppStore';
import { useTimelineStore } from '@/hooks/useTimelineStore';
import { RULER_HEIGHT_PX, TRACK_ROW_HEIGHT_PX } from '@/components/timeline/timelineMath';
import {
  updateClipMetaInProject,
  type ClipMetaPatch
} from '../../../services/projectMutation';

type SidebarTab = 'tracks' | 'groups';
type InspectorTab = 'clip' | 'track' | 'brain';

const INSPECTOR_OPEN_STORAGE_KEY = 'melodex-studio.sidebar.inspector-open.v1';

function readInspectorOpen(): boolean {
  try {
    return window.localStorage.getItem(INSPECTOR_OPEN_STORAGE_KEY) === '1';
  } catch {
    return false;
  }
}

interface TrackSidebarProps {
  project: MusicProject | null;
  onAddTrack: (request?: TrackType | AddTrackRequest) => void;
}

function dbLabel(db: number | undefined): string {
  const d = typeof db === 'number' ? db : -6;
  const rounded = Math.round(d * 10) / 10;
  return `${rounded > 0 ? '+' : ''}${rounded.toFixed(1)} dB`;
}

function trackDbToPercent(db: number | undefined): number {
  const d = typeof db === 'number' ? db : -6;
  return Math.round(Math.max(0, Math.min(100, ((d + 48) / 48) * 100)));
}

function percentToTrackDb(pct: number): number {
  return Math.max(-48, Math.min(6, (pct / 100) * 48 - 48));
}

function VolumeKnob({
  valueDb,
  onChange,
  color
}: {
  valueDb: number | undefined;
  onChange: (db: number) => void;
  color: string;
}) {
  const pct = trackDbToPercent(valueDb);
  return (
    <input
      type="range"
      min={0}
      max={100}
      value={pct}
      onClick={(e) => e.stopPropagation()}
      onChange={(e) => onChange(percentToTrackDb(Number(e.target.value)))}
      title={dbLabel(valueDb)}
      className="h-1.5 w-10 cursor-pointer appearance-none rounded-full bg-white/10 accent-[var(--knob)]"
      style={{ ['--knob' as string]: color }}
    />
  );
}

function TrackRow({
  track,
  selected,
  onSelect
}: {
  track: Track;
  selected: boolean;
  onSelect: () => void;
}) {
  const toggleTrackMute = useAppStore((s) => s.toggleTrackMute);
  const toggleTrackSolo = useAppStore((s) => s.toggleTrackSolo);
  const updateTrack = useAppStore((s) => s.updateTrack);
  const armedTrackId = useAppStore((s) => s.armedTrackId);
  const setArmedTrackId = useAppStore((s) => s.setArmedTrackId);

  return (
    <div
      className={`flex cursor-pointer items-stretch border-b border-white/[0.05] ${
        selected ? 'bg-white/[0.06]' : 'hover:bg-white/[0.03]'
      }`}
      style={{ height: TRACK_ROW_HEIGHT_PX }}
      onClick={onSelect}
    >
      <div className="w-1 shrink-0" style={{ backgroundColor: track.color || '#7C3AED' }} />
      <div className="flex min-w-0 flex-1 flex-col justify-center gap-1 px-2 py-1.5">
        <div className="flex items-center gap-1.5">
          <span className="min-w-0 flex-1 truncate text-[12px] font-medium text-white/90">{track.name}</span>
          <span className="shrink-0 text-[9px] uppercase tracking-wide text-white/35">
            {String(track.instrumentId ?? track.type).replace(/_/g, ' ').slice(0, 10)}
          </span>
        </div>
        <div className="flex items-center gap-1">
          <button
            type="button"
            className={`h-5 w-5 rounded text-[9px] font-semibold ${
              track.muted ? 'bg-amber-500/25 text-amber-200' : 'bg-white/[0.06] text-white/55'
            }`}
            onClick={(e) => {
              e.stopPropagation();
              void toggleTrackMute(track.id);
            }}
          >
            M
          </button>
          <button
            type="button"
            className={`h-5 w-5 rounded text-[9px] font-semibold ${
              track.solo ? 'bg-yellow-500/25 text-yellow-200' : 'bg-white/[0.06] text-white/55'
            }`}
            onClick={(e) => {
              e.stopPropagation();
              void toggleTrackSolo(track.id);
            }}
          >
            S
          </button>
          <button
            type="button"
            className={`flex h-5 w-5 items-center justify-center rounded text-[10px] ${
              armedTrackId === track.id || track.recordArmed
                ? 'bg-red-500/80 text-white'
                : 'bg-white/[0.06] text-white/40'
            }`}
            title="Arm for MIDI record"
            onClick={(e) => {
              e.stopPropagation();
              const next = armedTrackId === track.id ? null : track.id;
              setArmedTrackId(next);
              void updateTrack(track.id, (row) => ({ ...row, recordArmed: next === track.id }));
            }}
          >
            ●
          </button>
          <VolumeKnob
            valueDb={track.volume}
            color={track.color || '#88d26a'}
            onChange={(db) => {
              void updateTrack(track.id, (t) => ({ ...t, volume: db }));
            }}
          />
          <span className="ml-auto font-mono text-[9px] tabular-nums text-white/45">{dbLabel(track.volume)}</span>
        </div>
      </div>
    </div>
  );
}

function ClipInspector({
  project,
  trackId,
  clipId
}: {
  project: MusicProject;
  trackId: string;
  clipId: string;
}) {
  const updateProject = useAppStore((s) => s.updateProject);
  const track = project.tracks.find((t) => t.id === trackId);
  const clip = track ? getTrackClips(track).find((c) => c.id === clipId) : null;
  if (!clip || !track) {
    return <div className="px-3 py-4 text-[11px] text-muted-foreground">Select a clip to inspect.</div>;
  }

  const patch = (next: ClipMetaPatch, label: string) => {
    void updateProject((p) => updateClipMetaInProject(p, trackId, clipId, next), {
      historyLabel: label,
      preserveStatusLine: true
    });
  };

  const displayName = clip.name?.trim() || clip.pattern || `${track.name} clip`;
  const endBar = clip.startBar + clip.lengthBars;

  return (
    <div className="space-y-2.5 px-3 py-3 text-[11px]">
      <label className="block space-y-1">
        <span className="text-[9px] uppercase tracking-[0.14em] text-muted-foreground">Name</span>
        <input
          className="w-full rounded border border-white/10 bg-black/30 px-2 py-1.5 text-[12px] text-white/90 outline-none focus:border-white/25"
          value={displayName}
          onChange={(e) => patch({ name: e.target.value }, 'Renamed clip')}
        />
      </label>
      <div className="grid grid-cols-3 gap-2">
        <label className="space-y-1">
          <span className="text-[9px] uppercase tracking-[0.14em] text-muted-foreground">Start</span>
          <input
            type="number"
            step={0.25}
            className="w-full rounded border border-white/10 bg-black/30 px-2 py-1 font-mono text-[11px] text-white/90"
            value={clip.startBar}
            onChange={(e) =>
              patch({ startBar: Math.max(1, Number(e.target.value) || 1) }, 'Moved clip')
            }
          />
        </label>
        <label className="space-y-1">
          <span className="text-[9px] uppercase tracking-[0.14em] text-muted-foreground">End</span>
          <input
            type="number"
            step={0.25}
            className="w-full rounded border border-white/10 bg-black/30 px-2 py-1 font-mono text-[11px] text-white/90"
            value={Number(endBar.toFixed(2))}
            onChange={(e) => {
              const end = Math.max(clip.startBar + 0.25, Number(e.target.value) || clip.startBar + 1);
              patch({ lengthBars: end - clip.startBar }, 'Resized clip');
            }}
          />
        </label>
        <label className="space-y-1">
          <span className="text-[9px] uppercase tracking-[0.14em] text-muted-foreground">Length</span>
          <input
            type="number"
            step={0.25}
            className="w-full rounded border border-white/10 bg-black/30 px-2 py-1 font-mono text-[11px] text-white/90"
            value={Number(clip.lengthBars.toFixed(2))}
            onChange={(e) =>
              patch({ lengthBars: Math.max(0.25, Number(e.target.value) || 1) }, 'Resized clip')
            }
          />
        </label>
      </div>
      <div className="flex gap-4 pt-1">
        <label className="flex items-center gap-1.5 text-white/70">
          <input
            type="checkbox"
            checked={Boolean(clip.muted)}
            onChange={(e) => patch({ muted: e.target.checked }, e.target.checked ? 'Muted clip' : 'Unmuted clip')}
          />
          Muted
        </label>
        <label className="flex items-center gap-1.5 text-white/70">
          <input
            type="checkbox"
            checked={Boolean(clip.loop)}
            onChange={(e) => patch({ loop: e.target.checked }, 'Toggle clip loop')}
          />
          Loop
        </label>
      </div>
      <div className="grid grid-cols-2 gap-2">
        <label className="space-y-1">
          <span className="text-[9px] uppercase tracking-[0.14em] text-muted-foreground">Gain (dB)</span>
          <input
            type="number"
            step={0.5}
            min={-24}
            max={12}
            className="w-full rounded border border-white/10 bg-black/30 px-2 py-1 font-mono text-[11px] text-white/90"
            value={clip.gainDb ?? 0}
            onChange={(e) =>
              patch({ gainDb: Math.max(-24, Math.min(12, Number(e.target.value) || 0)) }, 'Clip gain')
            }
          />
        </label>
        <label className="space-y-1">
          <span className="text-[9px] uppercase tracking-[0.14em] text-muted-foreground">Transpose</span>
          <input
            type="number"
            step={1}
            min={-24}
            max={24}
            className="w-full rounded border border-white/10 bg-black/30 px-2 py-1 font-mono text-[11px] text-white/90"
            value={clip.transpose ?? 0}
            onChange={(e) => {
              const next = Math.max(-24, Math.min(24, Math.round(Number(e.target.value) || 0)));
              const prev = clip.transpose ?? 0;
              const delta = next - prev;
              void updateProject(
                (p) => {
                  const withMeta = updateClipMetaInProject(p, trackId, clipId, { transpose: next });
                  if (delta === 0) return withMeta;
                  return {
                    ...withMeta,
                    tracks: withMeta.tracks.map((t) =>
                      t.id !== trackId
                        ? t
                        : {
                            ...t,
                            midiData: {
                              ...(t.midiData ?? {}),
                              clips: getTrackClips(t).map((c) =>
                                c.id !== clipId
                                  ? c
                                  : {
                                      ...c,
                                      notes: c.notes.map((n) => ({
                                        ...n,
                                        pitch: Math.max(0, Math.min(127, n.pitch + delta))
                                      })),
                                      updatedAt: new Date().toISOString()
                                    }
                              )
                            }
                          }
                    )
                  };
                },
                { historyLabel: `Transpose clip ${next > 0 ? '+' : ''}${next}`, preserveStatusLine: true }
              );
            }}
          />
        </label>
      </div>
    </div>
  );
}

function TrackInspector({ track }: { track: Track | null }) {
  const updateTrack = useAppStore((s) => s.updateTrack);
  if (!track) {
    return <div className="px-3 py-4 text-[11px] text-muted-foreground">Select a track to inspect.</div>;
  }
  return (
    <div className="space-y-2.5 px-3 py-3 text-[11px]">
      <label className="block space-y-1">
        <span className="text-[9px] uppercase tracking-[0.14em] text-muted-foreground">Name</span>
        <input
          className="w-full rounded border border-white/10 bg-black/30 px-2 py-1.5 text-[12px] text-white/90 outline-none focus:border-white/25"
          value={track.name}
          onChange={(e) => void updateTrack(track.id, (t) => ({ ...t, name: e.target.value }))}
        />
      </label>
      <div className="grid grid-cols-2 gap-2">
        <label className="space-y-1">
          <span className="text-[9px] uppercase tracking-[0.14em] text-muted-foreground">Volume</span>
          <input
            type="number"
            step={0.5}
            className="w-full rounded border border-white/10 bg-black/30 px-2 py-1 font-mono text-[11px] text-white/90"
            value={Number((track.volume ?? -6).toFixed(1))}
            onChange={(e) =>
              void updateTrack(track.id, (t) => ({
                ...t,
                volume: Math.max(-48, Math.min(6, Number(e.target.value) || 0))
              }))
            }
          />
        </label>
        <label className="space-y-1">
          <span className="text-[9px] uppercase tracking-[0.14em] text-muted-foreground">Pan</span>
          <input
            type="number"
            step={0.05}
            min={-1}
            max={1}
            className="w-full rounded border border-white/10 bg-black/30 px-2 py-1 font-mono text-[11px] text-white/90"
            value={Number((track.pan ?? 0).toFixed(2))}
            onChange={(e) =>
              void updateTrack(track.id, (t) => ({
                ...t,
                pan: Math.max(-1, Math.min(1, Number(e.target.value) || 0))
              }))
            }
          />
        </label>
      </div>
      <div className="flex gap-4 pt-1">
        <span className={`rounded px-1.5 py-0.5 text-[10px] ${track.muted ? 'bg-amber-500/20 text-amber-200' : 'bg-white/5 text-white/45'}`}>
          {track.muted ? 'Muted' : 'Active'}
        </span>
        <span className={`rounded px-1.5 py-0.5 text-[10px] ${track.solo ? 'bg-yellow-500/20 text-yellow-200' : 'bg-white/5 text-white/45'}`}>
          {track.solo ? 'Solo' : 'Not solo'}
        </span>
      </div>
    </div>
  );
}

export function TrackSidebar({
  project,
  onAddTrack
}: TrackSidebarProps) {
  const [listTab, setListTab] = useState<SidebarTab>('tracks');
  const [inspectorTab, setInspectorTab] = useState<InspectorTab>('clip');
  const [inspectorOpen, setInspectorOpen] = useState(readInspectorOpen);
  const scrollRef = useRef<HTMLDivElement>(null);
  const selectedTrackId = useTimelineStore((s) => s.selectedTrackId);
  const setSelectedTrack = useTimelineStore((s) => s.setSelectedTrack);
  const scrollY = useTimelineStore((s) => s.scrollY);
  const setViewport = useTimelineStore((s) => s.setViewport);
  const activeClipId = useTimelineStore((s) => s.activeClipId);
  const activeClipTrackId = useTimelineStore((s) => s.activeClipTrackId);
  const openClipEditor = useTimelineStore((s) => s.openClipEditor);
  const selectedClipIds = useAppStore((s) => s.selectedClipIds);
  const clearClipSelection = useAppStore((s) => s.clearClipSelection);

  const tracks = useMemo(
    () => sortTracksForTimeline(project?.tracks.filter(shouldDisplayTrack) ?? []),
    [project]
  );

  const selectedTrack =
    tracks.find((t) => t.id === selectedTrackId) ??
    tracks.find((t) => t.id === activeClipTrackId) ??
    null;

  const focusClipId =
    activeClipId ??
    ([...selectedClipIds][0] ?? null);

  const focusClipTrackId =
    activeClipTrackId ??
    (focusClipId
      ? tracks.find((t) => getTrackClips(t).some((c) => c.id === focusClipId))?.id ?? null
      : null);

  useEffect(() => {
    const el = scrollRef.current;
    if (!el) return;
    if (Math.abs(el.scrollTop - scrollY) > 1) {
      el.scrollTop = scrollY;
    }
  }, [scrollY]);

  return (
    <aside className="flex h-full w-full min-w-0 flex-col bg-[var(--studio-rail,#1a1a1e)]">
      <div className="flex shrink-0 border-b border-white/[0.07]">
        {(['tracks', 'groups'] as const).map((tab) => (
          <button
            key={tab}
            type="button"
            onClick={() => setListTab(tab)}
            className={`flex-1 px-3 py-2 text-[10px] font-semibold uppercase tracking-[0.16em] ${
              listTab === tab ? 'border-b-2 border-white/70 text-white' : 'text-white/40'
            }`}
          >
            {tab}
          </button>
        ))}
      </div>

      <div
        className="shrink-0 border-b border-white/[0.06] px-3 text-[10px] uppercase tracking-[0.14em] text-white/35"
        style={{ height: RULER_HEIGHT_PX, display: 'flex', alignItems: 'center' }}
      >
        {listTab === 'tracks' ? `${tracks.length} tracks` : 'Groups'}
      </div>

      {listTab === 'groups' ? (
        <div className="flex flex-1 items-center justify-center px-4 text-center text-[11px] leading-5 text-muted-foreground">
          Track folders / groups are coming soon. Use role ordering in the arrangement for now.
        </div>
      ) : (
        <>
          <div
            ref={scrollRef}
            className="min-h-0 flex-1 overflow-auto"
            onWheel={(event) => {
              const el = event.currentTarget;
              if (!event.shiftKey || el.scrollWidth <= el.clientWidth + 1) {
                return;
              }
              event.preventDefault();
              el.scrollLeft += event.deltaY || event.deltaX;
            }}
            onScroll={(e) => {
              const next = e.currentTarget.scrollTop;
              if (Math.abs(next - scrollY) > 1) {
                setViewport({ scrollY: next });
              }
            }}
          >
            <div className="min-w-[320px]">
              {tracks.map((track) => (
                <TrackRow
                  key={track.id}
                  track={track}
                  selected={selectedTrack?.id === track.id}
                  onSelect={() => {
                    clearClipSelection();
                    setSelectedTrack(track.id);
                    const clips = getTrackClips(track);
                    if (clips[0]) {
                      openClipEditor(clips[0].id, track.id);
                      setInspectorTab('clip');
                    } else {
                      setInspectorTab('track');
                    }
                  }}
                />
              ))}
            </div>
          </div>
          <div className="shrink-0 border-t border-white/[0.07] p-2">
            <InstrumentPicker onSelect={(request) => onAddTrack(request)} />
          </div>
        </>
      )}

      <button
        type="button"
        className="flex shrink-0 items-center justify-between border-t border-white/[0.08] bg-black/20 px-3 py-2.5 text-left"
        onClick={() => {
          setInspectorOpen((open) => {
            const next = !open;
            try {
              window.localStorage.setItem(INSPECTOR_OPEN_STORAGE_KEY, next ? '1' : '0');
            } catch {
              /* ignore */
            }
            return next;
          });
        }}
        title={inspectorOpen ? 'Minimize inspector' : 'Expand inspector'}
      >
        <span className="text-[10px] font-semibold uppercase tracking-[0.16em] text-white/70">Master</span>
        <span className="flex items-center gap-2">
          <span className="h-2 w-16 overflow-hidden rounded-full bg-white/10">
            <span className="block h-full w-[42%] rounded-full bg-gradient-to-r from-emerald-500/80 to-lime-400/70" />
          </span>
          <ChevronDown
            className={`size-3 text-white/45 transition-transform ${inspectorOpen ? 'rotate-180' : ''}`}
          />
        </span>
      </button>

      {inspectorOpen ? (
      <div className="flex h-[260px] shrink-0 flex-col border-t border-white/[0.08]">
        <div className="flex shrink-0 border-b border-white/[0.07]">
          {(['clip', 'track', 'brain'] as const).map((tab) => (
            <button
              key={tab}
              type="button"
              onClick={() => setInspectorTab(tab)}
              className={`flex-1 px-2 py-2 text-[10px] font-semibold uppercase tracking-[0.14em] ${
                inspectorTab === tab ? 'border-b-2 border-white/70 text-white' : 'text-white/40'
              }`}
            >
              {tab === 'brain' ? 'brain' : tab}
            </button>
          ))}
        </div>
        <div className="min-h-0 flex-1 overflow-y-auto">
          {inspectorTab === 'clip' && project && focusClipId && focusClipTrackId ? (
            <ClipInspector project={project} trackId={focusClipTrackId} clipId={focusClipId} />
          ) : inspectorTab === 'clip' ? (
            <div className="px-3 py-4 text-[11px] text-muted-foreground">Select a clip to inspect.</div>
          ) : inspectorTab === 'brain' ? (
            <ProducerBrainInspector project={project} />
          ) : (
            <TrackInspector track={selectedTrack} />
          )}
        </div>
      </div>
      ) : null}
    </aside>
  );
}
