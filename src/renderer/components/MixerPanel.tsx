import { useCallback, useEffect, useRef, useState } from 'react';

import { defaultAuxBuses } from '@common/mixerSends';
import { defaultKickSidechain } from '@common/sidechain';
import { gainToDb } from '@common/audioRender';
import { getGenreLoudnessTarget } from '@common/exportLufs';
import type { Track } from '@common/types';
import { EffectChainPopover } from '@/components/EffectChainPopover';
import { useAppStore } from '@/hooks/useAppStore';
import { audioEngine } from '@/services/audioEngine';
import { getMasterBus } from '@/audio/masterBus';
import {
  MASTER_REFERENCE_LIST,
  applyMasterReference,
  type MasterReferenceId
} from '@/audio/masterReferences';

function rmsDb(an: AnalyserNode | undefined): number {
  if (!an) return -96;
  const buf = new Float32Array(an.fftSize);
  an.getFloatTimeDomainData(buf);
  let s = 0;
  for (let i = 0; i < buf.length; i++) {
    const v = buf[i] ?? 0;
    s += v * v;
  }
  const rms = Math.sqrt(s / buf.length);
  return gainToDb(rms);
}

function meterColor(db: number): string {
  if (db < -12) return '#4ade80';
  if (db < -3) return '#facc15';
  return '#f87171';
}

function VUMeterStereo(props: { analyserL?: AnalyserNode; analyserR?: AnalyserNode }) {
  const analyserL = props.analyserL;
  const analyserR = props.analyserR;
  const canvasRef = useRef<HTMLCanvasElement>(null);
  const peakL = useRef(-96);
  const peakR = useRef(-96);
  const lastT = useRef<number | null>(null);

  useEffect(() => {
    let id: number;
    const draw = (t: number) => {
      const prev = lastT.current ?? t;
      lastT.current = t;
      const dt = Math.min(0.05, (t - prev) / 1000);

      const insL = rmsDb(analyserL);
      const insR = rmsDb(analyserR);

      const att = 1 - Math.exp(-dt / 0.02);
      const rel = Math.exp(-dt / 0.6);

      if (insL > peakL.current) {
        peakL.current = peakL.current + (insL - peakL.current) * att;
      } else {
        peakL.current = insL + (peakL.current - insL) * rel;
      }
      if (insR > peakR.current) {
        peakR.current = peakR.current + (insR - peakR.current) * att;
      } else {
        peakR.current = insR + (peakR.current - insR) * rel;
      }

      const c = canvasRef.current;
      if (c) {
        const ctx = c.getContext('2d');
        if (ctx) {
          const w = c.width;
          const h = c.height;
          ctx.clearRect(0, 0, w, h);
          ctx.fillStyle = 'rgba(0,0,0,0.35)';
          ctx.fillRect(0, 0, w, h);
          const barW = (w - 4) / 2;
          for (let i = 0; i < 2; i++) {
            const db = i === 0 ? peakL.current : peakR.current;
            const norm = Math.min(1, Math.max(0, (db + 50) / 50));
            const bh = Math.max(1, norm * (h - 4));
            ctx.fillStyle = meterColor(db);
            const x = 2 + i * (barW + 2);
            ctx.fillRect(x, h - 2 - bh, barW, bh);
          }
        }
      }
      id = requestAnimationFrame(draw);
    };
    id = requestAnimationFrame(draw);
    return () => cancelAnimationFrame(id);
  }, [analyserL, analyserR]);

  return <canvas ref={canvasRef} width={36} height={56} className="rounded border border-white/10 bg-black/40" />;
}

function PanKnob({ panHundred, onChange }: { panHundred: number; onChange: (v: number) => void }) {
  return (
    <label className="flex w-full flex-col items-center gap-0.5 text-[9px] text-foreground/60">
      <span>Pan</span>
      <input
        type="range"
        min={-100}
        max={100}
        value={panHundred}
        onChange={(e) => onChange(Number(e.target.value))}
        className="h-2 w-[68px] max-w-[72px] accent-[var(--accent,#7cb4ff)]"
      />
    </label>
  );
}

function VolumeFader({ volumeDb, onChange }: { volumeDb: number; onChange: (db: number) => void }) {
  return (
    <label className="flex h-24 flex-col items-center gap-0.5 text-[9px] text-foreground/60">
      <span className="tabular-nums">{Math.round(volumeDb)} dB</span>
      <input
        type="range"
        min={-48}
        max={6}
        step={0.5}
        value={volumeDb}
        onChange={(e) => onChange(Number(e.target.value))}
        className="h-[72px] w-4 appearance-none bg-transparent accent-[var(--accent,#7cb4ff)] [writing-mode:vertical-lr] [direction:rtl]"
      />
    </label>
  );
}

