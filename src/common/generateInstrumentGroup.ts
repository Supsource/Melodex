import {
  buildIsolatedLyriaPrompt,
  extractBarsFromText,
  extractBpmFromGeneratePrompt,
  extractKeyFromText,
  GENERATE_INSTRUMENT_SPECS,
  insertGeneratedInstrumentClips,
  normalizeGenerateInstrumentAction,
  type NormalizedGenerateInstrumentAction
} from './generateInstrument';
import type { GenerateInstrumentId, MidiNoteEvent, MusicAction, MusicProject } from './types';

const GENERATE_VERB = /\b(generate|create|make|compose|produce|build|sketch|give)\b/i;

const INSTRUMENT_PATTERNS: ReadonlyArray<{ id: GenerateInstrumentId; pattern: RegExp }> = [
  { id: 'analog_synth_pad', pattern: /\b(?:warm\s+)?(?:analog\s+)?synth\s+pads?\b|\banalog\s+pads?\b/gi },
  { id: 'electric_bass', pattern: /\b(?:deep\s+)?(?:electric\s+)?bass(?:lines?| line)?\b/gi },
  { id: 'sitar', pattern: /\b(?:melodic\s+)?sitars?(?:\s+leads?)?\b/gi },
  { id: 'piano', pattern: /\b(?:sparse\s+)?pianos?(?:\s+motifs?)?\b/gi },
  { id: 'pluck', pattern: /\bplucks?(?:\s+melod(?:y|ies))?\b/gi },
  { id: 'synth_lead', pattern: /\b(?:synth leads?|lead synths?|lead lines?)\b/gi }
];

export interface GenerateInstrumentGroupPart {
  instrument: GenerateInstrumentId;
  prompt: string;
}

export interface GenerateInstrumentGroupPlan {
  bars: number;
  bpm: number;
  key: string;
  stylePrompt: string;
  startBar: number;
  instruments: GenerateInstrumentGroupPart[];
}

export interface InstrumentGroupChildInput {
  action: NormalizedGenerateInstrumentAction;
  notes: MidiNoteEvent[];
  audioFilePath: string;
  alignedDurationSec: number;
  sampleRate: number;
  generationGroupId: string;
  generationChildId: string;
  originalDurationSec?: number;
  transcriptionProvider?: 'mirelo';
  transcriptionJobId?: string;
}

export class InstrumentGroupPartError extends Error {
  readonly instrument: GenerateInstrumentId;

  constructor(instrument: GenerateInstrumentId, message: string) {
    super(message);
    this.name = 'InstrumentGroupPartError';
    this.instrument = instrument;
  }
}

function mentionIsNegated(text: string, index: number): boolean {
  const before = text.slice(0, index);
  const clause = before.split(/[.,;:!?|—–]/).pop() ?? before;
  return /\b(?:no|without|not|except|excluding)\b/i.test(clause);
}

export function requestedInstrumentParts(prompt: string): GenerateInstrumentGroupPart[] {
  const hits: Array<GenerateInstrumentGroupPart & { index: number; end: number }> = [];
  for (const detector of INSTRUMENT_PATTERNS) {
    const re = new RegExp(detector.pattern.source, 'gi');
    let match: RegExpExecArray | null;
    while ((match = re.exec(prompt)) !== null) {
      if (mentionIsNegated(prompt, match.index)) {
        continue;
      }
      hits.push({
        instrument: detector.id,
        prompt: match[0].replace(/\s+/g, ' ').trim(),
        index: match.index,
        end: match.index + match[0].length
      });
    }
  }
  hits.sort((left, right) => left.index - right.index || right.end - right.index - (left.end - left.index));
  const kept: Array<GenerateInstrumentGroupPart & { index: number; end: number }> = [];
  for (const hit of hits) {
    const overlaps = kept.some((prior) => hit.index < prior.end && hit.end > prior.index);
    const duplicate = kept.some((prior) => prior.instrument === hit.instrument);
    if (overlaps || duplicate) {
      continue;
    }
    kept.push(hit);
  }
  return kept
    .sort((left, right) => left.index - right.index)
    .map((hit) => ({ instrument: hit.instrument, prompt: hit.prompt }));
}

export function isGenerateInstrumentGroupPrompt(prompt: string): boolean {
  return GENERATE_VERB.test(prompt) && requestedInstrumentParts(prompt).length >= 2;
}

