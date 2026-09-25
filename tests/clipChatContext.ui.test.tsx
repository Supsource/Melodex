/** @vitest-environment jsdom */
import { describe, expect, it, vi, beforeEach } from 'vitest';
import { fireEvent, render, screen } from '@testing-library/react';

import type { MidiClip } from '../src/common/types';
import {
  addMusicalAttachment,
  buildTimelineClipDragPayload,
  promptAttachmentFromDrag,
  type MusicalPromptAttachment
} from '../src/common/musicalContext';

const store = vi.hoisted(() => {
  const state = {
    pendingEdit: null as null,
    currentProject: null as null,
    musicalAttachments: [] as MusicalPromptAttachment[],
    waveformCache: {} as Record<string, number[]>,
    addMusicalAttachment: (attachment: MusicalPromptAttachment) => {
      state.musicalAttachments = addMusicalAttachment(state.musicalAttachments, attachment);
    },
    removeMusicalAttachment: (index: number) => {
      state.musicalAttachments = state.musicalAttachments.filter((_, i) => i !== index);
    }
  };
  return state;
});

const dragStore = vi.hoisted(() => {
  const state = {
    payload: null as ReturnType<typeof buildTimelineClipDragPayload> | null,
    setPayload: (payload: ReturnType<typeof buildTimelineClipDragPayload> | null) => {
      state.payload = payload;
    }
  };
  return state;
});

vi.mock('@/hooks/useAppStore', () => ({
  useAppStore: (selector: (s: typeof store) => unknown) => selector(store)
}));

vi.mock('@/hooks/useTimelineStore', () => ({
  useTimelineStore: (selector: (s: {
    aiHighlightCutoffIso: null;
    aiAffectedClipIds: string[];
    lastAiEditAt: null;
    aiPitchFreezeByClipId: Record<string, never>;
  }) => unknown) =>
    selector({
      aiHighlightCutoffIso: null,
      aiAffectedClipIds: [],
      lastAiEditAt: null,
      aiPitchFreezeByClipId: {}
    })
}));

vi.mock('@/hooks/useMusicalDragStore', () => ({
  useMusicalDragStore: Object.assign(
    (selector: (s: typeof dragStore) => unknown) => selector(dragStore),
    { getState: () => dragStore }
  )
}));

import { TimelineClipBlock } from '../src/renderer/components/timeline/TimelineClipBlock';
import { CopilotComposer } from '../src/renderer/components/CopilotComposer';

function drumsClip(): MidiClip {
  return {
    id: 'clip-b',
    trackId: 'track-drums',
    startBar: 12,
    lengthBars: 11,
    section: 'verse',
    pattern: 'midi',
    notes: [{ id: 'n1', pitch: 36, startTick: 0, durationTicks: 240, velocity: 100, channel: 0 }],
    updatedAt: '2026-09-04T00:00:00.000Z'
  };
}

function dataTransfer(payload: unknown) {
  const raw = JSON.stringify(payload);
  const bag: Record<string, string> = {
    'application/json': raw,
    'text/plain': raw
  };
  return {
    getData: (type: string) => bag[type] ?? '',
    setData: (type: string, value: string) => {
      bag[type] = value;
    },
    dropEffect: 'copy',
    effectAllowed: 'copy',
    types: Object.keys(bag)
  };
}

describe('clip header drag', () => {
  beforeEach(() => {
    store.musicalAttachments = [];
    dragStore.payload = null;
  });

  it('makes only the header draggable and writes clip metadata', () => {
    const clip = drumsClip();
    const { container } = render(
      <TimelineClipBlock
        clip={clip}
        trackName="Dusty Drums"
        isMoving={false}
        isSelected={false}
        onDoubleClick={() => undefined}
        onContextMenu={() => undefined}
        onSelect={() => undefined}
        onMoveStart={() => undefined}
        onResizeStart={() => undefined}
        zoomLevel={1}
      />
    );
    const root = container.querySelector('[data-clip-block="true"]') as HTMLElement;
    expect(root.getAttribute('draggable')).toBeNull();
    const header = screen.getByLabelText(/Drag Dusty Drums to Copilot/i);
    expect(header.getAttribute('draggable')).toBe('true');
    const transfer = dataTransfer({});
    fireEvent.dragStart(header, { dataTransfer: transfer });
    const parsed = JSON.parse(transfer.getData('application/json') as string) as {
      id: string;
      trackId: string;
      metadata?: { startBar?: number; endBar?: number; trackName?: string };
    };
    expect(parsed.id).toBe('clip-b');
    expect(parsed.trackId).toBe('track-drums');
    expect(parsed.metadata?.trackName).toBe('Dusty Drums');
    expect(parsed.metadata?.startBar).toBe(12);
    expect(parsed.metadata?.endBar).toBe(23);
    fireEvent.dragEnd(header);
    expect(dragStore.payload).toBeNull();
  });
});