function MasterStrip({ metering }: { metering: { analyserL?: AnalyserNode; analyserR?: AnalyserNode } }) {
  const [masterDb, setMasterDb] = useState(0);

  const onMasterVol = useCallback((db: number) => {
    setMasterDb(db);
    audioEngine.setMasterVolume(db);
  }, []);

  return (
    <div className="flex w-[80px] shrink-0 flex-col items-center gap-1 border-l border-white/10 px-1.5 py-1 pb-2">
      <div className="h-4 w-full truncate text-center text-[10px] font-semibold text-foreground/88">Master</div>
      <div className="h-5" />
      <div className="h-5" />
      <div className="h-[28px]" />
      <VUMeterStereo {...(metering.analyserL ? { analyserL: metering.analyserL } : {})} {...(metering.analyserR ? { analyserR: metering.analyserR } : {})} />
      <VolumeFader volumeDb={masterDb} onChange={onMasterVol} />
      <span className="text-[9px] tabular-nums text-foreground/45">M</span>
    </div>
  );
}

function ChannelStrip({
  track,
  index,
  isMaster,
  metering
}: {
  track?: Track;
  index: number;
  isMaster?: boolean;
  metering: { analyserL?: AnalyserNode; analyserR?: AnalyserNode };
}) {
  const updateTrack = useAppStore((s) => s.updateTrack);
  const [nameEdit, setNameEdit] = useState(false);
  const [fxOpen, setFxOpen] = useState(false);
  const nameRef = useRef<HTMLInputElement>(null);

  const panHundred = Math.round((track?.pan ?? 0) * 100);
  const volDb = track?.volume ?? 0;

  const onPan = useCallback(
    (v: number) => {
      if (!track) return;
      void updateTrack(track.id, (t) => ({ ...t, pan: Math.max(-1, Math.min(1, v / 100)) }));
    },
    [track, updateTrack]
  );

  const onVol = useCallback(
    (db: number) => {
      if (!track) return;
      void updateTrack(track.id, (t) => ({ ...t, volume: db }));
    },
    [track, updateTrack]
  );

  useEffect(() => {
    if (nameEdit && nameRef.current) {
      nameRef.current.focus();
      nameRef.current.select();
    }
  }, [nameEdit]);

  if (isMaster) {
    return <MasterStrip metering={metering} />;
  }

  if (!track) {
    return null;
  }

  return (
    <div className="relative flex w-[80px] shrink-0 flex-col items-center gap-1 border-r border-white/6 px-1.5 py-1 pb-2">
      {nameEdit ? (
        <input
          ref={nameRef}
          className="mb-0.5 w-full rounded border border-white/15 bg-black/40 px-1 text-[10px]"
          defaultValue={track.name}
          onBlur={(e) => {
            const v = e.target.value.trim();
            if (v) void updateTrack(track.id, (t) => ({ ...t, name: v }));
            setNameEdit(false);
          }}
          onKeyDown={(e) => {
            if (e.key === 'Enter') (e.target as HTMLInputElement).blur();
          }}
        />
      ) : (
        <button
          type="button"
          className="h-4 w-full truncate text-center text-[10px] text-foreground/85"
          title={track.name}
          onDoubleClick={() => setNameEdit(true)}
        >
          {track.name}
        </button>
      )}
      <div className="flex gap-0.5">
        <button
          type="button"
          className={`rounded px-1.5 py-0.5 text-[9px] font-bold ${track.solo ? 'bg-amber-400/25 text-amber-200' : 'bg-white/6 text-foreground/55'}`}
          onClick={() => useAppStore.getState().toggleTrackSolo(track.id)}
        >
          S
        </button>
        <button
          type="button"
          className={`rounded px-1.5 py-0.5 text-[9px] font-bold ${track.muted ? 'bg-red-400/20 text-red-200' : 'bg-white/6 text-foreground/55'}`}
          onClick={() => useAppStore.getState().toggleTrackMute(track.id)}
        >
          M
        </button>
      </div>
      <div className="relative">
        <button
          type="button"
          className="rounded border border-white/10 bg-black/20 px-2 py-0.5 text-[9px] text-foreground/70 hover:bg-white/[0.06]"
          onClick={() => setFxOpen((o) => !o)}
        >
          FX
        </button>
        {fxOpen ? <EffectChainPopover trackId={track.id} onClose={() => setFxOpen(false)} /> : null}
      </div>
      <button
        type="button"
        className="rounded border border-white/10 bg-black/20 px-2 py-0.5 text-[9px] text-foreground/70 hover:bg-white/[0.06]"
        onClick={() => useAppStore.getState().setPluginPanelTrackId(track.id)}
      >
        Plug
      </button>
      {(track.sends ?? defaultAuxBuses().map((bus) => ({ busId: bus.id, level: 0 }))).length >= 0 &&
        defaultAuxBuses().map((bus) => {
        const send = (track.sends ?? []).find((s) => s.busId === bus.id);
        return (
          <label key={bus.id} className="flex w-full flex-col items-center gap-0.5 text-[8px] text-foreground/50">
            {bus.name.slice(0, 3)}
            <input
              type="range"
              min={0}
              max={100}
              value={Math.round((send?.level ?? 0) * 100)}
              onChange={(e) => {
                const level = Number(e.target.value) / 100;
                void updateTrack(track.id, (row) => ({
                  ...row,
                  sends: defaultAuxBuses().map((b) => ({
                    busId: b.id,
                    level: b.id === bus.id ? level : (row.sends ?? []).find((s) => s.busId === b.id)?.level ?? 0
                  }))
                }));
              }}
              className="h-1 w-[64px] accent-cyan-300"
            />
          </label>
        );
      })}
      <PanKnob panHundred={panHundred} onChange={onPan} />
      <VUMeterStereo {...(metering.analyserL ? { analyserL: metering.analyserL } : {})} {...(metering.analyserR ? { analyserR: metering.analyserR } : {})} />
      <VolumeFader volumeDb={volDb} onChange={onVol} />
      <span className="text-[9px] tabular-nums text-foreground/45">{index + 1}</span>
    </div>
  );
}

