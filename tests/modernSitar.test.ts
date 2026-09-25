import { describe, expect, it } from 'vitest';

import { PROJECT_VERSION, type AIResponse, type ClipExpressiveEvent, type JsonValue, type MusicProject, type Track } from '../src/common/types';
import { defaultInstrumentForTrackType } from '../src/common/audio';
import { getInstrumentDefinition } from '../src/audio/instruments/instrumentRegistry';
import { getInstrumentById } from '../src/music/instrumentRegistry';
import { getChordTones, getScalePitchClasses, parseProjectKey } from '../src/music/harmonicContext';
import {
  generateSitarMelody,
  isSitarTrack,
  resolveSitarStyle,
  SITAR_GM_PROGRAM,
  SITAR_INSTRUMENT_ID,
  SITAR_MIDI_MAX,
  type SitarStyleId,
} from '../src/music/generators/sitar';
import { resolveTrackReferenceFromParameters, inferTrackRole, resolveTrackTarget } from '../src/musicEngine/trackReference';
import { buildSongIntent } from '../src/core-music/song-brain/SongBrain';
import { generateClipsForProjectTrack } from '../src/core-music/bridge/generationService';
import { enforceInstrumentIntent } from '../src/services/aiInterpreter';
import { executeAIPlan } from '../src/services/aiPlan';
import { applyMixToProject } from '../src/services/mixBrain/applier';
import { routeUserCommand } from '../src/services/aiCommandRouter';
import { runLocalAiCommand } from '../src/services/aiLocalCommandRunner';
import { getTrackClips } from '../src/common/tracks';
import { mergeProposalConstraints, mergeUiSelectionIntoProposal, previewMusicalEdit } from '../src/music-ops/pipeline';
import { buildProposalCardSummary } from '../src/music-ops/proposalSummary';
import type { MusicalEditProposal, MusicalMutation } from '../src/music-ops/types';

function emptyResponse(): AIResponse {
  return {
    actions: [],
    explanation: 'ok',
    changes: [],
    affectedTracks: [],
    affectedBars: [],
    provider: 'anthropic',
    model: 'test',
  };
}

function stubClip(trackId: string, sectionId: string, section: Track['clips'][number]['section'], startBar: number, pitch: number) {
  return {
    id: `${trackId}-${sectionId}`,
    trackId,
    sectionId,
    section,
    startBar,
    lengthBars: 4,
    pattern: 'stub',
    notes: [{ id: `${trackId}-n`, pitch, startTick: 0, durationTicks: 240, velocity: 80, channel: 0 }],
  };
}

function baseProject(overrides: Partial<MusicProject> = {}): MusicProject {
  const now = '2026-01-01T00:00:00.000Z';
  const arrangement = [
    { id: 'sec-intro', type: 'intro' as const, startBar: 1, length: 4 },
    { id: 'sec-verse', type: 'verse' as const, startBar: 5, length: 8 },
    { id: 'sec-chorus', type: 'chorus' as const, startBar: 13, length: 8 },
  ];
  const project: MusicProject = {
    version: PROJECT_VERSION,
    id: 'sitar-project',
    name: 'Sitar Test',
    createdAt: now,
    updatedAt: now,
    bpm: 90,
    key: 'A minor',
    timeSignature: '4/4',
    durationBars: 20,
    tracks: [
      {
        id: 'tr-drums',
        name: 'Drums',
        type: 'drums',
        color: '#9a8678',
        volume: -8,
        pan: 0,
        muted: false,
        solo: false,
        clips: [stubClip('tr-drums', 'sec-verse', 'verse', 5, 36)],
        instrumentId: 'trapKit',
      },
      {
        id: 'tr-bass',
        name: '808',
        type: 'bass',
        color: '#6b87a8',
        volume: -5,
        pan: 0,
        muted: false,
        solo: false,
        clips: [stubClip('tr-bass', 'sec-verse', 'verse', 5, 36)],
        instrumentId: '808Bass',
      },
    ],
    arrangement,
    metadata: { style: 'hiphop', mood: 'chill' },
    ...overrides,
  };
  if (!project.metadata.coreMusicIntent) {
    const intent = buildSongIntent({
      tempo: project.bpm,
      key: project.key,
      genre: 'hiphop',
      mood: 'chill',
      seed: 21,
      durationBars: project.durationBars,
      explicitProgression: ['Am', 'F', 'C', 'G'],
    });
    project.metadata = {
      ...project.metadata,
      coreMusicIntent: {
        ...intent,
        sections: project.arrangement.map((section, index) => {
          const proto = intent.sections.find((entry) => entry.type === section.type) ?? intent.sections[0]!;
          return { ...proto, id: section.id, type: section.type, index, startBar: section.startBar, length: section.length };
        }),
      } as unknown as JsonValue,
    };
  }
  return project;
}

