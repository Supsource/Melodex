import type { Track } from '@common/types';

export const MELODIC_CHANNELS = [0, 1, 2, 3, 4, 5, 6, 7, 8, 10, 11, 12, 13, 14, 15] as const;
/** GM / MIDI channel 10 (1-based) → 0-based index 9. */
export const GM_DRUM_CHANNEL_ZERO_BASED = 9;

export function usesDrumChannel(track: Pick<Track, 'type' | 'instrumentId'>): boolean {
  if (['drums', 'kick', 'snare', 'hihat', 'clap', 'percussion', 'perc'].includes(track.type as string)) {
    return true;
  }
  const id = (track.instrumentId ?? '').toLowerCase();
  return (
    id.includes('drum') ||
    id.includes('kit') ||
    id.includes('beat') ||
    id.includes('dholak') ||
    id.includes('tabla') ||
    id.includes('percussion')
  );
}

export function assignTrackMidiChannels(
  tracks: Array<Pick<Track, 'id' | 'type' | 'instrumentId'>>
): Map<string, number> {
  const channels = new Map<string, number>();
  let melodicChannelIndex = 0;
  for (const track of tracks) {
    const channel = usesDrumChannel(track)
      ? GM_DRUM_CHANNEL_ZERO_BASED
      : MELODIC_CHANNELS[melodicChannelIndex++ % MELODIC_CHANNELS.length] ?? MELODIC_CHANNELS[0];
    channels.set(track.id, channel);
  }
  return channels;
}