describe('composer drop target', () => {
  beforeEach(() => {
    store.musicalAttachments = [];
    dragStore.payload = buildTimelineClipDragPayload({
      clipId: 'clip-b',
      trackId: 'track-drums',
      trackName: 'Dusty Drums',
      startBar: 12,
      lengthBars: 11,
      section: 'verse'
    });
  });

  it('shows a drop overlay and adds a removable chip without submitting', () => {
    const onSend = vi.fn(async () => undefined);
    const { rerender } = render(
      <CopilotComposer
        draft="make this groove harder"
        isBusy={false}
        statusText=""
        onDraftChange={() => undefined}
        onSend={onSend}
        onRegenerate={async () => undefined}
      />
    );
    const composer = screen.getByPlaceholderText(/Describe what you want to make/i).parentElement as HTMLElement;
    fireEvent.dragOver(composer, { dataTransfer: dataTransfer(dragStore.payload) });
    expect(screen.getByText(/Drop clip here to edit/i)).toBeTruthy();

    fireEvent.drop(composer, { dataTransfer: dataTransfer(dragStore.payload) });
    rerender(
      <CopilotComposer
        draft="make this groove harder"
        isBusy={false}
        statusText=""
        onDraftChange={() => undefined}
        onSend={onSend}
        onRegenerate={async () => undefined}
      />
    );
    expect(screen.getByText(/Dusty Drums · Verse · Bars 12–22/)).toBeTruthy();
    expect(onSend).not.toHaveBeenCalled();
    expect(store.musicalAttachments).toHaveLength(1);

    fireEvent.click(screen.getByRole('button', { name: /Remove Dusty Drums/i }));
    rerender(
      <CopilotComposer
        draft="make this groove harder"
        isBusy={false}
        statusText=""
        onDraftChange={() => undefined}
        onSend={onSend}
        onRegenerate={async () => undefined}
      />
    );
    expect(store.musicalAttachments).toHaveLength(0);
    expect(screen.queryByText(/Dusty Drums · Verse · Bars 12–22/)).toBeNull();
    expect(screen.getByPlaceholderText(/Describe what you want to make/i)).toHaveProperty('value', 'make this groove harder');
  });

  it('does not attach a clip when the payload is empty', () => {
    dragStore.payload = null;
    const onSend = vi.fn(async () => undefined);
    render(
      <CopilotComposer
        draft=""
        isBusy={false}
        statusText=""
        onDraftChange={() => undefined}
        onSend={onSend}
        onRegenerate={async () => undefined}
      />
    );
    const composer = screen.getByPlaceholderText(/Describe what you want to make/i).parentElement as HTMLElement;
    fireEvent.drop(composer, { dataTransfer: dataTransfer(null) });
    expect(store.musicalAttachments).toHaveLength(0);
    expect(onSend).not.toHaveBeenCalled();
  });

  it('keeps the prompt editable and exposes Stop while a job is running', () => {
    const onDraftChange = vi.fn();
    const onSend = vi.fn(async () => undefined);
    const onStop = vi.fn();
    render(
      <CopilotComposer
        draft="first idea"
        isBusy
        aiRunning
        statusText="Understanding your project"
        onDraftChange={onDraftChange}
        onSend={onSend}
        onStop={onStop}
        onRegenerate={async () => undefined}
      />
    );
    const field = screen.getByPlaceholderText(/Describe what you want to make/i) as HTMLTextAreaElement;
    expect(field.disabled).toBe(false);
    fireEvent.change(field, { target: { value: 'first idea, but softer' } });
    expect(onDraftChange).toHaveBeenCalledWith('first idea, but softer');
    expect(screen.queryByRole('button', { name: 'Send' })).toBeNull();
    const stop = screen.getByRole('button', { name: 'Stop generation' });
    expect(stop.getAttribute('title')).toBe('Stop generation');
    fireEvent.click(stop);
    expect(onStop).toHaveBeenCalledTimes(1);
    expect(onSend).not.toHaveBeenCalled();
  });
});

describe('AI context outline', () => {
  it('marks attached clips without using the clip as a drag source', () => {
    store.musicalAttachments = [
      promptAttachmentFromDrag(buildTimelineClipDragPayload({
        clipId: 'clip-b',
        trackId: 'track-drums',
        trackName: 'Dusty Drums',
        startBar: 12,
        lengthBars: 11
      }))
    ];
    const { container } = render(
      <TimelineClipBlock
        clip={drumsClip()}
        trackName="Dusty Drums"
        isMoving={false}
        isSelected={false}
        onDoubleClick={() => undefined}
        onContextMenu={() => undefined}
        onSelect={() => undefined}
        onMoveStart={() => undefined}
        onResizeStart={() => undefined}
        zoomLevel={1}
      />
    );
    expect(container.querySelector('[data-ai-clip-context="true"]')).toBeTruthy();
  });
});