function sitarTrack(id = 'tr-sitar'): Track {
  return {
    id,
    name: 'Sitar',
    type: 'sitar',
    role: 'lead',
    color: '#968772',
    volume: -9,
    pan: 0.1,
    muted: false,
    solo: false,
    clips: [],
    instrumentId: SITAR_INSTRUMENT_ID,
    gmProgram: SITAR_GM_PROGRAM,
  };
}

function pitchClass(midi: number): number {
  return ((midi % 12) + 12) % 12;
}

describe('modern sitar', () => {
  it('registers sitar as GM 104 in audio and music registries', () => {
    const audio = getInstrumentDefinition('sitar');
    const music = getInstrumentById('sitar');
    expect(audio?.programNumber).toBe(104);
    expect(audio?.id).toBe('sitar');
    expect(music?.instrumentId).toBe('sitar');
    expect(music?.id).toBe('sitar');
  });

  it('resolves add-sitar AI intent to instrument identity sitar, not lead', () => {
    const response = enforceInstrumentIntent('add a smooth sitar melody', baseProject(), emptyResponse());
    const add = response.actions.find((action) => action.type === 'add_instrument');
    expect(add).toBeDefined();
    expect(add?.parameters.instrument).toBe('sitar');
    expect(add?.parameters.instrumentHint).toBe('sitar');
    expect(add?.parameters.trackType).toBe('sitar');
    expect(add?.parameters.role).toBe('lead');
  });

  it('keeps generated pitches in key besides sparse approach notes', () => {
    const result = generateSitarMelody({
      key: 'A minor',
      chords: ['Am', 'F', 'C', 'G'],
      sectionType: 'verse',
      genre: 'hiphop',
      mood: 'chill',
      bars: 8,
      seed: 'key-check',
      profileId: 'modern_rap_sitar',
    });
    const parsed = parseProjectKey('A minor');
    const scale = getScalePitchClasses(parsed.tonic, 'minor');
    const structural = result.notes.filter((note) => note.articulation !== 'ghost');
    const inScale = structural.filter((note) => scale.includes(pitchClass(note.pitch)));
    expect(structural.length).toBeGreaterThan(0);
    expect(inScale.length / structural.length).toBeGreaterThanOrEqual(0.8);
  });

  it('prefers chord tones on strong beats', () => {
    const chords = ['Am', 'F', 'C', 'G'];
    const result = generateSitarMelody({
      key: 'A minor',
      chords,
      sectionType: 'chorus',
      genre: 'hiphop',
      mood: 'energetic',
      bars: 8,
      seed: 'chord-check',
      profileId: 'modern_rap_sitar',
    });
    const parsed = parseProjectKey('A minor');
    const strong = result.notes.filter((note) => Math.abs(note.startBeat % 1) < 0.12 && note.articulation !== 'ghost');
    expect(strong.length).toBeGreaterThan(0);
    const chordHits = strong.filter((note) => {
      const bar = Math.floor(note.startBeat / 4);
      const symbol = chords[bar % chords.length] ?? 'Am';
      return getChordTones(symbol, parsed.tonic, parsed.isMinor).includes(pitchClass(note.pitch));
    });
    expect(chordHits.length / strong.length).toBeGreaterThanOrEqual(0.55);
  });

  it('keeps notes in a valid sitar MIDI range', () => {
    const result = generateSitarMelody({
      key: 'A minor',
      chords: ['Am', 'Em'],
      sectionType: 'verse',
      genre: 'hiphop',
      bars: 8,
      seed: 'range-check',
      profileId: 'dark_trap_sitar',
    });
    expect(result.notes.length).toBeGreaterThan(0);
    for (const note of result.notes) {
      expect(note.pitch).toBeGreaterThanOrEqual(52);
      expect(note.pitch).toBeLessThanOrEqual(SITAR_MIDI_MAX);
      expect(note.pitch).toBeGreaterThanOrEqual(0);
      expect(note.pitch).toBeLessThanOrEqual(127);
    }
  });

  it('keeps density inside the active profile and denser in chorus than verse', () => {
    const verse = generateSitarMelody({
      key: 'A minor',
      chords: ['Am', 'F'],
      sectionType: 'verse',
      genre: 'hiphop',
      bars: 8,
      seed: 'density-same',
      profileId: 'modern_rap_sitar',
    });
    const chorus = generateSitarMelody({
      key: 'A minor',
      chords: ['Am', 'F'],
      sectionType: 'chorus',
      genre: 'hiphop',
      bars: 8,
      seed: 'density-same',
      profileId: 'modern_rap_sitar',
    });
    const verseRate = verse.notes.length / 8;
    const chorusRate = chorus.notes.length / 8;
    expect(verseRate).toBeGreaterThanOrEqual(0.25);
    expect(verseRate).toBeLessThanOrEqual(3.2);
    expect(chorusRate).toBeGreaterThanOrEqual(verseRate);
  });

  it('produces different phrase characteristics per style profile', () => {
    const ids: SitarStyleId[] = [
      'modern_rap_sitar',
      'dark_trap_sitar',
      'melodic_rap_sitar',
      'punjabi_hiphop_sitar',
      'lofi_sitar',
    ];
    const dumps = ids.map((profileId) => JSON.stringify(generateSitarMelody({
      key: 'A minor',
      chords: ['Am', 'F', 'C', 'G'],
      sectionType: 'verse',
      genre: 'hiphop',
      bars: 8,
      seed: 'profile-compare',
      profileId,
    }).notes.map((note) => [note.pitch, Number(note.startBeat.toFixed(3)), note.velocity])));
    expect(new Set(dumps).size).toBeGreaterThanOrEqual(4);
    expect(resolveSitarStyle('hiphop', 'dark', 140, 'dark trap sitar').id).toBe('dark_trap_sitar');
    expect(resolveSitarStyle('lofi', 'chill', 85, 'dusty sitar').id).toBe('lofi_sitar');
    expect(resolveSitarStyle('hiphop', 'emotional', 90, 'catchy sitar hook').id).toBe('melodic_rap_sitar');
    expect(resolveSitarStyle('hiphop', 'energetic', 96, 'punjabi rap sitar').id).toBe('punjabi_hiphop_sitar');
  });

  it('only regenerates the requested sitar section', () => {
    const track = sitarTrack();
    const project = baseProject({ tracks: [...baseProject().tracks, track] });
    const intent = project.metadata.coreMusicIntent as unknown as Parameters<typeof generateClipsForProjectTrack>[0]['intent'];
    const verse = project.arrangement.find((section) => section.id === 'sec-verse')!;
    const chorus = project.arrangement.find((section) => section.id === 'sec-chorus')!;
    const verseFirst = generateClipsForProjectTrack({ intent, track, section: verse, seed: 'sec-a' });
    const chorusFirst = generateClipsForProjectTrack({ intent, track, section: chorus, seed: 'sec-a' });
    const chorusSecond = generateClipsForProjectTrack({ intent, track, section: chorus, seed: 'sec-b' });
    const verseSecond = generateClipsForProjectTrack({ intent, track, section: verse, seed: 'sec-a' });
    expect(verseFirst[0]?.notes).toEqual(verseSecond[0]?.notes);
    expect(JSON.stringify(chorusSecond[0]?.notes)).not.toBe(JSON.stringify(chorusFirst[0]?.notes));
  });

  it('does not let generic lead instantiate sitar', () => {
    expect(defaultInstrumentForTrackType('lead')).toBe('lead_bell');
    const lead = enforceInstrumentIntent('add a lead', baseProject(), emptyResponse());
    const addLead = lead.actions.find((action) => action.type === 'add_instrument');
    expect(addLead?.parameters.instrumentHint).not.toBe('sitar');
    expect(addLead?.parameters.trackType).not.toBe('sitar');
    expect(defaultInstrumentForTrackType('sitar')).toBe('sitar');
  });

  it('is deterministic for the same seed and varies with a new token', () => {
    const context = {
      key: 'A minor',
      chords: ['Am', 'F', 'C', 'G'],
      sectionType: 'verse',
      genre: 'hiphop',
      mood: 'chill',
      bars: 8,
      profileId: 'modern_rap_sitar' as const,
    };
    const a = generateSitarMelody({ ...context, seed: 'same-seed' });
    const b = generateSitarMelody({ ...context, seed: 'same-seed' });
    const c = generateSitarMelody({ ...context, seed: 'other-seed' });
    expect(a.notes).toEqual(b.notes);
    expect(a.notes).not.toEqual(c.notes);
  });

  it('survives the AI → project → generation pipeline with GM 104 identity', () => {
    const prompt = 'add a smooth sitar melody';
    const interpreted = enforceInstrumentIntent(prompt, baseProject(), emptyResponse());
    const executed = executeAIPlan(baseProject(), interpreted.actions, {
      userPrompt: prompt,
      recordHistory: false,
    });
    const sitar = executed.project.tracks.find((track) => isSitarTrack(track));
    expect(sitar).toBeDefined();
    expect(sitar?.instrumentId).toBe(SITAR_INSTRUMENT_ID);
    expect(sitar?.type).toBe('sitar');
    expect(sitar?.gmProgram).toBe(SITAR_GM_PROGRAM);
    expect(sitar?.name.toLowerCase()).toContain('sitar');
    const noteCount = getTrackClips(sitar!).reduce((sum, clip) => sum + (clip.notes?.length ?? 0), 0);
    expect(noteCount).toBeGreaterThan(0);
    const mixed = applyMixToProject(executed.project, { genre: 'hiphop' });
    const mixedSitar = mixed.tracks.find((track) => isSitarTrack(track));
    const kinds = (mixedSitar?.insertFx ?? []).map((slot) => slot.kind);
    expect(kinds).toEqual(expect.arrayContaining(['eq', 'distortion', 'delay']));
    expect(defaultInstrumentForTrackType('lead')).toBe('lead_bell');
  });

  it('removes a sitar track when asked', async () => {
    const project = baseProject({ tracks: [...baseProject().tracks, sitarTrack()] });
    const routed = routeUserCommand('remove the sitar', project);
    expect(routed.kind).toBe('remove_track');
    if (routed.kind !== 'remove_track') return;
    const result = await runLocalAiCommand(routed, project, 'remove the sitar');
    expect(result.project.tracks.some((track) => isSitarTrack(track))).toBe(false);
  });

  it('round-trips optional clip expressiveEvents without requiring playback support', () => {
    const generated = generateSitarMelody({
      key: 'A minor',
      chords: ['Am', 'F'],
      sectionType: 'chorus',
      genre: 'hiphop',
      bars: 8,
      seed: 'expressive-check',
      profileId: 'punjabi_hiphop_sitar',
    });
    const events: ClipExpressiveEvent[] = generated.expressiveEvents.length > 0
      ? generated.expressiveEvents.map((event) => ({
        type: 'pitch_bend',
        startTick: Math.max(0, Math.round(event.startBeat * 120)),
        durationTicks: Math.max(1, Math.round(event.durationBeats * 120)),
        fromPitch: event.fromPitch,
        toPitch: event.toPitch,
      }))
      : [{ type: 'pitch_bend', startTick: 240, durationTicks: 60, fromPitch: 64, toPitch: 67 }];
    const roundTrip = JSON.parse(JSON.stringify({ expressiveEvents: events })) as { expressiveEvents: ClipExpressiveEvent[] };
    expect(roundTrip.expressiveEvents[0]?.type).toBe('pitch_bend');
    expect(roundTrip.expressiveEvents[0]?.fromPitch).toBeDefined();
  });

  /**
   * DAW listen / export checklist (Studio, not playground):
   * 1. Add sitar on an existing beat; confirm patch is SoundFont GM 104, not lead_bell.
   * 2. Solo vs 808 — sitar should sit above ~C3 and leave the sub alone.
   * 3. Verse vs chorus — chorus is hookier, intro/outro stay sparse.
   * 4. Export WAV and confirm GM 104 timbre. If harsh, tune EQ/velocity/register only.
   * 5. MIDI export program number remains 104. Pitch-bend events are stored, not rendered yet.
   */
  it('resolves conceptual A–E style examples to distinct profiles', () => {
    const examples: Array<{ label: string; bpm: number; genre: string; mood: string; prompt: string; profile: SitarStyleId }> = [
      { label: 'A', bpm: 85, genre: 'hiphop', mood: 'dark', prompt: 'dark rap subtle sitar', profile: 'dark_trap_sitar' },
      { label: 'B', bpm: 140, genre: 'hiphop', mood: 'energetic', prompt: 'trap beat with sitar', profile: 'dark_trap_sitar' },
      { label: 'C', bpm: 90, genre: 'hiphop', mood: 'emotional', prompt: 'melodic rap catchy sitar hook', profile: 'melodic_rap_sitar' },
      { label: 'D', bpm: 96, genre: 'hiphop', mood: 'energetic', prompt: 'Punjabi hip hop with smooth sitar', profile: 'punjabi_hiphop_sitar' },
      { label: 'E', bpm: 85, genre: 'lofi', mood: 'chill', prompt: 'lofi beat with dusty sitar', profile: 'lofi_sitar' },
    ];
    for (const example of examples) {
      expect(resolveSitarStyle(example.genre, example.mood, example.bpm, example.prompt).id, example.label).toBe(example.profile);
      const phrase = generateSitarMelody({
        key: 'A minor',
        chords: ['Am', 'F', 'C', 'G'],
        sectionType: 'verse',
        genre: example.genre,
        mood: example.mood,
        bpm: example.bpm,
        bars: 8,
        seed: `fixture-${example.label}`,
        prompt: example.prompt,
      });
      expect(phrase.profileId).toBe(example.profile);
      expect(phrase.notes.length).toBeGreaterThan(0);
    }
  });
});

