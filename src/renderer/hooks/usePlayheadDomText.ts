import { useEffect, useRef } from 'react';

import { audioEngine } from '@/services/audioEngine';

/** Writes playhead text into a DOM node. Does not setState on every frame. */
export function usePlayheadDomText(
  isPlaying: boolean,
  stoppedBars: number,
  format: (bars: number) => string
) {
  const ref = useRef<HTMLSpanElement | null>(null);
  const formatRef = useRef(format);
  formatRef.current = format;

  useEffect(() => {
    if (isPlaying) {
      return;
    }
    const el = ref.current;
    if (el) {
      el.textContent = formatRef.current(stoppedBars);
    }
  }, [isPlaying, stoppedBars]);

  useEffect(() => {
    if (!isPlaying) {
      return;
    }
    let frame = 0;
    const tick = () => {
      const el = ref.current;
      if (el) {
        el.textContent = formatRef.current(audioEngine.getPlayheadBars());
      }
      frame = window.requestAnimationFrame(tick);
    };
    frame = window.requestAnimationFrame(tick);
    return () => window.cancelAnimationFrame(frame);
  }, [isPlaying]);

  return ref;
}
