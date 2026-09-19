import { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import { Check, CircleAlert, Copy, Download, FileAudio, FolderOpen, Loader2, X } from 'lucide-react';

import { getAudibleTracks } from '@common/audioRender';
import { getTrackClips } from '@common/tracks';
import { resolveClipNotes } from '@common/patterns';
import type {
  ExportMasterFormat,
  ExportStemFormat,
  ExportStemTrackProgress,
  MusicProject,
  Track
} from '@common/types';
import { Button } from '@/components/ui/button';
import { getDesktopApi, hasElectronBridge } from '@/lib/ipc';
import { useAppStore } from '@/hooks/useAppStore';
import { cn } from '@/lib/utils';

type ExportModeUi = 'stems' | 'stereo_mix' | 'both' | 'midi';
type AudioCodecUi = 'wav24' | 'mp3' | 'flac';
type LoudnessTargetUi = 'streaming' | 'club' | 'off';
const WAV_ONLY_CODECS: AudioCodecUi[] = ['wav24'];

const LOUDNESS_TARGET_LUFS: Record<LoudnessTargetUi, number | null> = {
  streaming: -14,
  club: -9,
  off: null
};

const MODE_OPTIONS: { value: ExportModeUi; label: string }[] = [
  { value: 'stems', label: 'Stems' },
  { value: 'stereo_mix', label: 'Mix' },
  { value: 'both', label: 'Stems + mix' },
  { value: 'midi', label: 'MIDI' }
];

const CODEC_OPTIONS: { value: AudioCodecUi; label: string; hint: string }[] = [
  { value: 'wav24', label: 'WAV', hint: '24-bit PCM' },
  { value: 'mp3', label: 'MP3', hint: '320 kbps' },
  { value: 'flac', label: 'FLAC', hint: 'Lossless' }
];

const LOUDNESS_OPTIONS: { value: LoudnessTargetUi; label: string; hint: string }[] = [
  { value: 'streaming', label: 'Streaming', hint: '−14 LUFS' },
  { value: 'club', label: 'Club', hint: '−9 LUFS' },
  { value: 'off', label: 'Off', hint: 'No loudnorm' }
];

function parentFolder(filePath: string): string {
  const i = Math.max(filePath.lastIndexOf('/'), filePath.lastIndexOf('\\'));
  return i >= 0 ? filePath.slice(0, i) : '';
}

function fileNameOf(filePath: string): string {
  const i = Math.max(filePath.lastIndexOf('/'), filePath.lastIndexOf('\\'));
  return i >= 0 ? filePath.slice(i + 1) : filePath;
}

function fileExtOf(filePath: string): string {
  const name = fileNameOf(filePath);
  const i = name.lastIndexOf('.');
  return i >= 0 ? name.slice(i + 1).toUpperCase() : '';
}

function folderLabel(dir: string): string {
  if (!dir.trim()) return 'Choose a folder';
  const parts = dir.split(/[/\\]/).filter(Boolean);
  if (parts.length <= 2) return parts.join('/');
  return `…/${parts.slice(-2).join('/')}`;
}

function trackTypeLabel(type: string): string {
  return type.replace(/_/g, ' ');
}

function stemStatusLabel(status: ExportStemTrackProgress['status'] | undefined): string {
  if (status === 'done') return 'Done';
  if (status === 'error') return 'Failed';
  if (status === 'encoding') return 'Encoding';
  if (status === 'rendering') return 'Rendering';
  return 'Waiting';
}

function isMixFile(filePath: string): boolean {
  return /(?:^|[_-])mix\.[^.]+$/i.test(fileNameOf(filePath));
}

/** True if the track has MIDI notes the P0 exporter will actually render. */
function hasExportableContent(track: Track, project: MusicProject): boolean {
  return getTrackClips(track).some(
    (clip) => clip.kind !== 'audio' && resolveClipNotes(clip, project).length > 0
  );
}

function exportableTracks(project: MusicProject): Track[] {
  return getAudibleTracks(project).filter((track) => hasExportableContent(track, project));
}

function midiExportableTracks(project: MusicProject): Track[] {
  return getAudibleTracks(project).filter((track) => hasExportableContent(track, project));
}

function mapStemFmt(ui: AudioCodecUi): ExportStemFormat {
  return ui === 'wav24' ? 'wav24' : ui;
}

function mapMasterFmt(ui: AudioCodecUi): ExportMasterFormat {
  return ui === 'wav24' ? 'wav' : ui;
}

function estimateStemEtaSeconds(doneDurationsMs: readonly number[], stemSelCount: number): number | null {
  if (stemSelCount <= 0 || doneDurationsMs.length === 0) return null;
  const remaining = stemSelCount - doneDurationsMs.length;
  if (remaining <= 0) return 0;
  const avg = doneDurationsMs.reduce((a, b) => a + b, 0) / doneDurationsMs.length;
  return Math.max(1, Math.round((remaining * avg) / 1000));
}

function Segmented<T extends string>({
  value,
  options,
  onChange,
  equal = true
}: {
  value: T;
  options: { value: T; label: string; hint?: string }[];
  onChange: (value: T) => void;
  equal?: boolean;
}) {
  return (
    <div className="flex rounded-md border border-white/10 bg-black/40 p-0.5">
      {options.map((option) => {
        const active = value === option.value;
        return (
          <button
            key={option.value}
            type="button"
            aria-pressed={active}
            onClick={() => onChange(option.value)}
            className={cn(
              'rounded-[5px] px-2.5 py-1.5 text-left transition-colors',
              equal ? 'min-w-0 flex-1' : 'shrink-0',
              active ? 'bg-white/[0.12] text-white' : 'text-white/45 hover:text-white/80'
            )}
          >
            <span className="block text-center text-[11px] font-medium leading-none">{option.label}</span>
            {option.hint ? (
              <span
                className={cn(
                  'mt-1 block text-center text-[9px] leading-none',
                  active ? 'text-white/55' : 'text-white/30'
                )}
              >
                {option.hint}
              </span>
            ) : null}
          </button>
        );
      })}
    </div>
  );
}

interface ExportDialogProps {
  project: MusicProject;
  onClose: () => void;
}

export function ExportDialog({ project, onClose }: ExportDialogProps) {
  const audioTracks = useMemo(() => exportableTracks(project), [project]);
  const midiTracks = useMemo(() => midiExportableTracks(project), [project]);
  const setStatusLineGlobal = useAppStore((s) => s.setStatusLine);
  const exportDefaults = useAppStore((s) => s.userPreferences.exportDefaults);
  const rememberLastExportLocation = useAppStore((s) => s.userPreferences.rememberLastExportLocation);
  const exportCodecs = useAppStore((s) => s.appInfo?.exportCodecs);
  const ffmpegExport = useAppStore((s) => s.appInfo?.ffmpegExport === true);

  const projectParent = project.filePath ? parentFolder(project.filePath) : '';
  const [outputDir, setOutputDir] = useState<string>(projectParent);
  const allowedCodecs = exportCodecs ?? WAV_ONLY_CODECS;
  const codecOptions = useMemo(
    () => CODEC_OPTIONS.filter((option) => allowedCodecs.includes(option.value)),
    [allowedCodecs]
  );
  const [codec, setCodec] = useState<AudioCodecUi>(
    codecOptions.some((option) => option.value === exportDefaults.codec) ? exportDefaults.codec : 'wav24'
  );
  const [exportMode, setExportMode] = useState<ExportModeUi>(exportDefaults.mode);
  const [loudnessTarget, setLoudnessTarget] = useState<LoudnessTargetUi>(
    ffmpegExport ? exportDefaults.loudnessTarget : 'off'
  );
  const [selected, setSelected] = useState<Record<string, boolean>>({});
  const [phase, setPhase] = useState<'idle' | 'running' | 'done' | 'error'>('idle');
  const [errorHint, setErrorHint] = useState<string | null>(null);
  const [stemStatus, setStemStatus] = useState<Record<string, ExportStemTrackProgress['status']>>({});
  const [overallProgress, setOverallProgress] = useState<number | undefined>();
  const [etaSeconds, setEtaSeconds] = useState<number | null>(null);
  const [resultPayload, setResultPayload] = useState<{
    files: string[];
    masterMeasuredLufs?: number;
    masterTargetLufs?: number;
  } | null>(null);
  const [copiedFolder, setCopiedFolder] = useState(false);

  const durationsMs = useRef<number[]>([]);
  const stemStartedAtMs = useRef<number | null>(null);

  const midiOn = exportMode === 'midi';
  const stemsOn = exportMode === 'stems' || exportMode === 'both';
  const masterOn = exportMode === 'stereo_mix' || exportMode === 'both';
  const visibleTracks = midiOn ? midiTracks : audioTracks;
  const selectedCount = visibleTracks.filter((track) => selected[track.id]).length;
  const selectedTrackIds = useMemo(
    () => visibleTracks.filter((t) => selected[t.id]).map((t) => t.id),
    [visibleTracks, selected]
  );
  const needsTrackPick = stemsOn || midiOn;
  const canExport =
    outputDir.trim().length > 0 && (!needsTrackPick || (visibleTracks.length > 0 && selectedCount > 0));
  const progressPct =
    typeof overallProgress === 'number' ? Math.max(0, Math.min(100, Math.round(overallProgress * 100))) : null;
  const resultFolder = resultPayload?.files[0] ? parentFolder(resultPayload.files[0]) : outputDir;

  useEffect(() => {
    setSelected(Object.fromEntries(visibleTracks.map((t) => [t.id, true])));
  }, [visibleTracks]);

  useEffect(() => {
    if (!allowedCodecs.includes(codec)) {
      setCodec('wav24');
    }
    if (!ffmpegExport && loudnessTarget !== 'off') {
      setLoudnessTarget('off');
    }
  }, [allowedCodecs, codec, ffmpegExport, loudnessTarget]);

  useEffect(() => {
    if (!rememberLastExportLocation || !hasElectronBridge()) {
      return;
    }
    let cancelled = false;
    void getDesktopApi()
      .exportLocation.getRememberedDirectory()
      .then((dir) => {
        if (!cancelled && dir) {
          setOutputDir(dir);
        }
      });
    return () => {
      cancelled = true;
    };
  }, [rememberLastExportLocation]);

  const close = useCallback(() => {
    if (phase === 'running') return;
    onClose();
  }, [onClose, phase]);

  useEffect(() => {
    const onKey = (event: KeyboardEvent) => {
      if (event.key === 'Escape') {
        close();
      }
    };
    window.addEventListener('keydown', onKey);
    return () => window.removeEventListener('keydown', onKey);
  }, [close]);

  const browse = useCallback(async () => {
    if (!hasElectronBridge()) return;
    const api = getDesktopApi();
    const picked = await (api.dialog?.openDirectory(outputDir.trim() ? outputDir : null) ??
      Promise.resolve(null));
    if (picked) setOutputDir(picked);
  }, [outputDir]);

  const toggleTrack = useCallback((id: string) => {
    setSelected((prev) => ({ ...prev, [id]: !prev[id] }));
  }, []);

  const toggleAll = useCallback(() => {
    const allOn = visibleTracks.every((t) => selected[t.id]);
    setSelected(Object.fromEntries(visibleTracks.map((t) => [t.id, !allOn])));
  }, [visibleTracks, selected]);

  const copyFolder = useCallback(async () => {
    const dir = resultFolder.trim();
    if (!dir) return;
    try {
      await navigator.clipboard.writeText(dir);
      setCopiedFolder(true);
    } catch {
      /* clipboard can be blocked in some embed contexts */
    }
  }, [resultFolder]);

  useEffect(() => {
    if (!copiedFolder) return;
    const id = window.setTimeout(() => setCopiedFolder(false), 1400);
    return () => window.clearTimeout(id);
  }, [copiedFolder]);

  const exportAgain = useCallback(() => {
    setPhase('idle');
    setResultPayload(null);
    setErrorHint(null);
    setOverallProgress(undefined);
    setStemStatus({});
    setEtaSeconds(null);
    setCopiedFolder(false);
  }, []);

  const finishExportCleanup = (unsubProgress: () => void, unsubStem?: () => void): void => {
    unsubProgress();
    unsubStem?.();
    useAppStore.setState({ isExporting: false });
  };

  const runExport = useCallback(async () => {
    if (!hasElectronBridge()) {
      setErrorHint('Export requires the Electron app.');
      setPhase('error');
      return;
    }

    const dir = outputDir.trim();
    if (!dir.length) {
      setErrorHint('Choose an output folder.');
      setPhase('error');
      return;
    }

    if (midiOn && selectedTrackIds.length === 0) {
      setErrorHint('Select at least one track for MIDI export.');
      setPhase('error');
      return;
    }

    if (!midiOn && stemsOn && selectedTrackIds.length === 0) {
      setErrorHint('Select at least one track for stem export.');
      setPhase('error');
      return;
    }

    const api = getDesktopApi();
    const exportOperation = useAppStore.getState().captureProjectOperation('export');
    if (!exportOperation) {
      setErrorHint('The project changed before export could begin.');
      setPhase('error');
      return;
    }
    const exportProject = exportOperation.snapshot.project;
    durationsMs.current = [];
    stemStartedAtMs.current = null;
    setStemStatus({});
    setEtaSeconds(null);
    setOverallProgress(undefined);
    setErrorHint(null);
    setPhase('running');
    setResultPayload(null);
    useAppStore.setState({ isExporting: true });

    if (midiOn) {
      try {
        const res = await api.project.exportMidi(exportProject, {
          directory: dir,
          selectedTrackIds,
          projectRevision: exportOperation.snapshot.revision,
          operationId: exportOperation.token.operationId
        });
        useAppStore.setState({ isExporting: false });
        if (!res.success || !res.data) {
          setErrorHint(res.error ?? res.message);
          setPhase('error');
          setStatusLineGlobal(res.message);
          return;
        }
        setResultPayload({ files: res.data.files });
        setPhase('done');
        setStatusLineGlobal(res.message);
      } catch (e: unknown) {
        useAppStore.setState({ isExporting: false });
        setPhase('error');
        setErrorHint(e instanceof Error ? e.message : String(e));
      }
      return;
    }

    const unsubProgress = api.project.onExportProgress((progress) => {
      setOverallProgress(progress.progress);
      setStatusLineGlobal(progress.message);
    });

    const stemSelCount = stemsOn ? selectedTrackIds.length : 0;
    const unsubStem = api.project.onExportStemTrackProgress((payload) => {
      setStemStatus((prev) => ({ ...prev, [payload.trackId]: payload.status }));
      if (!stemsOn) return;
      if (payload.status === 'rendering') {
        stemStartedAtMs.current = performance.now();
      }
      if (payload.status === 'done') {
        const started = stemStartedAtMs.current;
        if (started !== null) {
          durationsMs.current.push(performance.now() - started);
          stemStartedAtMs.current = null;
          setEtaSeconds(estimateStemEtaSeconds(durationsMs.current, stemSelCount));
        }
      }
    });

    try {
      const res = await api.project.exportProject(exportProject, {
        directory: dir,
        stems: stemsOn,
        master: masterOn,
        stemFormat: mapStemFmt(codec),
        masterFormat: mapMasterFmt(codec),
        masterTargetLufs: LOUDNESS_TARGET_LUFS[loudnessTarget],
        projectRevision: exportOperation.snapshot.revision,
        operationId: exportOperation.token.operationId,
        ...(stemsOn ? { selectedTrackIds } : {})
      });

      finishExportCleanup(unsubProgress, unsubStem);

      if (res.cancelled) {
        setPhase('idle');
        setErrorHint(null);
        setOverallProgress(undefined);
        setStatusLineGlobal(res.message);
        return;
      }

      if (!res.success || !res.data) {
        setErrorHint(res.error ?? res.message);
        setPhase('error');
        setStatusLineGlobal(res.message);
        return;
      }

      const data = res.data;
      setResultPayload({
        files: data.files,
        ...(typeof data.masterMeasuredLufs === 'number'
          ? { masterMeasuredLufs: data.masterMeasuredLufs, masterTargetLufs: data.masterTargetLufs }
          : {})
      });
      setPhase('done');
      setStatusLineGlobal(res.message);
      setEtaSeconds(null);
    } catch (e: unknown) {
      finishExportCleanup(unsubProgress, unsubStem);
      setPhase('error');
      setErrorHint(e instanceof Error ? e.message : String(e));
    }
  }, [
    codec,
    loudnessTarget,
    masterOn,
    midiOn,
    outputDir,
    project,
    selectedTrackIds,
    setStatusLineGlobal,
    stemsOn
  ]);

  const setupOpen = phase === 'idle' || phase === 'error';
  const allTracksOn = visibleTracks.length > 0 && visibleTracks.every((track) => selected[track.id]);
  const formatLine = midiOn
    ? 'Standard MIDI files'
    : [
        codec === 'wav24' ? 'WAV 24-bit' : codec === 'mp3' ? 'MP3 320 kbps' : 'FLAC lossless',
        masterOn
          ? loudnessTarget === 'off'
            ? 'no loudness pass'
            : loudnessTarget === 'club'
              ? 'club −9 LUFS'
              : 'streaming −14 LUFS'
          : null
      ]
        .filter(Boolean)
        .join(' · ');

  return (
    <div
      className="fixed inset-0 z-[90] flex items-center justify-center bg-black/70 backdrop-blur-[6px]"
      onClick={close}
    >
      <div
        role="dialog"
        aria-modal="true"
        aria-labelledby="export-dialog-title"
        className="panel-glow flex max-h-[min(720px,90vh)] w-full max-w-[540px] flex-col overflow-hidden rounded-[22px] border border-white/12 bg-[linear-gradient(180deg,#252830,#16181d)] shadow-[0_24px_80px_rgba(0,0,0,0.55)]"
        onClick={(event) => event.stopPropagation()}
      >
        <header className="flex shrink-0 items-start justify-between gap-4 border-b border-white/[0.08] px-5 py-4">
          <div className="flex min-w-0 items-start gap-3">
            <div className="mt-0.5 flex size-8 shrink-0 items-center justify-center rounded-md border border-white/10 bg-white/[0.04]">
              <Download className="size-3.5 text-white/80" />
            </div>
            <div className="min-w-0">
              <h2 id="export-dialog-title" className="text-[15px] font-semibold tracking-tight text-foreground">
                Export
              </h2>
              <p className="mt-0.5 truncate text-[12px] text-white/45">{project.name}</p>
            </div>
          </div>
          <button
            type="button"
            onClick={close}
            disabled={phase === 'running'}
            aria-label="Close export"
            className="flex size-7 shrink-0 items-center justify-center rounded-md text-white/40 transition-colors hover:bg-white/[0.06] hover:text-white disabled:opacity-30"
          >
            <X className="size-3.5" />
          </button>
        </header>

        <div className="min-h-0 flex-1 overflow-y-auto px-5 py-4">
          {setupOpen ? (
            <div className="flex flex-col gap-4">
              <section className="flex flex-col gap-2">
                <div className="flex items-baseline justify-between">
                  <span className="text-[10px] font-semibold uppercase tracking-[0.16em] text-white/40">
                    Bounce
                  </span>
                  <span className="text-[11px] text-white/35">{formatLine}</span>
                </div>
                <Segmented value={exportMode} options={MODE_OPTIONS} onChange={setExportMode} />
              </section>

              {!midiOn ? (
                <div className={cn('grid gap-3', masterOn ? 'grid-cols-2' : 'grid-cols-1')}>
                  <section className="flex flex-col gap-2">
                    <span className="text-[10px] font-semibold uppercase tracking-[0.16em] text-white/40">
                      Format
                    </span>
                    <Segmented value={codec} options={codecOptions} onChange={setCodec} />
                    {!ffmpegExport ? (
                      <p className="text-[11px] leading-relaxed text-white/40">
                        This desktop build exports 24-bit WAV only. MP3, FLAC, and loudness normalization
                        are not included.
                      </p>
                    ) : null}
                  </section>
                  {masterOn && ffmpegExport ? (
                    <section className="flex flex-col gap-2">
                      <span className="text-[10px] font-semibold uppercase tracking-[0.16em] text-white/40">
                        Mix loudness
                      </span>
                      <Segmented value={loudnessTarget} options={LOUDNESS_OPTIONS} onChange={setLoudnessTarget} />
                    </section>
                  ) : null}
                </div>
              ) : null}

              {needsTrackPick ? (
                <section className="flex flex-col overflow-hidden rounded-xl border border-white/[0.08] bg-black/25">
                  <div className="flex items-center justify-between gap-2 border-b border-white/[0.06] px-3 py-2">
                    <span className="text-[10px] font-semibold uppercase tracking-[0.16em] text-white/40">
                      Tracks
                    </span>
                    <div className="flex items-center gap-2">
                      <span className="text-[11px] tabular-nums text-white/40">
                        {selectedCount} of {visibleTracks.length}
                      </span>
                      <button
                        type="button"
                        onClick={toggleAll}
                        disabled={visibleTracks.length === 0}
                        className="text-[11px] font-medium text-white/55 transition-colors hover:text-white disabled:opacity-40"
                      >
                        {allTracksOn ? 'Deselect all' : 'Select all'}
                      </button>
                    </div>
                  </div>
                  <div className="flex max-h-[220px] flex-col overflow-y-auto">
                    {visibleTracks.length === 0 ? (
                      <p className="px-3 py-4 text-[12px] text-amber-200/90">
                        {midiOn ? 'No MIDI notes to export yet.' : 'No audible clips to export yet.'}
                      </p>
                    ) : (
                      visibleTracks.map((track) => {
                        const on = Boolean(selected[track.id]);
                        return (
                          <button
                            key={track.id}
                            type="button"
                            role="checkbox"
                            aria-checked={on}
                            onClick={() => toggleTrack(track.id)}
                            className="flex items-center gap-2.5 border-b border-white/[0.04] px-3 py-2 text-left last:border-b-0 hover:bg-white/[0.03]"
                          >
                            <span
                              className={cn(
                                'flex size-3.5 shrink-0 items-center justify-center rounded-[3px] border transition-colors',
                                on
                                  ? 'border-[#4d9bff] bg-[#4d9bff] text-[#08101b]'
                                  : 'border-white/25 bg-transparent'
                              )}
                            >
                              {on ? <Check className="size-2.5" strokeWidth={3} /> : null}
                            </span>
                            <span
                              className="h-3 w-0.5 shrink-0 rounded-full"
                              style={{ backgroundColor: track.color || '#7C3AED' }}
                            />
                            <span className="min-w-0 flex-1 truncate text-[12px] text-foreground">{track.name}</span>
                            <span className="shrink-0 text-[10px] uppercase tracking-[0.08em] text-white/30">
                              {trackTypeLabel(track.type)}
                            </span>
                          </button>
                        );
                      })
                    )}
                  </div>
                </section>
              ) : null}

              <section className="flex flex-col gap-2">
                <span className="text-[10px] font-semibold uppercase tracking-[0.16em] text-white/40">
                  Location
                </span>
                <div className="flex items-center gap-2 rounded-xl border border-white/[0.08] bg-black/25 px-3 py-2">
                  <FolderOpen className="size-3.5 shrink-0 text-white/35" />
                  <div className="min-w-0 flex-1">
                    <p className="truncate text-[12px] text-foreground" title={outputDir || undefined}>
                      {folderLabel(outputDir)}
                    </p>
                    {outputDir ? (
                      <p className="truncate font-mono text-[10px] text-white/28" title={outputDir}>
                        {outputDir}
                      </p>
                    ) : (
                      <p className="text-[10px] text-white/28">Files are written here</p>
                    )}
                  </div>
                  <Button type="button" variant="secondary" size="sm" className="shrink-0" onClick={() => void browse()}>
                    Change
                  </Button>
                </div>
              </section>

              {errorHint ? (
                <div className="flex items-start gap-2 rounded-lg border border-rose-500/25 bg-rose-500/10 px-3 py-2 text-[12px] text-rose-100">
                  <CircleAlert className="mt-0.5 size-3.5 shrink-0" />
                  <span>{errorHint}</span>
                </div>
              ) : null}
            </div>
          ) : null}

          {phase === 'running' ? (
            <div className="flex flex-col gap-4">
              <div className="flex items-end justify-between gap-3">
                <div>
                  <p className="text-[13px] font-medium text-foreground">
                    {midiOn ? 'Writing MIDI' : masterOn ? 'Rendering mix' : 'Rendering stems'}
                  </p>
                  <p className="mt-0.5 text-[12px] text-white/45">
                    {progressPct === null
                      ? 'Preparing bounce…'
                      : etaSeconds && etaSeconds >= 1
                        ? `About ${etaSeconds}s remaining`
                        : 'Finishing files…'}
                  </p>
                </div>
                <span className="text-[22px] font-semibold tabular-nums tracking-tight text-white">
                  {progressPct === null ? '—' : `${progressPct}%`}
                </span>
              </div>
              <div className="h-1.5 overflow-hidden rounded-full bg-white/[0.06]">
                <div
                  className={cn(
                    'h-full rounded-full bg-[#4d9bff] transition-[width] duration-300',
                    progressPct === null ? 'w-1/3 animate-pulse' : ''
                  )}
                  style={progressPct === null ? undefined : { width: `${progressPct}%` }}
                />
              </div>
              {(stemsOn || midiOn) && (
                <div className="flex flex-col overflow-hidden rounded-xl border border-white/[0.08] bg-black/25">
                  {visibleTracks
                    .filter((track) => selectedTrackIds.includes(track.id))
                    .map((track) => {
                      const status = stemStatus[track.id];
                      return (
                        <div
                          key={track.id}
                          className="flex items-center gap-2.5 border-b border-white/[0.04] px-3 py-2 last:border-b-0"
                        >
                          <span
                            className="h-3 w-0.5 shrink-0 rounded-full"
                            style={{ backgroundColor: track.color || '#7C3AED' }}
                          />
                          <span className="min-w-0 flex-1 truncate text-[12px] text-foreground">{track.name}</span>
                          <span className="flex items-center gap-1.5 text-[11px] text-white/40">
                            {status === 'done' ? (
                              <Check className="size-3.5 text-[#5ecf6a]" />
                            ) : status === 'error' ? (
                              <CircleAlert className="size-3.5 text-rose-400" />
                            ) : (
                              <Loader2 className="size-3.5 animate-spin text-[#4d9bff]" />
                            )}
                            {stemStatusLabel(midiOn ? status ?? 'rendering' : status)}
                          </span>
                        </div>
                      );
                    })}
                </div>
              )}
            </div>
          ) : null}

          {phase === 'done' && resultPayload ? (
            <div className="flex flex-col gap-4">
              <div className="flex items-center gap-3">
                <div className="flex size-10 shrink-0 items-center justify-center rounded-full bg-[#5ecf6a]/15 text-[#5ecf6a]">
                  <Check className="size-5" strokeWidth={2.5} />
                </div>
                <div className="min-w-0">
                  <p className="text-[15px] font-semibold tracking-tight text-foreground">Export complete</p>
                  <p className="text-[12px] text-white/45">
                    {resultPayload.files.length} file{resultPayload.files.length === 1 ? '' : 's'} written
                  </p>
                </div>
              </div>

              <div className="flex items-center gap-2 rounded-xl border border-white/[0.08] bg-black/25 px-3 py-2.5">
                <FolderOpen className="size-3.5 shrink-0 text-white/35" />
                <div className="min-w-0 flex-1">
                  <p className="text-[10px] font-semibold uppercase tracking-[0.14em] text-white/35">Saved to</p>
                  <p className="truncate text-[12px] text-foreground" title={resultFolder}>
                    {folderLabel(resultFolder)}
                  </p>
                </div>
                <Button type="button" variant="ghost" size="sm" className="shrink-0 gap-1.5" onClick={() => void copyFolder()}>
                  {copiedFolder ? <Check className="size-3" /> : <Copy className="size-3" />}
                  {copiedFolder ? 'Copied' : 'Copy path'}
                </Button>
              </div>

              {typeof resultPayload.masterMeasuredLufs === 'number' ? (
                <div className="flex items-center justify-between rounded-xl border border-white/[0.08] bg-white/[0.03] px-3 py-2.5">
                  <span className="text-[11px] text-white/45">Integrated loudness</span>
                  <span className="text-[12px] tabular-nums text-foreground">
                    {resultPayload.masterMeasuredLufs.toFixed(1)} LUFS
                    {typeof resultPayload.masterTargetLufs === 'number'
                      ? ` → ${resultPayload.masterTargetLufs} LUFS`
                      : ''}
                  </span>
                </div>
              ) : null}

              <section className="flex flex-col overflow-hidden rounded-xl border border-white/[0.08] bg-black/25">
                <div className="border-b border-white/[0.06] px-3 py-2 text-[10px] font-semibold uppercase tracking-[0.16em] text-white/40">
                  Files
                </div>
                <ul className="flex max-h-[240px] flex-col overflow-y-auto">
                  {resultPayload.files.map((filePath) => {
                    const name = fileNameOf(filePath);
                    const ext = fileExtOf(filePath);
                    const mix = isMixFile(filePath);
                    return (
                      <li
                        key={filePath}
                        className="flex items-center gap-2.5 border-b border-white/[0.04] px-3 py-2 last:border-b-0"
                        title={filePath}
                      >
                        <FileAudio className="size-3.5 shrink-0 text-white/30" />
                        <span className="min-w-0 flex-1 truncate text-[12px] text-foreground">{name}</span>
                        {mix ? (
                          <span className="shrink-0 rounded-sm bg-white/[0.08] px-1.5 py-0.5 text-[9px] font-medium uppercase tracking-[0.08em] text-white/55">
                            Mix
                          </span>
                        ) : null}
                        <span className="shrink-0 text-[10px] tabular-nums text-white/30">{ext}</span>
                      </li>
                    );
                  })}
                </ul>
              </section>
            </div>
          ) : null}
        </div>

        <footer className="flex shrink-0 items-center justify-end gap-2 border-t border-white/[0.08] px-5 py-3">
          {phase === 'running' ? (
            <span className="mr-auto flex items-center gap-2 text-[11px] text-white/40">
              <Loader2 className="size-3.5 animate-spin" />
              Keep this window open until the bounce finishes.
            </span>
          ) : null}

          {setupOpen ? (
            <>
              <Button type="button" variant="ghost" onClick={close}>
                Cancel
              </Button>
              <Button type="button" disabled={!canExport} onClick={() => void runExport()}>
                Export
              </Button>
            </>
          ) : null}

          {phase === 'done' ? (
            <>
              <Button type="button" variant="ghost" onClick={exportAgain}>
                Export another
              </Button>
              <Button type="button" onClick={close}>
                Done
              </Button>
            </>
          ) : null}
        </footer>
      </div>
    </div>
  );
}