describe('sitar track reference', () => {
  it('resolves sitar hook to sitar identity, not generic lead', () => {
    const resolved = resolveTrackReferenceFromParameters({ instrument: 'sitar hook' });
    expect(resolved.trackType).toBe('sitar');
    expect(resolved.instrumentHint).toBe('sitar');
  });

  it.each([
    'sitar',
    'sitar melody',
    'sitar hook',
    'add a smooth sitar melody',
  ])('keeps instrument identity sitar for %s', (source) => {
    expect(inferTrackRole(source)).toEqual({ trackType: 'sitar', name: 'Sitar' });
    const fromName = resolveTrackReferenceFromParameters({ trackName: source });
    expect(fromName.trackType).toBe('sitar');
    expect(fromName.instrumentHint).toBe('sitar');
    expect(fromName.displayName).toBe('Sitar');
    const fromHint = resolveTrackTarget({ type: 'lead', instrumentHint: 'sitar' });
    expect(fromHint.trackType).toBe('sitar');
    expect(fromHint.instrumentHint).toBe('sitar');
  });
});

function leakedLeadProposal(overrides: Partial<MusicalEditProposal> = {}): MusicalEditProposal {
  return {
    explanation: 'Adding a smooth sitar melody track to complement the dark melodic rap beat',
    intent: 'add sitar melody',
    scope: {},
    constraints: [],
    changes: [{
      kind: 'generatePattern',
      targetMode: 'create',
      trackType: 'lead',
      trackName: 'Lead',
      patternType: 'ostinato',
      barRange: { startBar: 1, endBar: 21 },
    }],
    ...overrides,
  };
}

