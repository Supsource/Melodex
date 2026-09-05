import type { JsonValue, MidiNoteEvent, MusicAction, MusicProject, Track } from '../common/types';
import { getTrackClips, setTrackClips } from '../common/tracks';
import { inferTrackRole } from '../musicEngine/trackReference';
import { extractCurrentUserRequest } from './chatSession';
import { noteAbsStartBar } from './interpreterProjectContext';

export type TrackAllocation = 'create' | 'modify';

/** Inclusive startBar, exclusive endBar (same convention as section start + length). */
export interface BarRange {
  startBar: number;
  endBar: number;
}

export function readAllowedBarRange(parameters: Record<string, unknown>): BarRange | undefined {
  const nested = parameters.allowedBarRange;
  if (nested && typeof nested === 'object' && !Array.isArray(nested)) {
    const record = nested as Record<string, unknown>;
    const startBar = typeof record.startBar === 'number' ? record.startBar : undefined;
    const endBar = typeof record.endBar === 'number' ? record.endBar : undefined;
    if (typeof startBar === 'number' && typeof endBar === 'number' && endBar > startBar) {
      return { startBar, endBar };
    }
  }
  const startBar = typeof parameters.barStart === 'number' ? parameters.barStart : undefined;
  const endRaw = typeof parameters.barEnd === 'number' ? parameters.barEnd : undefined;
  if (typeof startBar === 'number' && typeof endRaw === 'number' && endRaw > startBar) {
    return { startBar, endBar: endRaw };
  }
  return undefined;
}

export function noteInBarRange(startTick: number, clipStartBar: number, range: BarRange): boolean {
  const start = noteAbsStartBar(startTick, clipStartBar);
  return start >= range.startBar && start < range.endBar;
}

export function partitionNotesByBarRange(
  notes: MidiNoteEvent[],
  clipStartBar: number,
  range: BarRange
): { inside: MidiNoteEvent[]; outside: MidiNoteEvent[] } {
  const inside: MidiNoteEvent[] = [];
  const outside: MidiNoteEvent[] = [];
  for (const entry of notes) {
    if (noteInBarRange(entry.startTick, clipStartBar, range)) {
      inside.push(entry);
    } else {
      outside.push(entry);
    }
  }
  return { inside, outside };
}

export function constrainTrackNotesToBarRange(
  previous: Track | undefined,
  next: Track,
  range: BarRange | undefined
): Track {
  if (!range) {
    return next;
  }
  const prevClips = previous ? getTrackClips(previous) : [];
  const nextClips = getTrackClips(next).map((clip) => {
    const prev = prevClips.find((candidate) => (
      candidate.id === clip.id
      || (candidate.sectionId === clip.sectionId && candidate.startBar === clip.startBar)
    ));
    const outside = partitionNotesByBarRange(prev?.notes ?? [], clip.startBar, range).outside;
    const inside = partitionNotesByBarRange(clip.notes, clip.startBar, range).inside;
    return { ...clip, notes: [...outside, ...inside] };
  });
  return setTrackClips(next, nextClips);
}

export function parseAffectedRangeFromPrompt(
  prompt: string,
  project: MusicProject | null,
  sectionType?: string
): BarRange | undefined {
  const t = extractCurrentUserRequest(prompt).toLowerCase();
  const barsMatch = t.match(/\bbars?\s+(\d+)\s*(?:–|-|to)\s*(\d+)\b/);
  if (barsMatch) {
    const startBar = Number(barsMatch[1]);
    const lastInclusive = Number(barsMatch[2]);
    if (startBar >= 1 && lastInclusive >= startBar) {
      return { startBar, endBar: lastInclusive + 1 };
    }
  }

  const section = sectionType
    ? project?.arrangement.find((entry) => entry.type === sectionType)
    : inferSectionFromPrompt(t)
      ? project?.arrangement.find((entry) => entry.type === inferSectionFromPrompt(t))
      : undefined;
  const span = section ?? (project
    ? { startBar: 1, length: Math.max(1, project.durationBars || 1) }
    : undefined);
  if (!span) {
    return undefined;
  }

  if (/\bsecond half\b/.test(t)) {
    const half = Math.max(1, Math.floor(span.length / 2));
    return { startBar: span.startBar + (span.length - half), endBar: span.startBar + span.length };
  }
  if (/\bfirst half\b/.test(t)) {
    const half = Math.max(1, Math.ceil(span.length / 2));
    return { startBar: span.startBar, endBar: span.startBar + half };
  }
  const firstN = t.match(/\bfirst\s+(\d+)\s+bars?\b/);
  if (firstN) {
    const n = Math.min(span.length, Math.max(1, Number(firstN[1])));
    return { startBar: span.startBar, endBar: span.startBar + n };
  }
  return undefined;
}

