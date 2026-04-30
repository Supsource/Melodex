import { describe, expect, it } from 'vitest';

import { generateGlobalMotif } from '../src/music/globalMotif';
import { createProjectFromArrangement } from '../src/music/generators/arrangementMidiGenerator';
import { generateProjectMidi } from '../src/services/midiGenerator';
import type { Clip } from '../src/common/types';

const BEATS_PER_BAR = 4;

function clipBounds(clip: Clip): { start: number; end: number } {
  const start = clip.startBeat ?? (clip.startBar - 1) * BEATS_PER_BAR;
  const length = clip.lengthBeats ?? clip.lengthBars * BEATS_PER_BAR;
  return { start, end: start + length };
}

describe('Motif + phrase musicality constraints', () => {
  it('global motif is simple, bounded, and resolves', () => {
    const motif = generateGlobalMotif('motif-phrase-test');
    expect(motif.intervals.length).toBeGreaterThanOrEqual(3);
    expect(motif.intervals.length).toBeLessThanOrEqual(5);
    for (let i = 1; i < motif.intervals.length; i += 1) {
      const jump = Math.abs((motif.intervals[i] ?? 0) - (motif.intervals[i - 1] ?? 0));
      expect(jump).toBeLessThanOrEqual(5);
    }
    const final = motif.intervals[motif.intervals.length - 1] ?? 0;
    expect(Math.abs(final)).toBeLessThanOrEqual(2);
    expect(motif.lengthBeats).toBeGreaterThanOrEqual(2);
    expect(motif.lengthBeats).toBeLessThanOrEqual(4);
  });

  it('melody uses phrase breathing and chorus repetition', () => {
    const base = createProjectFromArrangement('lofi', 'medium', 85, 'A Minor', ['drums', 'bass', 'lead', 'pads'], 'phrase-seed');
    const project = generateProjectMidi(base, {
      style: 'lofi',
      mood: 'chill',
      generationToken: 'phrase-seed-fixed',
      grooveEnabled: false
    });

    const lead = project.tracks.find((track) => ['lead', 'synth_lead', 'pluck'].includes(track.type));
    expect(lead).toBeDefined();
    if (!lead) return;

    const leadNotes = (lead.midiData?.clips ?? []).flatMap((clip) => clip.notes).sort((a, b) => a.time - b.time);
    const noteBeat = (n: (typeof leadNotes)[number]) => n.time * BEATS_PER_BAR;
    const notesPerPhraseWindow = new Map<number, number>();
    leadNotes.forEach((note) => {
      const window = Math.floor(noteBeat(note) / BEATS_PER_BAR);
      notesPerPhraseWindow.set(window, (notesPerPhraseWindow.get(window) ?? 0) + 1);
    });
    const maxNotesPerWindow = Math.max(...[...notesPerPhraseWindow.values(), 0]);
    expect(maxNotesPerWindow).toBeLessThanOrEqual(6);
    const uniqueLeadTimes = [...new Set(leadNotes.map((note) => noteBeat(note)))].sort((a, b) => a - b);
    let hasBreathGap = false;
    for (let i = 1; i < uniqueLeadTimes.length; i += 1) {
      const delta = uniqueLeadTimes[i]! - uniqueLeadTimes[i - 1]!;
      if (delta >= 1) {
        hasBreathGap = true;
        break;
      }
    }
    expect(hasBreathGap).toBe(true);

    const introSection = project.arrangement.find((section) => section.type === 'intro');
    expect(introSection).toBeDefined();
    if (introSection) {
      const introStart = introSection.startBeat ?? (introSection.startBar - 1) * BEATS_PER_BAR;
      const introEnd = introStart + (introSection.lengthBeats ?? introSection.length * BEATS_PER_BAR);
      const introLeadNotes = (lead.midiData?.clips ?? [])
        .flatMap((clip) => clip.notes)
        .filter((note) => {
          const nb = note.time * BEATS_PER_BAR;
          return nb >= introStart && nb < introEnd;
        });
      const avgDuration = introLeadNotes.length > 0
        ? introLeadNotes.reduce((sum, note) => sum + note.duration, 0) / introLeadNotes.length
        : 0;
      expect(introLeadNotes.length).toBeLessThanOrEqual(16);
      // Durations are stored in bars; short lead hits are often under one beat long.
      expect(avgDuration).toBeGreaterThanOrEqual(1 / 32);
    }

    const chorusSection = project.arrangement.find((section) => section.type === 'chorus');
    expect(chorusSection).toBeDefined();
    if (chorusSection) {
      const cStart = chorusSection.startBeat ?? (chorusSection.startBar - 1) * BEATS_PER_BAR;
      const cLen = chorusSection.lengthBeats ?? chorusSection.length * BEATS_PER_BAR;
      const chorusLead = leadNotes.filter((note) => {
        const nb = note.time * BEATS_PER_BAR;
        return nb >= cStart && nb < cStart + cLen;
      });
      const chorusMidi = chorusLead.map((note) => note.midi);
      if (chorusMidi.length >= 6) {
        const hookFragment = chorusMidi.slice(0, 3);
        let repeatedCount = 0;
        if (hookFragment.length === 3) {
          for (let i = 1; i + hookFragment.length <= chorusMidi.length; i += 1) {
            const candidate = chorusMidi.slice(i, i + hookFragment.length);
            if (candidate.length === hookFragment.length && candidate.every((value, index) => value === hookFragment[index])) {
              repeatedCount += 1;
            }
          }
        }
        expect(repeatedCount).toBeGreaterThanOrEqual(1);
      }
    }
  });
});

