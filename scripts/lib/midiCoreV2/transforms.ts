import { barsToTicks } from '../../../src/common/clips';
import { PPQ, type MidiNoteEvent } from '../../../src/common/types';
import { CHORD_RHYTHM_PATTERNS } from '../../../src/musicEngine/generationVariation';
import { generateBassline, getScale, voiceChord, type RuleNote, type TheoryChord } from '../../../src/music/musicTheory';
import { midiNote } from './noteUtils';
import { CANONICAL_KEY } from './types';

export function renderBlockChords(chords: TheoryChord[], bars: number, inversion = 0): MidiNoteEvent[] {
  const notes: MidiNoteEvent[] = [];
  const chordCount = Math.max(1, chords.length);
  for (let bar = 0; bar < bars; bar += 1) {
    const chord = chords[bar % chordCount]!;
    const voiced = voiceChord(chord);
    const rotated = voiced.map((_, index) => {
      const pitch = voiced[(index + inversion) % voiced.length] ?? voiced[0] ?? 60;
      return inversion > 0 && index + inversion >= voiced.length ? pitch + 12 : pitch;
    });
    rotated.forEach((pitch, voice) => {
      notes.push(midiNote(`b${bar}${voice}`, pitch, barsToTicks(bar), barsToTicks(1) - 40, 88, 0));
    });
  }
  return notes;
}

export function renderBrokenChords(chords: TheoryChord[], bars: number): MidiNoteEvent[] {
  const notes: MidiNoteEvent[] = [];
  const chordCount = Math.max(1, chords.length);
  for (let bar = 0; bar < bars; bar += 1) {
    const chord = chords[bar % chordCount]!;
    const voiced = voiceChord(chord);
    [0, 0.5, 1, 1.5, 2, 2.5, 3, 3.5].forEach((beat, step) => {
      const pitch = voiced[step % voiced.length] ?? voiced[0] ?? 60;
      notes.push(
        midiNote(`br${bar}${step}`, pitch, Math.round((bar * 4 + beat) * PPQ), Math.round(PPQ * 0.45), 78, 0)
      );
    });
  }
  return notes;
}

export function renderCompChords(chords: TheoryChord[], bars: number, rhythmIndex: number): MidiNoteEvent[] {
  const rhythm = CHORD_RHYTHM_PATTERNS[rhythmIndex % CHORD_RHYTHM_PATTERNS.length]!;
  const notes: MidiNoteEvent[] = [];
  const totalTicks = barsToTicks(bars);
  let tick = 0;
  let chordIndex = 0;
  while (tick < totalTicks) {
    const chord = chords[chordIndex % chords.length]!;
    const voiced = voiceChord(chord);
    const hold = rhythm[chordIndex % rhythm.length] ?? 1;
    const holdTicks = Math.max(1, Math.min(barsToTicks(hold), totalTicks - tick));
    voiced.forEach((pitch, voice) => {
      notes.push(midiNote(`c${tick}${voice}`, pitch, tick, Math.max(1, holdTicks - 24), 82, 0));
    });
    tick += holdTicks;
    chordIndex += 1;
  }
  return notes;
}

export function renderStaccatoChords(chords: TheoryChord[], bars: number): MidiNoteEvent[] {
  const notes: MidiNoteEvent[] = [];
  const chordCount = Math.max(1, chords.length);
  for (let bar = 0; bar < bars; bar += 1) {
    const chord = chords[bar % chordCount]!;
    const voiced = voiceChord(chord);
    [0, 1.5, 2.5].forEach((beat, step) => {
      voiced.forEach((pitch, voice) => {
        notes.push(
          midiNote(
            `st${bar}${step}${voice}`,
            pitch,
            Math.round((bar * 4 + beat) * PPQ),
            Math.round(PPQ * 0.18),
            90 - voice * 3,
            0
          )
        );
      });
    });
  }
  return notes;
}

export function renderPadSwell(chords: TheoryChord[], bars: number): MidiNoteEvent[] {
  const notes: MidiNoteEvent[] = [];
  const span = bars >= 8 ? 2 : 1;
  for (let bar = 0; bar < bars; bar += span) {
    const chord = chords[Math.floor(bar / span) % chords.length]!;
    voiceChord(chord)
      .slice(1)
      .map((pitch) => pitch + 12)
      .forEach((pitch, voice) => {
        notes.push(midiNote(`p${bar}${voice}`, pitch, barsToTicks(bar), barsToTicks(span) - 48, 70, 0));
      });
  }
  return notes;
}

