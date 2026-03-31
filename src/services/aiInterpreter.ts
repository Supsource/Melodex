import type { JsonValue } from '../common/types';
import Anthropic from '@anthropic-ai/sdk';
import { z } from 'zod';

import type { AIResponse, ArrangementSection, MusicAction, MusicProject, TrackType } from '../common/types';

const ACTION_SCHEMA = z.object({
  type: z.enum(['create_song', 'add_instrument', 'modify_section', 'adjust_track', 'change_tempo', 'change_key']),
  parameters: z.record(z.string(), z.any()),
  reasoning: z.string().min(1).optional()
});

const AI_RESPONSE_SCHEMA = z.object({
  actions: z.array(ACTION_SCHEMA).min(1),
  explanation: z.string().min(1)
});

const SYSTEM_PROMPT = `
You are the music command planner for AI Music OS, an AI-native desktop DAW.
Your job is to convert a user prompt into a small, deterministic list of JSON actions.

Return JSON only with this exact shape:
{
  "actions": [
    {
      "type": "create_song | add_instrument | modify_section | adjust_track | change_tempo | change_key",
      "parameters": { "..." : "..." },
      "reasoning": "short reason"
    }
  ],
  "explanation": "brief user-facing explanation"
}

Constraints:
- Prefer 1-4 actions.
- Supported sections: intro, verse, chorus, bridge, outro.
- Supported track types: drums, bass, piano, synth, strings, vocals, fx, other.
- Supported style values: lofi, hiphop, cinematic.
- Supported moods: chill, focused, emotional, energetic.
- If the user asks to create, generate, build, or make a song/beat, include create_song.
- If the user names a BPM, include it in create_song or change_tempo.
- If the user names a musical key, include change_key or key inside create_song.
- For "punchier drums", use adjust_track with trackType=drums, intensity high, noteDensity higher.
- For "jazzy chords", bias toward piano and emotional/chill moods with richer harmony.
- For "add strings in the chorus", use add_instrument with trackType=strings and section=chorus.
- Keep explanation concise and production-oriented.
`.trim();

const SECTION_NAMES: ArrangementSection[] = ['intro', 'verse', 'chorus', 'bridge', 'outro'];

export function createHistoryLabelFromPrompt(prompt: string): string {
  const normalized = prompt.trim().replace(/\s+/g, ' ');

  if (normalized.length === 0) {
    return 'AI composition update';
  }

  return normalized.length > 52
    ? `AI: ${normalized.slice(0, 49).trimEnd()}...`
    : `AI: ${normalized}`;
}

function cleanJsonResponse(raw: string): string {
  const fenced = raw.match(/```(?:json)?\s*([\s\S]*?)```/i);
  return fenced?.[1]?.trim() ?? raw.trim();
}

function detectSection(prompt: string): ArrangementSection | undefined {
  const lowered = prompt.toLowerCase();

  for (const section of SECTION_NAMES) {
    if (lowered.includes(section)) {
      return section;
    }
  }

  if (lowered.includes('hook')) {
    return 'chorus';
  }

  return undefined;
}

function detectTrackType(prompt: string): TrackType | undefined {
  const lowered = prompt.toLowerCase();
  if (lowered.includes('drum') || lowered.includes('beat')) return 'drums';
  if (lowered.includes('bass')) return 'bass';
  if (lowered.includes('piano') || lowered.includes('keys') || lowered.includes('jazzy chords')) return 'piano';
  if (lowered.includes('pad') || lowered.includes('synth')) return 'synth';
  if (lowered.includes('string')) return 'strings';
  if (lowered.includes('vocal')) return 'vocals';
  if (lowered.includes('fx')) return 'fx';
  return undefined;
}

function detectGenre(prompt: string): 'lofi' | 'hiphop' | 'cinematic' {
  const lowered = prompt.toLowerCase();
  if (lowered.includes('cinematic') || lowered.includes('orchestra') || lowered.includes('score')) return 'cinematic';
  if (lowered.includes('hip hop') || lowered.includes('hip-hop') || lowered.includes('boom bap') || lowered.includes('trap')) return 'hiphop';
  return 'lofi';
}

