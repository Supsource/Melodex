import { describe, expect, it } from 'vitest';

import { PROJECT_VERSION, type MidiNoteEvent, type MusicProject, type Track } from '../src/common/types';
import { getTrackClips } from '../src/common/tracks';
import { generateClipsForProjectTrack } from '../src/core-music/bridge/generationService';
import { buildSongIntent } from '../src/core-music/song-brain/SongBrain';
import { applyContextualIntent } from '../src/services/aiInterpreter';
import { composeInterpreterUserPrompt } from '../src/services/chatSession';
import { routeUserCommand } from '../src/services/aiCommandRouter';
import { applyActionsToProject } from '../src/services/projectComposer';
import { executeAIPlan } from '../src/services/aiPlan';
import { generateAddedInstrumentClips } from '../src/services/midiGenerator';
import { generateChordVoicing } from '../src/core-music/generator/ChordVoicer';
import { buildFullSongHarmonicPlan } from '../src/core-music/harmony/HarmonicArchitect';
import {
  looksLikeContextualMusicalEdit,
  parseContextualEditIntent,
  resolveMusicalEditContext,
  toContextualGenerationInput,
  validateContextualEdit,
  analyzeReferenceGesture,
} from '../src/services/musicalEditContext';

function note(id: string, pitch: number, startTick: number, durationTicks = 480, velocity = 80): MidiNoteEvent {
  return { id, pitch, startTick, durationTicks, velocity, channel: 0 };
}

function stringsTrack(notes: MidiNoteEvent[]): Track {
  return {
    id: 'tr-strings',
    name: 'Strings',
    type: 'strings',
    color: '#c4a35a',
    volume: -4,
    pan: 0,
    muted: false,
    solo: false,
    clips: [],
    midiData: {
      clips: [
        {
          id: 'clip-strings-intro',
          trackId: 'tr-strings',
          sectionId: 'sec-intro',
          section: 'intro',
          startBar: 1,
          lengthBars: 4,
          length: 4,
          pattern: 'strings-intro',
          notes,
          updatedAt: '2020-01-01T00:00:00.000Z',
        },
      ],
    },
  };
}

function fxTrack(notes: MidiNoteEvent[]): Track {
  return {
    id: 'tr-fx',
    name: 'Fx',
    type: 'fx',
    color: '#45d483',
    volume: -10,
    pan: 0.2,
    muted: false,
    solo: false,
    clips: [],
    midiData: {
      clips: [
        {
          id: 'clip-fx-intro',
          trackId: 'tr-fx',
          sectionId: 'sec-intro',
          section: 'intro',
          startBar: 1,
          lengthBars: 4,
          length: 4,
          pattern: 'fx-intro',
          notes,
          updatedAt: '2020-01-01T00:00:00.000Z',
        },
      ],
    },
  };
}

function namedClipTrack(
  id: string,
  name: string,
  type: Track['type'],
  section: 'intro' | 'verse',
  startBar: number,
  notes: MidiNoteEvent[]
): Track {
  const sectionId = section === 'intro' ? 'sec-intro' : 'sec-verse';
  return {
    id,
    name,
    type,
    color: '#888',
    volume: -6,
    pan: 0,
    muted: false,
    solo: false,
    clips: [],
    midiData: {
      clips: [
        {
          id: `clip-${id}-${section}`,
          trackId: id,
          sectionId,
          section,
          startBar,
          lengthBars: 4,
          length: 4,
          pattern: `${id}-${section}`,
          notes,
          updatedAt: '2020-01-01T00:00:00.000Z',
        },
      ],
    },
  };
}

function drumsTrack(): Track {
  return {
    id: 'tr-drums',
    name: 'Drums',
    type: 'drums',
    color: '#888',
    volume: 0,
    pan: 0,
    muted: false,
    solo: false,
    clips: [],
    midiData: {
      clips: [
        {
          id: 'clip-drums-verse',
          trackId: 'tr-drums',
          sectionId: 'sec-verse',
          section: 'verse',
          startBar: 5,
          lengthBars: 8,
          length: 8,
          pattern: 'drums-verse',
          notes: [note('d1', 36, 0, 240, 100)],
          updatedAt: '2020-01-01T00:00:00.000Z',
        },
      ],
    },
  };
}

const INTRO_FX_NOTES: MidiNoteEvent[] = [
  note('fx1', 84, 0, 240, 90),
  note('fx2', 96, 480, 240, 70),
  note('fx3', 84, 1920, 240, 88),
  note('fx4', 72, 3840, 960, 60),
];

const VERSE_STRING_NOTES: MidiNoteEvent[] = [
  note('sv1', 45, 0, 1920, 80),
  note('sv2', 52, 1920, 1920, 78),
];

const CHORUS_STRING_NOTES: MidiNoteEvent[] = [
  note('sc1', 57, 0, 1920, 92),
  note('sc2', 64, 1920, 1920, 90),
];

function stringsTrackWithSections(): Track {
  const base = stringsTrack(INTRO_STRING_NOTES);
  const clips = getTrackClips(base);
  return {
    ...base,
    midiData: {
      ...base.midiData,
      clips: [
        ...clips,
        {
          id: 'clip-strings-verse',
          trackId: 'tr-strings',
          sectionId: 'sec-verse',
          section: 'verse',
          startBar: 5,
          lengthBars: 8,
          length: 8,
          pattern: 'strings-verse',
          notes: VERSE_STRING_NOTES,
          updatedAt: '2020-01-01T00:00:00.000Z',
        },
        {
          id: 'clip-strings-chorus',
          trackId: 'tr-strings',
          sectionId: 'sec-chorus',
          section: 'chorus',
          startBar: 13,
          lengthBars: 4,
          length: 4,
          pattern: 'strings-chorus',
          notes: CHORUS_STRING_NOTES,
          updatedAt: '2020-01-01T00:00:00.000Z',
        },
      ],
    },
  };
}

function collisionFixture(): MusicProject {
  return fixtureProject({
    durationBars: 16,
    arrangement: [
      { id: 'sec-intro', type: 'intro', startBar: 1, length: 4 },
      { id: 'sec-verse', type: 'verse', startBar: 5, length: 8 },
      { id: 'sec-chorus', type: 'chorus', startBar: 13, length: 4 },
    ],
    tracks: [stringsTrackWithSections(), drumsTrack(), fxTrack(INTRO_FX_NOTES)],
  });
}

