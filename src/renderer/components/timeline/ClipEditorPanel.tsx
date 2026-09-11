import {
  memo,
  useCallback,
  useEffect,
  useMemo,
  useRef,
  useState
} from 'react';
import { Pause, Play } from 'lucide-react';
import * as Tone from 'tone';
import type { MidiClip, MidiNoteEvent, Track } from '@common/types';
import { resolveEditableClipNotes } from '@common/clipEditorNotes';
import { notePlacementSnapBars, type VerticalZoomPct } from '@/components/timeline/pianoRoll/pianoRollLayout';

import {
  DRUM_ROW_HEIGHT,
  MIDI_PPQ,
  barToX,
  barsToTick,
  displayMidiVelocity,
  drumEditorRows,
  quantizeDurationTicksToGrid,
  quantizeStartTickToGrid,
  tickToX
} from '@common/midiViewLayout';
import { getClipLength } from '@common/project';
import { clipLocalPlayheadBar } from '@common/midiSchedule';
import { midiChannelForTrackType } from '@common/clips';
import { clipWithPreviewNotes, noteMidi, notesForClipPreview } from '@/components/timeline/clipPreviewNotes';
import { parseTimeSignature, PX_PER_BEAT, gridStepBars, minClipLengthBars } from '@/components/timeline/timelineMath';
import { resumeNativeAudioContext } from '../../../audio/engine/audioContext';
import { getDesktopApi, hasElectronBridge } from '@/lib/ipc';
import { useAppStore } from '@/hooks/useAppStore';
import { useTimelineStore } from '@/hooks/useTimelineStore';
import { parseProjectKey, type ScaleType } from '../../../music/harmonicContext';
import { PianoRoll } from '@/components/timeline/pianoRoll/PianoRoll';
import { previewTrackPitch } from '@/components/timeline/pianoRoll/pianoRollPreview';
import { ClipLocalPlayhead } from '@/components/timeline/TimelinePlayhead';
import { audioEngine } from '@/services/audioEngine';

const DRUM_STEP_LABEL_W = 80;
const ZOOM_MIN = 0.25;
const ZOOM_MAX = 2.5;
const ZOOM_STEP = 0.25;

function scaleTypeForMidiCopilot(scale: ScaleType): string {
  if (scale === 'phrygian') {
    return 'minor';
  }
  if (scale === 'lydian') {
    return 'major';
  }
  return scale;
}

interface ClipEditorPanelProps {
  clip: MidiClip;
  currentKey?: string;
  currentScale?: ScaleType;
  isPreviewPlaying: boolean;
  embedded?: boolean;
  onClose: () => void;
  onPlayClipPreview: () => void;
  playDisabled: boolean;
  playTitle?: string;
  onSelectTargetTrack: (trackId: string) => void;
  onUpdateNotes: (notes: MidiNoteEvent[], options?: { historyLabel?: string }) => Promise<void>;
  timeSignature?: string;
  track: Track;
  tracksForPicker: Track[];
  quantizeStrength?: number;
  verticalZoomPct: VerticalZoomPct;
  frameToken: number;
}

function inferScaleTypeFromKey(key: string): ScaleType {
  const lower = key.toLowerCase();
  if (/\bdorian\b/.test(lower)) {
    return 'dorian';
  }
  if (/\bphrygian\b/.test(lower)) {
    return 'phrygian';
  }
  if (/\blydian\b/.test(lower)) {
    return 'lydian';
  }
  const { isMinor } = parseProjectKey(key);
  return isMinor ? 'minor' : 'major';
}