function detectMood(prompt: string): 'chill' | 'focused' | 'emotional' | 'energetic' {
  const lowered = prompt.toLowerCase();
  if (lowered.includes('emotional') || lowered.includes('warm')) return 'emotional';
  if (lowered.includes('energetic') || lowered.includes('punchier') || lowered.includes('harder')) return 'energetic';
  if (lowered.includes('focus') || lowered.includes('study')) return 'focused';
  return 'chill';
}

function detectBpm(prompt: string, fallback: number): number {
  const match = prompt.match(/(\d{2,3})\s*bpm/i);
  return match?.[1] ? Number(match[1]) : fallback;
}

function detectKey(prompt: string, fallback: string): string {
  const match = prompt.match(/\b([A-G](?:#|b)?)\s*(major|minor)\b/i);
  const tonic = match?.[1];
  const mode = match?.[2];

  if (!tonic || !mode) {
    return fallback;
  }

  return `${tonic.toUpperCase()} ${mode[0]?.toUpperCase() ?? ''}${mode.slice(1).toLowerCase()}`;
}

function toJsonRecord(value: Record<string, unknown>): Record<string, JsonValue> {
  return value as Record<string, JsonValue>;
}

function hasTrack(project: MusicProject, type: TrackType): boolean {
  return project.tracks.some((track) => track.type === type);
}

function fallbackInterpretPrompt(prompt: string, currentProject: MusicProject): AIResponse {
  const lowered = prompt.toLowerCase();
  const actions: MusicAction[] = [];
  const section = detectSection(prompt);
  const trackType = detectTrackType(prompt);
  const genre = detectGenre(prompt);
  const mood = detectMood(prompt);
  const bpm = detectBpm(prompt, currentProject.bpm);
  const key = detectKey(prompt, currentProject.key);
  const asksForCreation =
    lowered.includes('create') ||
    lowered.includes('make ') ||
    lowered.includes('build ') ||
    lowered.includes('generate') ||
    lowered.includes('beat') ||
    lowered.includes('song');

  if (asksForCreation) {
    actions.push({
      type: 'create_song',
      parameters: toJsonRecord({
        genre,
        bpm,
        key,
        mood,
        lengthBars: currentProject.durationBars,
        harmonicStyle: lowered.includes('jazzy') ? 'jazzy' : 'standard'
      }),
      reasoning: 'The prompt requests a fresh arrangement or beat.'
    });
  }

  if (!asksForCreation && (lowered.includes('tempo') || lowered.includes('bpm')) && bpm !== currentProject.bpm) {
    actions.push({
      type: 'change_tempo',
      parameters: toJsonRecord({ bpm }),
      reasoning: 'The prompt directly changes tempo.'
    });
  }

  if (!asksForCreation && (lowered.includes('key') || lowered.includes('minor') || lowered.includes('major')) && key !== currentProject.key) {
    actions.push({
      type: 'change_key',
      parameters: toJsonRecord({ key }),
      reasoning: 'The prompt directly changes key.'
    });
  }

  if (lowered.includes('add ') || lowered.includes('bring in')) {
    const requestedTrack = trackType ?? (lowered.includes('chord') ? 'piano' : 'strings');
    actions.push({
      type: 'add_instrument',
      parameters: toJsonRecord({
        trackType: requestedTrack,
        ...(section ? { section } : {}),
        mood
      }),
      reasoning: 'The prompt asks for another instrument layer.'
    });
  }

  if (lowered.includes('punchier') || lowered.includes('more emotional') || lowered.includes('jazzy')) {
    const requestedTrack =
      trackType ??
      (lowered.includes('punchier') ? 'drums' : lowered.includes('jazzy') ? 'piano' : 'strings');

    actions.push({
      type: 'adjust_track',
      parameters: toJsonRecord({
        trackType: requestedTrack,
        ...(section ? { section } : {}),
        intensity: lowered.includes('punchier') ? 0.96 : lowered.includes('emotional') ? 0.78 : 0.74,
        noteDensity: lowered.includes('punchier') ? 0.9 : lowered.includes('jazzy') ? 0.68 : 0.56,
        harmonicStyle: lowered.includes('jazzy') ? 'jazzy' : 'standard',
        register: lowered.includes('emotional') ? 'high' : requestedTrack === 'bass' ? 'low' : 'mid'
      }),
      reasoning: 'The prompt requests a change in musical character.'
    });
  }

  if (section && (lowered.includes('chorus') || lowered.includes('verse') || lowered.includes('bridge'))) {
    actions.push({
      type: 'modify_section',
      parameters: toJsonRecord({
        section,
        ...(trackType ? { trackType } : {}),
        intensity: lowered.includes('lift') ? 0.9 : mood === 'energetic' ? 0.84 : 0.72,
        noteDensity: lowered.includes('less busy') ? 0.38 : 0.6,
        mood
      }),
      reasoning: 'The prompt targets a specific section of the arrangement.'
    });
  }

  if (actions.length === 0) {
    actions.push({
      type: 'create_song',
      parameters: toJsonRecord({
        genre,
        bpm,
        key,
        mood,
        lengthBars: currentProject.durationBars,
        harmonicStyle: lowered.includes('jazzy') ? 'jazzy' : 'standard'
      }),
      reasoning: 'Defaulting to a full-song command because the prompt describes a musical direction.'
    });
  }

  if (actions.some((action) => action.type === 'create_song')) {
    for (const coreTrack of ['drums', 'bass', 'piano', genre === 'cinematic' ? 'strings' : 'synth'] as TrackType[]) {
      if (!hasTrack(currentProject, coreTrack)) {
        actions.push({
          type: 'add_instrument',
          parameters: toJsonRecord({ trackType: coreTrack }),
          reasoning: `Ensuring the core ${coreTrack} layer exists for the generated arrangement.`
        });
      }
    }
  }

  return {
    provider: 'fallback',
    actions,
    explanation:
      actions.length > 1
        ? `Built a ${genre} arrangement plan with ${actions.length} targeted steps for tempo, instrumentation, and musical feel.`
        : `Built a focused ${genre} arrangement plan from your prompt.`
  };
}

async function tryAnthropic(prompt: string, currentProject: MusicProject): Promise<AIResponse> {
  const apiKey = process.env.ANTHROPIC_API_KEY;

  if (!apiKey) {
    throw new Error('ANTHROPIC_API_KEY is not configured.');
  }

  const client = new Anthropic({ apiKey });
  const response = await client.messages.create({
    model: 'claude-3-5-haiku-latest',
    max_tokens: 900,
    system: SYSTEM_PROMPT,
    messages: [
      {
        role: 'user',
        content: JSON.stringify({
          prompt,
          project: {
            name: currentProject.name,
            bpm: currentProject.bpm,
            key: currentProject.key,
            durationBars: currentProject.durationBars,
            style: currentProject.metadata.style,
            mood: currentProject.metadata.mood,
            tracks: currentProject.tracks.map((track) => ({
              name: track.name,
              type: track.type,
              clips: track.midiData?.clips.map((clip) => ({
                section: clip.section,
                pattern: clip.pattern
              })) ?? []
            }))
          }
        })
      }
    ]
  });

  const text = response.content
    .filter((part) => part.type === 'text')
    .map((part) => part.text)
    .join('\n');

  const parsed = AI_RESPONSE_SCHEMA.parse(JSON.parse(cleanJsonResponse(text)));

  return {
    actions: parsed.actions.map((action) => ({
      type: action.type,
      parameters: action.parameters as Record<string, JsonValue>,
      ...(action.reasoning ? { reasoning: action.reasoning } : {})
    })),
    explanation: parsed.explanation,
    provider: 'anthropic'
  };
}

export async function interpretPrompt(prompt: string, currentProject: MusicProject): Promise<AIResponse> {
  try {
    return await tryAnthropic(prompt, currentProject);
  } catch {
    return fallbackInterpretPrompt(prompt, currentProject);
  }
}
