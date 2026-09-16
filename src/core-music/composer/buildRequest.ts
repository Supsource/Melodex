import type { ExistingTrackRef, MusicPlanCompileInput } from '../bridge/compileMusicPlan';
import { compileMusicPlanToSongIntent } from '../bridge/compileMusicPlan';
import { composerTrackForRole } from './compile';
import type { ComposerRequest, ComposerSectionSpec, ComposerTrackId } from './types';

const MAX_COMPOSER_SECTIONS = 4;
const MAX_COMPOSER_BARS = 32;

export interface BuildComposerRequestInput {
  userPrompt: string;
  musicPlan: MusicPlanCompileInput;
  constraints?: string[] | undefined;
  preserve?: string[] | undefined;
  change?: string[] | undefined;
  existingTracks?: ExistingTrackRef[] | undefined;
}

/** Section ids match compileMusicPlanToSongIntent (`ai-${section}-${index}`). */
export function buildComposerRequest(input: BuildComposerRequestInput): ComposerRequest {
  const intent = compileMusicPlanToSongIntent(input.musicPlan, 1, input.existingTracks);
  const sections: ComposerSectionSpec[] = [];
  let barsUsed = 0;
  for (const section of intent.sections) {
    if (sections.length >= MAX_COMPOSER_SECTIONS) break;
    if (barsUsed + section.length > MAX_COMPOSER_BARS && sections.length > 0) break;
    sections.push({
      id: section.id,
      name: section.type,
      order: section.index,
      startBar: section.startBar,
      bars: section.length,
    });
    barsUsed += section.length;
  }

  const tracks: Array<{ role: ComposerTrackId; trackId: string }> = [];
  const seen = new Set<ComposerTrackId>();
  for (const role of intent.instrumentRoles) {
    const track = composerTrackForRole(role.role);
    if (!track || seen.has(track)) continue;
    seen.add(track);
    tracks.push({ role: track, trackId: role.trackId });
  }

  const timeSignature = `${intent.timeSignature[0]}/${intent.timeSignature[1]}`;
  const request: ComposerRequest = {
    userPrompt: input.userPrompt,
    compositionMode: 'llm_composed',
    tempo: intent.tempo,
    key: intent.key,
    timeSignature,
    sections,
    tracks,
  };
  if (input.musicPlan.harmony.progression.length > 0) {
    request.harmony = { progression: [...input.musicPlan.harmony.progression] };
  }
  if (input.constraints && input.constraints.length > 0) request.constraints = input.constraints;
  if (input.preserve && input.preserve.length > 0) request.preserve = input.preserve;
  if (input.change && input.change.length > 0) request.change = input.change;
  return request;
}

export function composerUserMessage(request: ComposerRequest, musicPlan: unknown): string {
  return JSON.stringify(
    {
      task: 'Return a ComposerScore JSON object for this request. No other text.',
      userPrompt: request.userPrompt,
      tempo: request.tempo,
      key: request.key,
      timeSignature: request.timeSignature,
      sections: request.sections,
      tracks: request.tracks,
      musicPlan,
      harmony: request.harmony ?? null,
      constraints: request.constraints ?? [],
      preserve: request.preserve ?? [],
      change: request.change ?? [],
    },
    null,
    2,
  );
}