const DrumRoll = memo(function DrumRoll({
  clip,
  trackId,
  onUpdateNotes,
  pixelsPerBar,
  beatsPerBar,
  trackColor,
  snapBars: _snapBars
}: {
  clip: MidiClip;
  trackId: string;
  onUpdateNotes: (notes: MidiNoteEvent[], options?: { historyLabel?: string }) => Promise<void>;
  pixelsPerBar: number;
  beatsPerBar: number;
  trackColor: string;
  snapBars: number;
}) {
  const project = useAppStore((s) => s.currentProject);
  const editorToolDrum = useTimelineStore((s) => s.editorTool);
  const clipLenDrum = getClipLength(clip);
  const widthPx = useMemo(() => barToX(clipLenDrum, pixelsPerBar), [clipLenDrum, pixelsPerBar]);
  const stepsPerBar = Math.max(4, Math.round(beatsPerBar * 4));
  const numBars = Math.max(1, Math.ceil(clipLenDrum));
  const gridWDrum = Math.max(2400, widthPx);
  const scrollRefDrum = useRef<HTMLDivElement | null>(null);
  const drumNotes = useMemo(
    () => resolveEditableClipNotes(clip, project, beatsPerBar, 9),
    [beatsPerBar, clip, project]
  );
  const drumRows = useMemo(
    () => drumEditorRows(drumNotes.map((note) => noteMidi(note))),
    [drumNotes]
  );

  const tickPerStep = MIDI_PPQ / 4;
  const sixteenthIndex = (startTick: number) => Math.round(startTick / tickPerStep);

  const stepStartTick = (barIdx: number, stepIdx: number) =>
    barIdx * beatsPerBar * MIDI_PPQ + stepIdx * tickPerStep;

  const findDrumHit = (pitch: number, barIdx: number, stepIdx: number): MidiNoteEvent | undefined => {
    const cellIdx = sixteenthIndex(stepStartTick(barIdx, stepIdx));
    return drumNotes.find((n) => noteMidi(n) === pitch && sixteenthIndex(n.startTick) === cellIdx);
  };

  const toggleDrumStep = (pitch: number, barIdx: number, stepIdx: number) => {
    const t = stepStartTick(barIdx, stepIdx);
    const cellIdx = sixteenthIndex(t);
    const existing = drumNotes.find((n) => noteMidi(n) === pitch && sixteenthIndex(n.startTick) === cellIdx);
    if (editorToolDrum === 'erase') {
      if (existing) {
        void onUpdateNotes(
          drumNotes.filter((n) => n.id !== existing.id),
          { historyLabel: 'Drum step' }
        );
      }
      return;
    }
    if (editorToolDrum === 'draw' && existing) {
      return;
    }
    if (editorToolDrum === 'split') {
      return;
    }
    if (existing) {
      void onUpdateNotes(
        drumNotes.filter((n) => n.id !== existing.id),
        { historyLabel: 'Drum step' }
      );
    } else {
      const nn: MidiNoteEvent = {
        id: crypto.randomUUID().slice(0, 8),
        pitch,
        startTick: t,
        durationTicks: Math.max(1, Math.round(MIDI_PPQ / 8)),
        velocity: 100,
        channel: 9
      };
      void onUpdateNotes([...drumNotes, nn], { historyLabel: 'Drum step' });
    }
    previewTrackPitch(trackId, pitch, 100, 0.08);
  };

  const isPlayingDrum = useAppStore((s) => s.audioState.isPlaying);
  const clipPreviewClipIdDrum = useAppStore((s) => s.audioState.clipPreviewClipId ?? null);

  useEffect(() => {
    const live = isPlayingDrum || clipPreviewClipIdDrum === clip.id;
    if (!live) {
      return;
    }
    let frame = 0;
    const tick = () => {
      const el = scrollRefDrum.current;
      const local = clipLocalPlayheadBar(
        clip,
        audioEngine.getPlayheadBars(),
        isPlayingDrum,
        clipPreviewClipIdDrum,
        clip.id
      );
      if (el && local !== null) {
        const playheadScrollX =
          DRUM_STEP_LABEL_W + barToX(Math.min(Math.max(0, local), clipLenDrum), pixelsPerBar);
        const margin = 96;
        if (playheadScrollX < el.scrollLeft + margin) {
          el.scrollLeft = Math.max(0, playheadScrollX - margin);
        } else if (playheadScrollX > el.scrollLeft + el.clientWidth - margin) {
          el.scrollLeft = playheadScrollX - el.clientWidth + margin;
        }
      }
      frame = window.requestAnimationFrame(tick);
    };
    frame = window.requestAnimationFrame(tick);
    return () => window.cancelAnimationFrame(frame);
  }, [clip, clip.id, clipLenDrum, clipPreviewClipIdDrum, isPlayingDrum, pixelsPerBar]);

  const totalH = drumRows.length * DRUM_ROW_HEIGHT;

  return (
    <div ref={scrollRefDrum} className="h-full min-h-0 w-full overflow-auto bg-[#1A2233]">
      <div className="flex" style={{ width: DRUM_STEP_LABEL_W + gridWDrum, minWidth: '100%' }}>
        <div
          className="sticky left-0 z-20 shrink-0 border-r border-white/10 bg-[#121a22] shadow-[2px_0_8px_rgba(0,0,0,0.25)]"
          style={{ width: DRUM_STEP_LABEL_W, height: totalH }}
        >
          {drumRows.map((row, rowIdx) => (
            <div
              key={row.pitch}
              className="flex items-center gap-2 border-b border-white/[0.06] pl-3 pr-2"
              style={{
                height: DRUM_ROW_HEIGHT,
                background: rowIdx % 2 === 0 ? 'rgba(255,255,255,0.02)' : 'transparent'
              }}
            >
              <div
                className="size-[10px] shrink-0 rounded-full ring-1 ring-white/20"
                style={{ background: trackColor }}
                aria-hidden
              />
              <span className="truncate font-mono text-[11px] text-white/60">{row.label}</span>
            </div>
          ))}
        </div>
        <div className="relative shrink-0 bg-[#1e2838]" style={{ width: gridWDrum, height: totalH }}>
          <ClipLocalPlayhead
            clip={clip}
            clipId={clip.id}
            clipLen={clipLenDrum}
            pixelsPerBar={pixelsPerBar}
            isPlaying={isPlayingDrum}
            clipPreviewClipId={clipPreviewClipIdDrum}
          />
          <div className="pointer-events-none absolute inset-0 z-[5]">
            {drumNotes.map((note) => {
              const midi = noteMidi(note);
              const row = Math.max(0, drumRows.findIndex((entry) => entry.pitch === midi));
              const left = tickToX(note.startTick, pixelsPerBar, beatsPerBar);
              const width = Math.max(4, tickToX(note.durationTicks, pixelsPerBar, beatsPerBar));
              return (
                <div
                  key={`${note.id}-${note.startTick}-${note.pitch}`}
                  className="absolute rounded-[2px]"
                  style={{
                    left,
                    top: row * DRUM_ROW_HEIGHT + 4,
                    width,
                    height: DRUM_ROW_HEIGHT - 8,
                    background: `hsla(${row * 37}, 70%, 58%, ${Math.max(0.45, displayMidiVelocity(note.velocity) / 127)})`
                  }}
                />
              );
            })}
          </div>
          <div className="flex h-full flex-col">
            {drumRows.map((row, rowIdx) => (
              <div
                key={row.pitch}
                className="flex border-b border-white/[0.06]"
                style={{
                  height: DRUM_ROW_HEIGHT,
                  background: rowIdx % 2 === 0 ? 'rgba(255,255,255,0.02)' : 'transparent'
                }}
              >
                <div className="flex h-full min-w-0 flex-1">
                  {Array.from({ length: numBars }, (_, barIdx) => (
                    <div
                      key={barIdx}
                      className="flex shrink-0 border-l border-white/[0.06]"
                      style={{ width: pixelsPerBar }}
                    >
                      {Array.from({ length: stepsPerBar }, (_, step) => {
                        const beat = findDrumHit(row.pitch, barIdx, step);
                        const isOn = !!beat;
                        const isDownbeat = step % 4 === 0;
                        return (
                          <div
                            key={step}
                            role="button"
                            tabIndex={0}
                            className="flex h-full min-h-0 min-w-0 flex-1 cursor-pointer items-center justify-center outline-none focus-visible:ring-1 focus-visible:ring-sky-400/50"
                            style={{
                              background: isOn
                                ? 'rgba(255,255,255,0.06)'
                                : isDownbeat
                                  ? 'rgba(255,255,255,0.03)'
                                  : 'transparent',
                              borderLeft: isDownbeat
                                ? '1px solid rgba(255,255,255,0.08)'
                                : '1px solid rgba(255,255,255,0.03)'
                            }}
                            onKeyDown={(e) => {
                              if (e.key === 'Enter' || e.key === ' ') {
                                e.preventDefault();
                                toggleDrumStep(row.pitch, barIdx, step);
                              }
                            }}
                            onClick={(e) => {
                              e.stopPropagation();
                              toggleDrumStep(row.pitch, barIdx, step);
                            }}
                          />
                        );
                      })}
                    </div>
                  ))}
                </div>
              </div>
            ))}
          </div>
        </div>
      </div>
    </div>
  );
});

