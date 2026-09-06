import { describe, expect, it } from 'vitest';

import { PROJECT_VERSION, type AIResponse, type ChatMessage, type MidiNoteEvent, type MusicProject, type Track } from '../src/common/types';
import { getTrackClips } from '../src/common/tracks';
import { applyActionsToProject } from '../src/services/projectComposer';
import {
  appendChatTurn,
  applyFollowUpIntent,
  assistantFailureContent,
  buildFollowUpContext,
  changedTrackNames,
  chatMessagesAfterProjectCommit,
  cloneProjectSnapshot,
  composeInterpreterUserPrompt,
  isAutomaticCapabilityResponse,
  isPersistedChatRole,
  loadingFlagsAreNotChatMessages,
  looksLikeSofterFollowUp,
  meanNoteVelocity,
  resolveFollowUpTrackName,
  restoreProjectFromSnapshot,
  sessionResetChatMessages,
  shouldResetChatOnProjectCommit,
  shouldResetCopilotOnProjectCommit,
  WELCOME_CHAT_MESSAGE_ID,
} from '../src/services/chatSession';

function note(id: string, pitch: number, startTick: number, durationTicks = 480, velocity = 80): MidiNoteEvent {
  return { id, pitch, startTick, durationTicks, velocity, channel: 0 };
}

function track(partial: Partial<Track> & Pick<Track, 'id' | 'name' | 'type'>): Track {
  return {
    color: '#888',
    volume: -4,
    pan: 0,
    muted: false,
    solo: false,
    clips: [],
    midiData: { clips: [] },
    ...partial,
  };
}

function introClip(trackId: string, clipId: string, notes: MidiNoteEvent[]): Track['midiData'] {
  return {
    clips: [
      {
        id: clipId,
        trackId,
        sectionId: 'sec-intro',
        section: 'intro',
        startBar: 1,
        lengthBars: 4,
        length: 4,
        pattern: `${trackId}-intro`,
        notes,
        updatedAt: '2020-01-01T00:00:00.000Z',
      },
    ],
  };
}

function collisionFixture(): MusicProject {
  return {
    version: PROJECT_VERSION,
    id: 'proj-chat',
    name: 'Chat Fixture',
    createdAt: '2020-01-01T00:00:00.000Z',
    updatedAt: '2020-01-01T00:00:00.000Z',
    bpm: 90,
    key: 'A Minor',
    timeSignature: '4/4',
    durationBars: 16,
    arrangement: [
      { id: 'sec-intro', type: 'intro', startBar: 1, length: 4 },
      { id: 'sec-verse', type: 'verse', startBar: 5, length: 8 },
      { id: 'sec-chorus', type: 'chorus', startBar: 13, length: 4 },
    ],
    tracks: [
      track({
        id: 'tr-strings',
        name: 'Strings',
        type: 'strings',
        midiData: introClip('tr-strings', 'clip-strings-intro', [
          note('s1', 57, 0, 1440, 72),
          note('s2', 60, 0, 1440, 70),
        ]),
      }),
      track({
        id: 'tr-drums',
        name: 'Drums',
        type: 'drums',
        volume: 0,
        midiData: introClip('tr-drums', 'clip-drums-intro', [note('d1', 36, 0, 240, 100)]),
      }),
      track({
        id: 'tr-fx',
        name: 'Fx',
        type: 'fx',
        volume: -10,
        midiData: introClip('tr-fx', 'clip-fx-intro', [
          note('fx1', 84, 0, 240, 90),
          note('fx2', 96, 480, 240, 70),
          note('fx3', 84, 1920, 240, 88),
          note('fx4', 72, 3840, 960, 60),
        ]),
      }),
    ],
    metadata: { style: 'lofi', mood: 'chill' },
  };
}

function welcome(): ChatMessage {
  return {
    id: WELCOME_CHAT_MESSAGE_ID,
    role: 'assistant',
    content: 'Welcome to Melodex Studio',
    createdAt: '2020-01-01T00:00:00.000Z',
  };
}

function addStringsSimilarToFx(project: MusicProject): MusicProject {
  return applyActionsToProject(
    project,
    [
      {
        type: 'add_instrument',
        parameters: {
          instrument: 'strings',
          trackType: 'strings',
          trackName: 'Strings',
          section: 'intro',
          referenceTrack: 'Fx',
          relationship: 'match',
          preserveUnrelated: true,
        },
        reasoning: 'Add a new strings layer matching FX in the intro',
      },
    ],
    { userPrompt: 'add a string in the intro similar to the fx', recordHistory: false }
  );
}

