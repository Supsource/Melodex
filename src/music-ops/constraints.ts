import type { MusicProject } from '../common/types';
import { currentUserRequestText, parseBarRangeFromPrompt, inferSectionTypeFromPrompt } from './scope';
import type { BarRange, MusicalConstraint } from './types';

export function promptAsksForCounterMelody(prompt: string): boolean {
  return /\bcounter(?:\s|-)?melody\b/i.test(currentUserRequestText(prompt));
}

export function counterMelodyOnlyBarRange(prompt: string): BarRange | undefined {
  const text = currentUserRequestText(prompt).toLowerCase();
  if (!/\bcounter(?:\s|-)?melody\b/.test(text) || !/\bonly\b/.test(text)) {
    return undefined;
  }
  return parseBarRangeFromPrompt(prompt);
}

export function extractConstraintsFromPrompt(prompt: string, _project: MusicProject): MusicalConstraint[] {
  const text = currentUserRequestText(prompt).toLowerCase();
  const constraints: MusicalConstraint[] = [];

  const keepMelodyAndBass = /\bkeep(?:ing)?\b[\s\S]{0,40}\bmelody\b[\s\S]{0,20}\bbass\b|\bkeep(?:ing)?\b[\s\S]{0,40}\bbass\b[\s\S]{0,20}\bmelody\b/.test(text);

  if (keepMelodyAndBass || /\bkeep(?:ing)?(?:\s+(?:the|my))?\s+melody\b|\bdon'?t\s+touch\s+(?:the\s+)?melody\b/.test(text)) {
    constraints.push({ type: 'KEEP_MELODY' });
  }
  if (keepMelodyAndBass || /\bkeep(?:ing)?(?:\s+(?:the|my))?\s+bass\b|\bdon'?t\s+touch\s+(?:the\s+)?bass\b/.test(text)) {
    constraints.push({ type: 'KEEP_BASS' });
  }
  if (/\bkeep(?:ing)?(?:\s+the)?\s+(?:tempo|bpm)\b/.test(text)) {
    constraints.push({ type: 'KEEP_TEMPO' });
  }
  if (/\bkeep(?:ing)?(?:\s+the)?\s+key\b/.test(text)) {
    constraints.push({ type: 'KEEP_KEY' });
  }

  const barRange = parseBarRangeFromPrompt(prompt);
  const counterOnly = Boolean(counterMelodyOnlyBarRange(prompt));
  const wholeEditOnlyBars = /\bonly\s+(?:change|edit|modify|touch)\b[\s\S]{0,16}bars?/.test(text)
    || (/\bonly\s+bars?\s+\d+/.test(text) && !counterOnly);
  if (barRange && wholeEditOnlyBars && !counterOnly) {
    constraints.push({ type: 'ONLY_CHANGE_BARS', barRange });
  }

  const sectionType = inferSectionTypeFromPrompt(prompt, _project);
  if (sectionType && /\bonly\b/.test(text) && !barRange && !counterOnly) {
    constraints.push({ type: 'ONLY_CHANGE_SECTION', sectionType });
  }

  if (/\bkeep\s+everything\s+else\s+unchanged\b/.test(text) && sectionType) {
    if (!constraints.some((constraint) => constraint.type === 'ONLY_CHANGE_SECTION' || constraint.type === 'ONLY_CHANGE_BARS')) {
      constraints.push({ type: 'ONLY_CHANGE_SECTION', sectionType });
    }
    for (const type of ['KEEP_MELODY', 'KEEP_HARMONY', 'KEEP_RHYTHM'] as const) {
      if (!constraints.some((constraint) => constraint.type === type)) {
        constraints.push({ type });
      }
    }
  }

  if (constraints.some((constraint) => constraint.type === 'KEEP_MELODY' || constraint.type === 'KEEP_BASS')) {
    if (!constraints.some((constraint) => constraint.type === 'KEEP_TEMPO')) {
      constraints.push({ type: 'KEEP_TEMPO' });
    }
    if (!constraints.some((constraint) => constraint.type === 'KEEP_KEY')) {
      constraints.push({ type: 'KEEP_KEY' });
    }
    if (!constraints.some((constraint) => constraint.type === 'KEEP_STRUCTURE')) {
      constraints.push({ type: 'KEEP_STRUCTURE' });
    }
  }

  return constraints;
}