function inferSectionFromPrompt(t: string): string | undefined {
  if (/\bintro\b/.test(t)) return 'intro';
  if (/\bverse\b/.test(t)) return 'verse';
  if (/\bchorus\b|\bhook\b/.test(t)) return 'chorus';
  if (/\bbridge\b/.test(t)) return 'bridge';
  if (/\boutro\b/.test(t)) return 'outro';
  return undefined;
}

function uniqueStrings(values: string[]): string[] {
  return [...new Set(values.filter((value) => value.trim().length > 0))];
}

export function stampPlanScope(
  actions: MusicAction[],
  project: MusicProject | null,
  prompt: string
): MusicAction[] {
  if (actions.length === 0) {
    return actions;
  }

  const sharedProtectRoles = uniqueStrings([
    ...actions.flatMap((action) => readStringList(action.parameters as Record<string, unknown>, 'protectRoles')),
    ...(/\bdon'?t change (?:the\s+)?melody\b|\bpreserve (?:the\s+)?melody\b|\bwithout changing (?:the\s+)?melody\b/i.test(prompt)
      ? ['melody']
      : []),
  ]);
  const sharedProtectTrackIds = uniqueStrings(
    actions.flatMap((action) => readStringList(action.parameters as Record<string, unknown>, 'protectTrackIds'))
  );
  const sharedProtectSectionIds = uniqueStrings(
    actions.flatMap((action) => readStringList(action.parameters as Record<string, unknown>, 'protectSectionIds'))
  );

  const plannedRange = actions
    .map((action) => readAllowedBarRange(action.parameters as Record<string, unknown>))
    .find((range): range is BarRange => Boolean(range));
  const promptSection = inferSectionFromPrompt(extractCurrentUserRequest(prompt).toLowerCase());
  const fallbackRange = plannedRange ?? parseAffectedRangeFromPrompt(prompt, project, promptSection);

  return actions.map((action) => {
    const scoped = finalizeActionScope(action, project, prompt);
    const parameters = { ...scoped.parameters } as Record<string, JsonValue>;
    if (sharedProtectRoles.length > 0) {
      parameters.protectRoles = sharedProtectRoles;
    }
    if (sharedProtectTrackIds.length > 0) {
      parameters.protectTrackIds = sharedProtectTrackIds;
    }
    if (sharedProtectSectionIds.length > 0) {
      parameters.protectSectionIds = sharedProtectSectionIds;
    }
    if (fallbackRange && !readAllowedBarRange(parameters)) {
      parameters.allowedBarRange = {
        startBar: fallbackRange.startBar,
        endBar: fallbackRange.endBar,
      };
      parameters.barStart = fallbackRange.startBar;
      parameters.barEnd = fallbackRange.endBar;
    }
    return { ...scoped, parameters };
  });
}

export function barsFromRange(range: BarRange): number[] {
  const bars: number[] = [];
  for (let bar = range.startBar; bar < range.endBar; bar += 1) {
    bars.push(bar);
  }
  return bars;
}

export function planAffectedBars(actions: MusicAction[]): number[] | undefined {
  const range = actions
    .map((action) => readAllowedBarRange(action.parameters as Record<string, unknown>))
    .find((entry): entry is BarRange => Boolean(entry));
  return range ? barsFromRange(range) : undefined;
}

const AMBIGUOUS_PROMPT_RE =
  /^(do something(?:\s+with\s+(?:this|that|it))?|make it (?:better|cool(?:er)?|nice|good)|fix (?:this|it)|whatever|idk|not sure|change the middle|edit the middle)\.?$/i;

const ADD_TO_EXISTING_RE =
  /\badd\s+(?:more\s+)?(?:energy|notes|density|warmth|punch(?:iness)?|velocity|intensity)\b|\badd\s+notes\s+to\b|\badd\s+more\s+\w+\s+to\s+(?:the\s+)?(?:existing\s+)?/i;

const CREATE_LAYER_RE =
  /\badd\s+(?:an?\s+|the\s+)?(?:another\s+|a\s+new\s+|an?\s+extra\s+)?(?:layer\s+of\s+)?/i;

export function isAmbiguousEditPrompt(prompt: string): boolean {
  const t = extractCurrentUserRequest(prompt).trim();
  if (t.length === 0) {
    return true;
  }
  return AMBIGUOUS_PROMPT_RE.test(t);
}

export function clarificationExplanation(): string {
  return (
    'I need a more specific edit. Tell me which track or section to change, and whether to add a new layer or modify something that already exists. For example: “add strings to the intro”, “make the chorus punchier”, or “make the bass follow the piano”.'
  );
}

export function readAllocation(parameters: Record<string, unknown>): TrackAllocation | undefined {
  const raw = parameters.allocation;
  if (raw === 'create' || raw === 'modify') {
    return raw;
  }
  return undefined;
}

export function hasRelationalReference(parameters: Record<string, unknown>): boolean {
  const rel = parameters.relationship;
  const ref = parameters.referenceTrack;
  return typeof rel === 'string' && rel.length > 0 && typeof ref === 'string' && ref.length > 0;
}