function noopMetadataResponse(): AIResponse {
  return {
    actions: [
      {
        type: 'modify_section',
        parameters: { section: 'intro', intensity: 0.4 },
        reasoning: 'Soften the intro',
      },
    ],
    explanation: 'The intro will be made softer.',
    changes: ['metadata updated (no structural changes)'],
    affectedTracks: [],
    affectedBars: [1],
    provider: 'gemini',
  };
}

describe('persistent chat session policy', () => {
  it('does not reset chat or Copilot history on in-session project commit', () => {
    expect(shouldResetChatOnProjectCommit()).toBe(false);
    expect(shouldResetCopilotOnProjectCommit()).toBe(false);
  });

  it('keeps first User → Assistant after a project commit and appends the second User → Assistant', () => {
    let messages = [welcome()];
    messages = appendChatTurn(messages, 'user', 'add a string in the intro similar to the fx');
    messages = chatMessagesAfterProjectCommit(messages);
    messages = appendChatTurn(messages, 'assistant', 'I added Strings 2 in the intro.', {
      affectedTracks: ['Strings 2'],
    });

    expect(messages.map((message) => `${message.role}:${message.content}`)).toEqual([
      'assistant:Welcome to Melodex Studio',
      'user:add a string in the intro similar to the fx',
      'assistant:I added Strings 2 in the intro.',
    ]);

    messages = appendChatTurn(messages, 'user', 'make those strings softer');
    messages = chatMessagesAfterProjectCommit(messages);
    messages = appendChatTurn(messages, 'assistant', 'Making Strings 2 softer.', {
      affectedTracks: ['Strings 2'],
    });

    expect(messages.filter((message) => message.role === 'user')).toHaveLength(2);
    expect(messages.at(-2)?.content).toBe('make those strings softer');
    expect(messages.at(-1)?.content).toBe('Making Strings 2 softer.');
    expect(messages.filter((message) => message.role === 'user' && message.content === 'add a string in the intro similar to the fx')).toHaveLength(1);
  });

  it('resets to welcome on new/open/logout session boundaries', () => {
    const messages = appendChatTurn([welcome()], 'user', 'add a string in the intro similar to the fx');
    const reset = sessionResetChatMessages([welcome()]);
    expect(reset).toHaveLength(1);
    expect(reset[0]?.id).toBe(WELCOME_CHAT_MESSAGE_ID);
    expect(messages).not.toEqual(reset);
  });

  it('failed generation preserves the full conversation and leaves the project unchanged', () => {
    const project = collisionFixture();
    const snapshot = cloneProjectSnapshot(project);
    const mutated = { ...project, bpm: 40, name: 'should-not-stick' };
    const restored = restoreProjectFromSnapshot(snapshot);
    expect(restored).toEqual(snapshot);
    expect(restored).not.toEqual(mutated);

    let messages = appendChatTurn([welcome()], 'user', 'add a string in the intro similar to the fx');
    messages = appendChatTurn(messages, 'assistant', assistantFailureContent('Generation failed.'));
    expect(messages).toHaveLength(3);
    expect(messages[1]?.role).toBe('user');
    expect(messages[2]?.content).toContain('Generation failed.');
    expect(messages[2]?.content).toContain('Nothing was changed in your project.');
    expect(isAutomaticCapabilityResponse(messages[2]!.content)).toBe(false);
  });

  it('never treats loading state as a ChatMessage', () => {
    expect(isPersistedChatRole('user')).toBe(true);
    expect(isPersistedChatRole('assistant')).toBe(true);
    expect(loadingFlagsAreNotChatMessages({ isGenerating: true, generationStage: 'interpreting' })).toBe(true);
    const thinking = 'Thinking…';
    const messages = appendChatTurn([welcome()], 'user', 'add a string in the intro similar to the fx');
    expect(messages.every((message) => message.content !== thinking)).toBe(true);
    expect(messages.some((message) => message.role === 'user' || message.role === 'assistant')).toBe(true);
  });

  it('project mutation never resets chat', () => {
    const messages = appendChatTurn([welcome()], 'user', 'add a string in the intro similar to the fx');
    expect(chatMessagesAfterProjectCommit(messages)).toBe(messages);
    expect(chatMessagesAfterProjectCommit(messages)[1]?.role).toBe('user');
  });

  it('does not replace the assistant response with an automatic capability blurb', () => {
    const explanation = 'Making Strings 2 softer.';
    expect(isAutomaticCapabilityResponse(explanation)).toBe(false);
    expect(isAutomaticCapabilityResponse(assistantFailureContent('MIDI generation failed'))).toBe(false);
    expect(isAutomaticCapabilityResponse('Here is what I can do from chat:\n• Create')).toBe(true);
  });
});