function clipNoteSignature(track: Track | undefined): string[] {
  return getTrackClips(track!)
    .flatMap((clip) => clip.notes)
    .map((n) => `${n.id}:${n.pitch}:${n.startTick}`);
}

const INTRO_STRING_NOTES: MidiNoteEvent[] = [
  note('s1', 57, 0, 1440, 72),
  note('s2', 60, 0, 1440, 70),
  note('s3', 64, 0, 1440, 68),
  note('s4', 55, 1920, 1440, 74),
  note('s5', 59, 1920, 1440, 71),
  note('s6', 62, 1920, 1440, 69),
  note('s7', 57, 3840, 1440, 73),
  note('s8', 60, 3840, 1440, 70),
  note('s9', 64, 5760, 1440, 75),
];

function fixtureProject(overrides: Partial<MusicProject> = {}): MusicProject {
  return {
    version: PROJECT_VERSION,
    id: 'proj-context',
    name: 'Context Fixture',
    createdAt: '2020-01-01T00:00:00.000Z',
    updatedAt: '2020-01-01T00:00:00.000Z',
    bpm: 90,
    key: 'A Minor',
    timeSignature: '4/4',
    durationBars: 12,
    arrangement: [
      { id: 'sec-intro', type: 'intro', startBar: 1, length: 4 },
      { id: 'sec-verse', type: 'verse', startBar: 5, length: 8 },
    ],
    tracks: [stringsTrack(INTRO_STRING_NOTES), drumsTrack()],
    metadata: {
      style: 'lofi',
      mood: 'chill',
    },
    ...overrides,
  };
}

describe('parseContextualEditIntent', () => {
  it('parses the golden prompt', () => {
    const intent = parseContextualEditIntent('add guitar in the intro with matching the strings');
    expect(intent).toMatchObject({
      operation: 'add',
      trackType: 'guitar',
      section: 'intro',
      referenceTrack: 'strings',
      relationship: 'match',
    });
  });

  it('parses the live production failure: similar to the fx', () => {
    const prompt = 'add a string in the intro similar to the fx';
    expect(looksLikeContextualMusicalEdit(prompt)).toBe(true);
    const intent = parseContextualEditIntent(prompt);
    expect(intent).toMatchObject({
      operation: 'add',
      section: 'intro',
      referenceTrack: 'fx',
      relationship: 'match',
    });
    expect(intent?.instrument.toLowerCase()).toContain('string');
    expect(intent?.trackType).toBe('strings');
  });

  it('parses additional relational phrasings into match/follow', () => {
    expect(parseContextualEditIntent('add guitar like the piano')).toMatchObject({
      trackType: 'guitar',
      referenceTrack: 'piano',
      relationship: 'match',
    });
    expect(parseContextualEditIntent('add strings based on the fx')).toMatchObject({
      trackType: 'strings',
      referenceTrack: 'fx',
      relationship: 'match',
    });
    expect(parseContextualEditIntent('add bass following the drums')).toMatchObject({
      trackType: 'bass',
      referenceTrack: 'drums',
      relationship: 'follow',
    });
    expect(parseContextualEditIntent('add bass to the chorus that follows the piano')).toMatchObject({
      trackType: 'bass',
      section: 'chorus',
      referenceTrack: 'piano',
      relationship: 'follow',
    });
    expect(looksLikeContextualMusicalEdit('add guitar like the piano')).toBe(true);
    expect(looksLikeContextualMusicalEdit('add strings based on the fx')).toBe(true);
    expect(looksLikeContextualMusicalEdit('add bass following the drums')).toBe(true);
    expect(looksLikeContextualMusicalEdit('add a string in the intro similar to fx')).toBe(true);
    expect(looksLikeContextualMusicalEdit('add pads inspired by the fx')).toBe(true);
    expect(parseContextualEditIntent('add a string in the intro similar to fx')?.referenceTrack).toBe('fx');
    expect(parseContextualEditIntent('add guitar like fx')?.referenceTrack).toBe('fx');
    expect(parseContextualEditIntent('add pads inspired by the fx')?.referenceTrack).toBe('fx');
  });

  it('parses the golden Rhodes parenthetical prompt without corrupting the reference', () => {
    const prompt = 'add strings in the intro, similar to rhodes (in the intro)';
    const intent = parseContextualEditIntent(prompt);
    expect(intent).toMatchObject({
      operation: 'add',
      trackType: 'strings',
      section: 'intro',
      relationship: 'match',
      referenceSection: 'intro',
    });
    expect(intent?.instrument.toLowerCase()).toBe('strings');
    expect(intent?.referenceTrack.toLowerCase()).toBe('rhodes');
    expect(intent?.referenceTrack.toLowerCase()).not.toContain('ups');
    expect(intent?.referenceTrack).not.toBe('-ups');
    expect(intent?.referenceTrack).not.toBe('ups');
  });

  it('keeps target section, multi-word reference, and reference section independent', () => {
    const intent = parseContextualEditIntent(
      'add strings in the verse, similar to Drum Lofi (in the intro)'
    );
    expect(intent).toMatchObject({
      trackType: 'strings',
      section: 'verse',
      referenceTrack: 'Drum Lofi',
      referenceSection: 'intro',
      relationship: 'match',
    });
  });

  it('supports the bounded similar-to reference forms', () => {
    expect(parseContextualEditIntent('add strings in the intro similar to rhodes')?.referenceTrack.toLowerCase()).toBe('rhodes');
    expect(parseContextualEditIntent('add strings in the intro, similar to Rhodes')?.referenceTrack).toBe('Rhodes');
    expect(parseContextualEditIntent('add strings in the intro similar to the Rhodes track')?.referenceTrack).toBe('Rhodes');
    expect(parseContextualEditIntent('add strings similar to rhodes')?.referenceTrack.toLowerCase()).toBe('rhodes');
    expect(parseContextualEditIntent('add strings similar to the Drum Lofi track')?.referenceTrack).toBe('Drum Lofi');
  });
});

