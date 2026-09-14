import { type ReactNode, useEffect, useMemo, useRef, useState } from 'react';
import { Drum, Folder, Guitar, Library, ListMusic } from 'lucide-react';

import { getInstrumentDefinition } from '../../../audio/instruments/instrumentRegistry';
import { sortTracksForTimeline } from '@common/timelineRoles';
import { getTrackClips, shouldDisplayTrack } from '@common/tracks';
import type { AddTrackRequest, MusicProject, Track, TrackType } from '@common/types';
import { InstrumentPicker } from '@/components/tracks/InstrumentPicker';
import { useAppStore } from '@/hooks/useAppStore';
import { useLibraryStore } from '@/hooks/useLibraryStore';
import { useTimelineStore } from '@/hooks/useTimelineStore';
import { clearArrangementSelection, dismissExclusiveArrangementHighlight } from '@/lib/arrangementShortcuts';
import { RULER_HEIGHT_PX, TRACK_ROW_HEIGHT_PX } from '@/components/timeline/timelineMath';

type SidebarTab = 'tracks' | 'groups';

const SIDEBAR_TABS: { id: SidebarTab; label: string; icon: typeof ListMusic }[] = [
  { id: 'tracks', label: 'Tracks', icon: ListMusic },
  { id: 'groups', label: 'Groups', icon: Folder }
];

interface TrackSidebarProps {
  project: MusicProject | null;
  onAddTrack: (request?: TrackType | AddTrackRequest) => void;
  toolsMode: 'chord' | 'drum' | null;
  onToggleChord: () => void;
  onToggleDrum: () => void;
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
      className="h-1.5 w-10 cursor-pointer appearance-none rounded-none bg-white/10 accent-white/50"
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
  const setTrackInstrument = useAppStore((s) => s.setTrackInstrument);
  const armedTrackId = useAppStore((s) => s.armedTrackId);
  const setArmedTrackId = useAppStore((s) => s.setArmedTrackId);
  const instrumentLabel =
    getInstrumentDefinition(String(track.instrumentId ?? ''))?.name ??
    String(track.instrumentId ?? track.type).replace(/_/g, ' ');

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
          <div className="shrink-0" onClick={(event) => event.stopPropagation()}>
            <InstrumentPicker
              mode="replace"
              triggerLabel={instrumentLabel}
              onSelect={(request) => {
                if (request.instrumentId) {
                  void setTrackInstrument(track.id, request.instrumentId);
                }
              }}
            />
          </div>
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

function SidebarIconButton({
  label,
  active,
  onClick,
  children
}: {
  label: string;
  active: boolean;
  onClick: () => void;
  children: ReactNode;
}) {
  return (
    <button
      type="button"
      title={label}
      aria-label={label}
      aria-pressed={active}
      onClick={onClick}
      className={`flex size-7 items-center justify-center rounded-none ${
        active
          ? 'bg-white/[0.1] text-white'
          : 'text-white/40 hover:bg-white/[0.05] hover:text-white/70'
      }`}
    >
      {children}
    </button>
  );
}

export function TrackSidebar({
  project,
  onAddTrack,
  toolsMode,
  onToggleChord,
  onToggleDrum
}: TrackSidebarProps) {
  const [listTab, setListTab] = useState<SidebarTab>('tracks');
  const scrollRef = useRef<HTMLDivElement>(null);
  const isLibraryOpen = useLibraryStore((s) => s.isLibraryOpen);
  const toggleLibrary = useLibraryStore((s) => s.toggleLibrary);
  const selectedTrackId = useTimelineStore((s) => s.selectedTrackId);
  const setSelectedTrack = useTimelineStore((s) => s.setSelectedTrack);
  const scrollY = useTimelineStore((s) => s.scrollY);
  const setViewport = useTimelineStore((s) => s.setViewport);
  const openClipEditor = useTimelineStore((s) => s.openClipEditor);
  const clearClipSelection = useAppStore((s) => s.clearClipSelection);

  const tracks = useMemo(
    () => sortTracksForTimeline(project?.tracks.filter(shouldDisplayTrack) ?? []),
    [project]
  );

  const selectedTrack =
    tracks.find((t) => t.id === selectedTrackId) ?? null;

  useEffect(() => {
    const el = scrollRef.current;
    if (!el) return;
    if (Math.abs(el.scrollTop - scrollY) > 1) {
      el.scrollTop = scrollY;
    }
  }, [scrollY]);

  return (
    <aside className="flex h-full w-full min-w-0 flex-col bg-[var(--studio-rail,#1a1a1e)]">
      <div className="studio-panel-header gap-0.5 px-1.5">
        {SIDEBAR_TABS.map(({ id, label, icon: Icon }) => (
          <SidebarIconButton
            key={id}
            label={label}
            active={listTab === id}
            onClick={() => setListTab(id)}
          >
            <Icon className="size-3.5" strokeWidth={1.75} />
          </SidebarIconButton>
        ))}
        <div className="mx-0.5 h-4 w-px shrink-0 bg-white/10" />
        <SidebarIconButton
          label={isLibraryOpen ? 'Close Library' : 'Open Library'}
          active={isLibraryOpen}
          onClick={() => toggleLibrary()}
        >
          <Library className="size-3.5" strokeWidth={1.75} />
        </SidebarIconButton>
        <SidebarIconButton
          label="Chord assistant"
          active={toolsMode === 'chord'}
          onClick={onToggleChord}
        >
          <Guitar className="size-3.5" strokeWidth={1.75} />
        </SidebarIconButton>
        <SidebarIconButton
          label="Drum machine"
          active={toolsMode === 'drum'}
          onClick={onToggleDrum}
        >
          <Drum className="size-3.5" strokeWidth={1.75} />
        </SidebarIconButton>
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
                    if (selectedTrack?.id === track.id) {
                      clearArrangementSelection();
                      return;
                    }
                    dismissExclusiveArrangementHighlight();
                    clearClipSelection();
                    setSelectedTrack(track.id);
                    const clips = getTrackClips(track);
                    if (clips[0]) {
                      openClipEditor(clips[0].id, track.id);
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
    </aside>
  );
}