function MasterLufsReadout({ targetLufs }: { targetLufs: number }) {
  const [lufs, setLufs] = useState<number>(-70);
  useEffect(() => {
    const bus = getMasterBus();
    let raf = 0;
    let last = 0;
    const tick = (now: number) => {
      if (now - last >= 200) {
        last = now;
        try {
          setLufs(typeof bus.readLufs === 'function' ? bus.readLufs() : -70);
        } catch {
          setLufs(-70);
        }
      }
      raf = requestAnimationFrame(tick);
    };
    raf = requestAnimationFrame(tick);
    return () => cancelAnimationFrame(raf);
  }, []);
  const delta = lufs - targetLufs;
  const color = Math.abs(delta) < 1.5 ? '#4ade80' : Math.abs(delta) < 3 ? '#facc15' : '#f87171';
  return (
    <span className="tabular-nums text-[9px]" style={{ color }}>
      {lufs > -60 ? lufs.toFixed(1) : '—'} / target {targetLufs}
    </span>
  );
}

export function MixerPanel() {
  const currentProject = useAppStore((s) => s.currentProject);
  const tracks = currentProject?.tracks ?? [];
  const [mixGen, setMixGen] = useState(0);
  const style =
    typeof currentProject?.metadata?.style === 'string'
      ? (currentProject.metadata.style as string)
      : undefined;
  const [reference, setReference] = useState<MasterReferenceId>('reference_flat');
  const targetLufs = getGenreLoudnessTarget(style).integratedLufs;

  useEffect(() => {
    audioEngine.ensureMasterMeters();
  }, []);

  useEffect(() => {
    return audioEngine.subscribe(() => setMixGen((g) => g + 1));
  }, []);

  useEffect(() => {
    applyMasterReference(getMasterBus(), 'reference_flat');
  }, []);

  void mixGen;

  const masterM = audioEngine.getMasterMeters();

  return (
    <div className="flex max-h-[40vh] w-full shrink-0 flex-col border-t border-white/10 bg-[#0c0d10]/95 backdrop-blur-md">
      <div className="flex items-center justify-between border-b border-white/6 px-3 py-1">
        <span className="text-[11px] font-medium text-foreground/80">Mixer</span>
        <div className="flex items-center gap-2">
          <button
            type="button"
            className="rounded border border-white/10 px-2 py-0.5 text-[9px] text-foreground/70 hover:bg-white/[0.06]"
            onClick={() => {
              const project = useAppStore.getState().currentProject;
              if (!project) return;
              const kick = project.tracks.find((t) => /kick|drum/i.test(t.name) || t.type === 'drums' || t.type === 'kick');
              const bass = project.tracks.find((t) => /bass/i.test(t.name) || t.type === 'bass' || t.type === 'sub_bass');
              if (!kick || !bass) return;
              void useAppStore.getState().updateProject(
                (p) => ({ ...p, sidechain: defaultKickSidechain(kick.id, bass.id) }),
                { historyLabel: 'Kick sidechain', statusLine: `Sidechain ${kick.name} → ${bass.name}` }
              );
            }}
          >
            SC kick
          </button>
          <select
            value={reference}
            onChange={(e) => {
              const next = e.target.value as MasterReferenceId;
              setReference(next);
              applyMasterReference(getMasterBus(), next);
            }}
            className="rounded border border-white/10 bg-transparent px-1 py-0.5 text-[9px] text-foreground/70 hover:bg-white/[0.06]"
            title="Master reference preset"
          >
            {MASTER_REFERENCE_LIST.map((preset) => (
              <option key={preset.id} value={preset.id}>{preset.label}</option>
            ))}
          </select>
          <MasterLufsReadout targetLufs={targetLufs} />
          <span className="text-[9px] text-foreground/40">M — toggle</span>
        </div>
      </div>
      <div className="flex flex-1 gap-0 overflow-x-auto overflow-y-hidden px-2 pb-1 pt-1">
        {tracks.map((track, i) => {
          const m = audioEngine.getTrackMeters(track.id);
          return (
            <ChannelStrip
              key={track.id}
              track={track}
              index={i}
              metering={{
                ...(m?.l ? { analyserL: m.l } : {}),
                ...(m?.r ? { analyserR: m.r } : {})
              }}
            />
          );
        })}
        <ChannelStrip
          isMaster
          index={tracks.length}
          metering={{
            ...(masterM?.l ? { analyserL: masterM.l } : {}),
            ...(masterM?.r ? { analyserR: masterM.r } : {})
          }}
        />
      </div>
    </div>
  );
}
