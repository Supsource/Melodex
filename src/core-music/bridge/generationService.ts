import { generateSongFromIntent } from '../generator/SongGenerator';
import { genSongToMusicProject } from './adapter';
import { buildSongIntent } from '../song-brain/SongBrain';
import { compileMusicPlanToSongIntent, type MusicPlanCompileInput, type ExistingTrackRef } from './compileMusicPlan';
import { buildFullSongHarmonicPlan } from '../harmony/HarmonicArchitect';
import { interpretNaturalLanguage, applyPatchToIntent } from '../patch/PatchEngine';
import { buildArrangementPlan, getActiveTracksForSection } from '../arrangement/ArrangementEngine';
import { createGenToken } from '../prng';
import { applySectionHumanization } from '../humanization/Microtiming';
import { generateDrumTrack } from '../rhythm/GrooveEngine';
import { generateBassLine } from '../generator/BassLine';
import { generateChordVoicing } from '../generator/ChordVoicer';
import { generateTexturePad } from '../generator/TexturePad';
import { generateSectionPhrases, buildMotifSignature, phrasesToNotes } from '../melody/MelodyArchitect';
import type { SongIntent, GenNote, GenClip, GenSong, SectionHarmonyPlan } from '../types';
import type { SectionIntent, InstrumentRole } from '../types/song';
import type { TrackType } from '../../common/types';

export type GenerationRole = InstrumentRole['role'];

/** Map Melodex track types onto core-music generation roles. */
export function trackTypeToGenerationRole(trackType: string): GenerationRole {
  switch (trackType as TrackType) {
    case 'drums':
    case 'kick':
    case 'snare':
    case 'hihat':
    case 'percussion':
      return 'rhythm';
    case 'bass':
    case 'sub_bass':
    case 'synth_bass':
      return 'bass';
    case 'piano':
    case 'guitar':
    case 'acoustic_guitar':
    case 'electric_guitar':
    case 'strings':
    case 'organ':
    case 'violin':
    case 'cello':
      return 'harmony';
    case 'lead':
    case 'vocals':
      return 'melody';
    case 'pads':
    case 'ambient':
    case 'ambient_pad':
    case 'synth':
    case 'fx':
    default:
      return 'texture';
  }
}

export interface GenerateClipsForProjectTrackParams {
  intent: SongIntent;
  track: { id: string; type: string };
  section: { id: string; type: string; startBar: number; length: number };
  densityMultiplier?: number;
  seed?: string | number;
}

function resolveIntentSection(
  intent: SongIntent,
  section: GenerateClipsForProjectTrackParams['section']
): SectionIntent | undefined {
  return intent.sections.find((entry) => entry.id === section.id)
    ?? intent.sections.find((entry) => entry.type === section.type)
    ?? intent.sections.find((entry) => (
      section.startBar >= entry.startBar && section.startBar < entry.startBar + entry.length
    ));
}

/** Generate MIDI clips for an existing project track/section using the core-music pipeline. */
export function generateClipsForProjectTrack(params: GenerateClipsForProjectTrackParams): GenClip[] {
  const token = createGenToken(String(params.seed ?? `${params.track.id}:${params.section.id}`));
  const intentSection = resolveIntentSection(params.intent, params.section);
  if (!intentSection) {
    return [];
  }

  const harmonicPlans = buildFullSongHarmonicPlan(params.intent, token);
  const harmonicPlan = harmonicPlans.find((plan) => plan.sectionId === intentSection.id) ?? harmonicPlans[0];
  if (!harmonicPlan) {
    return [];
  }

  const role = trackTypeToGenerationRole(params.track.type);
  const generationSection: SectionIntent = {
    ...intentSection,
    id: params.section.id,
    type: params.section.type as SectionIntent['type'],
    startBar: params.section.startBar,
    length: params.section.length,
  };

  const generationTrack = {
    id: params.track.id,
    channel: 0,
    octave: role === 'bass' ? 2 : role === 'melody' ? 4 : 3,
    densityMultiplier: params.densityMultiplier ?? 1,
  };

  let notes = generateNotesForRole(role, generationSection, params.intent, harmonicPlan, generationTrack, token);
  if (notes.length === 0) {
    return [];
  }

  const humanized = applySectionHumanization(
    notes,
    generationSection.energy,
    generationSection.startBar,
    `${token}:human-${generationSection.id}-${params.track.id}`,
    params.intent.genre,
    role,
  );
  notes = notes.map((note, index) => ({
    ...note,
    startBeat: humanized[index]?.startBeat ?? note.startBeat,
    duration: humanized[index]?.duration ?? note.duration,
    velocity: humanized[index]?.velocity ?? note.velocity,
  }));

  const offsetNotes = notes.map((note) => ({
    ...note,
    startBeat: note.startBeat + (params.section.startBar - 1) * 4,
  })).sort((left, right) => left.startBeat - right.startBeat);

  return [{
    trackId: params.track.id,
    sectionId: params.section.id,
    startBar: params.section.startBar,
    length: params.section.length,
    notes: offsetNotes,
    type: 'midi',
  }];
}