const EmptyEditorState = memo(function EmptyEditorState({ message }: { message: string }) {
  return (
    <div className="flex h-full min-h-[120px] items-center justify-center border border-dashed border-white/10 bg-[#1A2233] px-4 text-center text-sm text-white/50">
      {message}
    </div>
  );
});

function trackPickerList(track: Track, list: Track[]): Track[] {
  if (list.some((t) => t.id === track.id)) {
    return list;
  }
  return [track, ...list];
}

export const ClipEditorPanel = memo(function ClipEditorPanel({
  clip,
  currentKey,
  currentScale,
  isPreviewPlaying,
  embedded = false,
  onClose,
  onPlayClipPreview,
  playDisabled,
  playTitle,
  onSelectTargetTrack,
  onUpdateNotes,
  timeSignature = '4/4',
  track,
  tracksForPicker,
  quantizeStrength = 1,
  verticalZoomPct,
  frameToken
}: ClipEditorPanelProps) {
  const { beatsPerBar: tsBeats, beatUnit } = parseTimeSignature(timeSignature);
  const beatsPerBar = tsBeats > 0 ? tsBeats : 4;
  const gridSize = useTimelineStore((state) => state.gridSize);
  const [editorZoom, setEditorZoom] = useState(1);
  const pixelsPerBar = beatsPerBar * PX_PER_BEAT * editorZoom;
  const hasMidi = Boolean(clip) || Boolean(track.midiData?.clips?.length);
  const pickable = useMemo(() => trackPickerList(track, tracksForPicker), [track, tracksForPicker]);
  const instrumentLabel = String(track.instrumentId ?? track.type).replace(/_/g, ' ');
  const userSnapBars =
    gridSize === 'off' ? 0 : gridStepBars(gridSize, beatsPerBar, beatUnit);
  const snapBars =
    userSnapBars > 0 ? Math.max(minClipLengthBars(beatsPerBar, beatUnit), userSnapBars) : 0;
  const placeSnapBars = notePlacementSnapBars(
    snapBars,
    gridStepBars('1/16', beatsPerBar, beatUnit)
  );
  const highlightScale =
    currentKey?.trim().length ? currentScale ?? inferScaleTypeFromKey(currentKey) : undefined;

  const midiCopilotSettings = useAppStore((s) => s.midiCopilotSettings);
  const projectBpm = useAppStore((s) => s.currentProject?.bpm ?? 85);
  const currentProject = useAppStore((s) => s.currentProject);
  const pendingEdit = useAppStore((s) => s.pendingEdit);
  const pendingPreview = pendingEdit?.status === 'preview'
    ? {
        status: pendingEdit.status,
        proposedProject: pendingEdit.proposedProject,
        affected: pendingEdit.affected
      }
    : null;
  const previewThisClip = Boolean(
    pendingPreview
    && (pendingPreview.affected.clipIdsModified.includes(clip.id)
      || pendingPreview.affected.clipIdsAdded.includes(clip.id))
  );
  const proposalNotes = useMemo(() => {
    if (!previewThisClip || !pendingPreview) {
      return [] as MidiNoteEvent[];
    }
    return notesForClipPreview({
      clip,
      liveProject: currentProject,
      pending: pendingPreview
    });
  }, [clip, currentProject, pendingPreview, previewThisClip]);
  const editorNotes = useMemo(
    () =>
      previewThisClip
        ? proposalNotes
        : resolveEditableClipNotes(clip, currentProject, beatsPerBar),
    [beatsPerBar, clip, currentProject, previewThisClip, proposalNotes]
  );
  const [ghostNotes, setGhostNotes] = useState<MidiNoteEvent[]>([]);
  const copilotRequestId = useRef(0);

  const handlePreviewPlay = useCallback(() => {
    void (async () => {
      try {
        await resumeNativeAudioContext();
        await Tone.start();
      } catch {
        /* gesture/context */
      }
      onPlayClipPreview();
    })();
  }, [onPlayClipPreview]);

  const clipLenDisplay =
    typeof clip.lengthBars === 'number' && Number.isFinite(clip.lengthBars)
      ? clip.lengthBars
      : typeof clip.length === 'number' && Number.isFinite(clip.length)
        ? clip.length
        : getClipLength(clip);

  const previewTransportActive = isPreviewPlaying;

  useEffect(() => {
    let cancelled = false;
    let timerId: ReturnType<typeof setTimeout> | undefined;

    if (!midiCopilotSettings.enabled || track.type === 'drums') {
      setGhostNotes([]);
      return () => undefined;
    }

    const valid = resolveEditableClipNotes(clip, currentProject, beatsPerBar);
    if (valid.length < 4 || !hasElectronBridge()) {
      setGhostNotes([]);
      return () => undefined;
    }

    const { tonic } = parseProjectKey((currentKey ?? 'C Major').trim() || 'C Major');
    const scaleResolved = highlightScale ?? inferScaleTypeFromKey(currentKey ?? 'C Major');
    const scaleTok = scaleTypeForMidiCopilot(scaleResolved);
    const suggestionCount =
      midiCopilotSettings.aggressiveness === 'conservative'
        ? 4
        : midiCopilotSettings.aggressiveness === 'creative'
          ? 16
          : 8;
    const ch = midiChannelForTrackType(track.type);
    const clipLengthTicks = Math.max(1, barsToTick(getClipLength(clip), beatsPerBar));

    timerId = setTimeout(() => {
      const requestId = ++copilotRequestId.current;
      void (async () => {
        try {
          const payload = {
            notes: valid.map((n) => ({
              pitch: n.pitch,
              startTick: n.startTick,
              durationTicks: n.durationTicks,
              velocity: n.velocity
            })),
            key: tonic,
            scale: scaleTok,
            bpm: projectBpm,
            ppq: MIDI_PPQ,
            noteCount: suggestionCount,
            clipLengthTicks
          };
          const res = await getDesktopApi().midiCopilot.predict(payload);
          if (cancelled || requestId !== copilotRequestId.current) {
            return;
          }
          const nextGhost: MidiNoteEvent[] = (res.suggestions ?? [])
            .filter((s) => s.startTick >= 0 && s.startTick < clipLengthTicks)
            .map((s, i) => ({
              id: `_ghost_${s.startTick}_${s.pitch}_${i}`,
              pitch: s.pitch,
              startTick: s.startTick,
              durationTicks: Math.max(1, Math.min(s.durationTicks, clipLengthTicks - s.startTick)),
              velocity: Math.max(1, Math.min(127, Math.round(s.velocity))),
              channel: ch
            }));
          setGhostNotes(nextGhost);
        } catch {
          if (!cancelled) {
            setGhostNotes([]);
          }
        }
      })();
    }, 400);

    return () => {
      cancelled = true;
      if (timerId !== undefined) {
        window.clearTimeout(timerId);
      }
    };
  }, [
    beatsPerBar,
    clip,
    currentKey,
    currentProject,
    highlightScale,
    midiCopilotSettings.aggressiveness,
    midiCopilotSettings.enabled,
    projectBpm,
    track.type
  ]);

  return (
    <div className={`flex h-full w-full min-w-0 flex-col ${embedded ? 'bg-[#121214]' : 'bg-[#0B0F1A]'}`}>
      <header
        className={`grid w-full shrink-0 grid-cols-[1fr_minmax(0,auto)_1fr] items-center gap-2 border-b border-white/10 ${
          embedded ? 'min-h-8 px-2 py-1' : 'min-h-14 px-4 py-3 sm:px-5'
        }`}
      >
        <div className="flex min-w-0 items-center gap-3 pr-2">
          <div className="flex min-w-0 items-center gap-2.5 text-sm">
            <span className="shrink-0 text-sm font-medium text-white/50">Track</span>
            <select
              className="max-w-[min(100%,260px)] rounded-md border border-white/12 bg-black/35 py-2 pl-2.5 pr-2 text-base text-white/95 shadow-sm outline-none focus:border-white/25"
              value={track.id}
              onChange={(e) => onSelectTargetTrack(e.target.value)}
            >
              {pickable.map((t) => (
                <option key={t.id} value={t.id}>
                  {t.name}
                </option>
              ))}
            </select>
          </div>
          <div className="hidden h-5 w-px shrink-0 bg-white/10 md:block" />
          <div className="min-w-0 max-md:hidden">
            <div className="truncate text-base font-medium text-white/90">
              {track.name} · {clip.pattern}
            </div>
            <div className="truncate text-sm capitalize text-white/45">{instrumentLabel}</div>
          </div>
        </div>
        <div className="flex flex-wrap items-center justify-center gap-2.5 text-sm text-white/75">
          <button
            type="button"
            className={`mr-1 flex h-9 w-9 shrink-0 items-center justify-center rounded-md border text-white/90 transition hover:bg-white/[0.1] disabled:pointer-events-none disabled:opacity-40 ${
              previewTransportActive
                ? 'border-emerald-400/35 bg-emerald-500/15'
                : 'border-white/12 bg-white/[0.05]'
            }`}
            onClick={handlePreviewPlay}
            disabled={playDisabled}
            aria-label={previewTransportActive ? 'Stop clip preview' : 'Play clip preview'}
            title={playTitle}
          >
            {previewTransportActive ? (
              <Pause className="size-[18px]" strokeWidth={2.25} />
            ) : (
              <Play className="size-[18px] pl-0.5" strokeWidth={2.25} />
            )}
          </button>
          <span style={{ fontSize: 11, color: 'rgba(255,255,255,0.4)', marginLeft: 12 }}>
            {isPreviewPlaying
              ? '▶ Playing preview...'
              : `${editorNotes.length} notes · ${Number(clipLenDisplay).toFixed(1)} bars`}
          </span>
          <button
            type="button"
            className="flex h-9 w-9 items-center justify-center rounded-md border border-white/12 bg-white/[0.05] text-lg font-medium text-white/90 transition hover:bg-white/[0.1]"
            onClick={() => setEditorZoom((z) => Math.max(ZOOM_MIN, z - ZOOM_STEP))}
            aria-label="Zoom out"
          >
            −
          </button>
          <span className="min-w-[4.5rem] text-center font-mono text-sm tabular-nums text-white/90">
            {editorZoom.toFixed(2)}x
          </span>
          <button
            type="button"
            className="rounded-md border border-white/12 bg-white/[0.05] px-2 py-1 text-xs text-white/85 hover:bg-white/[0.1]"
            title="Quantize all notes to the current snap grid (100%). Hold Alt while drawing or dragging notes to skip snap."
            onClick={() => {
              setGhostNotes([]);
              const quantized = resolveEditableClipNotes(clip, currentProject, beatsPerBar).map((note) => ({
                ...note,
                startTick: quantizeStartTickToGrid(note.startTick, snapBars, beatsPerBar),
                durationTicks: quantizeDurationTicksToGrid(note.durationTicks, snapBars, beatsPerBar)
              }));
              void onUpdateNotes(quantized, { historyLabel: 'Quantize notes' });
            }}
          >
            Quantize
          </button>
          <button
            type="button"
            className="flex h-9 w-9 items-center justify-center rounded-md border border-white/12 bg-white/[0.05] text-lg font-medium text-white/90 transition hover:bg-white/[0.1]"
            onClick={() => setEditorZoom((z) => Math.min(ZOOM_MAX, z + ZOOM_STEP))}
            aria-label="Zoom in"
          >
            +
          </button>
        </div>
        <div className="flex justify-end pl-2">
          {!embedded ? (
            <button
              type="button"
              className="rounded-md p-1.5 text-2xl leading-none text-white/50 transition hover:bg-white/5 hover:text-white"
              onClick={() => {
                onClose();
              }}
              aria-label="Close clip editor"
            >
              ✕
            </button>
          ) : null}
        </div>
      </header>

      <div className="min-h-0 flex-1 overflow-hidden">
        {!hasMidi ? (
          <EmptyEditorState message="No MIDI clips on this track — project data may need normalization." />
        ) : track.type === 'drums' ? (
          <DrumRoll
            clip={previewThisClip ? clipWithPreviewNotes(clip, proposalNotes) : clip}
            trackId={track.id}
            onUpdateNotes={onUpdateNotes}
            pixelsPerBar={pixelsPerBar}
            beatsPerBar={beatsPerBar}
            snapBars={snapBars}
            trackColor={track.color}
          />
        ) : (
          <PianoRoll
            clip={previewThisClip ? clipWithPreviewNotes(clip, proposalNotes) : clip}
            trackId={track.id}
            onUpdateNotes={onUpdateNotes}
            pixelsPerBar={pixelsPerBar}
            beatsPerBar={beatsPerBar}
            snapBars={snapBars}
            placeSnapBars={placeSnapBars}
            quantizeStrength={quantizeStrength}
            currentKey={currentKey}
            currentScale={highlightScale}
            midiChannel={midiChannelForTrackType(track.type)}
            ghostNotes={ghostNotes}
            proposalNotes={[]}
            clearGhostNotes={() => setGhostNotes([])}
            copilotEnabled={midiCopilotSettings.enabled}
            chordProgression={
              track.midiData?.chordProgression?.length
                ? track.midiData.chordProgression
                : track.midiData?.chordProgressionBase
            }
            verticalZoomPct={verticalZoomPct}
            frameToken={frameToken}
          />
        )}
      </div>
    </div>
  );
});
