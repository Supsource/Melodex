import { describe, it, expect } from 'vitest';
import { PerformanceBrain, humanizePerformance } from '../src/core-music/performance-brain/PerformanceBrain';
import type { PhraseNote } from '../src/core-music/types/motif';

describe('Task 8 — PerformanceBrain Human Expression Generator', () => {
  const sampleNotes: PhraseNote[] = [
    { pitch: 60, startBeat: 0, duration: 1.0, velocity: 0.8 },
    { pitch: 62, startBeat: 1, duration: 0.4, velocity: 0.7 },
    { pitch: 64, startBeat: 2, duration: 2.0, velocity: 0.85 },
    { pitch: 65, startBeat: 3.5, duration: 0.5, velocity: 0.75 },
    // Second bar notes
    { pitch: 67, startBeat: 4.0, duration: 1.0, velocity: 0.8 },
    { pitch: 69, startBeat: 5.0, duration: 0.4, velocity: 0.7 },
    { pitch: 71, startBeat: 6.0, duration: 2.0, velocity: 0.85 },
    { pitch: 72, startBeat: 7.5, duration: 0.5, velocity: 0.75 },
  ];

  it('assigns timingOffset, velocityOffset, articulation, swing, microtiming, and breathing to every note', () => {
    const brain = new PerformanceBrain();
    const performed = brain.humanizePerformance(sampleNotes, {
      genre: 'lofi',
      instrument: 'lead vocal',
      section: 'chorus',
      energy: 80,
      seed: 42,
    });

    expect(performed.length).toBe(sampleNotes.length);

    for (const note of performed) {
      expect(typeof note.timingOffset).toBe('number');
      expect(typeof note.velocityOffset).toBe('number');
      expect(typeof note.swingOffset).toBe('number');
      expect(typeof note.microtiming).toBe('number');
      expect(typeof note.phraseBreathing).toBe('number');
      expect(['legato', 'staccato', 'tenuto', 'accent', 'normal']).includes(note.articulation);
      expect(note.barIndex).toBeGreaterThanOrEqual(0);
    }
  });

  it('adapts performance based on instrument, genre, section, and energy', () => {
    const lofiVocal = humanizePerformance(sampleNotes, { genre: 'lofi', instrument: 'vocal', energy: 30, seed: 100 });
    const edmSynth = humanizePerformance(sampleNotes, { genre: 'edm', instrument: 'synth', energy: 90, seed: 100 });

    // EDM synth should have tighter microtiming jitter than Lo-fi vocal
    const lofiMicroSum = lofiVocal.reduce((acc, n) => acc + Math.abs(n.microtiming), 0);
    const edmMicroSum = edmSynth.reduce((acc, n) => acc + Math.abs(n.microtiming), 0);

    expect(lofiMicroSum).toBeGreaterThan(edmMicroSum);
  });

  it('avoids repetitive humanization (no two bars receive identical timing patterns)', () => {
    const performed = humanizePerformance(sampleNotes, { genre: 'jazz', seed: 999 });

    const bar0Timing = performed.filter((n) => n.barIndex === 0).map((n) => n.timingOffset);
    const bar1Timing = performed.filter((n) => n.barIndex === 1).map((n) => n.timingOffset);

    expect(bar0Timing).not.toEqual(bar1Timing);
  });
});