function keepWouldRejectMissingTrack(before: MusicProject, mutations: MusicalMutation[], proposed: MusicProject): boolean {
  return mutations.some((mutation) => {
    if (!('trackId' in mutation) || typeof mutation.trackId !== 'string') {
      return false;
    }
    const existsBefore = before.tracks.some((track) => track.id === mutation.trackId);
    const creating = mutation.type === 'addTrack'
      || (mutation.type === 'generatePattern' && Boolean(mutation.createTrack))
      || (!existsBefore && proposed.tracks.some((track) => track.id === mutation.trackId));
    return !creating && !existsBefore;
  });
}

describe('studio sitar proposal path', () => {
  const prompt = 'add a smooth sitar melody';

  function studioProject(): MusicProject {
    const project = baseProject({
      tracks: [
        ...baseProject().tracks,
        {
          id: 'tr-kalimba',
          name: 'Kalimba',
          type: 'lead',
          role: 'lead',
          color: '#c4a574',
          volume: -8,
          pan: 0.1,
          muted: false,
          solo: false,
          clips: [stubClip('tr-kalimba', 'sec-verse', 'verse', 5, 72)],
          instrumentId: 'lead_bell',
        },
      ],
    });
    return project;
  }

  it('rewrites a leaked lead proposal into a real Sitar add and does not touch lead_bell', () => {
    const project = studioProject();
    const previousLeadBellCount = project.tracks.filter((track) => track.instrumentId === 'lead_bell').length;
    const leaked = leakedLeadProposal({
      changes: [
        {
          kind: 'generatePattern',
          targetMode: 'create',
          trackType: 'lead',
          trackName: 'Lead',
          patternType: 'ostinato',
          barRange: { startBar: 1, endBar: 21 },
        },
        {
          kind: 'setInstrumentation',
          trackId: 'ghost-lead-from-previous-song',
          instrumentId: 'lead_bell',
        },
      ],
    });
    const withSelection = mergeUiSelectionIntoProposal(
      prompt,
      mergeProposalConstraints(prompt, project, leaked),
      { project, selectedTrackId: 'tr-kalimba' }
    );
    const preview = previewMusicalEdit(project, withSelection, prompt);
    expect(preview.status).toBe('preview');
    expect(preview.compileError).toBeUndefined();

    const action = preview.proposal.changes[0];
    expect(action).toMatchObject({
      kind: 'generatePattern',
      targetMode: 'create',
      trackType: 'sitar',
      trackName: 'Sitar',
      instrumentId: 'sitar',
    });
    expect(preview.proposal.changes.some((change) => change.trackId === 'ghost-lead-from-previous-song')).toBe(false);
    expect(preview.proposal.changes.some((change) => change.trackId === 'tr-kalimba')).toBe(false);

    const create = preview.mutations.find((mutation) => mutation.type === 'generatePattern');
    expect(create?.type).toBe('generatePattern');
    if (create?.type !== 'generatePattern') return;
    expect(create.createTrack).toMatchObject({
      name: 'Sitar',
      trackType: 'sitar',
      instrumentId: 'sitar',
      role: 'lead',
    });

    const proposed = preview.proposedProject;
    const sitar = proposed.tracks.find((track) => track.instrumentId === 'sitar');
    expect(sitar).toBeDefined();
    expect(sitar?.type).toBe('sitar');
    expect(sitar?.role).toBe('lead');
    expect(sitar?.name).toBe('Sitar');
    expect(sitar?.gmProgram).toBe(104);
    expect(proposed.tracks.filter((track) => track.instrumentId === 'lead_bell')).toHaveLength(previousLeadBellCount);
    expect(proposed.tracks.some((track) => track.name === 'Lead' && track.type === 'lead' && track.id !== 'tr-kalimba')).toBe(false);
    expect(keepWouldRejectMissingTrack(project, preview.mutations, proposed)).toBe(false);

    const summary = buildProposalCardSummary(
      project,
      proposed,
      preview.proposal,
      preview.mutations,
      preview.affected,
      prompt
    );
    expect(summary.changing.some((item) => item.trackName === 'Sitar' && /added musical layer/i.test(item.description))).toBe(true);
    expect(summary.changing.some((item) => item.trackName === 'Lead')).toBe(false);
  });

  it('modifies the existing Sitar for catchy chorus and less busy follow-ups', () => {
    const project = studioProject();
    const added = previewMusicalEdit(
      project,
      mergeProposalConstraints(prompt, project, leakedLeadProposal()),
      prompt
    ).proposedProject;
    const sitarId = added.tracks.find((track) => track.instrumentId === 'sitar')!.id;

    const catchyPrompt = 'make the sitar more catchy in the chorus';
    const catchy = previewMusicalEdit(
      added,
      mergeProposalConstraints(catchyPrompt, added, {
        explanation: 'Make the lead busier',
        intent: 'busier lead',
        scope: {},
        constraints: [],
        changes: [{ kind: 'changeDensity', density: 'busier', trackId: 'tr-kalimba', barRange: { startBar: 1, endBar: 21 } }],
      }),
      catchyPrompt
    );
    expect(catchy.status).toBe('preview');
    expect(catchy.proposal.changes).toEqual([
      expect.objectContaining({
        trackId: sitarId,
        trackType: 'sitar',
        instrumentId: 'sitar',
      }),
    ]);
    expect(catchy.proposal.changes[0]?.barRange).toEqual({ startBar: 13, endBar: 21 });
    expect(catchy.mutations.every((mutation) => !('trackId' in mutation) || mutation.trackId === sitarId)).toBe(true);

    const bareSection = previewMusicalEdit(
      added,
      mergeProposalConstraints(catchyPrompt, added, {
        explanation: 'Make the sitar catchier in the chorus',
        intent: 'catchy sitar chorus',
        scope: { sectionTypes: ['chorus'] },
        constraints: [{ type: 'ONLY_CHANGE_SECTION' }],
        changes: [{
          kind: 'generatePattern',
          targetMode: 'reuse',
          trackId: 'tr-kalimba',
          trackType: 'lead',
        }],
      }),
      catchyPrompt
    );
    expect(bareSection.status).toBe('preview');
    expect(bareSection.verification.some((row) => row.status === 'FAILED')).toBe(false);
    expect(bareSection.proposal.changes[0]).toMatchObject({
      trackId: sitarId,
      trackType: 'sitar',
      barRange: { startBar: 13, endBar: 21 },
    });
    const chorusGuard = bareSection.proposal.constraints.find((constraint) => (
      constraint.type === 'ONLY_CHANGE_BARS' || constraint.type === 'ONLY_CHANGE_SECTION'
    ));
    expect(chorusGuard?.barRange).toEqual({ startBar: 13, endBar: 21 });

    const busyPrompt = 'make the sitar less busy';
    const quieter = previewMusicalEdit(
      added,
      mergeProposalConstraints(busyPrompt, added, {
        explanation: 'Thin the lead',
        intent: 'sparser lead',
        scope: {},
        constraints: [],
        changes: [{ kind: 'changeDensity', density: 'sparser', trackId: 'tr-kalimba' }],
      }),
      busyPrompt
    );
    expect(quieter.proposal.changes[0]).toMatchObject({
      kind: 'generatePattern',
      targetMode: 'reuse',
      trackId: sitarId,
      instrumentId: 'sitar',
      trackType: 'sitar',
    });
  });

  it('replaces the current lead with Sitar instead of creating a second Lead', () => {
    const project = studioProject();
    const previousLeadBellCount = project.tracks.filter((track) => track.instrumentId === 'lead_bell').length;
    const replacePrompt = 'replace the lead with sitar';
    const preview = previewMusicalEdit(
      project,
      mergeProposalConstraints(replacePrompt, project, leakedLeadProposal()),
      replacePrompt
    );
    expect(preview.proposal.changes.some((change) => change.kind === 'removeTrack' && change.trackId === 'tr-kalimba')).toBe(true);
    const created = preview.proposedProject.tracks.find((track) => track.instrumentId === 'sitar');
    expect(created?.name).toBe('Sitar');
    expect(created?.type).toBe('sitar');
    expect(preview.proposedProject.tracks.some((track) => track.id === 'tr-kalimba')).toBe(false);
    expect(preview.proposedProject.tracks.filter((track) => track.name === 'Lead')).toHaveLength(0);
    expect(preview.proposedProject.tracks.filter((track) => track.instrumentId === 'lead_bell').length).toBeLessThan(previousLeadBellCount);
  });
});
