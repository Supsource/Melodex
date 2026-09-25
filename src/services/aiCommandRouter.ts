/**
 * Natural-language routing for Copilot: classify intent and extract parameters
 * before delegating to local executors or the LLM interpreter.
 */

import { GM_MELODIC_INSTRUMENTS } from '@common/instruments';
import type { ArrangementSection, MusicProject, TrackType } from '@common/types';
import {
  isEmptyProjectCreateSongPrompt,
  promptWantsCreateSong
} from './createSongPrompt';
import { isGenerateInstrumentPrompt } from '../common/generateInstrument';
import { isGenerateInstrumentGroupPrompt } from '../common/generateInstrumentGroup';
import { isFullArrangementPrompt } from '../common/fullArrangement';
import { looksLikeContextualMusicalEdit } from './musicalEditContext';
import { looksLikeModifyExistingAdd } from './editPlan';

export {
  isEmptyProjectCreateSongPrompt,
  isExplicitNewSongGenerationPrompt,
  promptWantsCreateSong
} from './createSongPrompt';

const BPM_REGEX = /\b(\d{2,3})\s*bpm\b/i;
const BPM_SET_REGEX = /\b(?:bpm|tempo)\s*(?:to|=|:)?\s*(\d{2,3})\b/i;
const SET_BPM_ALT = /\bset\s+(?:the\s+)?(?:tempo|bpm)\s+to\s+(\d{2,3})\b/i;

export type RoutedAiCommand =
  | { kind: 'delegate_llm' }
  | { kind: 'set_bpm'; bpm: number }
  | { kind: 'nudge_bpm'; delta: number }
  | { kind: 'boost_chorus_energy'; factor: number }
  | { kind: 'mute_track'; query: string }
  | { kind: 'solo_track'; query: string }
  | { kind: 'unsolo_all' }
  | { kind: 'remove_track'; query: string }
  | { kind: 'play_section'; section: ArrangementSection }
  | { kind: 'stop_transport' }
  | { kind: 'start_transport' }
  | {
      kind: 'add_melody_instrument';
      instrumentName: string;
      trackType: TrackType;
      gmProgram?: number;
    }
  | { kind: 'regenerate_bass' }
  | { kind: 'undo_last' }
  | { kind: 'redo_last' }
  | { kind: 'unknown'; hint: string };

const SECTION_NAMES: ArrangementSection[] = ['intro', 'verse', 'chorus', 'bridge', 'outro'];

/** Pull 40–240 BPM from natural language. */
export function extractBpmFromText(text: string): number | null {
  const t = text.trim();
  for (const re of [SET_BPM_ALT, BPM_SET_REGEX, BPM_REGEX]) {
    const m = t.match(re);
    if (m?.[1]) {
      const n = parseInt(m[1], 10);
      if (n >= 40 && n <= 240) {
        return n;
      }
    }
  }
  return null;
}

function entryForProgram(program: number): (typeof GM_MELODIC_INSTRUMENTS)[number] | undefined {
  return GM_MELODIC_INSTRUMENTS.find((e) => e.gmProgram === program);
}

function trackTypeForGm(program: number): TrackType {
  if (program >= 32 && program <= 39) {
    return 'bass';
  }
  if (program >= 24 && program <= 31) {
    return 'guitar';
  }
  const entry = entryForProgram(program);
  const fam = entry?.family ?? '';
  if (fam === 'Synth Pad') {
    return 'pads';
  }
  if (fam === 'Synth Lead' || fam === 'Brass' || fam === 'Reed' || fam === 'Pipe') {
    return 'synth_lead';
  }
  if (fam === 'Strings' || fam === 'Ensemble') {
    return 'strings';
  }
  if (fam === 'Piano' || fam === 'Organ') {
    return 'piano';
  }
  return 'lead';
}

/**
 * Match a user instrument phrase to a GM program (melodic catalog).
 * Prefers exact / strongest substring match on preset name.
 */