describe('resolveMusicalEditContext', () => {
  it('extracts intro strings notes deterministically', () => {
    const project = fixtureProject();
    const first = resolveMusicalEditContext(project, {
      operation: 'add',
      instrument: 'Guitar',
      trackType: 'guitar',
      section: 'intro',
      referenceTrack: 'strings',
      relationship: 'match',
      preserveUnrelated: true,
    });
    const second = resolveMusicalEditContext(project, {
      operation: 'add',
      instrument: 'Guitar',
      trackType: 'guitar',
      section: 'intro',
      referenceTrack: 'strings',
      relationship: 'match',
      preserveUnrelated: true,
    });
    expect(first.ok).toBe(true);
    expect(second.ok).toBe(true);
    if (!first.ok || !second.ok) return;
    expect(first.context.targetSections.map((s) => s.id)).toEqual(['sec-intro']);
    expect(first.context.reference.trackId).toBe('tr-strings');
    expect(first.context.reference.notes.map((n) => n.id)).toEqual(INTRO_STRING_NOTES.map((n) => n.id));
    expect(first.context.harmony.kind).toBe('constraint');
    expect(JSON.stringify(first.context)).toBe(JSON.stringify(second.context));
  });

  it('prefers explicit musicPlan harmony over pitch-class inference', () => {
    const project = fixtureProject({
      metadata: {
        style: 'lofi',
        mood: 'chill',
        musicPlan: {
          harmony: { progression: ['Am7', 'Dm7', 'G7', 'Cmaj7'] },
        },
      },
    });
    const resolved = resolveMusicalEditContext(project, {
      section: 'intro',
      referenceTrack: 'strings',
      relationship: 'match',
      trackType: 'guitar',
    });
    expect(resolved.ok).toBe(true);
    if (!resolved.ok) return;
    expect(resolved.context.harmony).toEqual({
      kind: 'explicit',
      source: 'musicPlan',
      symbols: ['Am7', 'Dm7', 'G7', 'Cmaj7'],
    });
  });

  it('fails closed on missing and ambiguous reference tracks', () => {
    const missing = resolveMusicalEditContext(fixtureProject(), {
      section: 'intro',
      referenceTrack: 'horns',
      relationship: 'match',
    });
    expect(missing.ok).toBe(false);

    const twoStrings: MusicProject = fixtureProject();
    twoStrings.tracks = [
      ...twoStrings.tracks,
      { ...stringsTrack(INTRO_STRING_NOTES), id: 'tr-strings-2', name: 'More Strings' },
    ];
    const ambiguous = resolveMusicalEditContext(twoStrings, {
      section: 'intro',
      referenceTrack: 'strings',
      relationship: 'match',
    });
    expect(ambiguous.ok).toBe(false);
  });

  it('resolves rhodes to the existing Rhodes track and Drum Lofi independently of target section', () => {
    const golden = 'add strings in the intro, similar to rhodes (in the intro)';
    const intent = parseContextualEditIntent(golden)!;
    const project = fixtureProject({
      durationBars: 16,
      arrangement: [
        { id: 'sec-intro', type: 'intro', startBar: 1, length: 4 },
        { id: 'sec-verse', type: 'verse', startBar: 5, length: 8 },
      ],
      tracks: [
        namedClipTrack('tr-rhodes', 'Rhodes', 'piano', 'intro', 1, [note('r1', 60, 0, 1440, 88)]),
        namedClipTrack('tr-drumlofi', 'Drum Lofi', 'drums', 'intro', 1, [note('dl1', 36, 0, 240, 100)]),
        stringsTrack(INTRO_STRING_NOTES),
      ],
    });
    const resolved = resolveMusicalEditContext(project, intent);
    expect(resolved.ok).toBe(true);
    if (!resolved.ok) return;
    expect(resolved.context.reference.trackName).toBe('Rhodes');
    expect(resolved.context.reference.trackId).toBe('tr-rhodes');
    expect(resolved.context.targetSections.map((section) => section.type)).toEqual(['intro']);

    const verseIntent = parseContextualEditIntent(
      'add strings in the verse, similar to Drum Lofi (in the intro)'
    )!;
    const verseResolved = resolveMusicalEditContext(project, verseIntent);
    expect(verseResolved.ok).toBe(true);
    if (!verseResolved.ok) return;
    expect(verseResolved.context.reference.trackName).toBe('Drum Lofi');
    expect(verseResolved.context.targetSections.map((section) => section.type)).toEqual(['verse']);
    expect(verseResolved.context.reference.notes.length).toBeGreaterThan(0);
  });

  it('fails when the section does not exist', () => {
    const resolved = resolveMusicalEditContext(fixtureProject(), {
      section: 'chorus',
      referenceTrack: 'strings',
      relationship: 'match',
    });
    expect(resolved.ok).toBe(false);
  });
});

describe('contextual generation contract', () => {
  it('changes output when contextualInput is provided', () => {
    const project = fixtureProject();
    const resolved = resolveMusicalEditContext(project, {
      section: 'intro',
      referenceTrack: 'strings',
      relationship: 'match',
      trackType: 'guitar',
    });
    expect(resolved.ok).toBe(true);
    if (!resolved.ok) return;
    const intent = buildSongIntent({
      tempo: 90,
      key: 'A Minor',
      genre: 'lofi',
      mood: 'chill',
      seed: 11,
    });
    const track = { id: 'tr-guitar', type: 'guitar' };
    const section = { id: 'sec-intro', type: 'intro', startBar: 1, length: 4 };
    const control = generateClipsForProjectTrack({ intent, track, section, seed: 'ctx-contract' });
    const withContext = generateClipsForProjectTrack({
      intent,
      track,
      section,
      seed: 'ctx-contract',
      contextualInput: toContextualGenerationInput(resolved.context, resolved.context.targetSections[0]!),
    });
    expect(withContext[0]?.notes.length).toBeGreaterThan(0);
    expect(JSON.stringify(withContext[0]?.notes)).not.toBe(JSON.stringify(control[0]?.notes));
  });

  it('generateAddedInstrumentClips consumes contextualInput', () => {
    const project = fixtureProject();
    const resolved = resolveMusicalEditContext(project, {
      section: 'intro',
      referenceTrack: 'strings',
      relationship: 'match',
      trackType: 'guitar',
    });
    expect(resolved.ok).toBe(true);
    if (!resolved.ok) return;
    const guitar: Track = {
      id: 'tr-guitar',
      name: 'Guitar',
      type: 'guitar',
      color: '#f4a',
      volume: -6,
      pan: 0,
      muted: false,
      solo: false,
      clips: [],
      midiData: { clips: [] },
    };
    const withTrack: MusicProject = { ...project, tracks: [...project.tracks, guitar] };
    const result = generateAddedInstrumentClips(withTrack, guitar, [project.arrangement[0]!], {
      generationToken: 'golden-guitar',
      contextualInput: toContextualGenerationInput(resolved.context, resolved.context.targetSections[0]!),
    });
    const generated = result.tracks.find((track) => track.id === 'tr-guitar');
    const clips = generated ? getTrackClips(generated) : [];
    expect(clips.length).toBe(1);
    expect(clips[0]?.sectionId).toBe('sec-intro');
    expect(clips[0]?.notes.length).toBeGreaterThan(0);
  });
});