export interface GenerateSongParams {
  tempo: number;
  key: string;
  genre: string;
  mood: string;
  seed?: number | undefined;
  durationBars?: number | undefined;
  musicPlan?: MusicPlanCompileInput;
  existingTracks?: ExistingTrackRef[];
  intent?: SongIntent;
}

export interface EditSongParams {
  prompt: string;
  currentIntent?: object;
}

export interface GenerateTrackRangeParams {
  intent: SongIntent;
  trackId: string;
  startBar: number;
  lengthBars: number;
  seed?: number;
}

export interface RegenerateFromIntentParams {
  intent: SongIntent;
  targetTrackIds?: string[];
  targetSectionIds?: string[];
}

export function generateSongFromParams(params: GenerateSongParams) {
  const intent = params.intent ?? (
    params.musicPlan
      ? compileMusicPlanToSongIntent(params.musicPlan, params.seed ?? 1, params.existingTracks)
      : buildSongIntent({
        tempo: params.tempo,
        key: params.key,
        genre: params.genre,
        mood: params.mood,
        seed: params.seed,
        durationBars: params.durationBars,
      })
  );

  const song = generateSongFromIntent(intent);
  const project = genSongToMusicProject(song, `${params.genre} Song`);

  return {
    project,
    intent,
    song,
    dna: song.dna,
  };
}

function notesToGenNotes(notes: { pitch: number; startBeat: number; duration: number; velocity: number }[], channel: number, token: string): GenNote[] {
  return notes.map((n, i) => ({
    pitch: n.pitch,
    startBeat: n.startBeat,
    duration: n.duration,
    velocity: n.velocity,
    channel,
    id: `${token}-note-${i}`,
  }));
}

/**
 * Generate MIDI for a single track in a bounded bar range.
 * Returns GenClip[] scoped to sections overlapping the range.
 */
export function generateTrackRange(params: GenerateTrackRangeParams): GenClip[] {
  const { intent, trackId, startBar, lengthBars, seed } = params;
  const token = createGenToken((seed ?? intent.seed).toString());
  const harmonicPlans = buildFullSongHarmonicPlan(intent, token);
  const arrangementPlan = buildArrangementPlan(intent, token);

  const endBar = startBar + lengthBars;
  const overlappingSections = intent.sections.filter(
    (s: { startBar: number; length: number }) => s.startBar < endBar && s.startBar + s.length > startBar
  );

  const clips: GenClip[] = [];

  for (const section of overlappingSections) {
    const harmonicPlan = harmonicPlans.find((p) => p.sectionId === section.id);
    if (!harmonicPlan) continue;

    const activeTracks = getActiveTracksForSection(arrangementPlan, section.id);
    const track = activeTracks.find((t) => t.id === trackId);
    if (!track) continue;

    let notes = generateNotesForRole(track.role, section, intent, harmonicPlan, track, token);

    if (notes.length > 0) {
      const humanized = applySectionHumanization(
        notes, section.energy, section.startBar,
        `${token}:human-${section.id}-${track.id}`,
        intent.genre, track.role,
      );
      notes = notes.map((n, i) => ({
        ...n,
        startBeat: humanized[i]?.startBeat ?? n.startBeat,
        duration: humanized[i]?.duration ?? n.duration,
        velocity: humanized[i]?.velocity ?? n.velocity,
      }));
    }

    const offsetNotes = notes.map((n) => ({
      ...n,
      startBeat: n.startBeat + (section.startBar - 1) * 4,
    })).sort((a, b) => a.startBeat - b.startBeat);

    if (offsetNotes.length > 0) {
      clips.push({
        trackId: track.id,
        sectionId: section.id,
        startBar: section.startBar,
        length: section.length,
        notes: offsetNotes,
        type: 'midi',
      });
    }
  }

  return clips;
}