function sharedStylePrompt(prompt: string): string {
  let text = prompt;
  for (const detector of INSTRUMENT_PATTERNS) {
    text = text.replace(new RegExp(detector.pattern.source, 'gi'), ' ');
  }
  text = text
    .replace(/\bexactly\s+\d+\s+instruments?\b/gi, ' ')
    .replace(/\bno\s+drums?\b/gi, ' ')
    .replace(/\bno\s+vocals?\b/gi, ' ')
    .replace(/\bno\s+other\s+instruments?\b/gi, ' ')
    .replace(/\s+/g, ' ')
    .trim();
  return text;
}

export function planGenerateInstrumentGroup(
  prompt: string,
  project: Pick<MusicProject, 'bpm' | 'key'>
): GenerateInstrumentGroupPlan | null {
  if (!isGenerateInstrumentGroupPrompt(prompt)) {
    return null;
  }
  const instruments = requestedInstrumentParts(prompt);
  const exactCount = prompt.match(/\bexactly\s+(\d+)\s+instruments?\b/i);
  const limited = exactCount
    ? instruments.slice(0, Math.max(0, Number.parseInt(exactCount[1] ?? '', 10)))
    : instruments;
  if (limited.length < 2) {
    return null;
  }
  return {
    bars: extractBarsFromText(prompt) ?? 8,
    bpm: extractBpmFromGeneratePrompt(prompt) ?? project.bpm,
    key: extractKeyFromText(prompt) ?? project.key,
    stylePrompt: sharedStylePrompt(prompt),
    startBar: 1,
    instruments: limited
  };
}

export function toGenerateInstrumentGroupAction(plan: GenerateInstrumentGroupPlan): MusicAction {
  return {
    type: 'generate_instrument_group',
    parameters: {
      bars: plan.bars,
      bpm: plan.bpm,
      key: plan.key,
      instruments: plan.instruments.map((part) => ({
        instrument: part.instrument,
        prompt: part.prompt
      }))
    },
    reasoning: `Generate ${plan.instruments.length} editable MIDI parts.`
  };
}

export function groupChildPrompt(plan: GenerateInstrumentGroupPlan, part: GenerateInstrumentGroupPart): string {
  return `Generate a ${plan.bars}-bar ${part.prompt} in ${plan.key} at ${plan.bpm} BPM. ${plan.stylePrompt}`
    .replace(/\s+/g, ' ')
    .trim();
}

export function normalizeGroupChild(
  plan: GenerateInstrumentGroupPlan,
  part: GenerateInstrumentGroupPart,
  project: MusicProject
): NormalizedGenerateInstrumentAction {
  const normalized = normalizeGenerateInstrumentAction({
    instrument: part.instrument,
    prompt: part.prompt,
    bars: plan.bars,
    bpm: plan.bpm,
    key: plan.key,
    startBar: plan.startBar,
    monophonic: GENERATE_INSTRUMENT_SPECS[part.instrument].defaultMonophonic
  }, groupChildPrompt(plan, part), project);
  if (normalized.instrument !== part.instrument) {
    throw new InstrumentGroupPartError(
      part.instrument,
      `Could not generate ${GENERATE_INSTRUMENT_SPECS[part.instrument].displayName} without changing the instrument.`
    );
  }
  return {
    ...normalized,
    bars: plan.bars,
    bpm: plan.bpm,
    key: plan.key,
    startBar: plan.startBar,
    applyProjectBpmKey: normalized.applyProjectBpmKey,
    prompt: `${part.prompt}. ${plan.stylePrompt}`.replace(/\s+/g, ' ').trim()
  };
}

export function isolatedPromptForGroupChild(
  plan: GenerateInstrumentGroupPlan,
  part: GenerateInstrumentGroupPart,
  project: MusicProject
): string {
  const action = normalizeGroupChild(plan, part, project);
  return buildIsolatedLyriaPrompt({
    instrument: action.instrument,
    stylePrompt: action.prompt,
    key: action.key,
    bpm: action.bpm,
    bars: action.bars,
    monophonic: action.monophonic
  });
}

export type InstrumentGroupFailureReason =
  | 'mirelo_conversion_failed'
  | 'generation_failed'
  | 'instrument_mismatch';

export interface InstrumentGroupResult {
  instrument: GenerateInstrumentId;
  status: 'success' | 'failed';
  reason?: InstrumentGroupFailureReason;
  midiTrackId?: string;
}

export interface InstrumentGroupAttempt {
  instrument: GenerateInstrumentId;
  action?: NormalizedGenerateInstrumentAction;
  notes?: MidiNoteEvent[];
  audioFilePath?: string;
  alignedDurationSec?: number;
  sampleRate?: number;
  generationGroupId?: string;
  generationChildId?: string;
  originalDurationSec?: number;
  transcriptionProvider?: 'mirelo';
  transcriptionJobId?: string;
  failed?: boolean;
  reason?: InstrumentGroupFailureReason;
}

