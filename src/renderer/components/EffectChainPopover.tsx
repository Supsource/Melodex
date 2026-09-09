import { useCallback, useEffect, useRef, useState } from 'react';
import { GripVertical } from 'lucide-react';

import type { FxKind, FxSlotState } from '@/audio/effectsChain';
import { audioEngine } from '@/services/audioEngine';
import { useAppStore } from '@/hooks/useAppStore';

/**
 * Phase 1 (mixer persistence): after every live chain mutation, mirror
 * `chain.getSlots()` back into `Track.insertFx` via `updateTrack`, so the
 * insert FX survive save/reload and travel to export.
 */
function persistFxSlots(trackId: string): void {
  const chain = audioEngine.getTrackFxChain(trackId);
  if (!chain) return;
  const snapshot: FxSlotState[] = chain.getSlots();
  void useAppStore.getState().updateTrack(trackId, (track) => ({
    ...track,
    insertFx: snapshot
  }));
}

const FX_TYPES: FxKind[] = ['reverb', 'delay', 'compressor', 'eq', 'distortion', 'chorus', 'transient'];

const FX_LABEL: Record<FxKind, string> = {
  reverb: 'Reverb',
  delay: 'Delay',
  compressor: 'Compressor',
  eq: 'EQ',
  distortion: 'Distortion',
  chorus: 'Chorus',
  transient: 'Transient'
};

function MiniKnob({
  label,
  min,
  max,
  value,
  onChange,
  format = (v: number) => String(Math.round(v * 100) / 100)
}: {
  label: string;
  min: number;
  max: number;
  value: number;
  onChange: (v: number) => void;
  format?: (v: number) => string;
}) {
  return (
    <label className="flex flex-col gap-0.5 text-[9px] text-foreground/70">
      <span>{label}</span>
      <input
        type="range"
        min={min}
        max={max}
        step={(max - min) / 200}
        value={value}
        onChange={(e) => onChange(Number(e.target.value))}
        className="h-1 w-full accent-[var(--accent,#7cb4ff)]"
      />
      <span className="tabular-nums text-foreground/55">{format(value)}</span>
    </label>
  );
}

function SlotEditor({
  trackId,
  slot,
  bump
}: {
  trackId: string;
  slot: FxSlotState;
  bump: () => void;
}) {
  const chain = audioEngine.getTrackFxChain(trackId);

  const apply = useCallback(
    (key: string, v: number) => {
      chain?.setParam(slot.id, key, v);
      persistFxSlots(trackId);
      bump();
    },
    [chain, slot.id, bump, trackId]
  );

  const p = slot.params;

  switch (slot.kind) {
    case 'reverb':
      return (
        <div className="mt-1 grid grid-cols-2 gap-1">
          <MiniKnob label="Decay" min={0.2} max={4} value={p.decay ?? 1.2} onChange={(v) => apply('decay', v)} />
          <MiniKnob label="Wet" min={0} max={1} value={p.wet ?? 0.22} onChange={(v) => apply('wet', v)} />
        </div>
      );
    case 'delay':
      return (
        <div className="mt-1 grid grid-cols-3 gap-1">
          <MiniKnob label="Beats" min={0.0625} max={2} value={p.timeBeats ?? 0.375} onChange={(v) => apply('timeBeats', v)} />
          <MiniKnob label="FB" min={0} max={0.9} value={p.feedback ?? 0.28} onChange={(v) => apply('feedback', v)} />
          <MiniKnob label="Wet" min={0} max={1} value={p.wet ?? 0.25} onChange={(v) => apply('wet', v)} />
        </div>
      );
    case 'compressor':
      return (
        <div className="mt-1 grid grid-cols-2 gap-1">
          <MiniKnob label="Thresh" min={-48} max={0} value={p.threshold ?? -24} onChange={(v) => apply('threshold', v)} />
          <MiniKnob label="Ratio" min={1} max={20} value={p.ratio ?? 4} onChange={(v) => apply('ratio', v)} />
          <MiniKnob label="Atk" min={0.0005} max={0.05} value={p.attack ?? 0.003} onChange={(v) => apply('attack', v)} />
          <MiniKnob label="Rel" min={0.01} max={0.8} value={p.release ?? 0.25} onChange={(v) => apply('release', v)} />
        </div>
      );
    case 'eq':
      return (
        <div className="mt-1 grid grid-cols-3 gap-1">
          <MiniKnob label="Low dB" min={-18} max={18} value={p.lowGain ?? 0} onChange={(v) => apply('lowGain', v)} />
          <MiniKnob label="Low Hz" min={40} max={400} value={p.lowFreq ?? 120} onChange={(v) => apply('lowFreq', v)} />
          <MiniKnob label="Mid dB" min={-18} max={18} value={p.midGain ?? 0} onChange={(v) => apply('midGain', v)} />
          <MiniKnob label="Mid Hz" min={200} max={5000} value={p.midFreq ?? 1000} onChange={(v) => apply('midFreq', v)} />
          <MiniKnob label="Mid Q" min={0.1} max={10} value={p.midQ ?? 1} onChange={(v) => apply('midQ', v)} />
          <MiniKnob label="Hi dB" min={-18} max={18} value={p.highGain ?? 0} onChange={(v) => apply('highGain', v)} />
          <MiniKnob label="Hi Hz" min={2000} max={14000} value={p.highFreq ?? 6000} onChange={(v) => apply('highFreq', v)} />
        </div>
      );
    case 'distortion':
      return (
        <div className="mt-1 grid grid-cols-2 gap-1">
          <MiniKnob label="Drive" min={0.05} max={1} value={p.drive ?? 0.35} onChange={(v) => apply('drive', v)} />
          <MiniKnob label="Tone" min={400} max={8000} value={p.tone ?? 2500} onChange={(v) => apply('tone', v)} />
        </div>
      );
    case 'chorus':
      return (
        <div className="mt-1 grid grid-cols-3 gap-1">
          <MiniKnob label="Rate" min={0.05} max={3} value={p.rate ?? 0.35} onChange={(v) => apply('rate', v)} />
          <MiniKnob label="Depth" min={0.0005} max={0.012} value={p.depth ?? 0.003} onChange={(v) => apply('depth', v)} />
          <MiniKnob label="Wet" min={0} max={1} value={p.wet ?? 0.35} onChange={(v) => apply('wet', v)} />
        </div>
      );
    case 'transient':
      return (
        <div className="mt-1 grid grid-cols-2 gap-1">
          <MiniKnob label="Attack" min={0} max={1} value={p.attack ?? 0.55} onChange={(v) => apply('attack', v)} />
          <MiniKnob label="Sustain" min={0} max={1} value={p.sustain ?? 0.4} onChange={(v) => apply('sustain', v)} />
        </div>
      );
    default:
      return null;
  }
}