function generateNotesForRole(
  role: string,
  section: SongIntent['sections'][number],
  intent: SongIntent,
  harmonicPlan: SectionHarmonyPlan,
  track: { id: string; channel: number; octave: number; densityMultiplier: number },
  token: string
): GenNote[] {
  switch (role) {
    case 'rhythm':
      return notesToGenNotes(
        generateDrumTrack(section.length, section.type, section.energy, intent.genre, `${token}:drums-${section.id}`),
        track.channel, `${token}:drums-${section.id}`
      );
    case 'bass':
      return notesToGenNotes(
        generateBassLine(section.length, section.energy, harmonicPlan, intent, `${token}:bass-${section.id}`),
        track.channel, `${token}:bass-${section.id}`
      );
    case 'harmony':
      return notesToGenNotes(
        generateChordVoicing(section.length, section.energy, harmonicPlan, intent, track.octave, `${token}:chords-${section.id}`),
        track.channel, `${token}:chords-${section.id}`
      );
    case 'melody': {
      const motifIdx = Math.floor(section.index / 2) % intent.motifs.length;
      const motifSeed = intent.motifs[motifIdx]?.seed ?? intent.seed;
      const motif = buildMotifSignature(`melody-${section.id}-${motifSeed}`, 6);
      const scaleRoot = intent.scale.length > 0 ? (intent.scale[0] ?? 0) : 0;
      const basePitch = scaleRoot + 60;
      const phrases = generateSectionPhrases(
        section.type, section.length, motif, basePitch, track.octave,
        intent.scale, track.densityMultiplier, `${token}:melody-${section.id}`,
        harmonicPlan,
      );
      return notesToGenNotes(phrasesToNotes(phrases), track.channel, `${token}:melody-${section.id}`);
    }
    case 'texture':
      return notesToGenNotes(
        generateTexturePad(section.length, section.energy, harmonicPlan, intent, `${token}:pad-${section.id}`),
        track.channel, `${token}:pad-${section.id}`
      );
    case 'fx':
      if (section.dominantRole === 'climax' || section.dominantRole === 'release') {
        const motifIdx = Math.floor(section.index / 2) % intent.motifs.length;
        const motifSeed = intent.motifs[motifIdx]?.seed ?? intent.seed;
        const motif = buildMotifSignature(`melody-${section.id}-${motifSeed}`, 6);
        const scaleRoot = intent.scale.length > 0 ? (intent.scale[0] ?? 0) : 0;
        const basePitch = scaleRoot + 60;
        const phrases = generateSectionPhrases(
          section.type, section.length, motif, basePitch, track.octave + 1,
          intent.scale, 0.3, `${token}:melody-${section.id}`,
          harmonicPlan,
        );
        return notesToGenNotes(phrasesToNotes(phrases), track.channel, `${token}:melody-${section.id}`);
      }
      return [];
    default:
      return [];
  }
}

/**
 * Regenerate from a patched intent, optionally scoped to specific tracks/sections.
 * Unscoped tracks/sections pass through unchanged when both targetTrackIds and
 * targetSectionIds are provided.
 */
export function regenerateFromIntent(params: RegenerateFromIntentParams) {
  const { intent, targetTrackIds, targetSectionIds } = params;
  const fullSong = generateSongFromIntent(intent);
  const fullProject = genSongToMusicProject(fullSong, 'Edited Song');

  if (!targetTrackIds && !targetSectionIds) {
    return { project: fullProject, intent, song: fullSong };
  }

  const filteredTracks = fullSong.tracks.map((track) => {
    if (targetTrackIds && !targetTrackIds.includes(track.id)) {
      return { ...track, clips: [] };
    }
    if (targetSectionIds) {
      return {
        ...track,
        clips: track.clips.filter((c) => targetSectionIds.includes(c.sectionId)),
      };
    }
    return track;
  });

  const filteredSong: GenSong = { ...fullSong, tracks: filteredTracks.filter((t) => t.clips.length > 0) };
  const filteredProject = genSongToMusicProject(filteredSong, 'Edited Song');
  return { project: filteredProject, intent, song: filteredSong };
}

export function editSongWithPrompt(params: EditSongParams) {
  const interpretation = interpretNaturalLanguage(params.prompt);
  if (!interpretation) return null;

  return {
    patches: interpretation.patches,
    summary: interpretation.summary,
  };
}

export function applyEdits(intent: object, patches: unknown[]) {
  let currentIntent = { ...intent } as any;

  for (const patch of patches as any[]) {
    if (patch.type && patch.operations) {
      currentIntent = applyPatchToIntent(currentIntent, patch);
    }
  }

  const song = generateSongFromIntent(currentIntent);
  const project = genSongToMusicProject(song, 'Edited Song');

  return {
    project,
    intent: currentIntent,
    song,
  };
}