export function renderArpeggio(
  chords: TheoryChord[],
  bars: number,
  mode: 'ascending' | 'descending' | 'alternate' | 'spread' | 'triplet' | 'syncopated',
  variant = 0
): MidiNoteEvent[] {
  const notes: MidiNoteEvent[] = [];
  const chordCount = Math.max(1, chords.length);
  for (let bar = 0; bar < bars; bar += 1) {
    const chord = chords[(bar + variant) % chordCount]!;
    const voiced = voiceChord(chord).map((pitch) => pitch + (variant % 2 === 0 ? 0 : 12));
    const order =
      mode === 'descending'
        ? [...voiced].reverse()
        : mode === 'alternate'
          ? [voiced[0], voiced[1], voiced[2], voiced[1]].filter((pitch): pitch is number => pitch !== undefined)
          : mode === 'spread'
            ? [voiced[0], voiced[2], voiced[1], voiced[2], voiced[0]].filter((pitch): pitch is number => pitch !== undefined)
            : mode === 'triplet'
              ? [voiced[0], voiced[1], voiced[2], voiced[1], voiced[0], voiced[2]].filter(
                  (pitch): pitch is number => pitch !== undefined
                )
              : mode === 'syncopated'
                ? [voiced[2], voiced[0], voiced[1], voiced[2]].filter((pitch): pitch is number => pitch !== undefined)
                : voiced;
    const stepBeats =
      mode === 'spread' ? 0.5 : mode === 'triplet' ? 0.33 : mode === 'syncopated' ? 0.75 : 1;
    order.forEach((pitch, step) => {
      const beatOffset = mode === 'syncopated' && step % 2 === 1 ? 0.25 : 0;
      const octave = mode === 'spread' && step % 2 === 1 ? 12 : 0;
      notes.push(
        midiNote(
          `a${bar}${step}`,
          pitch + octave,
          Math.round((bar * 4 + step * stepBeats + beatOffset) * PPQ),
          Math.round(PPQ * (mode === 'spread' || mode === 'triplet' ? 0.4 : 0.7)),
          84,
          0
        )
      );
    });
  }
  return notes;
}

export function renderMotif(
  motif: readonly number[],
  scale: readonly number[],
  bars: number,
  mode: 'straight' | 'syncopated' | 'octave-double' | 'call-response'
): MidiNoteEvent[] {
  const motifNotes = motif.map((degree, step) => {
    const pitch = scale[((degree % scale.length) + scale.length) % scale.length]! + 12;
    return { step, pitch };
  });

  const notes: MidiNoteEvent[] = [];
  const beatsPerStep = 4 / Math.max(1, motif.length);

  const pushMotif = (entries: Array<{ step: number; pitch: number }>, barOffset: number, beatOffset = 0) => {
    entries.forEach((entry, index) => {
      const beat =
        mode === 'syncopated' && index % 2 === 1 ? entry.step * beatsPerStep + 0.5 : entry.step * beatsPerStep;
      notes.push(
        midiNote(
          `m${barOffset}${index}`,
          entry.pitch,
          Math.round((barOffset * 4 + beat + beatOffset) * PPQ),
          Math.round(PPQ * 0.65),
          90,
          0
        )
      );
      if (mode === 'octave-double' && index % 2 === 1) {
        notes.push(
          midiNote(
            `o${barOffset}${index}`,
            entry.pitch + 12,
            Math.round((barOffset * 4 + beat + 0.25) * PPQ),
            Math.round(PPQ * 0.45),
            76,
            0
          )
        );
      }
    });
  };

  if (mode === 'call-response' && bars >= 4) {
    pushMotif(motifNotes, 0);
    const response = motifNotes.map((entry) => ({
      step: entry.step,
      pitch: entry.pitch - 2
    }));
    pushMotif(response, 2);
    return notes;
  }

  for (let bar = 0; bar < bars; bar += 1) {
    pushMotif(motifNotes, bar);
  }
  return notes;
}

export function renderBassGroove(pattern: readonly number[], rootPitch: number, bars: number): MidiNoteEvent[] {
  return pattern.flatMap((beat, index) =>
    Array.from({ length: bars }, (_, bar) =>
      midiNote(
        `bg${bar}${index}`,
        rootPitch,
        Math.round((bar * 4 + beat) * PPQ),
        Math.round(PPQ * 0.55),
        96,
        0
      )
    )
  );
}