function formatNameList(names: string[]): string {
  if (names.length <= 1) {
    return names[0] ?? '';
  }
  if (names.length === 2) {
    return `${names[0]} and ${names[1]}`;
  }
  return `${names.slice(0, -1).join(', ')}, and ${names[names.length - 1]}`;
}

export function describeInstrumentGroupResults(results: InstrumentGroupResult[]): string {
  const failed = results.filter((result) => result.status === 'failed');
  const succeeded = results.filter((result) => result.status === 'success');
  const failedNames = failed.map((result) => GENERATE_INSTRUMENT_SPECS[result.instrument].displayName);
  const succeededNames = succeeded.map((result) => GENERATE_INSTRUMENT_SPECS[result.instrument].displayName);
  if (succeeded.length === 0) {
    return `${formatNameList(failedNames)} could not be converted into editable MIDI. Try generating again.`;
  }
  const failureLine = failed.length > 0
    ? `${formatNameList(failedNames)} could not be converted into editable MIDI.`
    : '';
  const successLine = `Added ${formatNameList(succeededNames)}.`;
  return [failureLine, successLine].filter((line) => line.length > 0).join(' ');
}

export function settleGeneratedInstrumentGroup(
  project: MusicProject,
  plan: GenerateInstrumentGroupPlan,
  attempts: InstrumentGroupAttempt[]
): { project: MusicProject; committed: boolean; results: InstrumentGroupResult[] } {
  const results: InstrumentGroupResult[] = [];
  const ready: InstrumentGroupChildInput[] = [];
  for (const part of plan.instruments) {
    const attempt = attempts.find((candidate) => (
      (candidate.instrument ?? candidate.action?.instrument) === part.instrument
    ));
    const action = attempt?.action;
    const notes = attempt?.notes ?? [];
    if (!attempt || attempt.failed || !action || notes.length === 0) {
      results.push({
        instrument: part.instrument,
        status: 'failed',
        reason: attempt?.reason ?? 'mirelo_conversion_failed'
      });
      continue;
    }
    if (action.instrument !== part.instrument) {
      results.push({
        instrument: part.instrument,
        status: 'failed',
        reason: 'instrument_mismatch'
      });
      continue;
    }
    ready.push({
      action,
      notes,
      audioFilePath: attempt.audioFilePath ?? '',
      alignedDurationSec: attempt.alignedDurationSec ?? 0,
      sampleRate: attempt.sampleRate ?? 44100,
      generationGroupId: attempt.generationGroupId ?? 'group',
      generationChildId: attempt.generationChildId ?? part.instrument,
      ...(typeof attempt.originalDurationSec === 'number' ? { originalDurationSec: attempt.originalDurationSec } : {}),
      ...(attempt.transcriptionProvider ? { transcriptionProvider: attempt.transcriptionProvider } : {}),
      ...(attempt.transcriptionJobId ? { transcriptionJobId: attempt.transcriptionJobId } : {})
    });
    results.push({ instrument: part.instrument, status: 'success' });
  }

  if (ready.length === 0) {
    return { project, committed: false, results };
  }

  let next = project;
  for (const child of ready) {
    const inserted = insertGeneratedInstrumentClips(next, {
      generationGroupId: child.generationGroupId,
      generationChildId: child.generationChildId,
      audioFilePath: child.audioFilePath,
      alignedDurationSec: child.alignedDurationSec,
      sampleRate: child.sampleRate,
      notes: child.notes,
      midiFailed: false,
      action: child.action,
      ...(typeof child.originalDurationSec === 'number' ? { originalDurationSec: child.originalDurationSec } : {}),
      ...(child.transcriptionProvider ? { transcriptionProvider: child.transcriptionProvider } : {}),
      ...(child.transcriptionJobId ? { transcriptionJobId: child.transcriptionJobId } : {})
    });
    const result = results.find((item) => item.instrument === child.action.instrument && item.status === 'success');
    if (!inserted.midiInserted || !inserted.midiTrackId) {
      if (result) {
        result.status = 'failed';
        result.reason = 'mirelo_conversion_failed';
        delete result.midiTrackId;
      }
      continue;
    }
    if (result) {
      result.midiTrackId = inserted.midiTrackId;
    }
    next = inserted.project;
  }

  const committed = results.some((result) => result.status === 'success');
  return { project: committed ? next : project, committed, results };
}

export function applyGeneratedInstrumentGroup(
  project: MusicProject,
  plan: GenerateInstrumentGroupPlan,
  children: InstrumentGroupChildInput[]
): MusicProject {
  return settleGeneratedInstrumentGroup(project, plan, children.map((child) => ({
    ...child,
    instrument: child.action.instrument
  }))).project;
}
