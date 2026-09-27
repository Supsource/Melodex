import { describe, expect, it } from 'vitest';

import { classifyAiUsage } from '../src/common/aiUsageClassify';
import {
  PLAN_CATALOG,
  allowanceExhaustedMessage,
  canCreateAnotherTrack,
  capProjectTracks,
  formatMeterFraction,
  formatUsedAllowance,
  planFeatureLines,
  trackCapFor
} from '../src/common/planCatalog';

describe('plan catalog', () => {
  it('matches the product entitlements', () => {
    expect(PLAN_CATALOG.free).toMatchObject({ generationLimit: 2, midiGenerationLimit: 5, editLimit: 20, maxTracks: null, priceUsd: 0, commercialUse: false, priorityAi: false });
    expect(PLAN_CATALOG.hobby).toMatchObject({ generationLimit: 10, midiGenerationLimit: 30, editLimit: 100, maxTracks: null, priceUsd: 9, commercialUse: true, priorityAi: false });
    expect(PLAN_CATALOG.creator).toMatchObject({ generationLimit: 30, midiGenerationLimit: 100, editLimit: 200, maxTracks: null, priceUsd: 19, commercialUse: true, priorityAi: true });
    expect(PLAN_CATALOG.producer).toMatchObject({ generationLimit: 60, midiGenerationLimit: 200, editLimit: 500, maxTracks: null, priceUsd: 39, commercialUse: true, priorityAi: true });
    expect(trackCapFor('free')).toBeNull();
    expect(trackCapFor('hobby')).toBeNull();
    expect(trackCapFor('creator')).toBeNull();
    expect(trackCapFor('producer')).toBeNull();
    expect(trackCapFor('hobby', 16)).toBe(16);
    expect(formatMeterFraction(7, 10)).toBe('7/10');
    const oversized = { tracks: [1, 2, 3, 4, 5, 6, 7, 8, 9, 10, 11, 12] };
    expect(capProjectTracks(null, { tracks: [1, 2, 3, 4, 5, 6, 7, 8, 9] }, 8).tracks).toHaveLength(8);
    expect(capProjectTracks(oversized, { tracks: [...oversized.tracks] }, 8).tracks).toHaveLength(12);
    expect(capProjectTracks(oversized, { tracks: [...oversized.tracks, 13] }, 8).tracks).toHaveLength(12);
    expect(canCreateAnotherTrack(16, 16)).toBe(false);
    expect(canCreateAnotherTrack(15, 16)).toBe(true);
    expect(canCreateAnotherTrack(64, null)).toBe(true);
    expect(canCreateAnotherTrack(20, 8)).toBe(false);
    expect(capProjectTracks({ tracks: [1, 2, 3, 4, 5] }, { tracks: [1, 2, 3, 4, 5] }, 2).tracks).toHaveLength(5);
    expect(allowanceExhaustedMessage('song', 10, 'hobby')).toBe(
      "You've used all your AI Audio Generations for this month.\n\nUpgrade your plan to get more."
    );
    expect(allowanceExhaustedMessage('midi', 30, 'free')).toBe(
      "You've used all your MIDI Generations for this month.\n\nUpgrade your plan to continue."
    );
    expect(allowanceExhaustedMessage('edit', 20, 'free')).toBe(
      "You've used all your AI MIDI Edits for this month.\n\nUpgrade your plan to get more edits."
    );
    expect(formatUsedAllowance(12, 30)).toBe('12 / 30 used');
    expect(planFeatureLines('producer')).toEqual([
      '60 AI Audio Generations',
      '200 MIDI Generations',
      '500 AI MIDI Edits',
      'Full DAW',
      'Export',
      'Commercial use',
      'Priority AI'
    ]);
    expect(planFeatureLines('free')).toEqual([
      '2 AI Audio Generations',
      '5 MIDI Generations',
      '20 AI MIDI Edits',
      'Full DAW',
      'Export'
    ]);
  });
});

describe('classifyAiUsage', () => {
  const cases: Array<{
    name: string;
    prompt: string;
    trackTypes?: string[];
    meter: 'generation' | 'edit';
    operation: string;
  }> = [
    { name: 'empty create lofi', prompt: 'Create a chill lo-fi beat at 85 BPM', meter: 'generation', operation: 'song_generation' },
    { name: 'empty cinematic', prompt: 'Generate a cinematic track', meter: 'generation', operation: 'song_generation' },
    { name: 'add missing bass', prompt: 'Add a bassline', trackTypes: ['drums', 'piano'], meter: 'generation', operation: 'content_generation' },
    { name: 'add missing drums', prompt: 'Add a missing drum pattern', trackTypes: ['piano', 'bass'], meter: 'generation', operation: 'content_generation' },
    { name: 'change bass', prompt: 'Change the bassline', trackTypes: ['bass'], meter: 'edit', operation: 'project_edit' },
    { name: 'chorus punchier', prompt: 'Make the chorus punchier', trackTypes: ['drums', 'bass', 'piano', 'lead'], meter: 'edit', operation: 'project_edit' },
    { name: 'rewrite arrangement', prompt: 'Rewrite the arrangement', trackTypes: ['drums', 'bass', 'piano'], meter: 'edit', operation: 'project_edit' },
    { name: 'new drum pattern for chorus', prompt: 'Create a new drum pattern for the chorus', trackTypes: ['drums'], meter: 'generation', operation: 'content_generation' },
    {
      name: 'compound modify and add',
      prompt: 'Make the chorus more energetic, add strings and change the bassline',
      trackTypes: ['drums', 'bass', 'piano'],
      meter: 'edit',
      operation: 'project_edit'
    },
    { name: 'regenerate melody', prompt: 'Regenerate the melody', trackTypes: ['lead'], meter: 'edit', operation: 'project_edit' },
    { name: 'new song on existing', prompt: 'Generate a completely new song', trackTypes: ['drums', 'bass', 'piano'], meter: 'generation', operation: 'song_generation' },
    { name: 'new melody missing', prompt: 'Generate a new melody', trackTypes: ['piano'], meter: 'generation', operation: 'content_generation' },
    { name: 'bass darker', prompt: 'Make the bass darker', trackTypes: ['bass'], meter: 'edit', operation: 'project_edit' },
    { name: 'remove drums intro', prompt: 'Remove the drums from the intro', trackTypes: ['drums'], meter: 'edit', operation: 'project_edit' },
    { name: 'change piano chords', prompt: 'Change the piano chords', trackTypes: ['drums', 'bass', 'piano'], meter: 'edit', operation: 'project_edit' },
    { name: 'energy on verse', prompt: 'Add more energy to the second verse', trackTypes: ['drums', 'bass', 'piano'], meter: 'edit', operation: 'project_edit' },
    { name: 'regenerate bass', prompt: 'Regenerate the bass', trackTypes: ['bass'], meter: 'edit', operation: 'project_edit' },
    { name: 'generate bass that exists', prompt: 'Generate a bassline', trackTypes: ['drums', 'bass', 'piano'], meter: 'edit', operation: 'project_edit' }
  ];

  it.each(cases)('$name', ({ prompt, trackTypes, meter, operation }) => {
    expect(classifyAiUsage({ prompt, trackTypes })).toEqual({ meter, operation });
  });

  it('covers 18 goldens', () => {
    expect(cases).toHaveLength(18);
  });
});
