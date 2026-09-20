import { midiToY, PIANO_MIDI_MAX, PIANO_MIDI_MIN } from "../../../../src/common/midiViewLayout";

const FRAME_PAD_SEMITONES = 8;

export function pianoRollDocumentHeight(rowHeight: number): number {
  return (PIANO_MIDI_MAX - PIANO_MIDI_MIN + 1) * Math.max(1, rowHeight);
}

/** ScrollTop that frames clip pitches in the viewport. Empty pitch list → C4 centered. */
export function frameNotesScrollTop(options: {
  pitches: number[];
  rowHeight: number;
  viewportHeight: number;
  padSemitones?: number;
}): number {
  const rowHeight = Math.max(1, options.rowHeight);
  const viewportHeight = Math.max(1, options.viewportHeight);
  const pad = options.padSemitones ?? FRAME_PAD_SEMITONES;
  const maxScroll = Math.max(0, pianoRollDocumentHeight(rowHeight) - viewportHeight);

  let lo: number;
  let hi: number;
  if (options.pitches.length === 0) {
    lo = 60;
    hi = 60;
  } else {
    lo = Math.min(...options.pitches);
    hi = Math.max(...options.pitches);
  }
  lo = Math.max(PIANO_MIDI_MIN, lo - pad);
  hi = Math.min(PIANO_MIDI_MAX, hi + pad);

  const topY = midiToY(hi, rowHeight, PIANO_MIDI_MAX);
  const bottomY = midiToY(lo, rowHeight, PIANO_MIDI_MAX) + rowHeight;
  const rangeH = bottomY - topY;
  if (rangeH <= viewportHeight) {
    const midY = (topY + bottomY) / 2;
    return Math.max(0, Math.min(maxScroll, midY - viewportHeight / 2));
  }
  return Math.max(0, Math.min(maxScroll, topY - rowHeight));
}

/** Clip width at the current zoom, stretched to fill the editor when the clip is shorter. */
export function pianoRollGridWidth(
  clipWidth: number,
  viewportWidth: number,
  keyboardWidth: number
): number {
  const clip = Math.max(1, clipWidth);
  const fill = Math.max(0, viewportWidth - Math.max(0, keyboardWidth));
  return Math.max(clip, fill);
}
