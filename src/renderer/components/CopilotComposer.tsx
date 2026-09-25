import { useEffect, useRef, useState } from 'react';
import { ArrowUp, ChevronDown, Square } from 'lucide-react';

import { parseMusicalDragPayload, promptAttachmentFromDrag, attachmentKey } from '@common/musicalContext';
import { readMusicalDragPayload } from '@/lib/dragPayload';
import { MusicalAttachmentChip } from '@/components/copilot/MusicalAttachmentChip';
import { useAppStore } from '@/hooks/useAppStore';
import { useMusicalDragStore } from '@/hooks/useMusicalDragStore';
import { latestArrangementSourcePath, playArrangementMidi, playArrangementSource } from '@/lib/referencePreview';
import type { GenerationMode } from '@common/generationMode';

const HEIGHT_STORAGE_KEY = 'melodex-studio.copilot.composer-height.v1';
const HEIGHT_MIN = 72;
const HEIGHT_MAX = 320;
const HEIGHT_DEFAULT = 96;
const PLACEHOLDER = 'Describe what you want to make...';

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
  aiRunning?: boolean;
  onDraftChange: (value: string) => void;
  onSend: () => Promise<void>;
  onStop?: () => void;
  onRegenerate: () => Promise<void>;
}

export function CopilotComposer({
  draft,
  isBusy,
  statusText,
  aiRunning = false,
  onDraftChange,
  onSend,
  onStop
}: CopilotComposerProps) {
  const textareaRef = useRef<HTMLTextAreaElement>(null);
  const heightDragRef = useRef<{ startY: number; startHeight: number } | null>(null);
  const [focused, setFocused] = useState(false);
  const [composerHeight, setComposerHeight] = useState(readComposerHeight);
  const [dropActive, setDropActive] = useState(false);
  const musicalAttachments = useAppStore((s) => s.musicalAttachments);
  const addMusicalAttachment = useAppStore((s) => s.addMusicalAttachment);
  const removeMusicalAttachment = useAppStore((s) => s.removeMusicalAttachment);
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
  const sourcePath = useAppStore((state) => latestArrangementSourcePath(state.currentProject));
  const generationMode = useAppStore((state) => state.generationMode);
  const setGenerationMode = useAppStore((state) => state.setGenerationMode);
  const [contentOpen, setContentOpen] = useState(false);
  const contentMenuRef = useRef<HTMLDivElement>(null);
  const outputIsMidi = generationMode === 'midi';
  const contentLabel =
    generationMode === 'instrument_only'
      ? 'Instrument Only'
      : generationMode === 'instrument_vocals'
        ? 'Instrument + Vocals'
        : generationMode === 'stems'
          ? 'Stems'
          : 'Standard';

  useEffect(() => {
    if (!contentOpen) {
      return;
    }
    const onPointerDown = (event: PointerEvent) => {
      if (!contentMenuRef.current?.contains(event.target as Node)) {
        setContentOpen(false);
      }
    };
    const onKeyDown = (event: KeyboardEvent) => {
      if (event.key === 'Escape') {
        setContentOpen(false);
      }
    };
    window.addEventListener('pointerdown', onPointerDown);
    window.addEventListener('keydown', onKeyDown);
    return () => {
      window.removeEventListener('pointerdown', onPointerDown);
      window.removeEventListener('keydown', onKeyDown);
    };
  }, [contentOpen]);

  const chooseContent = (mode: GenerationMode) => {
    if (mode === 'instrument_vocals' && outputIsMidi) {
      return;
    }
    if (mode === 'wav' && outputIsMidi) {
      setGenerationMode('midi');
    } else {
      setGenerationMode(mode);
    }
    setContentOpen(false);
  };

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
            readMusicalDragPayload(event.dataTransfer)
            ?? parseMusicalDragPayload(
              (() => {
                try {
                  const raw =
                    event.dataTransfer.getData('application/json') || event.dataTransfer.getData('text/plain');
                  return raw ? (JSON.parse(raw) as unknown) : null;
                } catch {
                  return null;
                }
              })()
            )
            ?? useMusicalDragStore.getState().payload;
          if (!payload || payload.kind !== 'midi_clip') {
            return;
          }
          addMusicalAttachment(promptAttachmentFromDrag(payload));
        }}
      >
        {dropActive ? (
          <div className="pointer-events-none absolute inset-0 z-20 flex items-center justify-center bg-[#1c1c1f]/88">
            <p className="px-4 text-center text-[12px] leading-5 text-white/55">
              Drop clip here to edit
              <br />
              with AI
            </p>
          </div>
        ) : null}
        {musicalAttachments.length > 0 ? (
          <div className="mb-2 flex flex-wrap gap-1">
            {musicalAttachments.map((attachment, index) => (
              <MusicalAttachmentChip
                key={attachmentKey(attachment)}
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

        {sourcePath ? (
          <div className="mt-1.5 flex h-7 items-center gap-3">
            <button
              type="button"
              className="text-[11px] text-white/55 hover:text-white/85"
              onClick={() => void playArrangementSource(sourcePath)}
            >
              Play source
            </button>
            <button
              type="button"
              className="text-[11px] text-white/55 hover:text-white/85"
              onClick={() => void playArrangementMidi()}
            >
              Play MIDI
            </button>
          </div>
        ) : null}
        <div className="mt-1.5 flex h-8 items-center gap-2" data-generation-mode={generationMode}>
          <div className="flex h-7 items-stretch border border-white/12">
            <button
              type="button"
              aria-pressed={outputIsMidi}
              className={`px-2.5 text-[11px] ${
                outputIsMidi ? 'bg-white text-black' : 'text-white/55 hover:text-white/85'
              }`}
              onClick={() => {
                setGenerationMode('midi');
                setContentOpen(false);
              }}
            >
              MIDI
            </button>
            <button
              type="button"
              aria-pressed={!outputIsMidi}
              className={`border-l border-white/12 px-2.5 text-[11px] ${
                !outputIsMidi ? 'bg-white text-black' : 'text-white/55 hover:text-white/85'
              }`}
              onClick={() => {
                if (outputIsMidi) {
                  setGenerationMode('wav');
                }
                setContentOpen(false);
              }}
            >
              WAV
            </button>
          </div>
          <div className="relative" ref={contentMenuRef}>
            <button
              type="button"
              aria-haspopup="menu"
              aria-expanded={contentOpen}
              className="flex h-7 items-center gap-1 border border-white/12 px-2 text-[11px] text-white/70 hover:text-white/90"
              onClick={() => setContentOpen((open) => !open)}
            >
              {contentLabel}
              <ChevronDown className="size-3 opacity-70" strokeWidth={2} />
            </button>
            {contentOpen ? (
              <div
                role="menu"
                className="absolute bottom-8 left-0 z-20 min-w-[180px] border border-white/12 bg-[#141416] py-1"
              >
                <button
                  type="button"
                  role="menuitemradio"
                  aria-checked={(outputIsMidi && generationMode === 'midi') || (!outputIsMidi && generationMode === 'wav')}
                  className="block w-full px-2.5 py-1.5 text-left text-[11px] text-white/80 hover:bg-white/8"
                  onClick={() => chooseContent(outputIsMidi ? 'midi' : 'wav')}
                >
                  Standard
                </button>
                <button
                  type="button"
                  role="menuitemradio"
                  aria-checked={generationMode === 'instrument_only'}
                  className="block w-full px-2.5 py-1.5 text-left text-[11px] text-white/80 hover:bg-white/8"
                  onClick={() => chooseContent('instrument_only')}
                >
                  Instrument Only
                </button>
                <button
                  type="button"
                  role="menuitemradio"
                  aria-checked={generationMode === 'instrument_vocals'}
                  aria-disabled={outputIsMidi}
                  disabled={outputIsMidi}
                  title={outputIsMidi ? 'Vocals are not available in MIDI mode' : undefined}
                  className={`block w-full px-2.5 py-1.5 text-left text-[11px] ${
                    outputIsMidi
                      ? 'cursor-not-allowed text-white/25'
                      : 'text-white/80 hover:bg-white/8'
                  }`}
                  onClick={() => chooseContent('instrument_vocals')}
                >
                  Instrument + Vocals
                </button>
                <button
                  type="button"
                  role="menuitemradio"
                  aria-checked={generationMode === 'stems'}
                  className={`block w-full px-2.5 py-1.5 text-left text-[11px] hover:bg-white/8 ${
                    generationMode === 'stems' ? 'text-white' : 'text-white/80'
                  }`}
                  onClick={() => chooseContent('stems')}
                >
                  Stems
                </button>
              </div>
            ) : null}
          </div>
          {aiRunning ? (
            <button
              type="button"
              title="Stop generation"
              aria-label="Stop generation"
              onClick={() => onStop?.()}
              className="ml-auto flex size-7 shrink-0 items-center justify-center rounded-none bg-white text-black transition hover:bg-white/90"
            >
              <Square className="size-3 fill-current" strokeWidth={2.4} />
            </button>
          ) : (
            <button
              type="button"
              disabled={!canSend}
              title="Send"
              aria-label="Send"
              onClick={() => void onSend()}
              className={`ml-auto flex size-7 shrink-0 items-center justify-center rounded-none transition ${
                canSend ? 'bg-white text-black hover:bg-white/90' : 'bg-white/10 text-white/35'
              }`}
            >
              <ArrowUp className="size-3.5" strokeWidth={2.4} />
            </button>
          )}
        </div>
      </div>
    </div>
  );
}