describe('golden contextual add_instrument', () => {
  it('adds guitar only in the intro, related to strings, without copying or touching other tracks', () => {
    const project = fixtureProject();
    const beforeStrings = JSON.stringify(getTrackClips(project.tracks[0]!));
    const beforeDrums = JSON.stringify(getTrackClips(project.tracks[1]!));

    const result = applyActionsToProject(
      project,
      [
        {
          type: 'add_instrument',
          parameters: {
            trackType: 'guitar',
            trackName: 'Guitar',
            section: 'intro',
            referenceTrack: 'strings',
            relationship: 'match',
            preserveUnrelated: true,
          },
          reasoning: 'Golden contextual edit',
        },
      ],
      { userPrompt: 'add guitar in the intro with matching the strings', recordHistory: false }
    );

    const guitar = result.tracks.find((track) => track.type === 'guitar');
    expect(guitar).toBeDefined();
    const guitarClips = guitar ? getTrackClips(guitar) : [];
    expect(guitarClips.every((clip) => clip.section === 'intro' || clip.sectionId === 'sec-intro')).toBe(true);
    const guitarNotes = guitarClips.flatMap((clip) => clip.notes);
    expect(guitarNotes.length).toBeGreaterThan(0);
    expect(guitarClips.some((clip) => clip.sectionId === 'sec-verse')).toBe(false);

    const stringsAfter = result.tracks.find((track) => track.id === 'tr-strings');
    const drumsAfter = result.tracks.find((track) => track.id === 'tr-drums');
    expect(getTrackClips(stringsAfter!).flatMap((clip) => clip.notes).map((n) => `${n.id}:${n.pitch}:${n.startTick}`))
      .toEqual(JSON.parse(beforeStrings).map((clip: { notes: MidiNoteEvent[] }) => clip.notes.map((n) => `${n.id}:${n.pitch}:${n.startTick}`)).flat());
    expect(getTrackClips(drumsAfter!).flatMap((clip) => clip.notes).map((n) => `${n.id}:${n.pitch}:${n.startTick}`))
      .toEqual(JSON.parse(beforeDrums).map((clip: { notes: MidiNoteEvent[] }) => clip.notes.map((n) => `${n.id}:${n.pitch}:${n.startTick}`)).flat());

    const report = result.metadata.contextualEditReport as Record<string, string> | undefined;
    expect(report).toBeTruthy();
    expect(report?.section).toBe('PASS');
    expect(report?.reference).toBe('PASS');
    expect(report?.preservation).toBe('PASS');
    expect(report?.novelty).toBe('PASS');
    expect(guitarClips.reduce((sum, clip) => sum + clip.notes.length, 0)).toBeGreaterThan(0);
  });
});

