export type UsageMeter = 'generation' | 'edit';

export type UsageOperation = 'song_generation' | 'content_generation' | 'project_edit';

export type ClassifyAiUsageInput = {
  prompt: string;
  trackTypes?: string[] | undefined;
};

export type AiUsageClassification = {
  meter: UsageMeter;
  operation: UsageOperation;
};

const NEW_SONG_PHRASES = [
  'create a new song',
  'start a new track',
  'generate a new song',
  'generate a completely new song',
  'reset project',
  'new project',
  'new beat',
  'make a new track',
  'make a new beat',
  'new arrangement'
];

function lower(value: string): string {
  return value.toLowerCase().trim();
}

function isExplicitNewSong(t: string): boolean {
  return NEW_SONG_PHRASES.some((phrase) => t.includes(phrase));
}

function hasModifyLanguage(t: string): boolean {
  return /\b(change|make|modify|rewrite|regenerat|remove|punchier|darker|brighter|softer|energy|energetic)\b/.test(t);
}

function hasAddPartLanguage(t: string): boolean {
  return /\b(add|create|generate)\b/.test(t) && /\b(bass|drum|melod|string|piano|guitar|flute|lead)/.test(t);
}

function requestedPart(t: string): string {
  if (/\bbass/.test(t)) {
    return 'bass';
  }
  if (/\bdrum/.test(t) || t.includes('percussion')) {
    return 'drums';
  }
  if (/\bmelod/.test(t) || /\blead\b/.test(t)) {
    return 'melody';
  }
  if (t.includes('piano') || t.includes('keys')) {
    return 'piano';
  }
  if (/\bstring/.test(t)) {
    return 'strings';
  }
  if (t.includes('guitar')) {
    return 'guitar';
  }
  if (t.includes('flute')) {
    return 'flute';
  }
  return '';
}

function trackFamily(t: string): string {
  switch (t) {
    case 'kick':
    case 'snare':
    case 'hihat':
    case 'clap':
    case 'percussion':
    case 'drums':
      return 'drums';
    case 'bass':
    case 'sub_bass':
    case 'synth_bass':
      return 'bass';
    case 'lead':
    case 'synth_lead':
    case 'vocals':
    case 'flute':
    case 'bansuri':
      return 'melody';
    case 'piano':
    case 'electric_piano':
    case 'organ':
      return 'piano';
    case 'strings':
    case 'violin':
    case 'cello':
      return 'strings';
    case 'guitar':
    case 'acoustic_guitar':
    case 'electric_guitar':
      return 'guitar';
    default:
      return t;
  }
}

function hasFamily(types: string[], family: string): boolean {
  return types.some((tr) => trackFamily(tr) === family);
}

export function classifyAiUsage(input: ClassifyAiUsageInput): AiUsageClassification {
  const t = lower(input.prompt ?? '');
  const types = (input.trackTypes ?? []).map((value) => lower(value)).filter(Boolean);
  const empty = types.length === 0;

  if (isExplicitNewSong(t) || empty) {
    return { meter: 'generation', operation: 'song_generation' };
  }

  if (hasModifyLanguage(t) && hasAddPartLanguage(t) && (t.includes(' and ') || t.includes(','))) {
    return { meter: 'edit', operation: 'project_edit' };
  }
  if (/\bregen(?:erate)?\b/.test(t)) {
    return { meter: 'edit', operation: 'project_edit' };
  }
  if (t.includes('rewrite') && t.includes('arrangement')) {
    return { meter: 'edit', operation: 'project_edit' };
  }
  if (/\bremove\b/.test(t)) {
    return { meter: 'edit', operation: 'project_edit' };
  }
  if (/\b(punchier|darker|brighter|softer)\b/.test(t) || t.includes('more energy') || t.includes('energetic')) {
    return { meter: 'edit', operation: 'project_edit' };
  }
  if (/\bchange\b/.test(t)) {
    return { meter: 'edit', operation: 'project_edit' };
  }
  if (
    /\b(create|generate|add)\b/.test(t)
    && t.includes('pattern')
    && /\b(for|in)\b/.test(t)
    && /\b(chorus|verse|intro|bridge|outro|section)\b/.test(t)
  ) {
    return { meter: 'generation', operation: 'content_generation' };
  }
  if (/\b(add|create|generate)\b/.test(t)) {
    const part = requestedPart(t);
    if (part) {
      if (!hasFamily(types, part)) {
        return { meter: 'generation', operation: 'content_generation' };
      }
      return { meter: 'edit', operation: 'project_edit' };
    }
  }
  return { meter: 'edit', operation: 'project_edit' };
}

export function projectTrackTypes(project: { tracks?: Array<{ type?: string }> } | null | undefined): string[] {
  return (project?.tracks ?? [])
    .map((track) => (typeof track.type === 'string' ? track.type : ''))
    .filter((type) => type.length > 0);
}