export function EffectChainPopover({
  trackId,
  onClose
}: {
  trackId: string;
  onClose: () => void;
}) {
  const [, setTick] = useState(0);
  const bump = useCallback(() => setTick((t) => t + 1), []);
  const chain = audioEngine.getTrackFxChain(trackId);
  const slots = chain?.getSlots() ?? [];
  const [addOpen, setAddOpen] = useState(false);
  const [dragIndex, setDragIndex] = useState<number | null>(null);
  const popRef = useRef<HTMLDivElement>(null);

  useEffect(() => {
    const onDoc = (e: MouseEvent) => {
      if (!popRef.current?.contains(e.target as Node)) {
        onClose();
      }
    };
    const t = window.setTimeout(() => document.addEventListener('mousedown', onDoc), 0);
    return () => {
      window.clearTimeout(t);
      document.removeEventListener('mousedown', onDoc);
    };
  }, [onClose]);

  return (
    <div
      ref={popRef}
      className="absolute left-1/2 top-full z-[80] mt-1 w-[min(92vw,320px)] -translate-x-1/2 rounded-xl border border-white/10 bg-[#12141a] p-2 shadow-xl"
      role="dialog"
      aria-label="FX chain"
    >
      <div className="mb-2 flex items-center justify-between text-[11px] font-medium text-foreground/85">
        <span>FX chain</span>
        <button type="button" className="text-foreground/45 hover:text-foreground" onClick={onClose}>
          ×
        </button>
      </div>
      <ul className="flex max-h-[320px] flex-col gap-1 overflow-y-auto pr-0.5">
        {slots.length === 0 && <li className="py-4 text-center text-[11px] text-foreground/45">No effects — add below.</li>}
        {slots.map((slot, index) => (
          <li
            key={slot.id}
            draggable
            onDragStart={() => setDragIndex(index)}
            onDragOver={(e) => e.preventDefault()}
            onDrop={() => {
              if (dragIndex !== null && dragIndex !== index) {
                chain?.reorderSlot(dragIndex, index);
                persistFxSlots(trackId);
                bump();
              }
              setDragIndex(null);
            }}
            className="rounded-lg border border-white/6 bg-black/25 px-2 py-1.5"
          >
            <div className="flex items-center gap-1">
              <GripVertical className="size-3.5 shrink-0 cursor-grab text-foreground/35" />
              <span className="flex-1 truncate text-[11px] text-foreground/85">{FX_LABEL[slot.kind]}</span>
              <label className="flex items-center gap-1 text-[9px] text-foreground/55">
                <input
                  type="checkbox"
                  checked={!slot.bypass}
                  onChange={(e) => {
                    chain?.setBypass(slot.id, !e.target.checked);
                    persistFxSlots(trackId);
                    bump();
                  }}
                />
                On
              </label>
              <button
                type="button"
                className="text-[10px] text-red-300/80 hover:text-red-200"
                onClick={() => {
                  chain?.removeSlot(slot.id);
                  persistFxSlots(trackId);
                  bump();
                }}
              >
                ✕
              </button>
            </div>
            <SlotEditor trackId={trackId} slot={slot} bump={bump} />
          </li>
        ))}
      </ul>
      {slots.length < 8 && (
        <div className="relative mt-2 border-t border-white/6 pt-2">
          <button
            type="button"
            className="w-full rounded-lg border border-dashed border-white/15 py-1.5 text-[11px] text-foreground/60 hover:bg-white/[0.04]"
            onClick={() => setAddOpen((o) => !o)}
          >
            + Add effect
          </button>
          {addOpen && (
            <div className="absolute bottom-full left-0 right-0 mb-1 max-h-40 overflow-y-auto rounded-lg border border-white/10 bg-[#1a1d26] py-1 shadow-lg">
              {FX_TYPES.map((k) => (
                <button
                  key={k}
                  type="button"
                  className="block w-full px-3 py-1.5 text-left text-[11px] text-foreground/80 hover:bg-white/[0.06]"
                  onClick={() => {
                    chain?.addEffect(k);
                    persistFxSlots(trackId);
                    bump();
                    setAddOpen(false);
                  }}
                >
                  {FX_LABEL[k]}
                </button>
              ))}
            </div>
          )}
        </div>
      )}
      <p className="mt-2 text-[9px] text-foreground/35">Drag slots to reorder.</p>
    </div>
  );
}