/**
 * Keyword fallback only when the planner omitted allocation.
 * Returns undefined when the prompt is not an instrument-layer create/modify cue.
 */
export function inferAllocationFallback(prompt: string, actionType: MusicAction['type']): TrackAllocation | 'ambiguous' | undefined {
  const t = extractCurrentUserRequest(prompt).toLowerCase();
  if (isAmbiguousEditPrompt(prompt)) {
    return 'ambiguous';
  }

  if (ADD_TO_EXISTING_RE.test(t)) {
    return 'modify';
  }

  if (/\bmake\s+(?:the\s+)?.+\s+follow\b/.test(t) && !/\badd\b/.test(t)) {
    return 'modify';
  }

  if (/\b(warmer|punchier|softer|brighter|deeper|replace the)\b/.test(t) && !/\badd\b/.test(t)) {
    return 'modify';
  }

  if (/\badd\b/.test(t) && CREATE_LAYER_RE.test(t) && !ADD_TO_EXISTING_RE.test(t)) {
    return 'create';
  }

  if (actionType === 'add_instrument') {
    return 'create';
  }
  if (actionType === 'adjust_track') {
    return 'modify';
  }
  return undefined;
}

export function resolveTrackAllocation(
  action: MusicAction,
  userPrompt?: string
): TrackAllocation {
  const planned = readAllocation(action.parameters as Record<string, unknown>);
  if (planned) {
    return planned;
  }
  if (userPrompt) {
    const inferred = inferAllocationFallback(userPrompt, action.type);
    if (inferred === 'create' || inferred === 'modify') {
      return inferred;
    }
  }
  if (action.type === 'adjust_track' || action.type === 'modify_section') {
    return 'modify';
  }
  return 'create';
}

export function readStringList(parameters: Record<string, unknown>, key: string): string[] {
  const value = parameters[key];
  if (!Array.isArray(value)) {
    return [];
  }
  return value.filter((item): item is string => typeof item === 'string' && item.trim().length > 0);
}

export function trackMatchesProtectRole(track: Track, role: string): boolean {
  const lowered = role.toLowerCase().trim();
  if (lowered === 'melody' || lowered === 'lead') {
    return (
      track.type === 'lead' ||
      track.type === 'synth_lead' ||
      /\b(melody|lead)\b/i.test(track.name)
    );
  }
  const inferred = inferTrackRole(lowered);
  return track.type === inferred.trackType || track.name.toLowerCase().includes(lowered);
}

export function looksLikeModifyExistingAdd(prompt: string): boolean {
  return ADD_TO_EXISTING_RE.test(extractCurrentUserRequest(prompt).toLowerCase());
}

export function applyClarificationResponse<T extends { actions: MusicAction[]; explanation: string; changes: string[]; warnings?: string[]; affectedTracks: string[]; affectedBars: number[] }>(
  response: T
): T {
  return {
    ...response,
    actions: [],
    changes: [],
    affectedTracks: [],
    affectedBars: [],
    explanation: clarificationExplanation(),
    warnings: [...(response.warnings ?? []), 'needs_clarification'],
  };
}

export function finalizeActionScope(
  action: MusicAction,
  project: MusicProject | null,
  prompt: string
): MusicAction {
  const parameters = { ...action.parameters } as Record<string, JsonValue>;
  const raw = action.parameters as Record<string, unknown>;
  let allocation = readAllocation(raw);
  if (!allocation && (action.type === 'add_instrument' || action.type === 'adjust_track')) {
    const inferred = inferAllocationFallback(prompt, action.type);
    if (inferred === 'create' || inferred === 'modify') {
      allocation = inferred;
      parameters.allocation = inferred;
    }
  } else if (allocation) {
    parameters.allocation = allocation;
  }

  const protectRoles = readStringList(raw, 'protectRoles');
  if (/\bdon'?t change (?:the\s+)?melody\b|\bpreserve (?:the\s+)?melody\b|\bwithout changing (?:the\s+)?melody\b/i.test(prompt)
    && !protectRoles.includes('melody')) {
    protectRoles.push('melody');
    parameters.protectRoles = protectRoles;
  }

  if (project && allocation === 'modify') {
    const target = typeof raw.trackId === 'string'
      ? project.tracks.find((track) => track.id === raw.trackId)
      : undefined;
    const byName = target
      ?? project.tracks.find((track) => {
        const name = typeof raw.trackName === 'string' ? raw.trackName.toLowerCase() : '';
        const type = typeof raw.trackType === 'string' ? raw.trackType : '';
        return (name && track.name.toLowerCase() === name) || (type && track.type === type);
      });
    if (byName && typeof parameters.trackId !== 'string') {
      parameters.trackId = byName.id;
    }
  }

  return {
    ...action,
    parameters,
  };
}
