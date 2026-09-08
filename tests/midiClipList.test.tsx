/** @vitest-environment jsdom */
import { describe, expect, it, vi, beforeEach } from 'vitest';
import { render, screen, fireEvent } from '@testing-library/react';

const mockStatus = vi.fn();
const mockSearch = vi.fn();
const mockGetClip = vi.fn();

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
  audioEngine: { previewLibraryClip: vi.fn() }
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
    expect(await screen.findByRole('heading', { name: 'MIDI Clip Library' })).toBeTruthy();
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
    expect(await screen.findByText('Ambient Acoustic Gallop')).toBeTruthy();
    expect(screen.getByText(/Guitar · strum · guitar-figure · 4 bars · 86 BPM · A minor/i)).toBeTruthy();
    expect(screen.queryByRole('heading', { name: 'Built-in' })).toBeNull();
  });
});
