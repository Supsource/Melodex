import type { GenSong, GenTrack, GenClip, GenNote } from '../types';
import { barsToSeconds } from '../timeline/TimelineMath';

export interface PlaybackEvent {
  eventId: string;
  atSeconds: number;
  trackId: string;
  noteId: string;
  pitch: number;
  velocity: number;
  duration: number;
  kind: 'attack' | 'release';
  channel?: number;
}

export interface PlaybackWindow {
  fromBar: number;
  toBar: number;
  events: PlaybackEvent[];
}

export class PlaybackScheduler {
  private committed = new Map<string, PlaybackEvent>();

  planWindow(song: GenSong, fromBar: number, barsAhead: number): PlaybackWindow {
    const toBar = fromBar + barsAhead;
    const events: PlaybackEvent[] = [];
    const bpm = song.tempo;

    for (const track of song.tracks) {
      for (const clip of track.clips) {
        const clipEnd = clip.startBar + clip.length;
        if (clipEnd <= fromBar || clip.startBar > toBar) continue;

        for (const note of clip.notes) {
          const noteBar = note.startBeat / 4;
          if (noteBar < fromBar || noteBar >= toBar) continue;

          const atSeconds = barsToSeconds(noteBar, bpm);
          const releaseSeconds = barsToSeconds(noteBar + note.duration / 4, bpm);

          const attackEvent: PlaybackEvent = {
            eventId: `${track.id}:${note.pitch}:${note.startBeat}:attack`,
            atSeconds,
            trackId: track.id,
            noteId: note.id ?? `n-${note.startBeat}-${note.pitch}`,
            pitch: note.pitch,
            velocity: note.velocity,
            duration: note.duration,
            kind: 'attack',
            channel: note.channel ?? track.channel,
          };

          const releaseEvent: PlaybackEvent = {
            eventId: `${track.id}:${note.pitch}:${note.startBeat}:release`,
            atSeconds: releaseSeconds,
            trackId: track.id,
            noteId: note.id ?? `n-${note.startBeat}-${note.pitch}`,
            pitch: note.pitch,
            velocity: 0,
            duration: 0,
            kind: 'release',
            channel: note.channel ?? track.channel,
          };

          events.push(attackEvent, releaseEvent);
        }
      }
    }

    events.sort((a, b) => a.atSeconds - b.atSeconds);

    return { fromBar, toBar, events };
  }

  commitWindow(window: PlaybackWindow): void {
    for (const event of window.events) {
      this.committed.set(event.eventId, event);
    }
  }

  clearCommittedEvents(): void {
    this.committed.clear();
  }

  getCommittedEvents(): PlaybackEvent[] {
    return Array.from(this.committed.values()).sort((a, b) => a.atSeconds - b.atSeconds);
  }
}