describe('compact follow-up context and Strings 2 resolution', () => {
  it('keeps interpreter context structured rather than dumping a chat blob', () => {
    const messages = appendChatTurn(
      appendChatTurn(
        appendChatTurn([welcome()], 'user', 'add a string in the intro similar to the fx'),
        'assistant',
        'I added Strings 2 matching the FX gesture.',
        { affectedTracks: ['Strings 2'] }
      ),
      'user',
      'make those strings softer'
    );
    const followUp = buildFollowUpContext(messages, 'make those strings softer');
    expect(followUp.lastAffectedTracks).toEqual(['Strings 2']);
    expect(followUp.recentTurns).toEqual([
      { role: 'user', content: 'add a string in the intro similar to the fx' },
      { role: 'assistant', content: 'I added Strings 2 matching the FX gesture.' },
    ]);
    const composed = composeInterpreterUserPrompt('make those strings softer', followUp);
    expect(composed).toContain('HISTORY (already applied to the current project)');
    expect(composed).toContain('lastAffectedTracks: Strings 2');
    expect(composed).toContain('recentTurns:');
    expect(composed).toContain('Current user request:\nmake those strings softer');
    expect(composed.match(/^- user:/gm)?.length ?? 0).toBeLessThanOrEqual(1);
  });

  it('first prompt creates Strings 2; "those strings" resolves to Strings 2 and actually modifies that track', () => {
    const firstPrompt = 'add a string in the intro similar to the fx';
    const secondPrompt = 'make those strings softer';
    const before = collisionFixture();
    const afterAdd = addStringsSimilarToFx(before);
    const strings2 = afterAdd.tracks.find((entry) => entry.name === 'Strings 2');
    const originalStrings = afterAdd.tracks.find((entry) => entry.id === 'tr-strings');
    expect(strings2).toBeDefined();
    expect(originalStrings?.name).toBe('Strings');
    expect(getTrackClips(strings2!).flatMap((clip) => clip.notes).length).toBeGreaterThan(0);

    const beforeVolume = strings2!.volume;
    const beforeVelocity = meanNoteVelocity(strings2);
    const beforeOriginalVolume = originalStrings!.volume;
    const beforeOriginalVelocity = meanNoteVelocity(originalStrings);

    let messages = appendChatTurn([welcome()], 'user', firstPrompt);
    messages = appendChatTurn(messages, 'assistant', 'I added Strings 2 in the intro.', {
      affectedTracks: changedTrackNames(before, afterAdd),
    });
    expect(messages[2]?.affectedTracks).toContain('Strings 2');
    messages = appendChatTurn(messages, 'user', secondPrompt);

    const followUp = buildFollowUpContext(messages, secondPrompt);
    expect(resolveFollowUpTrackName(secondPrompt, afterAdd, followUp.lastAffectedTracks)).toBe('Strings 2');
    expect(looksLikeSofterFollowUp(secondPrompt)).toBe(true);

    const resolved = applyFollowUpIntent(secondPrompt, afterAdd, followUp, noopMetadataResponse());
    expect(resolved.actions).toHaveLength(1);
    expect(resolved.actions[0]?.type).toBe('adjust_track');
    expect(resolved.actions[0]?.parameters.trackName).toBe('Strings 2');
    expect(resolved.explanation).toBe('The intro will be made softer.');
    expect(isAutomaticCapabilityResponse(resolved.explanation)).toBe(false);

    const afterSoft = applyActionsToProject(afterAdd, resolved.actions, {
      userPrompt: secondPrompt,
      recordHistory: false,
    });
    const softer = afterSoft.tracks.find((entry) => entry.name === 'Strings 2');
    const untouchedOriginal = afterSoft.tracks.find((entry) => entry.id === 'tr-strings');
    expect(softer).toBeDefined();
    expect(softer!.volume).toBeLessThan(beforeVolume);
    expect(meanNoteVelocity(softer)).toBeLessThan(beforeVelocity);
    expect(untouchedOriginal!.volume).toBe(beforeOriginalVolume);
    expect(meanNoteVelocity(untouchedOriginal)).toBe(beforeOriginalVelocity);
    expect(JSON.stringify(softer)).not.toBe(JSON.stringify(strings2));
  });
});
