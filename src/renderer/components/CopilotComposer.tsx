import { useEffect, useRef, useState, type MouseEvent, type ReactNode } from 'react';
import { ArrowUp, ChevronDown } from 'lucide-react';

import { parseMusicalDragPayload, promptAttachmentFromDrag } from '@common/musicalContext';
import { MusicalAttachmentChip } from '@/components/copilot/MusicalAttachmentChip';
import { useAppStore } from '@/hooks/useAppStore';
import { useMusicalDragStore } from '@/hooks/useMusicalDragStore';
import {
  persistComposerGenerationEngine,
  readComposerGenerationEngine,
  type ComposerGenerationEngine
} from '@/lib/composerGenerationEngine';

type ComposerMode = 'agent' | 'ask';
type ComposerSpeed = 'auto' | 'fast' | 'medium';

const MODE_STORAGE_KEY = 'melodex-studio.copilot.composer-mode.v1';
const SPEED_STORAGE_KEY = 'melodex-studio.copilot.composer-speed.v1';
const HEIGHT_STORAGE_KEY = 'melodex-studio.copilot.composer-height.v1';
const HEIGHT_MIN = 72;
const HEIGHT_MAX = 320;
const HEIGHT_DEFAULT = 96;
const PLACEHOLDER = 'Plan, produce @ for context';

function readStored<T extends string>(key: string, fallback: T, allowed: readonly T[]): T {
  if (typeof window === 'undefined') {
    return fallback;
  }
  try {
    const raw = window.localStorage.getItem(key);
    if (raw && (allowed as readonly string[]).includes(raw)) {
      return raw as T;
    }
  } catch {
    /* ignore */
  }
  return fallback;
}

function persist(key: string, value: string): void {
  try {
    window.localStorage.setItem(key, value);
  } catch {
    /* ignore */
  }
}

function clampComposerHeight(value: number): number {
  return Math.max(HEIGHT_MIN, Math.min(HEIGHT_MAX, Math.round(value)));
}

function readComposerHeight(): number {
  if (typeof window === 'undefined') {
    return HEIGHT_DEFAULT;
  }
  try {
    const value = Number(window.localStorage.getItem(HEIGHT_STORAGE_KEY));
    return Number.isFinite(value) ? clampComposerHeight(value) : HEIGHT_DEFAULT;
  } catch {
    return HEIGHT_DEFAULT;
  }
}

interface CopilotComposerProps {
  draft: string;
  isBusy: boolean;
  statusText: string;
  onDraftChange: (value: string) => void;
  onSend: () => Promise<void>;
  onRegenerate: () => Promise<void>;
}

