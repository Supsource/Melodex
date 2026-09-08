/** @vitest-environment jsdom */
import { describe, expect, it, vi, beforeEach } from 'vitest';
import { render, screen, fireEvent } from '@testing-library/react';

const { mockStatus, mockSearch, mockGetClip, mockPreviewLibraryClip, mockStopLibraryPreview } = vi.hoisted(() => ({
  mockStatus: vi.fn(),
  mockSearch: vi.fn(),
  mockGetClip: vi.fn(),
  mockPreviewLibraryClip: vi.fn(),
  mockStopLibraryPreview: vi.fn()
}));

vi.mock('@/lib/ipc', () => ({
  hasElectronBridge: () => true,
  getDesktopApi: () => ({
    content: {
      midi: {
        status: mockStatus,
        latest: async () => ({ success: true, data: { packVersion: 3, changelog: 'v3' }, message: 'ok' }),
        download: async () => ({ success: false, data: null, message: 'offline' }),
        cancel: async () => undefined,
        onProgress: () => () => undefined,
        search: mockSearch,
        getClip: mockGetClip
      }
    }
  })
}));

vi.mock('@/services/audioEngine', () => ({
  audioEngine: {
    previewLibraryClip: mockPreviewLibraryClip,
    stopLibraryPreview: mockStopLibraryPreview,
    subscribe: (listener: (state: { isPlaying: boolean; clipPreviewClipId?: string }) => void) => {
      listener({ isPlaying: false });
      return () => undefined;
    }
  }
}));

import { MidiClipList } from '../src/renderer/components/LibraryPanel/MidiClipList';

describe('MidiClipList', () => {
  beforeEach(() => {
    vi.clearAllMocks();
    mockStatus.mockResolvedValue({
      installed: false,
      packId: 'midi-core',
      packVersion: null,
      clipCount: 0,
      sha256: null,
      installedAt: null
    });
    mockSearch.mockResolvedValue([]);
    mockGetClip.mockResolvedValue(null);
  });

  it('shows a download CTA and built-in clips when the pack is not installed', async () => {
    render(<MidiClipList />);
    expect(await screen.findByPlaceholderText(/Search MIDI clips/i)).toBeTruthy();
    expect(await screen.findByText(/Download the MIDI clip library/i)).toBeTruthy();
    expect(screen.getByRole('heading', { name: 'Built-in' })).toBeTruthy();
    expect(screen.getByPlaceholderText(/Search MIDI clips/i)).toBeTruthy();
    fireEvent.change(screen.getByPlaceholderText(/Search MIDI clips/i), { target: { value: 'Basic Beat' } });
    expect(await screen.findByText('Basic Beat')).toBeTruthy();
  });

  it('lists installed v3 clips with metadata when the pack is installed', async () => {
    mockStatus.mockResolvedValue({
      installed: true,
      packId: 'midi-core',
      packVersion: 3,
      clipCount: 1600,
      sha256: 'abc',
      installedAt: '2026-09-03T00:00:00.000Z'
    });
    mockSearch.mockResolvedValue([
      {
        id: 'guitar-ambient-0-acoustic-gallop',
        name: 'Ambient Acoustic Gallop',
        category: 'Guitar',
        tags: ['guitar'],
        bpm: 86,
        timeSignature: '4/4',
        bars: 4,
        path: 'clips/guitar/guitar-ambient-0-acoustic-gallop.mid',
        provenance: 'melodex-generated',
        sourceFamily: 'guitar-figure',
        musicalRole: 'strum',
        key: 'A minor'
      }
    ]);

    render(<MidiClipList />);
    expect(await screen.findByText(/MIDI Core v3 · 1600 clips/i)).toBeTruthy();
    fireEvent.click(screen.getByRole('button', { name: /Guitar/i }));
    expect(await screen.findByText('Ambient Acoustic Gallop')).toBeTruthy();
    expect(screen.getByText(/Guitar · strum · guitar-figure · 4 bars · 86 BPM · A minor/i)).toBeTruthy();
    expect(screen.queryByRole('heading', { name: 'Built-in' })).toBeNull();
  });

  it('highlights the clip that is previewing', async () => {
    mockStatus.mockResolvedValue({
      installed: true,
      packId: 'midi-core',
      packVersion: 3,
      clipCount: 1600,
      sha256: 'abc',
      installedAt: '2026-09-03T00:00:00.000Z'
    });
    mockSearch.mockResolvedValue([
      {
        id: 'groove-14',
        name: 'Groove 14',
        category: 'Drums',
        tags: ['groove'],
        bpm: 90,
        timeSignature: '4/4',
        bars: 4,
        path: 'clips/drums/groove-14.mid',
        provenance: 'melodex-generated',
        sourceFamily: 'drum-combo',
        musicalRole: 'groove',
        key: 'A minor'
      }
    ]);
    mockGetClip.mockResolvedValue({
      clip: {
        id: 'groove-14',
        name: 'Groove 14',
        bars: 4,
        bpm: 90,
        instrumentId: 'drum_acoustic'
      },
      notes: [{ id: 'n1', pitch: 36, startTick: 0, durationTicks: 240, velocity: 100, channel: 9 }]
    });
    mockPreviewLibraryClip.mockResolvedValue(undefined);

    render(<MidiClipList />);
    expect(await screen.findByText(/MIDI Core v3 · 1600 clips/i)).toBeTruthy();
    fireEvent.click(screen.getByRole('button', { name: /Drums/i }));
    const preview = await screen.findByRole('button', { name: 'Preview Groove 14' });
    fireEvent.click(preview);
    expect(await screen.findByRole('status', { name: 'Playing' })).toBeTruthy();
    expect(screen.getByRole('button', { name: 'Stop preview of Groove 14' })).toBeTruthy();
    expect(mockPreviewLibraryClip).toHaveBeenCalled();
  });
});