export function resolveGmProgramFromInstrumentName(raw: string): {
  gmProgram: number;
  name: string;
  trackType: TrackType;
} | null {
  const q = raw.trim().toLowerCase();
  if (!q) {
    return null;
  }

  let best: { gmProgram: number; name: string; score: number } | null = null;

  for (const entry of GM_MELODIC_INSTRUMENTS) {
    const nameLower = entry.name.toLowerCase();
    let score = 0;
    if (nameLower === q) {
      score = 1000;
    } else if (nameLower.includes(q) && q.length >= 3) {
      score = 500 + q.length;
    } else if (q.includes(nameLower) && nameLower.length >= 3) {
      score = 400;
    } else {
      const words = q.split(/\s+/).filter((w) => w.length > 2);
      for (const w of words) {
        if (nameLower.includes(w)) {
          score = Math.max(score, 200 + w.length);
        }
      }
    }

    if (score > 0 && (!best || score > best.score)) {
      best = { gmProgram: entry.gmProgram, name: entry.name, score };
    }
  }

  if (!best) {
    return null;
  }

  return { gmProgram: best.gmProgram, name: best.name, trackType: trackTypeForGm(best.gmProgram) };
}

function normalize(text: string): string {
  return text.trim().toLowerCase();
}

/**
 * True when the empty-project tools loop must not count as handled.
 * Caller should return false (no Done./metadata-only) and fall through to create_song.
 */
export function emptyCreateSongToolsAreUnhandled(
  prompt: string,
  trackCountBefore: number,
  producedMusic: boolean
): boolean {
  return trackCountBefore === 0 && isEmptyProjectCreateSongPrompt(prompt) && !producedMusic;
}

/** Empty-project Anthropic tools loop. Create/generate-song prompts must not enter it. */
export function shouldRunEmptyProjectCopilotTools(
  trackCount: number,
  prompt: string,
  skipFollowUp = false
): boolean {
  return (
    trackCount === 0 &&
    !looksLikeContextualMusicalEdit(prompt) &&
    !skipFollowUp &&
    !isEmptyProjectCreateSongPrompt(prompt) &&
    !isGenerateInstrumentPrompt(prompt) &&
    !isFullArrangementPrompt(prompt)
  );
}

function extractTargetInstrumentPhrase(text: string): string | null {
  const m = text.match(/\b(?:mute|solo|remove|delete)\s+(?:the\s+)?(.+?)(?:\s+track)?\s*$/i);
  return m?.[1]?.trim() ?? null;
}

function extractAddInstrumentPhrase(text: string): string | null {
  const patterns = [/\badd\s+(?:a\s+)?(.+?)\s+(?:melody|track|part|line)\b/i, /\badd\s+(?:a\s+)?(.+?)\s*$/i];
  for (const re of patterns) {
    const m = text.match(re);
    if (m?.[1]) {
      const inner = m[1].replace(/\b(a|the)\s+/gi, '').trim();
      if (inner.length >= 2) {
        return inner;
      }
    }
  }
  return null;
}