export function CopilotComposer({
  draft,
  isBusy,
  statusText,
  onDraftChange,
  onSend
}: CopilotComposerProps) {
  const textareaRef = useRef<HTMLTextAreaElement>(null);
  const heightDragRef = useRef<{ startY: number; startHeight: number } | null>(null);
  const [focused, setFocused] = useState(false);
  const [composerHeight, setComposerHeight] = useState(readComposerHeight);
  const [modeOpen, setModeOpen] = useState(false);
  const [speedOpen, setSpeedOpen] = useState(false);
  const [plannerOpen, setPlannerOpen] = useState(false);
  const [engineOpen, setEngineOpen] = useState(false);
  const [mode, setMode] = useState<ComposerMode>(() =>
    readStored(MODE_STORAGE_KEY, 'agent', ['agent', 'ask'] as const)
  );
  const [speed, setSpeed] = useState<ComposerSpeed>(() =>
    readStored(SPEED_STORAGE_KEY, 'medium', ['auto', 'fast', 'medium'] as const)
  );
  const [engine, setEngine] = useState<ComposerGenerationEngine>(readComposerGenerationEngine);
  const [dropActive, setDropActive] = useState(false);
  const musicalAttachments = useAppStore((s) => s.musicalAttachments);
  const addMusicalAttachment = useAppStore((s) => s.addMusicalAttachment);
  const removeMusicalAttachment = useAppStore((s) => s.removeMusicalAttachment);
  const plannerStatus = useAppStore((s) => s.plannerStatus);
  const plannerProvider = useAppStore((s) => s.userPreferences.plannerProvider);
  const patchUserPreferences = useAppStore((s) => s.patchUserPreferences);
  const dragPayload = useMusicalDragStore((s) => s.payload);

  const canSend = draft.trim().length > 0 && !isBusy;
  const acceptMusicalDrop = dragPayload?.kind === 'midi_clip';

  useEffect(() => {
    const el = textareaRef.current;
    if (!el) {
      return;
    }
    const fieldMin = Math.max(44, composerHeight - 52);
    el.style.height = 'auto';
    const next = Math.min(composerHeight - 48, Math.max(fieldMin, el.scrollHeight));
    el.style.height = `${next}px`;
  }, [draft, composerHeight]);

  useEffect(() => {
    const close = () => {
      setModeOpen(false);
      setSpeedOpen(false);
      setPlannerOpen(false);
      setEngineOpen(false);
    };
    window.addEventListener('click', close);
    return () => window.removeEventListener('click', close);
  }, []);

  return (
    <div className="px-3 pb-3 pt-0">
      <div className="sr-only">{statusText}</div>
      <div
        className={`relative rounded-none border bg-[#1c1c1f] px-3 pb-2 pt-2.5 ${
          dropActive ? 'border-white/35' : focused ? 'border-white/22' : 'border-white/12'
        }`}
        onDragOver={(event) => {
          if (!acceptMusicalDrop) {
            return;
          }
          event.preventDefault();
          event.dataTransfer.dropEffect = 'copy';
          setDropActive(true);
        }}
        onDragLeave={(event) => {
          if (!event.currentTarget.contains(event.relatedTarget as Node)) {
            setDropActive(false);
          }
        }}
        onDrop={(event) => {
          event.preventDefault();
          setDropActive(false);
          const payload =
            parseMusicalDragPayload(
              (() => {
                try {
                  const raw =
                    event.dataTransfer.getData('application/json') || event.dataTransfer.getData('text/plain');
                  return raw ? (JSON.parse(raw) as unknown) : null;
                } catch {
                  return null;
                }
              })()
            ) ?? useMusicalDragStore.getState().payload;
          if (!payload || payload.kind !== 'midi_clip') {
            return;
          }
          addMusicalAttachment(promptAttachmentFromDrag(payload));
        }}
      >
        {dropActive ? (
          <p className="mb-2 text-[11px] text-white/40">Drop to use as musical context</p>
        ) : null}
        {musicalAttachments.length > 0 ? (
          <div className="mb-2 flex flex-wrap gap-1">
            {musicalAttachments.map((attachment, index) => (
              <MusicalAttachmentChip
                key={`${attachment.source}:${attachment.id}:${index}`}
                attachment={attachment}
                onRemove={() => removeMusicalAttachment(index)}
              />
            ))}
          </div>
        ) : null}
        <div
          role="separator"
          aria-orientation="horizontal"
          aria-label="Resize composer"
          title="Drag to resize"
          className="absolute inset-x-0 -top-1 z-10 h-3 cursor-row-resize touch-none"
          onPointerDown={(event) => {
            event.preventDefault();
            heightDragRef.current = { startY: event.clientY, startHeight: composerHeight };
            const target = event.currentTarget;
            target.setPointerCapture(event.pointerId);
            let latest = composerHeight;
            const onMove = (moveEvent: PointerEvent) => {
              const drag = heightDragRef.current;
              if (!drag) {
                return;
              }
              latest = clampComposerHeight(drag.startHeight + (drag.startY - moveEvent.clientY));
              setComposerHeight(latest);
            };
            const onUp = (upEvent: PointerEvent) => {
              target.releasePointerCapture(upEvent.pointerId);
              target.removeEventListener('pointermove', onMove);
              target.removeEventListener('pointerup', onUp);
              heightDragRef.current = null;
              persist(HEIGHT_STORAGE_KEY, String(latest));
            };
            target.addEventListener('pointermove', onMove);
            target.addEventListener('pointerup', onUp);
          }}
        />
        <textarea
          ref={textareaRef}
          value={draft}
          rows={2}
          onChange={(event) => onDraftChange(event.target.value)}
          onFocus={() => setFocused(true)}
          onBlur={() => setFocused(false)}
          onKeyDown={(event) => {
            if (event.key === 'Enter' && !event.shiftKey && canSend) {
              event.preventDefault();
              void onSend();
            }
          }}
          placeholder={PLACEHOLDER}
          className="w-full resize-none bg-transparent px-0.5 text-[13px] font-normal leading-[1.45] tracking-[0.01em] text-white/90 placeholder:text-white/38 placeholder:italic focus:outline-none"
          style={{ minHeight: Math.max(32, composerHeight - 52) }}
        />

        <div className="mt-1.5 flex h-7 items-center justify-between gap-2">
          <div className="flex min-w-0 items-center gap-0.5">
            <ComposerMenu
              open={modeOpen}
              leading={
                mode === 'agent' ? (
                  <span className="mr-0.5 size-2 rounded-none bg-white/70" />
                ) : null
              }
              label={mode === 'agent' ? 'Agent' : 'Ask'}
              onToggle={(e) => {
                e.stopPropagation();
                setModeOpen((v) => !v);
                setSpeedOpen(false);
                setPlannerOpen(false);
                setEngineOpen(false);
              }}
              items={[
                { id: 'agent', label: 'Agent' },
                { id: 'ask', label: 'Ask' }
              ]}
              selected={mode}
              onSelect={(id) => {
                const next = id as ComposerMode;
                setMode(next);
                persist(MODE_STORAGE_KEY, next);
                setModeOpen(false);
              }}
            />
            <ComposerMenu
              open={speedOpen}
              label={speed === 'auto' ? 'Auto' : speed === 'fast' ? 'Fast' : 'Medium'}
              onToggle={(e) => {
                e.stopPropagation();
                setSpeedOpen((v) => !v);
                setModeOpen(false);
                setPlannerOpen(false);
                setEngineOpen(false);
              }}
              items={[
                { id: 'auto', label: 'Auto' },
                { id: 'fast', label: 'Fast' },
                { id: 'medium', label: 'Medium' }
              ]}
              selected={speed}
              onSelect={(id) => {
                const next = id as ComposerSpeed;
                setSpeed(next);
                persist(SPEED_STORAGE_KEY, next);
                setSpeedOpen(false);
              }}
            />
            <ComposerMenu
              open={plannerOpen}
              label={plannerProvider === 'gemini' ? 'Gemini' : plannerProvider === 'openai' ? 'GPT' : 'Claude'}
              onToggle={(e) => {
                e.stopPropagation();
                setPlannerOpen((v) => !v);
                setModeOpen(false);
                setSpeedOpen(false);
                setEngineOpen(false);
              }}
              items={[
                { id: 'gemini', label: plannerStatus.gemini ? 'Gemini' : 'Gemini (no key)', disabled: !plannerStatus.gemini },
                { id: 'openai', label: plannerStatus.openai ? 'GPT' : 'GPT (no key)', disabled: !plannerStatus.openai },
                { id: 'anthropic', label: plannerStatus.anthropic ? 'Claude' : 'Claude (no key)', disabled: !plannerStatus.anthropic }
              ]}
              selected={plannerProvider}
              onSelect={(id) => {
                void patchUserPreferences({
                  plannerProvider: id as 'gemini' | 'openai' | 'anthropic'
                });
                setPlannerOpen(false);
              }}
            />
            <ComposerMenu
              open={engineOpen}
              label={engine === 'lyria' ? 'Lyria' : 'Melodex'}
              onToggle={(e) => {
                e.stopPropagation();
                setEngineOpen((v) => !v);
                setModeOpen(false);
                setSpeedOpen(false);
                setPlannerOpen(false);
              }}
              items={[
                { id: 'melodex', label: 'Melodex' },
                {
                  id: 'lyria',
                  label: plannerStatus.lyria ? 'Lyria' : 'Lyria (no key)',
                  disabled: !plannerStatus.lyria
                }
              ]}
              selected={engine}
              onSelect={(id) => {
                const next = id as ComposerGenerationEngine;
                setEngine(next);
                persistComposerGenerationEngine(next);
                setEngineOpen(false);
              }}
            />
          </div>

          <button
            type="button"
            disabled={!canSend}
            title="Send"
            onClick={() => void onSend()}
            className={`flex size-7 shrink-0 items-center justify-center rounded-none transition ${
              canSend ? 'bg-white text-black hover:bg-white/90' : 'bg-white/10 text-white/35'
            }`}
          >
            <ArrowUp className="size-3.5" strokeWidth={2.4} />
          </button>
        </div>
      </div>
    </div>
  );
}

