/**
 * Transport-relative MIDI for the live SoundFont worklet.
 * Times (`t`) are seconds on Tone.Transport, converted to audio clock on play/seek.
 */

/**
 * @typedef {{ t: number, on: number, ch: number, midi: number, vel?: number }} SoundfontMidiTimelineEvent
 */

/**
 * @param {SoundfontMidiTimelineEvent} left
 * @param {SoundfontMidiTimelineEvent} right
 */
export function compareMidiTimelineEvents(left, right) {
  if (left.t !== right.t) {
    return left.t - right.t;
  }
  if (left.on !== right.on) {
    return left.on - right.on;
  }
  if (left.ch !== right.ch) {
    return left.ch - right.ch;
  }
  return left.midi - right.midi;
}

/**
 * @param {SoundfontMidiTimelineEvent[]} events
 * @returns {SoundfontMidiTimelineEvent[]}
 */
export function sortMidiTimeline(events) {
  return [...events].sort(compareMidiTimelineEvents);
}

/**
 * Split a transport-relative timeline into notes that should sound now vs later.
 *
 * @param {SoundfontMidiTimelineEvent[]} events sorted by {@link compareMidiTimelineEvents}
 * @param {number} transportSeconds
 * @param {number} audioTime audio-context time that corresponds to `transportSeconds`
 * @returns {{ immediate: SoundfontMidiTimelineEvent[], delayed: Array<SoundfontMidiTimelineEvent & { time: number }> }}
 */
export function armMidiTimeline(events, transportSeconds, audioTime) {
  const immediate = [];
  const delayed = [];
  const active = new Map();

  for (let i = 0; i < events.length; i++) {
    const event = events[i];
    if (event.t < transportSeconds) {
      const key = event.ch * 128 + event.midi;
      if (event.on) {
        const cur = active.get(key) ?? { count: 0, vel: 100 };
        cur.count += 1;
        cur.vel = event.vel ?? cur.vel;
        active.set(key, cur);
      } else {
        const cur = active.get(key);
        if (cur) {
          cur.count -= 1;
          if (cur.count <= 0) {
            active.delete(key);
          }
        }
      }
      continue;
    }
    delayed.push({
      ...event,
      time: audioTime + (event.t - transportSeconds)
    });
  }

  for (const [key, cur] of active) {
    if (cur.count > 0) {
      immediate.push({
        t: transportSeconds,
        on: 1,
        ch: Math.floor(key / 128),
        midi: key % 128,
        vel: cur.vel
      });
    }
  }

  return { immediate, delayed };
}