/** Classify prompt → command. `project` may be null (empty session). */
export function routeUserCommand(text: string, project: MusicProject | null): RoutedAiCommand {
  const t = normalize(text);

  if (t.length === 0) {
    return { kind: 'unknown', hint: 'empty' };
  }

  if (isGenerateInstrumentPrompt(text) || isGenerateInstrumentGroupPrompt(text) || isFullArrangementPrompt(text)) {
    return { kind: 'delegate_llm' };
  }

  if (/^(undo(?:\s+that)?|undo\s+the\s+last\s+(?:edit|change)|go\s+back)\.?$/.test(t)) {
    return { kind: 'undo_last' };
  }
  if (/^(redo(?:\s+that)?|redo\s+the\s+last\s+(?:edit|change))\.?$/.test(t)) {
    return { kind: 'redo_last' };
  }

  if (promptWantsCreateSong(t) && (!project || project.tracks.length === 0)) {
    return { kind: 'delegate_llm' };
  }

  const explicitBpm = extractBpmFromText(text);
  if (explicitBpm !== null && !/\b(bpm|tempo|faster|slower)\b/.test(t) && /\bat\b/.test(t)) {
    return { kind: 'set_bpm', bpm: explicitBpm };
  }

  if (/\bset\s+(?:the\s+)?(?:bpm|tempo)\b/.test(t) || /\btempo\s+to\b/.test(t) || /\bbpm\s+to\b/.test(t)) {
    if (explicitBpm !== null) {
      return { kind: 'set_bpm', bpm: explicitBpm };
    }
  }

  if (/\bmake\s+it\s+faster\b|\bspeed\s+up\b/.test(t)) {
    return { kind: 'nudge_bpm', delta: 8 };
  }
  if (/\bmake\s+it\s+slower\b|\bslow\s+down\b/.test(t)) {
    return { kind: 'nudge_bpm', delta: -8 };
  }

  if (
    t.length <= 80 &&
    /\bchorus\b/.test(t) &&
    /\b(intense|energy|louder|punch|harder|more\s+power)\b/.test(t)
  ) {
    return { kind: 'boost_chorus_energy', factor: 1.15 };
  }

  if (/\bun\s*solo\b|\bclear\s+solo\b/.test(t)) {
    return { kind: 'unsolo_all' };
  }

  if (looksLikeMixerMuteCommand(t)) {
    const phrase = extractTargetInstrumentPhrase(text) ?? inferFamilyWord(t);
    if (phrase) {
      return { kind: 'mute_track', query: phrase };
    }
    return { kind: 'unknown', hint: 'mute_target' };
  }

  if (looksLikeMixerSoloCommand(t)) {
    const phrase = extractTargetInstrumentPhrase(text) ?? inferFamilyWord(t);
    if (phrase) {
      return { kind: 'solo_track', query: phrase };
    }
    return { kind: 'unknown', hint: 'solo_target' };
  }

  if (/\b(remove|delete)\b/.test(t) && /\b(track|guitar|bass|piano|drum|flute|string|sitar|acoustic)\b/.test(t)) {
    const phrase = extractTargetInstrumentPhrase(text) ?? inferFamilyWord(t);
    if (phrase) {
      return { kind: 'remove_track', query: phrase };
    }
  }

  if (/\bplay\b/.test(t)) {
    for (const sec of SECTION_NAMES) {
      if (new RegExp(`\\b${sec}\\b`).test(t)) {
        return { kind: 'play_section', section: sec };
      }
    }
  }

  if (/\bstop\b/.test(t)) {
    return { kind: 'stop_transport' };
  }

  if (/^play$/i.test(text.trim()) || /^start$/i.test(text.trim())) {
    return { kind: 'start_transport' };
  }

  if (/\bregen(?:erate)?\b/.test(t) && /\bbass\b/.test(t)) {
    return { kind: 'regenerate_bass' };
  }

  if (looksLikeContextualMusicalEdit(text)) {
    return { kind: 'delegate_llm' };
  }

  if (looksLikeModifyExistingAdd(text)) {
    return { kind: 'delegate_llm' };
  }

  if (shouldUseMusicalEditEngine(t, project)) {
    return { kind: 'delegate_llm' };
  }

  if (/\badd\b/.test(t) && project && project.tracks.length > 0) {
    return { kind: 'delegate_llm' };
  }

  if (/\badd\b/.test(t) && !project?.tracks.length) {
    return { kind: 'delegate_llm' };
  }

  if (/\badd\b/.test(t)) {
    const rawAdd = extractAddInstrumentPhrase(text);
    if (rawAdd) {
      const resolved = resolveGmProgramFromInstrumentName(rawAdd);
      if (resolved) {
        return {
          kind: 'add_melody_instrument',
          instrumentName: resolved.name,
          trackType: resolved.trackType,
          gmProgram: resolved.gmProgram
        };
      }
      return {
        kind: 'add_melody_instrument',
        instrumentName: rawAdd,
        trackType: 'lead'
      };
    }
  }

  if (promptWantsCreateSong(t)) {
    return { kind: 'delegate_llm' };
  }

  if (explicitBpm !== null && project) {
    return { kind: 'set_bpm', bpm: explicitBpm };
  }

  return { kind: 'delegate_llm' };
}

