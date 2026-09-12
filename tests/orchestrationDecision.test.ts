import { describe, expect, it } from 'vitest';

import { PPQ, PROJECT_VERSION, type MusicAction, type MusicProject } from '../src/common/types';
import { getInstrumentDefinition } from '../src/audio/instruments/instrumentRegistry';
import { generateSongFromParams } from '../src/core-music/bridge/generationService';
import { compileInstrumentRoles, compileMusicPlanToSongIntent } from '../src/core-music/bridge/compileMusicPlan';
import { buildArrangementPlan } from '../src/core-music/arrangement/ArrangementEngine';
import { getTrackClips } from '../src/common/tracks';
import { buildProductionPlanFromCreateSong } from '../src/melodex-ai/production-plan';
import { applyGenreSynthPack } from '../src/services/mixBrain/genreInstruments';
import { cullEmptyGeneratedTracks } from '../src/services/midiGenerator';
import { validateAndExpandMusicPlansActions } from '../src/services/musicPlan';
import { orchestratedTracksFromMusicPlanDescriptors } from '../src/services/projectComposer';
import {
  buildOrchestrationDecision,
  clearRecentInstrumentMemory,
  isPadFamilyInstrument,
  isTextureFamilyTrack,
  isTextureFamilyTrackType,
  lofiCoherentIds,
  resolveInstrumentHint,
  toExplicitOrchestration,
  toProductionPlanTracks,
  type OrchestrationDecision,
} from '../src/music/orchestrationDecision';

const STRUCTURE = [
  { section: 'intro' as const, bars: 4, behavior: 'minimal' },
  { section: 'verse' as const, bars: 8, behavior: 'groove' },
  { section: 'chorus' as const, bars: 8, behavior: 'full' },
  { section: 'outro' as const, bars: 4, behavior: 'minimal' },
];

const HINT_TRACKS = [
  { type: 'drums' as const, density: 0.5, instrumentHint: 'dustyDrums' },
  { type: 'bass' as const, style: 'warm', instrumentHint: 'warmTapeBass' },
  { type: 'chords' as const, voicing: 'jazzy', instrumentHint: 'feltPiano' },
  { type: 'pads' as const, instrumentHint: 'tapePad' },
];

function hintedMusicPlan() {
  return {
    tempo: 85,
    key: 'A minor',
    genre: 'lofi',
    mood: 'chill' as const,
    structure: STRUCTURE,
    harmony: {
      progression: ['Am7', 'Dm7', 'G7', 'Cmaj7'],
      rhythmPattern: 'on-the-beat',
    },
    tracks: HINT_TRACKS,
  };
}

function createSongAction(seed: string): MusicAction {
  return {
    type: 'create_song',
    parameters: {
      genre: 'lofi',
      mood: 'chill',
      bpm: 85,
      key: 'A minor',
      orchestrationSeed: seed,
      musicPlan: hintedMusicPlan(),
    },
  } as MusicAction;
}