export function renderBassWalk(chords: TheoryChord[], seed: string): MidiNoteEvent[] {
  const walked = generateBassline(chords.slice(0, 4), seed);
  return walked.map((note: RuleNote, index) =>
    midiNote(`bw${index}`, note.pitch, Math.round(note.time * 4 * PPQ), Math.round(note.duration * 4 * PPQ), 92, 0)
  );
}

export function renderBassOctave(pattern: readonly number[], rootPitch: number, bars: number): MidiNoteEvent[] {
  const notes: MidiNoteEvent[] = [];
  for (let bar = 0; bar < bars; bar += 1) {
    const octaveRoot = bar % 2 === 0 ? rootPitch : rootPitch - 12;
    pattern.forEach((beat, index) => {
      notes.push(
        midiNote(
          `bo${bar}${index}`,
          octaveRoot,
          Math.round((bar * 4 + beat) * PPQ),
          Math.round(PPQ * 0.5),
          94,
          0
        )
      );
    });
  }
  return notes;
}

export function renderPhrase(
  intervals: readonly number[],
  rhythm: readonly number[],
  basePitch: number,
  bars: number,
  mode: 'stab' | 'swell' | 'line' | 'call'
): MidiNoteEvent[] {
  const notes: MidiNoteEvent[] = [];
  for (let bar = 0; bar < bars; bar += 1) {
    intervals.forEach((interval, index) => {
      const beat = rhythm[index % rhythm.length] ?? index;
      const durationBeats = mode === 'swell' ? 1.5 : mode === 'stab' ? 0.2 : 0.75;
      const velocity = mode === 'stab' ? 98 : mode === 'swell' ? 72 : 84;
      notes.push(
        midiNote(
          `ph${bar}${index}`,
          basePitch + interval,
          Math.round((bar * 4 + beat) * PPQ),
          Math.round(durationBeats * PPQ),
          velocity,
          0
        )
      );
      if (mode === 'call' && index === intervals.length - 1) {
        notes.push(
          midiNote(
            `phr${bar}`,
            basePitch + interval - 3,
            Math.round((bar * 4 + beat + 1) * PPQ),
            Math.round(0.6 * PPQ),
            80,
            0
          )
        );
      }
    });
  }
  return notes;
}

export function renderGuitarFigure(
  chords: TheoryChord[],
  beats: readonly number[],
  bars: number,
  fingerpick: boolean
): MidiNoteEvent[] {
  const notes: MidiNoteEvent[] = [];
  for (let bar = 0; bar < bars; bar += 1) {
    const chord = chords[bar % chords.length]!;
    const voiced = voiceChord(chord).slice(-4).map((pitch) => pitch - 12);
    beats.forEach((beat, strumIndex) => {
      voiced.forEach((pitch, noteIndex) => {
        const offset = fingerpick ? noteIndex * 0.04 : noteIndex * 0.01;
        notes.push(
          midiNote(
            `gf${bar}${strumIndex}${noteIndex}`,
            pitch,
            Math.round((bar * 4 + beat + offset) * PPQ),
            Math.round((fingerpick ? 0.35 : 0.22) * PPQ),
            78 - noteIndex * 4,
            0
          )
        );
      });
    });
  }
  return notes;
}

export function renderFxRiser(scale: readonly number[], bars: number): MidiNoteEvent[] {
  const risePitch = (scale[4] ?? 7) + 72;
  const endPitch = (scale[6] ?? 9) + 72;
  return [
    midiNote('fx0', risePitch, 0, barsToTicks(Math.max(1, bars / 2)), 70, 0),
    midiNote('fx1', endPitch, barsToTicks(Math.max(0, bars - 0.5)), Math.round(PPQ * 0.4), 88, 0)
  ];
}

export function renderFxImpact(scale: readonly number[], bars: number): MidiNoteEvent[] {
  const impactPitch = (scale[0] ?? 0) + 48;
  return [
    midiNote('fxi0', impactPitch, 0, Math.round(PPQ * 0.15), 110, 0),
    midiNote('fxi1', impactPitch + 12, Math.round(PPQ * 0.25), Math.round(PPQ * 0.8), 90, 0),
    midiNote('fxi2', impactPitch + 7, barsToTicks(Math.max(1, bars - 1)), Math.round(PPQ * 1.2), 72, 0)
  ];
}

export function canonicalScale() {
  return getScale(CANONICAL_KEY);
}