/** Existing-project musical edits must not be stolen by local add-instrument shortcuts. */
function shouldUseMusicalEditEngine(t: string, project: MusicProject | null): boolean {
  if (!project || project.tracks.length === 0) {
    return false;
  }
  if (/\bcounter(?:\s|-)?melody\b/.test(t)) {
    return true;
  }
  if (/\bkeep(?:ing)?(?:\s+the)?\s+(?:melody|bass)\b/.test(t)) {
    return true;
  }
  if (/\b(darker|brighter|tenser)\b/.test(t) && /\b(chorus|verse|harmony|chords?)\b/.test(t)) {
    return true;
  }
  if (/\bbars?\s+\d+\s*(?:–|-|to)\s*\d+\b/.test(t)) {
    return true;
  }
  if (/\barpegg(?:io|iated)|ostinato|accompaniment|\bpattern\b/.test(t)) {
    return true;
  }
  if (/\bexisting\b/.test(t) && /\b(add|make)\b/.test(t)) {
    return true;
  }
  return false;
}

/** Mixer mute — not “add a muted guitar”. */
function looksLikeMixerMuteCommand(t: string): boolean {
  if (/\b(add|create|insert|put|generate|write)\b/.test(t) && !/^(?:please\s+)?mute\b/.test(t)) {
    return false;
  }
  return /^(?:please\s+)?mute\b/.test(t) || /\bmute\s+the\s+\S/.test(t);
}

/**
 * Mixer solo (“solo the drums”), not a musical solo part
 * (“add an acoustic guitar solo”).
 */
function looksLikeMixerSoloCommand(t: string): boolean {
  if (/\bun\s*solo\b/.test(t)) {
    return false;
  }
  if (/\b(add|create|insert|put|generate|write)\b/.test(t)) {
    return false;
  }
  if (
    /\b(?:guitar|piano|sitar|flute|sax|violin|bass|lead|melody)\s+solo\b/.test(t)
    && !/^(?:please\s+)?solo\b/.test(t)
  ) {
    return false;
  }
  return /^(?:please\s+)?solo\b/.test(t) || /\bsolo\s+the\s+\S/.test(t);
}

function inferFamilyWord(t: string): string | null {
  if (/\bdrum/.test(t)) {
    return 'drums';
  }
  if (/\bsitar\b/.test(t)) {
    return 'sitar';
  }
  if (/\bacoustic guitar\b/.test(t) || /\bfingerpick(?:ed)? guitar\b/.test(t)) {
    return 'acoustic guitar';
  }
  if (/\belectric guitar\b/.test(t)) {
    return 'electric guitar';
  }
  if (/\bguitar/.test(t)) {
    return 'guitar';
  }
  if (/\bbass\b/.test(t)) {
    return 'bass';
  }
  if (/\bpiano|keys\b/.test(t)) {
    return 'piano';
  }
  if (/\bflute\b/.test(t)) {
    return 'flute';
  }
  if (/\bstring/.test(t)) {
    return 'strings';
  }
  return null;
}

/** Help text when local routing cannot decode the message. */
export function copilotCapabilityHint(): string {
  return (
    'Here is what I can do from chat:\n\n' +
    '• **Create** — e.g. “create a lo-fi beat at 85 BPM” (full arrangement plan).\n' +
    '• **Tempo** — “set BPM to 120”, “make it faster”, or “85 BPM” when editing.\n' +
    '• **Energy** — “make the chorus more intense”.\n' +
    '• **Add instrument** — “add a flute melody”.\n' +
    '• **Remove** — “remove the guitar”.\n' +
    '• **Mute / solo** — “mute the drums”, “solo the piano”.\n' +
    '• **Playback** — “play the chorus” (loop), “stop”, “play”. \n' +
    '• **Regenerate bass** — “regenerate the bass line”.\n\n' +
    'Rephrase your idea, or describe a full song for **create**.'
  );
}