function ComposerMenu({
  open,
  label,
  leading,
  items,
  selected,
  onToggle,
  onSelect
}: {
  open: boolean;
  label: string;
  leading?: ReactNode;
  items: Array<{ id: string; label: string; disabled?: boolean }>;
  selected: string;
  onToggle: (e: MouseEvent) => void;
  onSelect: (id: string) => void;
}) {
  return (
    <div className="relative">
      <button
        type="button"
        onClick={onToggle}
        className="flex h-7 items-center gap-0.5 rounded-none px-2 text-[12px] text-white/70 hover:bg-white/[0.06]"
      >
        {leading}
        {label}
        <ChevronDown className="size-3 opacity-60" />
      </button>
      {open ? (
        <div
          className="absolute bottom-8 left-0 z-20 min-w-[108px] rounded-none border border-white/10 bg-[#161618] py-1"
          onClick={(e) => e.stopPropagation()}
        >
          {items.map((item) => (
            <button
              key={item.id}
              type="button"
              className={`flex w-full px-3 py-1.5 text-left text-[12px] ${
                item.disabled
                  ? 'cursor-not-allowed text-white/30'
                  : selected === item.id
                    ? 'text-white'
                    : 'text-white/65 hover:bg-white/[0.06] hover:text-white/90'
              }`}
              disabled={item.disabled}
              onClick={() => {
                if (!item.disabled) onSelect(item.id);
              }}
            >
              {item.label}
            </button>
          ))}
        </div>
      ) : null}
    </div>
  );
}
