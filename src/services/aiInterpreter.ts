import type { JsonValue } from '../common/types';
import Anthropic from '@anthropic-ai/sdk';
import { z } from 'zod';

import type { AIResponse, ArrangementSection, MusicAction, MusicProject, TrackType } from '../common/types';

const ACTION_SCHEMA = z.object({
  type: z.enum(['create_song', 'add_instrument', 'modify_section', 'adjust_track', 'change_tempo', 'change_key']),
  parameters: z.record(z.string(), z.any()),
  reasoning: z.string().optional()
});

const AI_RESPONSE_SCHEMA = z.object({
  actions: z.array(ACTION_SCHEMA),
  explanation: z.string().min(1)
});

const SYSTEM_PROMPT = `
You are an expert music command planner for an AI-native desktop DAW.
Return only valid JSON with this shape:
{
  "actions": [{ "type": "...", "parameters": { ... }, "reasoning": "..." }],
  "explanation": "..."
}

Supported action types:
- create_song
- add_instrument
- modify_section
- adjust_track
- change_tempo
- change_key

Rules:
- Prefer compact action lists.
- Use section names from: intro, verse, chorus, bridge, outro.
- Track types should be one of: drums, bass, piano, synth, strings, vocals, fx, other.
- For prompts like "punchier", raise intensity and noteDensity for drums.
- For prompts like "more emotional", prefer piano/strings and chorus-focused changes.
- If prompt implies a new full arrangement, include create_song.
- explanation must be plain English, concise, and user-facing.
`.trim();

function cleanJsonResponse(raw: string): string {
  const fenced = raw.match(/```(?:json)?\s*([\s\S]*?)```/i);
  return fenced?.[1]?.trim() ?? raw.trim();
}

function detectSection(prompt: string): ArrangementSection | undefined {
  const lowered = prompt.toLowerCase();
  if (lowered.includes('intro')) return 'intro';
  if (lowered.includes('verse')) return 'verse';
  if (lowered.includes('chorus') || lowered.includes('hook')) return 'chorus';
  if (lowered.includes('bridge')) return 'bridge';
  if (lowered.includes('outro')) return 'outro';
  return undefined;
}

function detectTrackType(prompt: string): TrackType | undefined {
  const lowered = prompt.toLowerCase();
  if (lowered.includes('drum') || lowered.includes('beat')) return 'drums';
  if (lowered.includes('bass')) return 'bass';
  if (lowered.includes('piano') || lowered.includes('keys')) return 'piano';
  if (lowered.includes('pad') || lowered.includes('synth')) return 'synth';
  if (lowered.includes('string')) return 'strings';
  if (lowered.includes('vocal')) return 'vocals';
  if (lowered.includes('fx')) return 'fx';
  return undefined;
}

function detectGenre(prompt: string): 'lofi' | 'hiphop' | 'cinematic' {
  const lowered = prompt.toLowerCase();
  if (lowered.includes('cinematic') || lowered.includes('orchestra')) return 'cinematic';
  if (lowered.includes('hip hop') || lowered.includes('hip-hop') || lowered.includes('trap')) return 'hiphop';
  return 'lofi';
}

function detectBpm(prompt: string, fallback: number): number {
  const match = prompt.match(/(\d{2,3})\s*bpm/i);
  if (!match) return fallback;
  return Number(match[1]);
}

function detectKey(prompt: string, fallback: string): string {
  const match = prompt.match(/\b([A-G](?:#|b)?)\s*(major|minor)\b/i);
  if (!match) return fallback;
  const tonic = match[1];
  const mode = match[2];
  if (!tonic || !mode) {
    return fallback;
  }
  return `${tonic.toUpperCase()} ${mode[0]?.toUpperCase() ?? ''}${mode.slice(1).toLowerCase()}`;
}

function toJsonRecord(value: Record<string, unknown>): Record<string, JsonValue> {
  return value as Record<string, JsonValue>;
}

function fallbackInterpretPrompt(prompt: string, currentProject: MusicProject): AIResponse {
  const lowered = prompt.toLowerCase();
  const actions: MusicAction[] = [];
  const section = detectSection(prompt);
  const trackType = detectTrackType(prompt);
  const genre = detectGenre(prompt);

  if (
    lowered.includes('create') ||
    lowered.includes('make ') ||
    lowered.includes('build ') ||
    lowered.includes('generate')
  ) {
    actions.push({
      type: 'create_song',
      parameters: toJsonRecord({
        genre,
        bpm: detectBpm(prompt, currentProject.bpm),
        key: detectKey(prompt, currentProject.key),
        mood: lowered.includes('emotional') ? 'emotional' : lowered.includes('chill') ? 'chill' : 'focused',
        lengthBars: currentProject.durationBars
      }),
      reasoning: 'The prompt reads like a full song-generation request.'
    });
  }

  if (lowered.includes('tempo') || lowered.includes('bpm')) {
    actions.push({
      type: 'change_tempo',
      parameters: toJsonRecord({ bpm: detectBpm(prompt, currentProject.bpm) }),
      reasoning: 'The prompt explicitly references tempo.'
    });
  }

  if (lowered.includes('key') || lowered.includes('minor') || lowered.includes('major')) {
    actions.push({
      type: 'change_key',
      parameters: toJsonRecord({ key: detectKey(prompt, currentProject.key) }),
      reasoning: 'The prompt implies a key center update.'
    });
  }

  if (lowered.includes('add ') || lowered.includes('bring in')) {
    actions.push({
      type: 'add_instrument',
      parameters: toJsonRecord({
        trackType: trackType ?? 'piano',
        ...(section ? { section } : {})
      }),
      reasoning: 'The prompt asks for an additional instrument layer.'
    });
  }

  if (lowered.includes('punchier') || lowered.includes('more emotional') || lowered.includes('more energy')) {
    actions.push({
      type: 'adjust_track',
      parameters: toJsonRecord({
        trackType: trackType ?? (lowered.includes('punchier') ? 'drums' : 'piano'),
        ...(section ? { section } : {}),
        intensity: lowered.includes('punchier') ? 0.95 : 0.82,
        noteDensity: lowered.includes('punchier') ? 0.88 : 0.68,
        ...(lowered.includes('emotional') ? { register: 'high' } : {})
      }),
      reasoning: 'The prompt requests a musical character change on a track.'
    });
  }

  if (section && (lowered.includes('section') || lowered.includes('chorus') || lowered.includes('verse'))) {
    actions.push({
      type: 'modify_section',
      parameters: toJsonRecord({
        section,
        ...(trackType ? { trackType } : {}),
        intensity: lowered.includes('lift') ? 0.92 : 0.74,
        noteDensity: lowered.includes('less busy') ? 0.4 : 0.62
      }),
      reasoning: 'The prompt targets a specific section.'
    });
  }

  if (actions.length === 0) {
    actions.push({
      type: 'create_song',
      parameters: toJsonRecord({
        genre,
        bpm: detectBpm(prompt, currentProject.bpm),
        key: detectKey(prompt, currentProject.key),
        mood: 'chill',
        lengthBars: currentProject.durationBars
      }),
      reasoning: 'Defaulting to song creation because the prompt describes a musical direction.'
    });
  }

  return {
    provider: 'fallback',
    actions,
    explanation: `Interpreted locally: ${actions.map((action) => action.type.replace('_', ' ')).join(', ')}.`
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
            tracks: currentProject.tracks.map((track) => ({
              name: track.name,
              type: track.type,
              clips: track.midiData?.clips.map((clip) => clip.section) ?? []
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
