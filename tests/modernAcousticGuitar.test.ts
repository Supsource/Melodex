/**
 * Acoustic Guitar first-class identity + generator tests.
 *
 * Muted / dead-note limitation: MidiNoteEvent.articulation has no `muted` value.
 * This engine uses `ghost` (and shorter `staccato`) for muted-strum semantics.
 * There is no dedicated muted-guitar playback model.
 *
 * DAW listen / export checklist (Studio, not playground):
 * 1. Add acoustic guitar on an existing beat; confirm patch is SoundFont GM 25 (guitar_acoustic), not guitar_clean GM 24.
 * 2. Solo vs 808 — guitar should sit above ~G3/A3 and leave the sub alone.
 * 3. Verse vs chorus — chorus is fuller, intro/outro stay sparse.
 * 4. Export WAV and confirm steel-string GM 25 timbre. If muddy, the Mix Brain low cut is the first knob.
 * 5. MIDI export program number remains 25. Ghost articulations are stored, not a separate mute sample.
 */
import { describe, expect, it } from 'vitest';

import { PROJECT_VERSION, type AIResponse, type JsonValue, type MusicProject, type Track } from '../src/common/types';
import { defaultInstrumentForTrackType } from '../src/common/audio';
import { getInstrumentDefinition } from '../src/audio/instruments/instrumentRegistry';
import { getInstrumentById } from '../src/music/instrumentRegistry';
import {
  ACOUSTIC_GUITAR_FLOOR_WITH_BASS,
  ACOUSTIC_GUITAR_GM_PROGRAM,
  ACOUSTIC_GUITAR_INSTRUMENT_ID,
  ACOUSTIC_GUITAR_MIDI_MAX,
  ACOUSTIC_GUITAR_MIDI_MIN,
  generateAcousticGuitarPart,
  isAcousticGuitarTrack,
  resolveAcousticGuitarStyle,
  type AcousticGuitarStyleId,
} from '../src/music/generators/acousticGuitar';
import { inferTrackRole, resolveTrackReferenceFromParameters, resolveTrackTarget } from '../src/musicEngine/trackReference';
import { buildSongIntent } from '../src/core-music/song-brain/SongBrain';
import { generateClipsForProjectTrack } from '../src/core-music/bridge/generationService';
import { enforceInstrumentIntent } from '../src/services/aiInterpreter';
import { executeAIPlan } from '../src/services/aiPlan';
import { applyMixToProject } from '../src/services/mixBrain/applier';
import { routeUserCommand } from '../src/services/aiCommandRouter';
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
    id: 'acoustic-project',
    name: 'Acoustic Test',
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
      {
        id: 'tr-piano',
        name: 'Piano',
        type: 'piano',
        role: 'harmony',
        color: '#ffd166',
        volume: -6,
        pan: -0.1,
        muted: false,
        solo: false,
        clips: [stubClip('tr-piano', 'sec-verse', 'verse', 5, 64)],
        instrumentId: 'grandPiano',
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

function acousticTrack(id = 'tr-acoustic'): Track {
  return {
    id,
    name: 'Acoustic Guitar',
    type: 'acoustic_guitar',
    role: 'harmony',
    color: '#ffcf7d',
    volume: -7,
    pan: -0.14,
    muted: false,
    solo: false,
    clips: [],
    instrumentId: ACOUSTIC_GUITAR_INSTRUMENT_ID,
    gmProgram: ACOUSTIC_GUITAR_GM_PROGRAM,
  };
}

function leakedGuitarProposal(overrides: Partial<MusicalEditProposal> = {}): MusicalEditProposal {
  return {
    explanation: 'Adding a guitar layer',
    intent: 'add guitar',
    scope: {},
    constraints: [],
    changes: [{
      kind: 'generatePattern',
      targetMode: 'create',
      trackType: 'guitar',
      trackName: 'Guitar',
      patternType: 'arpeggiated',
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

describe('modern acoustic guitar', () => {
  it('registers acoustic guitar as GM 25 guitar_acoustic, not guitar_clean', () => {
    const audio = getInstrumentDefinition('guitar_acoustic');
    const music = getInstrumentById('acoustic_guitar');
    expect(audio?.programNumber).toBe(25);
    expect(audio?.id).toBe('guitar_acoustic');
    expect(music?.instrumentId).toBe('guitar_acoustic');
    expect(music?.id).toBe('acoustic_guitar');
    expect(music?.trackType).toBe('acoustic_guitar');
    expect(defaultInstrumentForTrackType('acoustic_guitar')).toBe('guitar_acoustic');
    expect(defaultInstrumentForTrackType('guitar')).toBe('guitar_clean');
    expect(getInstrumentById('guitar')?.aliases.includes('acoustic guitar')).toBe(false);
  });

  it('resolves add-acoustic-guitar AI intent to guitar_acoustic harmony, not guitar_clean or lead', () => {
    const response = enforceInstrumentIntent('add an acoustic guitar', baseProject(), emptyResponse());
    const add = response.actions.find((action) => action.type === 'add_instrument');
    expect(add).toBeDefined();
    expect(add?.parameters.instrument).toBe('acoustic guitar');
    expect(add?.parameters.instrumentHint).toBe('guitar_acoustic');
    expect(add?.parameters.trackType).toBe('acoustic_guitar');
    expect(add?.parameters.role).toBe('harmony');
  });

  it('does not map generic add a guitar to guitar_acoustic', () => {
    const response = enforceInstrumentIntent('add a guitar', baseProject(), emptyResponse());
    const add = response.actions.find((action) => action.type === 'add_instrument');
    expect(add?.parameters.trackType).toBe('guitar');
    expect(add?.parameters.instrumentHint).not.toBe('guitar_acoustic');
    expect(add?.parameters.instrument).not.toBe('acoustic guitar');
  });

  it('keeps guitar_acoustic identity for an acoustic guitar solo with role lead', () => {
    const response = enforceInstrumentIntent('add an acoustic guitar solo', baseProject(), emptyResponse());
    const add = response.actions.find((action) => action.type === 'add_instrument');
    expect(add?.parameters.instrumentHint).toBe('guitar_acoustic');
    expect(add?.parameters.trackType).toBe('acoustic_guitar');
    expect(add?.parameters.role).toBe('lead');
  });

  it('keeps notes in a valid acoustic guitar MIDI range', () => {
    const result = generateAcousticGuitarPart({
      key: 'A minor',
      chords: ['Am', 'F', 'C', 'G'],
      sectionType: 'verse',
      genre: 'lofi',
      mood: 'chill',
      bars: 8,
      seed: 'range-check',
      profileId: 'modern_acoustic',
    });
    expect(result.notes.length).toBeGreaterThan(0);
    for (const note of result.notes) {
      expect(note.pitch).toBeGreaterThanOrEqual(ACOUSTIC_GUITAR_MIDI_MIN);
      expect(note.pitch).toBeLessThanOrEqual(ACOUSTIC_GUITAR_MIDI_MAX);
    }
  });

  it('voices 3–5 compact guitar notes instead of piano register 72 clusters', () => {
    const result = generateAcousticGuitarPart({
      key: 'A minor',
      chords: ['Am', 'F'],
      sectionType: 'chorus',
      genre: 'rock',
      mood: 'chill',
      bars: 4,
      seed: 'voicing-check',
      profileId: 'soft_strummed',
    });
    const sorted = [...result.notes].sort((left, right) => left.startBeat - right.startBeat);
    const clusters: number[][] = [];
    let current: number[] = [];
    let clusterStart = 0;
    for (const note of sorted) {
      if (current.length === 0 || note.startBeat - clusterStart <= 0.09) {
        if (current.length === 0) clusterStart = note.startBeat;
        current.push(note.pitch);
      } else {
        clusters.push(current);
        current = [note.pitch];
        clusterStart = note.startBeat;
      }
    }
    if (current.length > 0) clusters.push(current);
    const chordHits = clusters.filter((pitches) => pitches.length >= 3);
    expect(chordHits.length).toBeGreaterThan(0);
    for (const pitches of chordHits) {
      expect(pitches.length).toBeGreaterThanOrEqual(3);
      expect(pitches.length).toBeLessThanOrEqual(5);
      const span = Math.max(...pitches) - Math.min(...pitches);
      expect(span).toBeLessThanOrEqual(19);
      const center = pitches.reduce((sum, pitch) => sum + pitch, 0) / pitches.length;
      expect(center).toBeGreaterThanOrEqual(52);
      expect(center).toBeLessThanOrEqual(76);
    }
  });

  it('spreads strum notes instead of emitting a simultaneous block', () => {
    const result = generateAcousticGuitarPart({
      key: 'C major',
      chords: ['C', 'G'],
      sectionType: 'chorus',
      genre: 'rock',
      bars: 4,
      seed: 'strum-spread',
      profileId: 'soft_strummed',
    });
    const starts = result.notes.map((note) => Number(note.startBeat.toFixed(4)));
    const unique = new Set(starts);
    expect(unique.size).toBeGreaterThan(result.notes.length * 0.35);
  });

  it('raises the floor when an 808/bass is present', () => {
    const withBass = generateAcousticGuitarPart({
      key: 'A minor',
      chords: ['Am', 'F', 'C', 'G'],
      sectionType: 'verse',
      genre: 'hiphop',
      mood: 'chill',
      bars: 8,
      seed: 'floor-check',
      profileId: 'melodic_rap_guitar',
      bassPresent: true,
    });
    expect(withBass.notes.length).toBeGreaterThan(0);
    const below = withBass.notes.filter((note) => note.pitch < ACOUSTIC_GUITAR_FLOOR_WITH_BASS);
    expect(below.length).toBe(0);
  });

  it('is deterministic for the same seed and varies with a new token', () => {
    const context = {
      key: 'A minor',
      chords: ['Am', 'F', 'C', 'G'],
      sectionType: 'verse' as const,
      genre: 'lofi',
      mood: 'chill',
      bars: 8,
      profileId: 'modern_acoustic' as const,
    };
    const a = generateAcousticGuitarPart({ ...context, seed: 'same-seed' });
    const b = generateAcousticGuitarPart({ ...context, seed: 'same-seed' });
    const c = generateAcousticGuitarPart({ ...context, seed: 'other-seed' });
    expect(a.notes).toEqual(b.notes);
    expect(a.notes).not.toEqual(c.notes);
  });

  it('is sparser in intro than chorus', () => {
    const intro = generateAcousticGuitarPart({
      key: 'A minor',
      chords: ['Am', 'F'],
      sectionType: 'intro',
      genre: 'lofi',
      bars: 8,
      seed: 'density-same',
      profileId: 'modern_acoustic',
    });
    const chorus = generateAcousticGuitarPart({
      key: 'A minor',
      chords: ['Am', 'F'],
      sectionType: 'chorus',
      genre: 'lofi',
      bars: 8,
      seed: 'density-same',
      profileId: 'modern_acoustic',
    });
    expect(chorus.notes.length).toBeGreaterThanOrEqual(intro.notes.length);
  });

  it('only regenerates the requested acoustic guitar section', () => {
    const track = acousticTrack();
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

  it('routes add acoustic guitar solo to the planner, not mixer solo-the-guitar', () => {
    const project = baseProject();
    expect(routeUserCommand('add an acoustic guitar solo', project).kind).toBe('delegate_llm');
    expect(routeUserCommand('add an acoustic guitar', project).kind).toBe('delegate_llm');
    expect(routeUserCommand('solo the drums', project)).toMatchObject({ kind: 'solo_track', query: 'drums' });
  });

  it('does not let generic guitar or lead instantiate guitar_acoustic', () => {
    expect(defaultInstrumentForTrackType('guitar')).toBe('guitar_clean');
    expect(defaultInstrumentForTrackType('lead')).toBe('lead_bell');
    const lead = enforceInstrumentIntent('add a lead', baseProject(), emptyResponse());
    const addLead = lead.actions.find((action) => action.type === 'add_instrument');
    expect(addLead?.parameters.instrumentHint).not.toBe('guitar_acoustic');
    expect(addLead?.parameters.trackType).not.toBe('acoustic_guitar');
  });

  it('survives the AI → project → generation pipeline with GM 25 identity', () => {
    const prompt = 'add an acoustic guitar';
    const interpreted = enforceInstrumentIntent(prompt, baseProject(), emptyResponse());
    const executed = executeAIPlan(baseProject(), interpreted.actions, {
      userPrompt: prompt,
      recordHistory: false,
    });
    const guitar = executed.project.tracks.find((track) => isAcousticGuitarTrack(track));
    expect(guitar).toBeDefined();
    expect(guitar?.instrumentId).toBe(ACOUSTIC_GUITAR_INSTRUMENT_ID);
    expect(guitar?.type).toBe('acoustic_guitar');
    expect(guitar?.gmProgram).toBe(ACOUSTIC_GUITAR_GM_PROGRAM);
    expect(guitar?.role).toBe('harmony');
    expect(guitar?.name.toLowerCase()).toContain('acoustic');
    const noteCount = getTrackClips(guitar!).reduce((sum, clip) => sum + (clip.notes?.length ?? 0), 0);
    expect(noteCount).toBeGreaterThan(0);
    const mixed = applyMixToProject(executed.project, { genre: 'hiphop' });
    const mixedGuitar = mixed.tracks.find((track) => isAcousticGuitarTrack(track));
    const kinds = (mixedGuitar?.insertFx ?? []).map((slot) => slot.kind);
    expect(kinds).toEqual(expect.arrayContaining(['eq', 'compressor', 'distortion']));
    expect(kinds).not.toContain('delay');
    expect(defaultInstrumentForTrackType('guitar')).toBe('guitar_clean');
  });

  it('uses a darker Mix Brain chain for lofi acoustic guitar', () => {
    const project = baseProject({ tracks: [...baseProject().tracks, acousticTrack()] });
    const mixed = applyMixToProject(project, { genre: 'lofi' });
    const guitar = mixed.tracks.find((track) => isAcousticGuitarTrack(track));
    const eq = guitar?.insertFx?.find((slot) => slot.kind === 'eq');
    expect(eq?.params.lowGain).toBeLessThan(0);
    expect(eq?.params.highGain).toBeLessThan(0);
    expect(guitar?.insertFx?.some((slot) => slot.kind === 'delay')).toBe(false);
  });

  it('removes an acoustic guitar track when asked, without matching electric', () => {
    const electric: Track = {
      id: 'tr-electric',
      name: 'Electric Guitar',
      type: 'electric_guitar',
      color: '#ff7a59',
      volume: -6,
      pan: 0,
      muted: false,
      solo: false,
      clips: [],
      instrumentId: 'guitar_electric',
    };
    const project = baseProject({ tracks: [...baseProject().tracks, acousticTrack(), electric] });
    const routed = routeUserCommand('remove the acoustic guitar', project);
    expect(routed.kind).toBe('remove_track');
    if (routed.kind !== 'remove_track') return;
    expect(routed.query.toLowerCase()).toContain('acoustic');
  });

  /**
   * Fixtures A–E: profile resolution + generate smoke.
   * Listen in Studio: A default modern, B fingerpick, C rap space, D dusty lofi, E punjabi syncopation.
   */
  it('resolves conceptual A–E style examples to distinct profiles', () => {
    const examples: Array<{ label: string; bpm: number; genre: string; mood: string; prompt: string; profile: AcousticGuitarStyleId }> = [
      { label: 'A', bpm: 92, genre: 'rock', mood: 'energetic', prompt: 'add acoustic guitar', profile: 'modern_acoustic' },
      { label: 'B', bpm: 84, genre: 'lofi', mood: 'chill', prompt: 'fingerpicked guitar arpeggio', profile: 'fingerpicked' },
      { label: 'C', bpm: 90, genre: 'hiphop', mood: 'chill', prompt: 'melodic rap with 808 and acoustic guitar', profile: 'melodic_rap_guitar' },
      { label: 'D', bpm: 80, genre: 'lofi', mood: 'chill', prompt: 'dusty lofi acoustic guitar', profile: 'lofi_acoustic' },
      { label: 'E', bpm: 96, genre: 'hiphop', mood: 'energetic', prompt: 'punjabi acoustic guitar', profile: 'punjabi_acoustic' },
    ];
    for (const example of examples) {
      expect(resolveAcousticGuitarStyle(example.genre, example.mood, example.bpm, example.prompt).id, example.label).toBe(example.profile);
      const phrase = generateAcousticGuitarPart({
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

describe('acoustic guitar track reference', () => {
  it('resolves acoustic guitar before generic guitar / lead / melody', () => {
    for (const source of ['acoustic guitar', 'add an acoustic guitar', 'fingerpicked guitar']) {
      const resolved = resolveTrackReferenceFromParameters({ trackName: source });
      expect(resolved.trackType).toBe('acoustic_guitar');
      expect(resolved.instrumentHint).toBe('guitar_acoustic');
    }
    expect(inferTrackRole('guitar')).toEqual({ trackType: 'guitar', name: 'Guitar' });
    expect(inferTrackRole('add a guitar').trackType).toBe('guitar');
    expect(resolveTrackTarget({ type: 'guitar', instrumentHint: 'guitar_clean' }).trackType).toBe('guitar');
  });
});

describe('studio acoustic guitar proposal path', () => {
  const prompt = 'add an acoustic guitar';

  function studioProject(): MusicProject {
    return baseProject({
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
  }

  it('rewrites a leaked guitar/piano proposal into Acoustic Guitar and does not hijack the selected lead', () => {
    const project = studioProject();
    const previousLeadBellCount = project.tracks.filter((track) => track.instrumentId === 'lead_bell').length;
    const leaked = leakedGuitarProposal({
      constraints: [{ type: 'ONLY_CHANGE_SECTION' }],
      changes: [
        {
          kind: 'generatePattern',
          targetMode: 'create',
          trackType: 'piano',
          trackName: 'Piano',
          patternType: 'arpeggiated',
          barRange: { startBar: 1, endBar: 21 },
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
      trackType: 'acoustic_guitar',
      trackName: 'Acoustic Guitar',
      instrumentId: 'guitar_acoustic',
    });
    expect(preview.proposal.changes.some((change) => change.trackId === 'tr-kalimba')).toBe(false);
    expect(preview.proposal.changes.some((change) => change.trackType === 'piano')).toBe(false);
    expect(preview.proposal.changes.some((change) => change.trackType === 'guitar')).toBe(false);

    const create = preview.mutations.find((mutation) => mutation.type === 'generatePattern');
    expect(create?.type).toBe('generatePattern');
    if (create?.type !== 'generatePattern') return;
    expect(create.createTrack).toMatchObject({
      name: 'Acoustic Guitar',
      trackType: 'acoustic_guitar',
      instrumentId: 'guitar_acoustic',
      role: 'harmony',
    });

    const proposed = preview.proposedProject;
    const guitar = proposed.tracks.find((track) => track.instrumentId === ACOUSTIC_GUITAR_INSTRUMENT_ID);
    expect(guitar).toBeDefined();
    expect(guitar?.type).toBe('acoustic_guitar');
    expect(guitar?.role).toBe('harmony');
    expect(guitar?.name).toBe('Acoustic Guitar');
    expect(guitar?.gmProgram).toBe(ACOUSTIC_GUITAR_GM_PROGRAM);
    expect(proposed.tracks.filter((track) => track.instrumentId === 'lead_bell')).toHaveLength(previousLeadBellCount);
    expect(keepWouldRejectMissingTrack(project, preview.mutations, proposed)).toBe(false);

    const summary = buildProposalCardSummary(
      project,
      proposed,
      preview.proposal,
      preview.mutations,
      preview.affected,
      prompt
    );
    expect(summary.changing.some((item) => /acoustic guitar/i.test(item.trackName) && /added musical layer/i.test(item.description))).toBe(true);
  });

  it('does not rewrite generic add a guitar into guitar_acoustic', () => {
    const project = studioProject();
    const preview = previewMusicalEdit(
      project,
      mergeProposalConstraints('add a guitar', project, leakedGuitarProposal()),
      'add a guitar'
    );
    expect(preview.proposal.changes[0]).toMatchObject({
      trackType: 'guitar',
    });
    expect(preview.proposal.changes[0]?.instrumentId).not.toBe('guitar_acoustic');
  });

  it('replaces the piano with acoustic guitar instead of grabbing a random harmony track', () => {
    const project = studioProject();
    const replacePrompt = 'replace the piano with acoustic guitar';
    const preview = previewMusicalEdit(
      project,
      mergeProposalConstraints(replacePrompt, project, leakedGuitarProposal({
        changes: [{
          kind: 'generatePattern',
          targetMode: 'reuse',
          trackId: 'tr-piano',
          trackType: 'piano',
        }],
      })),
      replacePrompt
    );
    expect(preview.proposal.changes.some((change) => change.kind === 'removeTrack' && change.trackId === 'tr-piano')).toBe(true);
    const created = preview.proposedProject.tracks.find((track) => track.instrumentId === ACOUSTIC_GUITAR_INSTRUMENT_ID);
    expect(created?.type).toBe('acoustic_guitar');
    expect(created?.role).toBe('harmony');
    expect(preview.proposedProject.tracks.some((track) => track.id === 'tr-piano')).toBe(false);
  });

  it('hydrates a bare ONLY_CHANGE_SECTION chorus follow-up onto the acoustic guitar', () => {
    const project = studioProject();
    const added = previewMusicalEdit(
      project,
      mergeProposalConstraints(prompt, project, leakedGuitarProposal()),
      prompt
    ).proposedProject;
    const guitarId = added.tracks.find((track) => track.instrumentId === ACOUSTIC_GUITAR_INSTRUMENT_ID)!.id;
    const catchyPrompt = 'make the acoustic guitar more emotional in the chorus';
    const bareSection = previewMusicalEdit(
      added,
      mergeProposalConstraints(catchyPrompt, added, {
        explanation: 'Make the guitar busier',
        intent: 'busier guitar',
        scope: { sectionTypes: ['chorus'] },
        constraints: [{ type: 'ONLY_CHANGE_SECTION' }],
        changes: [{
          kind: 'generatePattern',
          targetMode: 'reuse',
          trackId: 'tr-piano',
          trackType: 'piano',
        }],
      }),
      catchyPrompt
    );
    expect(bareSection.status).toBe('preview');
    expect(bareSection.proposal.changes[0]).toMatchObject({
      trackId: guitarId,
      trackType: 'acoustic_guitar',
      barRange: { startBar: 13, endBar: 21 },
    });
    const chorusGuard = bareSection.proposal.constraints.find((constraint) => (
      constraint.type === 'ONLY_CHANGE_BARS' || constraint.type === 'ONLY_CHANGE_SECTION'
    ));
    expect(chorusGuard?.barRange).toEqual({ startBar: 13, endBar: 21 });
  });
});