describe('contextual add allocates a new layer when the instrument already exists', () => {
  it('creates Strings 2, leaves existing Strings unchanged, and validates only new intro material', () => {
    const project = collisionFixture();
    const beforeStrings = project.tracks.find((track) => track.id === 'tr-strings')!;
    const beforeStringsNotes = clipNoteSignature(beforeStrings);
    const beforeStringsLayout = getTrackClips(beforeStrings).map((clip) => ({
      id: clip.id,
      sectionId: clip.sectionId,
      startBar: clip.startBar,
    }));
    const beforeFxNotes = clipNoteSignature(project.tracks.find((track) => track.id === 'tr-fx'));
    const beforeDrumsNotes = clipNoteSignature(project.tracks.find((track) => track.id === 'tr-drums'));
    const beforeIds = project.tracks.map((track) => track.id);

    const result = applyActionsToProject(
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

    const oldStrings = result.tracks.find((track) => track.id === 'tr-strings');
    expect(oldStrings).toBeDefined();
    expect(oldStrings?.name).toBe('Strings');
    expect(clipNoteSignature(oldStrings)).toEqual(beforeStringsNotes);
    expect(
      getTrackClips(oldStrings!).map((clip) => ({
        id: clip.id,
        sectionId: clip.sectionId,
        startBar: clip.startBar,
      }))
    ).toEqual(beforeStringsLayout);

    const added = result.tracks.filter((track) => !beforeIds.includes(track.id));
    expect(added).toHaveLength(1);
    const strings2 = added[0]!;
    expect(strings2.id).not.toBe('tr-strings');
    expect(strings2.id).not.toBe('tr-fx');
    expect(strings2.name).toBe('Strings 2');
    expect(strings2.type).toBe('strings');
    expect(getTrackClips(strings2).length).toBeGreaterThan(0);
    expect(getTrackClips(strings2).every((clip) => clip.sectionId === 'sec-intro' && clip.startBar === 1)).toBe(true);
    expect(getTrackClips(strings2).some((clip) => clip.sectionId === 'sec-verse' || clip.sectionId === 'sec-chorus')).toBe(false);
    expect(getTrackClips(strings2).flatMap((clip) => clip.notes).length).toBeGreaterThan(0);

    expect(clipNoteSignature(result.tracks.find((track) => track.id === 'tr-fx'))).toEqual(beforeFxNotes);
    expect(clipNoteSignature(result.tracks.find((track) => track.id === 'tr-drums'))).toEqual(beforeDrumsNotes);

    const report = result.metadata.contextualEditReport as Record<string, string> | undefined;
    expect(report?.section).toBe('PASS');
    expect(report?.reference).toBe('PASS');
    expect(report?.preservation).toBe('PASS');
    expect(report?.novelty).toBe('PASS');
  });

  it('does not fail section validation because preexisting Strings verse/chorus clips exist', () => {
    const project = collisionFixture();
    const resolved = resolveMusicalEditContext(project, {
      section: 'intro',
      referenceTrack: 'Fx',
      relationship: 'match',
      trackType: 'strings',
    });
    expect(resolved.ok).toBe(true);
    if (!resolved.ok) return;
    expect(resolved.context.constraints.untouchedTrackIds).toEqual(project.tracks.map((track) => track.id));

    const afterWithNewLayer: MusicProject = {
      ...project,
      tracks: [
        ...project.tracks,
        {
          id: 'tr-strings-2',
          name: 'Strings 2',
          type: 'strings',
          color: '#7fe7c4',
          volume: -6,
          pan: 0,
          muted: false,
          solo: false,
          clips: [],
          midiData: {
            clips: [
              {
                id: 'clip-new-intro',
                trackId: 'tr-strings-2',
                sectionId: 'sec-intro',
                section: 'intro',
                startBar: 1,
                lengthBars: 4,
                length: 4,
                pattern: 'new',
                notes: [note('n1', 72, 240, 480, 80), note('n2', 76, 2160, 480, 78)],
                updatedAt: '2020-01-01T00:00:00.000Z',
              },
            ],
          },
        },
      ],
    };
    const pass = validateContextualEdit(project, afterWithNewLayer, resolved.context, 'tr-strings-2');
    expect(pass.section.status).toBe('PASS');
    expect(pass.preservation.status).toBe('PASS');
    expect(pass.density.reason).toMatch(/Density/);

    const leaked: MusicProject = {
      ...afterWithNewLayer,
      tracks: afterWithNewLayer.tracks.map((track) =>
        track.id === 'tr-strings-2'
          ? {
              ...track,
              midiData: {
                ...track.midiData,
                clips: [
                  ...getTrackClips(track),
                  {
                    id: 'clip-leaked-verse',
                    trackId: 'tr-strings-2',
                    sectionId: 'sec-verse',
                    section: 'verse',
                    startBar: 5,
                    lengthBars: 8,
                    length: 8,
                    pattern: 'leak',
                    notes: [note('leak1', 60, 0, 480, 70)],
                    updatedAt: '2020-01-01T00:00:00.000Z',
                  },
                ],
              },
            }
          : track
      ),
    };
    const fail = validateContextualEdit(project, leaked, resolved.context, 'tr-strings-2');
    expect(fail.section.status).toBe('FAIL');
    expect(fail.hardFail).toBe(true);

    const reusedWrite: MusicProject = {
      ...project,
      tracks: project.tracks.map((track) =>
        track.id === 'tr-strings'
          ? {
              ...track,
              midiData: {
                ...track.midiData,
                clips: [
                  ...getTrackClips(track),
                  {
                    id: 'clip-reused-intro',
                    trackId: 'tr-strings',
                    sectionId: 'sec-intro',
                    section: 'intro',
                    startBar: 1,
                    lengthBars: 4,
                    length: 4,
                    pattern: 'reused',
                    notes: [note('r1', 70, 120, 480, 75)],
                    updatedAt: '2020-01-01T00:00:00.000Z',
                  },
                ],
              },
            }
          : track
      ),
    };
    const reusedReport = validateContextualEdit(project, reusedWrite, resolved.context, 'tr-strings');
    expect(reusedReport.section.status).toBe('PASS');
    expect(reusedReport.preservation.status).toBe('FAIL');
  });
});

describe('validateContextualEdit', () => {
  it('fails when the generated part copies the reference notes', () => {
    const project = fixtureProject();
    const resolved = resolveMusicalEditContext(project, {
      section: 'intro',
      referenceTrack: 'strings',
      relationship: 'match',
      trackType: 'guitar',
    });
    expect(resolved.ok).toBe(true);
    if (!resolved.ok) return;
    const copy: Track = {
      id: 'tr-guitar',
      name: 'Guitar',
      type: 'guitar',
      color: '#f4a',
      volume: -6,
      pan: 0,
      muted: false,
      solo: false,
      clips: [],
      midiData: {
        clips: [
          {
            id: 'g1',
            trackId: 'tr-guitar',
            sectionId: 'sec-intro',
            section: 'intro',
            startBar: 1,
            lengthBars: 4,
            length: 4,
            pattern: 'copy',
            notes: INTRO_STRING_NOTES,
            updatedAt: '2020-01-01T00:00:00.000Z',
          },
        ],
      },
    };
    const after: MusicProject = { ...project, tracks: [...project.tracks, copy] };
    const report = validateContextualEdit(project, after, resolved.context, 'tr-guitar');
    expect(report.novelty.status).toBe('FAIL');
    expect(report.hardFail).toBe(true);
  });
});

describe('routing and interpreter fallback', () => {
  it('routes filled-project add prompts through the LLM', () => {
    const project = fixtureProject();
    expect(routeUserCommand('add guitar in the intro with matching the strings', project).kind).toBe('delegate_llm');
    expect(routeUserCommand('add guitar', project).kind).toBe('delegate_llm');
  });

  it('routes the live similar-to-fx prompt to delegate_llm, not the local add shortcut', () => {
    const project = fixtureProject();
    const prompt = 'add a string in the intro similar to the fx';
    expect(looksLikeContextualMusicalEdit(prompt)).toBe(true);
    expect(routeUserCommand(prompt, project).kind).toBe('delegate_llm');
    expect(routeUserCommand('add guitar like the piano', project).kind).toBe('delegate_llm');
    expect(routeUserCommand('add strings based on the fx', project).kind).toBe('delegate_llm');
    expect(routeUserCommand('add bass following the drums', project).kind).toBe('delegate_llm');
    expect(routeUserCommand('add guitar', project).kind).toBe('delegate_llm');
    expect(routeUserCommand('add strings', project).kind).toBe('delegate_llm');
    expect(routeUserCommand('add piano', project).kind).toBe('delegate_llm');
  });

  it('does not parse Follow-ups from wrapped interpreter context as the reference', () => {
    const prompt = 'add strings in the intro, similar to rhodes (in the intro)';
    const wrapped = composeInterpreterUserPrompt(prompt, {
      lastAffectedTracks: ['Strings'],
      recentTurns: [
        { role: 'user', content: 'create a lofi loop' },
        { role: 'assistant', content: 'I sketched a lofi loop.' },
      ],
    });
    expect(wrapped).toContain('Follow-ups like');
    const parsedRaw = parseContextualEditIntent(wrapped);
    expect(parsedRaw?.referenceTrack.toLowerCase()).toMatch(/ups/);

    const response = applyContextualIntent(wrapped, fixtureProject({
      tracks: [
        namedClipTrack('tr-rhodes', 'Rhodes', 'piano', 'intro', 1, [note('r1', 60, 0)]),
        drumsTrack(),
      ],
    }), {
      actions: [{ type: 'create_song', parameters: { genre: 'lofi' }, reasoning: 'fallback' }],
      explanation: 'Created a song',
      changes: [],
      affectedTracks: [],
      affectedBars: [],
      provider: 'gemini',
      model: 'deterministic-fallback',
    });
    const add = response.actions.find((action) => action.type === 'add_instrument');
    expect(add?.parameters.referenceTrack?.toString().toLowerCase()).toBe('rhodes');
    expect(add?.parameters.referenceTrack).not.toBe('ups');
    expect(add?.parameters.referenceTrack).not.toBe('-ups');
    expect(add?.parameters.section).toBe('intro');
    expect(add?.parameters.referenceSection).toBe('intro');
  });

  it('applyContextualIntent replaces create_song with add_instrument', () => {
    const response = applyContextualIntent(
      'add guitar in the intro with matching the strings',
      fixtureProject(),
      {
        actions: [{ type: 'create_song', parameters: { genre: 'lofi' }, reasoning: 'fallback' }],
        explanation: 'Created a song',
        changes: [],
        affectedTracks: [],
        affectedBars: [],
        provider: 'gemini',
        model: 'deterministic-fallback',
      }
    );
    const add = response.actions.find((action) => action.type === 'add_instrument');
    expect(add).toBeDefined();
    expect(add?.parameters.section).toBe('intro');
    expect(add?.parameters.referenceTrack).toBe('strings');
    expect(add?.parameters.relationship).toBe('match');
    expect(response.actions.some((action) => action.type === 'create_song')).toBe(false);
  });

  it('does not replace a structured add_instrument that already has trackType and section', () => {
    const response = applyContextualIntent(
      'Add a melodic bassline to the chorus that follows the chord progression. Keep everything else unchanged.',
      fixtureProject({
        arrangement: [
          { id: 'sec-intro', type: 'intro', startBar: 1, length: 4 },
          { id: 'sec-chorus', type: 'chorus', startBar: 5, length: 4 },
        ],
      }),
      {
        actions: [{
          type: 'add_instrument',
          parameters: { allocation: 'create', trackType: 'bass', section: 'chorus' },
          reasoning: 'Add bass in chorus',
        }],
        explanation: 'Adding bass in the chorus',
        changes: ['bass'],
        affectedTracks: ['Bass'],
        affectedBars: [5],
        provider: 'anthropic',
      }
    );
    expect(response.actions).toHaveLength(1);
    expect(response.actions[0]?.parameters.trackType).toBe('bass');
    expect(response.actions[0]?.parameters.section).toBe('chorus');
  });

  it('failed reference resolution leaves the project track count unchanged', () => {
    const project = fixtureProject();
    const beforeCount = project.tracks.length;
    const beforeIds = project.tracks.map((track) => track.id);
    expect(() =>
      applyActionsToProject(
        project,
        [
          {
            type: 'add_instrument',
            parameters: {
              instrument: 'strings',
              trackType: 'strings',
              trackName: 'Strings',
              section: 'intro',
              referenceTrack: 'ups',
              relationship: 'match',
              preserveUnrelated: true,
            },
            reasoning: 'Should fail',
          },
        ],
        { userPrompt: 'add strings similar to ups', recordHistory: false }
      )
    ).toThrow(/Could not resolve reference track/);
    expect(project.tracks).toHaveLength(beforeCount);
    expect(project.tracks.map((track) => track.id)).toEqual(beforeIds);
  });
});

function attackGroups(notes: Array<{ pitch: number; startBeat: number }>): Array<{ beat: number; maxPitch: number; count: number }> {
  const groups: Array<{ beat: number; maxPitch: number; count: number }> = [];
  const sorted = [...notes].sort((left, right) => left.startBeat - right.startBeat);
  for (const entry of sorted) {
    const beat = Math.round(entry.startBeat * 4) / 4;
    const last = groups[groups.length - 1];
    if (last && Math.abs(last.beat - beat) <= 0.2) {
      last.maxPitch = Math.max(last.maxPitch, entry.pitch);
      last.count += 1;
    } else {
      groups.push({ beat, maxPitch: entry.pitch, count: 1 });
    }
  }
  return groups;
}

function generateMatchingStrings(referenceNotes: MidiNoteEvent[]) {
  const project = fixtureProject({
    tracks: [fxTrack(referenceNotes), drumsTrack()],
  });
  const resolved = resolveMusicalEditContext(project, {
    section: 'intro',
    referenceTrack: 'Fx',
    relationship: 'match',
    trackType: 'strings',
  });
  if (!resolved.ok) {
    throw new Error(resolved.error);
  }
  const intent = buildSongIntent({
    tempo: 90,
    key: 'A Minor',
    genre: 'lofi',
    mood: 'chill',
    seed: 11,
  });
  const clips = generateClipsForProjectTrack({
    intent,
    track: { id: 'tr-strings-2', type: 'strings' },
    section: { id: 'sec-intro', type: 'intro', startBar: 1, length: 4 },
    seed: 'match-gesture',
    contextualInput: toContextualGenerationInput(resolved.context, resolved.context.targetSections[0]!),
  });
  return { project, resolved, notes: clips[0]?.notes ?? [] };
}

describe('match gesture generation', () => {
  it('extracts bar-accurate FX gesture events instead of a folded in-bar grid', () => {
    const gesture = analyzeReferenceGesture(INTRO_FX_NOTES, { startBar: 1, length: 4 });
    expect(gesture?.events).toEqual([
      expect.objectContaining({ barIndex: 0, beatInBar: 0, intervalFromPrev: 0, contourPitch: 84 }),
      expect.objectContaining({ barIndex: 0, beatInBar: 1, intervalFromPrev: 12, contourPitch: 96 }),
      expect.objectContaining({ barIndex: 1, beatInBar: 0, intervalFromPrev: -12, contourPitch: 84 }),
      expect.objectContaining({ barIndex: 2, beatInBar: 0, intervalFromPrev: -12, contourPitch: 72 }),
    ]);
  });

  it('places attacks on the reference gesture grid, not a repeated in-bar pattern', () => {
    const { notes } = generateMatchingStrings(INTRO_FX_NOTES);
    const groups = attackGroups(notes);
    expect(groups.length).toBe(4);
    const expected = [0, 1, 4, 8];
    for (let index = 0; index < expected.length; index++) {
      expect(Math.abs(groups[index]!.beat - expected[index]!)).toBeLessThan(0.35);
    }
    expect(groups.some((group) => Math.abs(group.beat - 5) < 0.2 || Math.abs(group.beat - 9) < 0.2)).toBe(false);
    expect(notes.every((entry) => entry.startBeat < 12)).toBe(true);
  });

  it('moves the voicing anchor with the FX contour instead of sitting on one pitch', () => {
    const leaping = attackGroups(generateMatchingStrings(INTRO_FX_NOTES).notes).map((group) => group.maxPitch);
    const flat = attackGroups(
      generateMatchingStrings([
        note('f1', 84, 0, 240, 80),
        note('f2', 84, 480, 240, 80),
        note('f3', 84, 1920, 240, 80),
        note('f4', 84, 3840, 960, 80),
      ]).notes
    ).map((group) => group.maxPitch);

    expect(leaping).toHaveLength(4);
    expect(flat).toHaveLength(4);
    expect(leaping).not.toEqual(flat);
    expect(leaping[1]! - leaping[0]!).toBeGreaterThan(4);
    expect(leaping[0]! - leaping[2]!).toBeGreaterThanOrEqual(-2);
    expect(leaping[2]! - leaping[3]!).toBeGreaterThan(4);
    expect(new Set(flat).size).toBe(1);
  });

  it('does not copy the reference pitch+onset signature and still voices as harmony', () => {
    const { notes, resolved } = generateMatchingStrings(INTRO_FX_NOTES);
    const groups = attackGroups(notes);
    expect(groups.every((group) => group.count >= 2)).toBe(true);
    const generatedSig = notes
      .map((entry) => `${entry.pitch}@${Math.round(entry.startBeat * 4) / 4}`)
      .sort()
      .join('|');
    const referenceSig = resolved.context.reference.notes
      .map((entry) => `${entry.pitch}@${Math.round((entry.startTick / 480) * 4) / 4}`)
      .sort()
      .join('|');
    expect(generatedSig).not.toBe(referenceSig);
  });

  it('keeps uncontextualized chord voicing on the stock bar-loop path', () => {
    const intent = buildSongIntent({
      tempo: 90,
      key: 'A Minor',
      genre: 'lofi',
      mood: 'chill',
      seed: 11,
    });
    const plan = buildFullSongHarmonicPlan(intent, 'stock-voicer')[0];
    expect(plan).toBeDefined();
    const stock = generateChordVoicing(4, 0.7, plan!, intent, 3, 'stock-voicer');
    expect(stock.length).toBeGreaterThan(8);
    const beats = [...new Set(stock.map((entry) => Math.floor(entry.startBeat / 4)))];
    expect(beats.length).toBeGreaterThan(2);
  });
});

describe('allocation create vs modify', () => {
  it('creates Strings 2 for a non-relational add when Strings already exists', () => {
    const project = collisionFixture();
    const stringsBefore = clipNoteSignature(project.tracks.find((track) => track.id === 'tr-strings'));
    const result = applyActionsToProject(
      project,
      [{
        type: 'add_instrument',
        parameters: {
          allocation: 'create',
          trackType: 'strings',
          trackName: 'Strings',
          section: 'intro',
        },
        reasoning: 'Add another strings layer',
      }],
      { userPrompt: 'add another layer of strings in the intro', recordHistory: false }
    );
    const added = result.tracks.filter((track) => !project.tracks.some((existing) => existing.id === track.id));
    expect(added).toHaveLength(1);
    expect(added[0]?.name).toBe('Strings 2');
    expect(clipNoteSignature(result.tracks.find((track) => track.id === 'tr-strings'))).toEqual(stringsBefore);
    expect(getTrackClips(added[0]!).every((clip) => clip.sectionId === 'sec-intro')).toBe(true);
  });

  it('does not create a track when making existing strings warmer', () => {
    const project = collisionFixture();
    const beforeCount = project.tracks.length;
    const result = applyActionsToProject(
      project,
      [{
        type: 'adjust_track',
        parameters: {
          allocation: 'modify',
          trackType: 'strings',
          trackName: 'Strings',
          intensity: 0.4,
        },
        reasoning: 'Warm the strings',
      }],
      { userPrompt: 'make the strings warmer', recordHistory: false }
    );
    expect(result.tracks).toHaveLength(beforeCount);
    expect(result.tracks.some((track) => track.name === 'Strings 2')).toBe(false);
  });
});

describe('reference follow create vs modify', () => {
  function pianoBassProject(): MusicProject {
    return fixtureProject({
      tracks: [
        namedClipTrack('tr-piano', 'Piano', 'piano', 'intro', 1, [
          note('p1', 60, 0, 480),
          note('p2', 64, 480, 480),
          note('p3', 67, 960, 480),
        ]),
        namedClipTrack('tr-bass', 'Bass', 'bass', 'intro', 1, [
          note('b1', 36, 0, 1920),
        ]),
        drumsTrack(),
      ],
    });
  }

  it('adds a new bass layer following the piano', () => {
    const project = pianoBassProject();
    const bassBefore = clipNoteSignature(project.tracks.find((track) => track.id === 'tr-bass'));
    const pianoBefore = clipNoteSignature(project.tracks.find((track) => track.id === 'tr-piano'));
    const result = applyActionsToProject(
      project,
      [{
        type: 'add_instrument',
        parameters: {
          allocation: 'create',
          trackType: 'bass',
          trackName: 'Bass',
          section: 'intro',
          referenceTrack: 'piano',
          relationship: 'follow',
        },
        reasoning: 'Add a bass line following the piano',
      }],
      { userPrompt: 'add a bass line following the piano', recordHistory: false }
    );
    const added = result.tracks.filter((track) => !project.tracks.some((existing) => existing.id === track.id));
    expect(added).toHaveLength(1);
    expect(added[0]?.type).toBe('bass');
    expect(clipNoteSignature(result.tracks.find((track) => track.id === 'tr-bass'))).toEqual(bassBefore);
    expect(clipNoteSignature(result.tracks.find((track) => track.id === 'tr-piano'))).toEqual(pianoBefore);
  });

  it('modifies existing bass to follow the piano without adding a track', () => {
    const project = pianoBassProject();
    const pianoBefore = clipNoteSignature(project.tracks.find((track) => track.id === 'tr-piano'));
    const bassBefore = clipNoteSignature(project.tracks.find((track) => track.id === 'tr-bass'));
    const result = applyActionsToProject(
      project,
      [{
        type: 'adjust_track',
        parameters: {
          allocation: 'modify',
          trackType: 'bass',
          trackName: 'Bass',
          section: 'intro',
          referenceTrack: 'piano',
          relationship: 'follow',
        },
        reasoning: 'Make the bass follow the piano',
      }],
      { userPrompt: 'make the bass follow the piano', recordHistory: false }
    );
    expect(result.tracks).toHaveLength(project.tracks.length);
    expect(clipNoteSignature(result.tracks.find((track) => track.id === 'tr-piano'))).toEqual(pianoBefore);
    expect(clipNoteSignature(result.tracks.find((track) => track.id === 'tr-bass'))).not.toEqual(bassBefore);
  });
});

describe('target isolation and melody protection', () => {
  it('leaves intro and verse unchanged when modifying the chorus', () => {
    const project = collisionFixture();
    const introBefore = getTrackClips(project.tracks.find((track) => track.id === 'tr-strings')!)
      .filter((clip) => clip.sectionId === 'sec-intro')
      .flatMap((clip) => clip.notes.map((entry) => `${entry.pitch}:${entry.startTick}`));
    const verseBefore = getTrackClips(project.tracks.find((track) => track.id === 'tr-strings')!)
      .filter((clip) => clip.sectionId === 'sec-verse')
      .flatMap((clip) => clip.notes.map((entry) => `${entry.pitch}:${entry.startTick}`));
    const result = applyActionsToProject(
      project,
      [{
        type: 'modify_section',
        parameters: {
          section: 'chorus',
          intensity: 0.95,
          protectRoles: ['melody'],
        },
        reasoning: 'Make the chorus punchier',
      }],
      { userPrompt: 'make the chorus punchier', recordHistory: false }
    );
    const strings = result.tracks.find((track) => track.id === 'tr-strings')!;
    const introAfter = getTrackClips(strings)
      .filter((clip) => clip.sectionId === 'sec-intro')
      .flatMap((clip) => clip.notes.map((entry) => `${entry.pitch}:${entry.startTick}`));
    const verseAfter = getTrackClips(strings)
      .filter((clip) => clip.sectionId === 'sec-verse')
      .flatMap((clip) => clip.notes.map((entry) => `${entry.pitch}:${entry.startTick}`));
    expect(introAfter).toEqual(introBefore);
    expect(verseAfter).toEqual(verseBefore);
  });

  it('keeps a melody track unchanged while modifying the chorus', () => {
    const melody = namedClipTrack('tr-melody', 'Melody', 'lead', 'intro', 1, [note('m1', 72, 0, 960)]);
    melody.midiData = {
      ...melody.midiData,
      clips: [
        ...getTrackClips(melody),
        {
          id: 'clip-melody-chorus',
          trackId: 'tr-melody',
          sectionId: 'sec-chorus',
          section: 'chorus',
          startBar: 13,
          lengthBars: 4,
          length: 4,
          pattern: 'melody-chorus',
          notes: [note('m2', 76, 0, 960)],
          updatedAt: '2020-01-01T00:00:00.000Z',
        },
      ],
    };
    const project = collisionFixture();
    project.tracks = [...project.tracks, melody];
    const melodyBefore = clipNoteSignature(melody);
    const after = applyActionsToProject(
      project,
      [{
        type: 'modify_section',
        parameters: {
          section: 'chorus',
          intensity: 0.9,
          protectRoles: ['melody'],
        },
        reasoning: 'Bigger chorus without touching melody',
      }],
      { userPrompt: "make the chorus bigger but don't change the melody", recordHistory: false }
    );
    expect(clipNoteSignature(after.tracks.find((track) => track.id === 'tr-melody'))).toEqual(melodyBefore);
  });
});

describe('failed edit rollback and commit candidate', () => {
  it('leaves the original project unchanged when reference resolution fails', () => {
    const project = fixtureProject();
    const snapshot = JSON.stringify(project);
    expect(() =>
      applyActionsToProject(
        project,
        [{
          type: 'add_instrument',
          parameters: {
            allocation: 'create',
            trackType: 'guitar',
            section: 'intro',
            referenceTrack: 'does-not-exist',
            relationship: 'match',
          },
        }],
        { userPrompt: 'add guitar matching the missing track', recordHistory: false }
      )
    ).toThrow(/Could not resolve reference track/);
    expect(JSON.stringify(project)).toBe(snapshot);
  });

  it('commits executeAIPlan output without rematerializing onto the source', () => {
    const project = collisionFixture();
    const composed = applyActionsToProject(
      project,
      [{
        type: 'add_instrument',
        parameters: {
          allocation: 'create',
          trackType: 'guitar',
          trackName: 'Guitar',
          section: 'intro',
          referenceTrack: 'strings',
          relationship: 'match',
        },
      }],
      { userPrompt: 'add guitar in the intro with matching the strings', recordHistory: false }
    );
    const executed = executeAIPlan(
      project,
      [{
        type: 'add_instrument',
        parameters: {
          allocation: 'create',
          trackType: 'guitar',
          trackName: 'Guitar',
          section: 'intro',
          referenceTrack: 'strings',
          relationship: 'match',
        },
      }],
      { userPrompt: 'add guitar in the intro with matching the strings', recordHistory: false }
    );
    expect(executed.project.tracks.map((track) => track.name).sort()).toEqual(
      composed.tracks.map((track) => track.name).sort()
    );
    const added = executed.project.tracks.filter((track) => !project.tracks.some((existing) => existing.id === track.id));
    expect(added).toHaveLength(1);
  });
});
