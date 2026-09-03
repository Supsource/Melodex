import { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import { Check, CircleAlert, FolderOpen, Loader2 } from 'lucide-react';

import { getAudibleTracks } from '@common/audioRender';
import { getTrackClips } from '@common/tracks';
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

type ExportModeUi = 'stems' | 'stereo_mix' | 'both' | 'midi';
type AudioCodecUi = 'wav24' | 'mp3' | 'flac';
type LoudnessTargetUi = 'streaming' | 'club' | 'off';

const LOUDNESS_TARGET_LUFS: Record<LoudnessTargetUi, number | null> = {
  streaming: -14,
  club: -9,
  off: null
};

function parentFolder(filePath: string): string {
  const i = Math.max(filePath.lastIndexOf('/'), filePath.lastIndexOf('\\'));
  return i >= 0 ? filePath.slice(0, i) : '';
}

/** True if the track has MIDI notes or audio clips / stem sources worth exporting. */
function hasExportableContent(track: Track): boolean {
  const clips = getTrackClips(track);
  if (clips.some((c) => (c.notes?.length ?? 0) > 0)) return true;
  if (clips.some((c) => c.kind === 'audio' && Boolean(c.audioSource))) return true;
  if (Boolean(track.source) || Boolean(track.stemPath)) return true;
  return false;
}

function exportableTracks(project: MusicProject): Track[] {
  return getAudibleTracks(project).filter(hasExportableContent);
}

function midiExportableTracks(project: MusicProject): Track[] {
  return getAudibleTracks(project).filter((track) =>
    getTrackClips(track).some((c) => c.kind !== 'audio' && (c.notes?.length ?? 0) > 0)
  );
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

  const projectParent = project.filePath ? parentFolder(project.filePath) : '';
  const [outputDir, setOutputDir] = useState<string>(projectParent);
  const [codec, setCodec] = useState<AudioCodecUi>(exportDefaults.codec);
  const [exportMode, setExportMode] = useState<ExportModeUi>(exportDefaults.mode);
  const [loudnessTarget, setLoudnessTarget] = useState<LoudnessTargetUi>(exportDefaults.loudnessTarget);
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

  const durationsMs = useRef<number[]>([]);
  const stemStartedAtMs = useRef<number | null>(null);

  const midiOn = exportMode === 'midi';
  const stemsOn = exportMode === 'stems' || exportMode === 'both';
  const masterOn = exportMode === 'stereo_mix' || exportMode === 'both';
  const visibleTracks = midiOn ? midiTracks : audioTracks;

  useEffect(() => {
    setSelected(Object.fromEntries(visibleTracks.map((t) => [t.id, true])));
  }, [visibleTracks]);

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

  const selectedTrackIds = useMemo(
    () => visibleTracks.filter((t) => selected[t.id]).map((t) => t.id),
    [visibleTracks, selected]
  );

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
        const res = await api.project.exportMidi(project, {
          directory: dir,
          selectedTrackIds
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
      const res = await api.project.exportProject(project, {
        directory: dir,
        stems: stemsOn,
        master: masterOn,
        stemFormat: mapStemFmt(codec),
        masterFormat: mapMasterFmt(codec),
        masterTargetLufs: LOUDNESS_TARGET_LUFS[loudnessTarget],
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

  const close = () => {
    if (phase === 'running') return;
    onClose();
  };

  return (
    <div className="fixed inset-0 z-[90] flex items-center justify-center bg-black/75 backdrop-blur-sm">
      <div className="panel-glow flex max-h-[90vh] w-full max-w-xl flex-col gap-4 overflow-y-auto rounded-[20px] border border-white/12 bg-[linear-gradient(180deg,#252830,#16181d)] p-6 shadow-2xl">
        <div className="flex flex-col gap-1">
          <h2 className="text-lg font-semibold text-foreground">Export</h2>
          <p className="text-sm text-muted-foreground">
            Offline stems, stereo mix, or MIDI ({project.name}). Mix loudness is configurable; MIDI writes one file per
            track plus a combined multitrack file.
          </p>
        </div>

        {(phase === 'idle' || phase === 'error') && (
          <>
            <div className="flex flex-col gap-2">
              <span className="text-xs font-medium uppercase tracking-wide text-muted-foreground">Mode</span>
              <div className="flex flex-wrap gap-3 text-sm">
                {(
                  [
                    ['stems', 'Stems'],
                    ['stereo_mix', 'Stereo mix'],
                    ['both', 'Both'],
                    ['midi', 'MIDI']
                  ] as const
                ).map(([value, label]) => (
                  <label key={value} className="flex cursor-pointer items-center gap-2">
                    <input
                      type="radio"
                      name="exmode"
                      checked={exportMode === value}
                      onChange={() => setExportMode(value)}
                    />
                    {label}
                  </label>
                ))}
              </div>
            </div>

            {!midiOn && (
              <>
                <div className="flex flex-col gap-2">
                  <span className="text-xs font-medium uppercase tracking-wide text-muted-foreground">
                    Audio format
                  </span>
                  <select
                    className="rounded-lg border border-white/12 bg-black/35 px-3 py-2 text-sm text-foreground outline-none ring-foreground/25 focus-visible:ring-2"
                    value={codec}
                    onChange={(e) => setCodec(e.target.value as AudioCodecUi)}
                  >
                    <option value="wav24">WAV — 24-bit PCM</option>
                    <option value="mp3">MP3 — 320 kbps</option>
                    <option value="flac">FLAC lossless</option>
                  </select>
                </div>

                {masterOn && (
                  <div className="flex flex-col gap-2">
                    <span className="text-xs font-medium uppercase tracking-wide text-muted-foreground">
                      Mix loudness
                    </span>
                    <select
                      className="rounded-lg border border-white/12 bg-black/35 px-3 py-2 text-sm text-foreground outline-none ring-foreground/25 focus-visible:ring-2"
                      value={loudnessTarget}
                      onChange={(e) => setLoudnessTarget(e.target.value as LoudnessTargetUi)}
                    >
                      <option value="streaming">Streaming (−14 LUFS)</option>
                      <option value="club">Club (−9 LUFS)</option>
                      <option value="off">Off (no loudnorm)</option>
                    </select>
                  </div>
                )}
              </>
            )}

            {(stemsOn || midiOn) && (
              <div className="flex flex-col gap-2 rounded-xl border border-white/10 bg-black/30 p-3">
                <div className="flex items-center justify-between">
                  <span className="text-xs font-semibold uppercase tracking-wide text-muted-foreground">
                    Tracks
                  </span>
                  <Button type="button" variant="secondary" size="sm" className="h-7 text-xs" onClick={toggleAll}>
                    Toggle all
                  </Button>
                </div>
                <div className="flex max-h-40 flex-col gap-2 overflow-y-auto pr-1">
                  {visibleTracks.length === 0 ? (
                    <p className="text-sm text-amber-300">
                      {midiOn ? 'No MIDI notes to export yet.' : 'No audible clips to export yet.'}
                    </p>
                  ) : (
                    visibleTracks.map((t) => (
                      <label key={t.id} className="flex cursor-pointer items-center gap-2 text-sm">
                        <input
                          type="checkbox"
                          checked={Boolean(selected[t.id])}
                          onChange={() => toggleTrack(t.id)}
                        />
                        <span className="text-foreground">{t.name}</span>
                      </label>
                    ))
                  )}
                </div>
              </div>
            )}

            <div className="flex flex-col gap-2">
              <span className="text-xs font-medium uppercase tracking-wide text-muted-foreground">
                Output folder
              </span>
              <div className="flex gap-2">
                <input
                  readOnly
                  value={outputDir}
                  placeholder="Pick a folder…"
                  className="min-w-0 flex-1 rounded-lg border border-white/12 bg-black/35 px-3 py-2 text-sm text-foreground outline-none"
                />
                <Button type="button" variant="secondary" className="shrink-0 gap-2" onClick={() => void browse()}>
                  <FolderOpen className="size-4" />
                  Browse
                </Button>
              </div>
            </div>

            {errorHint ? (
              <div className="flex items-start gap-2 rounded-lg border border-amber-500/35 bg-amber-500/10 px-3 py-2 text-sm text-amber-100">
                <CircleAlert className="mt-0.5 size-4 shrink-0" />
                <span>{errorHint}</span>
              </div>
            ) : null}
          </>
        )}

        {phase === 'running' && (
          <div className="flex flex-col gap-3">
            <p className="text-sm text-muted-foreground">
              {midiOn ? 'Writing MIDI files…' : masterOn ? 'Rendering and encoding…' : 'Rendering stems…'}
            </p>
            {typeof overallProgress === 'number' ? (
              <div className="h-2 w-full overflow-hidden rounded-full bg-black/45">
                <div
                  className="h-full rounded-full bg-sky-500/85 transition-[width]"
                  style={{ width: `${Math.round(overallProgress * 100)}%` }}
                />
              </div>
            ) : null}
            {stemsOn && typeof etaSeconds === 'number' && etaSeconds >= 1 ? (
              <p className="text-xs text-muted-foreground">Estimated time remaining — about {etaSeconds}s.</p>
            ) : null}
            {(stemsOn || midiOn) && (
              <div className="flex flex-col gap-2 rounded-xl border border-white/10 bg-black/35 p-3">
                {visibleTracks
                  .filter((t) => selectedTrackIds.includes(t.id))
                  .map((t) => {
                    const status = stemStatus[t.id];
                    const icon =
                      status === 'done' ? (
                        <Check className="inline size-4 text-emerald-400" />
                      ) : status === 'error' ? (
                        <CircleAlert className="inline size-4 text-rose-400" />
                      ) : (
                        <Loader2 className="inline size-4 animate-spin text-sky-300" />
                      );
                    return (
                      <div key={t.id} className="flex items-center justify-between gap-2 text-sm">
                        <span className="truncate text-foreground">{t.name}</span>
                        <span className="shrink-0 text-muted-foreground">{icon}</span>
                      </div>
                    );
                  })}
              </div>
            )}
          </div>
        )}

        {phase === 'done' && resultPayload ? (
          <div className="flex flex-col gap-3 rounded-xl border border-emerald-500/25 bg-emerald-400/10 p-4 text-sm">
            <div className="flex items-start gap-2">
              <Check className="mt-0.5 size-5 shrink-0 text-emerald-400" />
              <div className="flex min-w-0 flex-col gap-2">
                <p className="font-medium text-emerald-100">Export complete</p>
                {typeof resultPayload.masterMeasuredLufs === 'number' ? (
                  <p className="text-muted-foreground">
                    Your mix measured {resultPayload.masterMeasuredLufs.toFixed(1)} LUFS
                    {typeof resultPayload.masterTargetLufs === 'number'
                      ? `, normalized to ${resultPayload.masterTargetLufs} LUFS.`
                      : '.'}
                  </p>
                ) : null}
                <ul className="list-inside list-disc text-muted-foreground">
                  {resultPayload.files.map((f) => (
                    <li key={f} className="break-all">
                      {f}
                    </li>
                  ))}
                </ul>
              </div>
            </div>
          </div>
        ) : null}

        <div className="flex justify-end gap-2 border-t border-white/10 pt-4">
          {phase !== 'running' ? (
            <Button type="button" variant="ghost" onClick={close}>
              {phase === 'done' ? 'Close' : 'Cancel'}
            </Button>
          ) : (
            <span className="mr-auto self-center text-xs text-muted-foreground">Please wait for export…</span>
          )}
          {(phase === 'idle' || phase === 'error') && (
            <Button type="button" onClick={() => void runExport()}>
              Export
            </Button>
          )}
          {phase === 'done' && (
            <Button type="button" onClick={close}>
              Done
            </Button>
          )}
        </div>
      </div>
    </div>
  );
}