describe('orchestrationDecision', () => {
  it('preserves MusicPlan instrumentHint into the decision, explicit orchestration, and ProductionPlan', () => {
    const seed = 'hint-preserve-seed';
    const actions = [createSongAction(seed)];
    validateAndExpandMusicPlansActions(actions);
    const params = actions[0]!.parameters;
    const decision = params.orchestrationPlan as OrchestrationDecision;
    const explicit = params.explicitOrchestration as Array<{ instrumentId: string; trackType: string }>;

    expect(decision.tracks.map((t) => t.instrumentId)).toEqual(
      expect.arrayContaining(['dustyDrums', 'warmTapeBass', 'feltPiano', 'tapePad']),
    );
    expect(explicit.map((t) => t.instrumentId)).toEqual(
      expect.arrayContaining(['dustyDrums', 'warmTapeBass', 'feltPiano', 'tapePad']),
    );

    const plan = buildProductionPlanFromCreateSong(actions[0]!, 'generate a chill lofi beat');
    expect(plan.tracks.find((t) => t.type === 'drums')?.instrumentHint).toBe('dustyDrums');
    expect(plan.tracks.find((t) => t.type === 'bass')?.instrumentHint).toBe('warmTapeBass');
    expect(plan.tracks.find((t) => t.type === 'chords')?.instrumentHint).toBe('feltPiano');
    expect(plan.tracks.find((t) => t.type === 'pads')?.instrumentHint).toBe('tapePad');
  });

  it('does not force lofi harmonic roles to Rhodes', () => {
    const decision = buildOrchestrationDecision(
      {
        genre: 'lofi',
        mood: 'chill',
        structure: STRUCTURE,
        tracks: [
          { type: 'drums', instrumentHint: 'vinylKit' },
          { type: 'bass', instrumentHint: 'lofiSubBass' },
          { type: 'chords', instrumentHint: 'feltPiano' },
          { type: 'pads', instrumentHint: 'tapePad' },
        ],
      },
      'no-rhodes-force',
    );
    const chords = decision.tracks.find((t) => t.role === 'harmonicFoundation');
    const pads = decision.tracks.find((t) => t.role === 'padTexture');
    expect(chords?.instrumentId).toBe('feltPiano');
    expect(pads?.instrumentId).toBe('tapePad');
    expect(pads?.instrumentId).not.toBe(chords?.instrumentId);
  });

  it('does not assign piano and pads the same instrument id', () => {
    const decision = buildOrchestrationDecision(
      {
        genre: 'lofi',
        mood: 'chill',
        structure: STRUCTURE,
        tracks: [{ type: 'drums' }, { type: 'bass' }, { type: 'chords' }, { type: 'pads' }],
      },
      'distinct-harmony-pad',
    );
    const chords = decision.tracks.find((t) => t.role === 'harmonicFoundation');
    const pads = decision.tracks.find((t) => t.role === 'padTexture');
    expect(chords?.instrumentId).toBeTruthy();
    expect(pads?.instrumentId).toBeTruthy();
    expect(chords?.instrumentId).not.toBe(pads?.instrumentId);
  });

  it('does not inject sub_bass or strings when the plan only has drums/bass/chords/pads', () => {
    const decision = buildOrchestrationDecision(
      {
        genre: 'lofi',
        mood: 'chill',
        structure: STRUCTURE,
        tracks: [{ type: 'drums' }, { type: 'bass' }, { type: 'chords' }, { type: 'pads' }],
      },
      'no-inject',
    );
    const explicit = toExplicitOrchestration(decision);
    expect(explicit.some((t) => t.trackType === 'sub_bass')).toBe(false);
    expect(explicit.some((t) => t.trackType === 'strings')).toBe(false);
    expect(decision.tracks.filter((t) => t.role === 'bass')).toHaveLength(1);

    const composerOrch = orchestratedTracksFromMusicPlanDescriptors(
      [{ type: 'drums' }, { type: 'bass' }, { type: 'chords' }, { type: 'pads' }],
      'lofi',
      'no-inject-composer',
    );
    expect(composerOrch.some((t) => t.trackType === 'sub_bass')).toBe(false);
    expect(composerOrch.some((t) => t.trackType === 'strings')).toBe(false);
  });

  it('keeps a single bass role unless sub_bass is explicit', () => {
    const one = buildOrchestrationDecision(
      {
        genre: 'lofi',
        mood: 'chill',
        structure: STRUCTURE,
        tracks: [{ type: 'drums' }, { type: 'bass' }, { type: 'chords' }],
      },
      'one-bass',
    );
    expect(one.tracks.filter((t) => t.role === 'bass')).toHaveLength(1);

    const two = buildOrchestrationDecision(
      {
        genre: 'lofi',
        mood: 'chill',
        structure: STRUCTURE,
        tracks: [{ type: 'bass' }, { type: 'sub_bass' }, { type: 'drums' }],
      },
      'explicit-sub',
    );
    expect(two.tracks.filter((t) => t.role === 'bass').length).toBeGreaterThanOrEqual(1);
  });

  it('resolves similar instrument hints instead of unrelated defaults', () => {
    expect(resolveInstrumentHint('warm tape bass', 'bass', 'bass', 'lofi')).toBe('warmTapeBass');
    expect(resolveInstrumentHint('felt piano', 'harmonicFoundation', 'piano', 'lofi')).toBe('feltPiano');
    const fallback = resolveInstrumentHint('foo-piano', 'harmonicFoundation', 'piano', 'lofi');
    expect(fallback).toMatch(/piano|rhodes|keys/i);
    expect(fallback).not.toBe('ambient_haze');
  });

  it('produces diverse but lofi-coherent palettes across 20 seeds', () => {
    clearRecentInstrumentMemory();
    const harmonic = new Set<string>();
    const drums = new Set<string>();
    for (let i = 0; i < 20; i += 1) {
      const decision = buildOrchestrationDecision(
        {
          genre: 'lofi',
          mood: 'chill',
          structure: STRUCTURE,
          tracks: [{ type: 'drums' }, { type: 'bass' }, { type: 'chords' }, { type: 'pads' }],
        },
        `lofi-diversity-${i}`,
      );
      const foundation = decision.tracks.find((t) => t.role === 'harmonicFoundation')?.instrumentId;
      const kit = decision.tracks.find((t) => t.role === 'drums')?.instrumentId;
      if (foundation) harmonic.add(foundation);
      if (kit) drums.add(kit);
      expect(foundation && (
        lofiCoherentIds('harmonicFoundation').includes(foundation)
        || /piano|rhodes|guitar|keys|synth|pluck/i.test(foundation)
      )).toBeTruthy();
      expect(kit && (
        lofiCoherentIds('drums').includes(kit)
        || /^drum_/.test(kit)
        || /^percussion_/.test(kit)
        || /lofi|vinyl|dusty|break|kit/i.test(kit)
      )).toBeTruthy();
    }
    expect(harmonic.size).toBeGreaterThan(3);
    expect(drums.size).toBeGreaterThan(2);
    expect([...harmonic].every((id) => id === 'rhodes')).toBe(false);
  });

  it('uses the wider registry palette instead of only the handcrafted lofi favorites', () => {
    clearRecentInstrumentMemory();
    const ids = new Set<string>();
    for (let i = 0; i < 36; i += 1) {
      const decision = buildOrchestrationDecision(
        {
          genre: 'lofi',
          mood: 'chill',
          structure: STRUCTURE,
          tracks: [{ type: 'drums' }, { type: 'bass' }, { type: 'chords' }, { type: 'pads' }],
        },
        `registry-palette-${i}`,
      );
      for (const track of decision.tracks) {
        ids.add(track.instrumentId);
      }
    }
    expect([...ids].some((id) => /^(piano|pad|drum|bass|guitar|synth)_/.test(id))).toBe(true);
    expect([...ids].filter((id) => getInstrumentDefinition(id)).length).toBeGreaterThan(10);
  });

  it('adds richer instrumental layers for full-production lofi prompts', () => {
    const decision = buildOrchestrationDecision(
      {
        genre: 'lofi',
        mood: 'chill',
        prompt: 'generate a great lofi beat like suno without vocals',
        structure: STRUCTURE,
        tracks: [{ type: 'drums' }, { type: 'bass' }, { type: 'chords' }, { type: 'pads' }],
      },
      'full-produced-lofi',
    );
    expect(decision.tracks.length).toBeGreaterThanOrEqual(5);
    expect(decision.tracks.some((t) => t.role === 'harmonicSupport')).toBe(true);
    expect(decision.tracks.some((t) => t.role === 'counterMelody' || t.role === 'lead')).toBe(true);
    expect(decision.tracks.every((t) => !/choir|vocal/i.test(`${t.instrumentId} ${t.name}`))).toBe(true);
  });

  it('upgrades sparse emotional rock songs into full instrumental arrangements', () => {
    const actions: MusicAction[] = [{
      type: 'create_song',
      parameters: {
        orchestrationSeed: 'sparse-rock-song',
        musicPlan: {
          tempo: 120,
          key: 'A Minor',
          genre: 'rock',
          mood: 'emotional',
          structure: STRUCTURE,
          harmony: { progression: ['Am', 'F', 'C', 'G'], rhythmPattern: 'driving', voicingMotion: 'open' },
          tracks: [
            { type: 'drums', instrumentHint: 'rockKit', density: 0.72 },
            { type: 'bass', instrumentHint: 'bass_pick', style: 'driving eighths', sync: 'kick' },
            { type: 'chords', instrumentHint: 'guitar_electric', voicing: 'wide power chords' },
          ],
        },
      },
    } as MusicAction];

    validateAndExpandMusicPlansActions(actions, 'generate rock emotional song');
    const decision = actions[0]!.parameters.orchestrationPlan as OrchestrationDecision;
    const roles = decision.tracks.map((track) => track.role);

    expect(decision.tracks.length).toBeGreaterThan(8);
    expect(roles).toContain('padTexture');
    expect(roles.some((role) => role === 'lead' || role === 'counterMelody')).toBe(true);
    expect(roles).toContain('harmonicSupport');
    expect(roles).toContain('transitionalFx');
    expect(roles).toContain('earCandy');
    expect(decision.tracks.every((track) => !/^GM\s*\d+$/i.test(track.name))).toBe(true);
  });

  it('keeps full-production arrangements section-shaped instead of all layers playing everywhere', () => {
    const actions: MusicAction[] = [{
      type: 'create_song',
      parameters: {
        orchestrationSeed: 'cinematic-section-shape',
        musicPlan: {
          tempo: 95,
          key: 'C Minor',
          genre: 'cinematic',
          mood: 'emotional',
          structure: [
            { section: 'intro', bars: 4, behavior: 'minimal' },
            { section: 'verse', bars: 8, behavior: 'groove' },
            { section: 'chorus', bars: 8, behavior: 'full' },
            { section: 'bridge', bars: 4, behavior: 'contrast' },
            { section: 'outro', bars: 4, behavior: 'minimal' },
          ],
          harmony: { progression: ['Cm', 'Ab', 'Eb', 'Bb'], rhythmPattern: 'cinematic pulses' },
          tracks: [
            { type: 'drums', density: 0.7 },
            { type: 'bass', style: 'cinematic pulses' },
            { type: 'chords', voicing: 'wide piano' },
          ],
        },
      },
    } as MusicAction];

    validateAndExpandMusicPlansActions(actions, 'generate cinematic emotional music beat like a polished song');
    const decision = actions[0]!.parameters.orchestrationPlan as OrchestrationDecision;
    const activeSignatures = new Set(decision.tracks.map((track) => track.activeIn.join(',')));
    const introCount = decision.tracks.filter((track) => track.activeIn.includes('intro')).length;
    const chorusCount = decision.tracks.filter((track) => track.activeIn.includes('chorus')).length;
    const lead = decision.tracks.find((track) => track.role === 'lead' || track.role === 'counterMelody');
    const fx = decision.tracks.find((track) => track.role === 'transitionalFx');

    expect(decision.tracks.length).toBeGreaterThan(8);
    expect(activeSignatures.size).toBeGreaterThan(3);
    expect(chorusCount).toBeGreaterThan(introCount);
    expect(lead?.activeIn).not.toContain('intro');
    expect(fx?.activeIn.length).toBeLessThan(decision.tracks[0]!.activeIn.length + 2);
  });

  it('varies section activity between intro, verse, chorus, and outro', () => {
    const decision = buildOrchestrationDecision(
      {
        genre: 'lofi',
        mood: 'chill',
        structure: STRUCTURE,
        tracks: [{ type: 'drums' }, { type: 'bass' }, { type: 'chords' }, { type: 'pads' }],
      },
      'section-activity',
    );
    const bass = decision.tracks.find((t) => t.role === 'bass');
    const drums = decision.tracks.find((t) => t.role === 'drums');
    const keys = decision.tracks.find((t) => t.role === 'harmonicFoundation');
    expect(bass?.activeIn.includes('verse')).toBe(true);
    expect(bass?.activeIn.includes('chorus')).toBe(true);
    expect(bass?.activeIn.includes('intro')).toBe(false);
    expect(keys?.activeIn.includes('intro')).toBe(true);
    expect(drums?.activeIn.includes('outro')).toBe(false);
    const introCount = decision.tracks.filter((t) => t.activeIn.includes('intro')).length;
    const chorusCount = decision.tracks.filter((t) => t.activeIn.includes('chorus')).length;
    expect(chorusCount).toBeGreaterThan(introCount);
  });

  it('feeds the same activeIn matrix into ArrangementEngine', () => {
    const decision = buildOrchestrationDecision(
      {
        genre: 'lofi',
        mood: 'chill',
        structure: STRUCTURE,
        tracks: [{ type: 'drums' }, { type: 'bass' }, { type: 'chords' }, { type: 'pads' }],
      },
      'arrangement-engine-activeIn',
    );
    const intent = compileMusicPlanToSongIntent(
      {
        tempo: 85,
        key: 'A minor',
        genre: 'lofi',
        mood: 'chill',
        structure: STRUCTURE,
        harmony: { progression: ['Am7', 'Dm7'], rhythmPattern: 'on-the-beat' },
        tracks: toProductionPlanTracks(decision).map((track) => ({
          type: track.type,
          instrumentHint: track.instrumentHint,
          activeIn: [...track.activeIn],
        })),
      },
      7,
    );
    const arranged = buildArrangementPlan(intent, '7');
    const bass = arranged.tracks.find((t) => t.role === 'bass');
    const intro = intent.sections.find((s) => s.type === 'intro');
    const chorus = intent.sections.find((s) => s.type === 'chorus');
    expect(intro && bass && !bass.activeInSections.includes(intro.id)).toBe(true);
    expect(chorus && bass && bass.activeInSections.includes(chorus.id)).toBe(true);
  });

  it('uses the same orchestration decision for PFM ProductionPlan and rule-path explicit orchestration', () => {
    const seed = 'shared-decision-seed';
    const actions = [createSongAction(seed)];
    validateAndExpandMusicPlansActions(actions);
    const expanded = actions[0]!;
    const explicit = toExplicitOrchestration(expanded.parameters.orchestrationPlan as OrchestrationDecision);
    const plan = buildProductionPlanFromCreateSong(expanded, 'generate a chill lofi beat');
    const pfmIds = plan.tracks.map((t) => t.instrumentHint).filter(Boolean).sort();
    const ruleIds = explicit.map((t) => t.instrumentId).sort();
    expect(pfmIds).toEqual(ruleIds);
    for (const track of plan.tracks) {
      expect(track.activeIn?.length).toBeGreaterThan(0);
      expect(track.role).toBeTruthy();
    }
  });

  it('does not overwrite a decided kit during genre polish', () => {
    const project = {
      version: PROJECT_VERSION,
      id: 'p1',
      name: 't',
      bpm: 85,
      key: 'A minor',
      timeSignature: '4/4',
      arrangement: [],
      tracks: [
        {
          id: 'tr-drums',
          name: 'Dusty',
          type: 'drums',
          clips: [],
          color: '#000',
          volume: 0,
          pan: 0,
          muted: false,
          solo: false,
          instrumentId: 'dustyDrums',
        },
      ],
      durationBars: 16,
      createdAt: '',
      updatedAt: '',
      metadata: {},
    } as unknown as MusicProject;
    const packed = applyGenreSynthPack(project, 'lofi');
    expect(packed.tracks[0]?.instrumentId).toBe('dustyDrums');
    expect(packed.tracks[0]?.rendererId).toBe('sampled:kit_lofi');
  });

  it('culls visible tracks that have zero MIDI notes', () => {
    const project = {
      version: PROJECT_VERSION,
      id: 'p1',
      name: 't',
      bpm: 85,
      key: 'A minor',
      timeSignature: '4/4',
      arrangement: [],
      tracks: [
        {
          id: 'tr-keys',
          name: 'Felt',
          type: 'piano',
          clips: [
            {
              id: 'c1',
              trackId: 'tr-keys',
              section: 'verse',
              startBar: 1,
              lengthBars: 4,
              pattern: '',
              notes: [{ id: 'n1', pitch: 60, startTick: 0, durationTicks: 240, velocity: 80 }],
              updatedAt: '',
            },
          ],
          color: '#000',
          volume: 0,
          pan: 0,
          muted: false,
          solo: false,
        },
        {
          id: 'tr-strings',
          name: 'Strings',
          type: 'strings',
          clips: [],
          midiData: {
            clips: [{
              id: 'c2',
              trackId: 'tr-strings',
              section: 'verse',
              startBar: 1,
              lengthBars: 4,
              pattern: '',
              notes: [],
              updatedAt: '',
            }],
          },
          color: '#000',
          volume: 0,
          pan: 0,
          muted: false,
          solo: false,
        },
      ],
      durationBars: 16,
      createdAt: '',
      updatedAt: '',
      metadata: {},
    } as unknown as MusicProject;
    const culled = cullEmptyGeneratedTracks(project);
    expect(culled.tracks.map((t) => t.id)).toEqual(['tr-keys']);
  });

  it('keeps exactly one texture-family lane for a normal lofi drums+bass+chords+pads plan', () => {
    const seed = 'one-texture-lane';
    const actions = [createSongAction(seed)];
    validateAndExpandMusicPlansActions(actions);
    const params = actions[0]!.parameters;
    const decision = params.orchestrationPlan as OrchestrationDecision;
    const explicit = toExplicitOrchestration(decision);
    const plan = buildProductionPlanFromCreateSong(actions[0]!, 'generate a chill lofi beat');
    const intent = compileMusicPlanToSongIntent(
      {
        tempo: 85,
        key: 'A minor',
        genre: 'lofi',
        mood: 'chill',
        structure: STRUCTURE,
        harmony: { progression: ['Am7', 'Dm7'], rhythmPattern: 'on-the-beat' },
        tracks: toProductionPlanTracks(decision).map((track) => ({
          type: track.type,
          instrumentHint: track.instrumentHint,
          activeIn: [...track.activeIn],
        })),
      },
      7,
    );

    expect(decision.tracks.filter((t) => isTextureFamilyTrack(t))).toHaveLength(1);
    expect(explicit.filter((t) => isTextureFamilyTrack(t))).toHaveLength(1);
    expect(plan.tracks.filter((t) => isTextureFamilyTrackType(t.type) || t.role === 'padTexture')).toHaveLength(1);
    expect(intent.instrumentRoles.filter((r) => r.role === 'texture' || isTextureFamilyTrackType(r.type))).toHaveLength(1);

    const names = explicit.map((t) => t.name);
    expect(names.includes('Pads') && names.some((n) => /tape pad/i.test(n))).toBe(false);
  });

  it('never assigns harmonicSupport a pad instrument and omits pad-hinted support', () => {
    for (let i = 0; i < 12; i += 1) {
      const decision = buildOrchestrationDecision(
        {
          genre: 'lofi',
          mood: 'chill',
          structure: STRUCTURE,
          tracks: [{ type: 'drums' }, { type: 'bass' }, { type: 'chords' }, { type: 'pads' }],
        },
        `support-not-pad-${i}`,
      );
      const support = decision.tracks.find((t) => t.role === 'harmonicSupport');
      if (support) {
        expect(isPadFamilyInstrument(support.instrumentId, support.name)).toBe(false);
        expect(isTextureFamilyTrackType(support.trackType)).toBe(false);
      }
    }

    const omitted = buildOrchestrationDecision(
      {
        genre: 'lofi',
        mood: 'chill',
        structure: STRUCTURE,
        tracks: [
          { type: 'drums' },
          { type: 'bass' },
          { type: 'chords' },
          { type: 'guitar', instrumentHint: 'tapePad' },
        ],
      },
      'omit-pad-support',
    );
    expect(omitted.tracks.some((t) => t.role === 'harmonicSupport' && isPadFamilyInstrument(t.instrumentId, t.name))).toBe(false);
    expect(omitted.tracks.some((t) => t.role === 'harmonicSupport' && t.instrumentId === 'tapePad')).toBe(false);
  });

  it('collapses two texture trackTypes into one generateTexturePad stream', () => {
    const decision = buildOrchestrationDecision(
      {
        genre: 'lofi',
        mood: 'chill',
        structure: STRUCTURE,
        tracks: [
          { type: 'drums' },
          { type: 'bass' },
          { type: 'chords' },
          { type: 'pads', instrumentHint: 'tapePad' },
          { type: 'synth' },
          { type: 'ambient' },
        ],
      },
      'two-texture-types',
    );
    expect(decision.tracks.filter((t) => isTextureFamilyTrack(t))).toHaveLength(1);

    const roles = compileInstrumentRoles(
      {
        tempo: 85,
        key: 'A minor',
        genre: 'lofi',
        mood: 'chill',
        structure: STRUCTURE,
        harmony: { progression: ['Am7'], rhythmPattern: 'on-the-beat' },
        tracks: [
          { type: 'pads', instrumentHint: 'tapePad' },
          { type: 'synth' },
          { type: 'ambient' },
        ],
      },
      [
        { id: 'tr-pads', type: 'pads', name: 'Tape Pad', instrumentId: 'tapePad' },
        { id: 'tr-synth', type: 'synth', name: 'Pads' },
      ],
    );
    expect(roles.filter((r) => r.role === 'texture' || isTextureFamilyTrackType(r.type))).toHaveLength(1);

    const { project, song } = generateSongFromParams({
      tempo: 85,
      key: 'A minor',
      genre: 'lofi',
      mood: 'chill',
      seed: 9,
      musicPlan: {
        tempo: 85,
        key: 'A minor',
        genre: 'lofi',
        mood: 'chill',
        structure: STRUCTURE,
        harmony: { progression: ['Am7', 'Dm7'], rhythmPattern: 'on-the-beat' },
        tracks: [
          { type: 'pads', instrumentHint: 'tapePad' },
          { type: 'synth' },
          { type: 'ambient' },
        ],
      },
      existingTracks: [
        { id: 'tr-pads', type: 'pads', name: 'Tape Pad', instrumentId: 'tapePad' },
        { id: 'tr-synth', type: 'synth', name: 'Pads' },
      ],
    });
    const isTextureLaneType = (type: string) => type === 'pad' || isTextureFamilyTrackType(type);
    const uniqueIds = new Set([
      ...project.tracks.filter((t) => isTextureLaneType(t.type)).map((t) => t.id),
      ...song.tracks.filter((t) => isTextureLaneType(t.type)).map((t) => t.id),
    ]);
    expect(uniqueIds.size).toBe(1);
  });

  it('thins lofi+chill intro/outro drums but keeps EDM intro drums by default', () => {
    const lofi = buildOrchestrationDecision(
      {
        genre: 'lofi',
        mood: 'chill',
        structure: STRUCTURE,
        tracks: [{ type: 'drums' }, { type: 'bass' }, { type: 'chords' }, { type: 'pads' }],
      },
      'lofi-thin-intro',
    );
    const lofiDrums = lofi.tracks.find((t) => t.role === 'drums');
    const lofiBass = lofi.tracks.find((t) => t.role === 'bass');
    expect(lofiBass?.activeIn.includes('intro')).toBe(false);
    expect(lofiDrums?.activeIn.includes('intro')).toBe(false);
    expect(lofiDrums?.activeIn.includes('outro')).toBe(false);
    expect(lofiDrums?.activeIn.includes('chorus')).toBe(true);
    expect(lofiBass?.activeIn.includes('chorus')).toBe(true);

    const edm = buildOrchestrationDecision(
      {
        genre: 'edm',
        mood: 'energetic',
        structure: [
          { section: 'intro', bars: 4 },
          { section: 'verse', bars: 8 },
          { section: 'chorus', bars: 8 },
        ],
        tracks: [{ type: 'drums' }, { type: 'bass' }, { type: 'chords' }, { type: 'pads' }],
      },
      'edm-keeps-intro-drums',
    );
    expect(edm.tracks.find((t) => t.role === 'drums')?.activeIn.includes('intro')).toBe(true);
  });

  it('preserves MusicPlan bass activeIn and full intro drums on lofi+chill', () => {
    const preserved = buildOrchestrationDecision(
      {
        genre: 'lofi',
        mood: 'chill',
        structure: STRUCTURE,
        tracks: [
          { type: 'drums' },
          { type: 'bass', activeIn: ['intro', 'verse'] },
          { type: 'chords' },
          { type: 'pads' },
        ],
      },
      'explicit-bass-activein',
    );
    expect(preserved.tracks.find((t) => t.role === 'bass')?.activeIn).toEqual(['intro', 'verse']);

    const fullIntro = buildOrchestrationDecision(
      {
        genre: 'lofi',
        mood: 'chill',
        structure: [
          { section: 'intro', bars: 4, behavior: 'full' },
          { section: 'verse', bars: 8, behavior: 'groove' },
          { section: 'chorus', bars: 8, behavior: 'full' },
          { section: 'outro', bars: 4, behavior: 'minimal' },
        ],
        tracks: [{ type: 'drums' }, { type: 'bass' }, { type: 'chords' }, { type: 'pads' }],
      },
      'full-intro-drums',
    );
    expect(fullIntro.tracks.find((t) => t.role === 'drums')?.activeIn.includes('intro')).toBe(true);
  });

  it('copies MusicPlan track activeIn through validateAndExpandMusicPlansActions', () => {
    const actions: MusicAction[] = [{
      type: 'create_song',
      parameters: {
        genre: 'lofi',
        mood: 'chill',
        bpm: 85,
        key: 'A minor',
        orchestrationSeed: 'copy-activein',
        musicPlan: {
          ...hintedMusicPlan(),
          tracks: [
            HINT_TRACKS[0]!,
            { type: 'bass', style: 'warm', instrumentHint: 'warmTapeBass', activeIn: ['intro', 'verse'] },
            HINT_TRACKS[2]!,
            HINT_TRACKS[3]!,
          ],
        },
      },
    } as MusicAction];
    validateAndExpandMusicPlansActions(actions);
    const decision = actions[0]!.parameters.orchestrationPlan as OrchestrationDecision;
    expect(decision.tracks.find((t) => t.role === 'bass')?.activeIn).toEqual(['intro', 'verse']);
  });

  it('does not emit one pad note spanning the whole song', () => {
    const { project } = generateSongFromParams({
      tempo: 85,
      key: 'A minor',
      genre: 'lofi',
      mood: 'chill',
      seed: 11,
      musicPlan: {
        tempo: 85,
        key: 'A minor',
        genre: 'lofi',
        mood: 'chill',
        structure: STRUCTURE,
        harmony: { progression: ['Am7', 'Dm7', 'G7', 'Cmaj7'], rhythmPattern: 'on-the-beat' },
        tracks: HINT_TRACKS,
      },
    });
    const pad = project.tracks.find((t) => isTextureFamilyTrackType(t.type) || /pad/i.test(t.name));
    expect(pad).toBeTruthy();
    const notes = pad ? getTrackClips(pad).flatMap((c) => c.notes ?? []) : [];
    expect(notes.length).toBeGreaterThan(0);
    const songTicks = STRUCTURE.reduce((sum, s) => sum + s.bars, 0) * 4 * PPQ;
    const maxDuration = Math.max(...notes.map((n) => n.durationTicks));
    expect(maxDuration).toBeLessThan(songTicks);
  });

  it('emits distinct MIDI for harmonic foundation vs support when both exist', () => {
    const { project } = generateSongFromParams({
      tempo: 85,
      key: 'A minor',
      genre: 'lofi',
      mood: 'chill',
      seed: 42,
      musicPlan: {
        tempo: 85,
        key: 'A minor',
        genre: 'lofi',
        mood: 'chill',
        structure: STRUCTURE,
        harmony: {
          progression: ['Am7', 'Dm7', 'G7', 'Cmaj7'],
          rhythmPattern: 'on-the-beat',
        },
        tracks: [
          { type: 'chords', instrumentHint: 'feltPiano' },
          { type: 'guitar', instrumentHint: 'guitar_muted', activeIn: ['chorus', 'bridge'] },
        ],
      },
      existingTracks: [
        { id: 'tr-piano', type: 'piano', name: 'Felt', instrumentId: 'feltPiano' },
        { id: 'tr-guitar', type: 'guitar', name: 'Muted', instrumentId: 'guitar_muted', activeIn: ['chorus', 'bridge'] },
      ],
    });
    const piano = project.tracks.find((t) => t.id === 'tr-piano' || t.type === 'piano');
    const guitar = project.tracks.find((t) => t.id === 'tr-guitar' || t.type === 'guitar');
    const pianoNotes = piano ? getTrackClips(piano).flatMap((c) => c.notes ?? []) : [];
    const guitarNotes = guitar ? getTrackClips(guitar).flatMap((c) => c.notes ?? []) : [];
    expect(pianoNotes.length).toBeGreaterThan(0);
    if (guitar && guitarNotes.length > 0) {
      const pianoSig = pianoNotes.map((n) => `${n.pitch}:${n.startTick}`).join('|');
      const guitarSig = guitarNotes.map((n) => `${n.pitch}:${n.startTick}`).join('|');
      expect(guitarSig).not.toBe(pianoSig);
    }
  });

  it('honors GM instrument hints from the full library catalog', () => {
    expect(resolveInstrumentHint('Electric Piano 2', 'harmonicFoundation', 'piano', 'hiphop')).toBe('gm-005');
    expect(resolveInstrumentHint('Muted Trumpet', 'lead', 'lead', 'jazz')).toBe('gm-059');

    const decision = buildOrchestrationDecision(
      {
        genre: 'hiphop',
        mood: 'energetic',
        structure: STRUCTURE,
        tracks: [
          { type: 'drums', instrumentHint: 'trap-kit' },
          { type: 'bass', instrumentHint: '808Bass' },
          { type: 'chords', instrumentHint: 'Electric Piano 2' },
        ],
      },
      'gm-hint-hiphop',
    );
    expect(decision.tracks.some((track) => track.instrumentId === 'gm-005')).toBe(true);
  });
});
