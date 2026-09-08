import type {
  SongIntent, PhraseNote, GenSong, GenTrack, GenClip, GenNote,
  SectionHarmonyPlan,
} from '../types';
import { buildSongIntent, SongBrain } from '../song-brain/SongBrain';
import { buildSongDNA } from '../song-dna/SongDNAPlanner';
import { buildFullSongHarmonicPlan } from '../harmony/HarmonicArchitect';
import { generateSectionPhrases, buildMotifSignature, phrasesToNotes } from '../melody/MelodyArchitect';
import { generateDrumTrack } from '../rhythm/GrooveEngine';
import { generateBassLine } from './BassLine';
import { generateChordVoicing } from './ChordVoicer';
import { generateTexturePad } from './TexturePad';
import { generateTransitionNotes } from '../transitions/TransitionEngine';
import { buildArrangementPlan, type TrackConfig, getActiveTracksForSection } from '../arrangement/ArrangementEngine';
import { createGenToken, deterministicPick } from '../prng';
import {
  buildSectionPerformanceProfile,
  countSectionOccurrences
} from '../performance-brain/SectionPerformanceProfile';
import { renderExpressiveNotes } from '../performance-brain/expressiveRenderer';

export interface GenerateOptions {
  tempo: number;
  key: string;
  genre: string;
  mood: string;
  seed?: number | undefined;
  durationBars?: number | undefined;
}

function applyExpressivePerformance(
  notes: GenNote[],
  section: SongIntent['sections'][number],
  track: TrackConfig,
  intent: SongIntent,
  previousNotes?: GenNote[]
): GenNote[] {
  const currentIndex = intent.sections.findIndex((candidate) => candidate.id === section.id);
  const occurrence = countSectionOccurrences(intent.sections, Math.max(0, currentIndex));
  const source = occurrence > 0 && previousNotes && previousNotes.length > 0
    ? previousNotes.map((note) => ({ ...note }))
    : notes;
  if (source.length === 0) {
    return source;
  }
  const profile = buildSectionPerformanceProfile(section, track, intent, {
    identityPreserving: occurrence > 0,
    occurrence
  });
  return renderExpressiveNotes(source, profile, {
    genre: intent.genre,
    instrument: track.role,
    energy: section.energy,
    sectionLengthBeats: section.length * 4
  });
}

function notesToGenNotes(notes: PhraseNote[], channel: number, token?: string): GenNote[] {
  return notes.map((n, i) => ({
    pitch: n.pitch,
    startBeat: n.startBeat,
    duration: n.duration,
    velocity: n.velocity,
    channel,
    id: token ? `${token}-note-${i}` : `n-${n.startBeat}-${n.pitch}-${i}`,
  }));
}

/** Size a transition clip so every note onset falls inside the half-open clip window. */
function transitionClipBounds(notes: GenNote[], fallbackStartBar: number): { startBar: number; length: number } {
  if (notes.length === 0) {
    return { startBar: Math.max(1, fallbackStartBar), length: 1 };
  }
  let minBeat = Infinity;
  let maxBeat = -Infinity;
  for (const n of notes) {
    minBeat = Math.min(minBeat, n.startBeat);
    maxBeat = Math.max(maxBeat, n.startBeat);
  }
  const startBar = Math.max(1, Math.floor(minBeat / 4) + 1);
  const endBarExclusive = Math.floor(maxBeat / 4) + 2; // include the bar of the last onset
  return { startBar, length: Math.max(1, endBarExclusive - startBar) };
}

// ---------------------------------------------------------------------------
// Per-role generators — each uses the full context it needs
// ---------------------------------------------------------------------------

function buildMelodyForSection(
  section: SongIntent['sections'][number],
  intent: SongIntent,
  channel: number,
  token: string,
  octave: number,
  densityMul: number,
  harmonicPlan?: SectionHarmonyPlan,
): GenNote[] {
  const motifIdx = Math.floor(section.index / 2) % intent.motifs.length;
  const motifSeed = intent.motifs[motifIdx]?.seed ?? intent.seed;
  const motif = buildMotifSignature(`melody-${section.id}-${motifSeed}`, 6);
  const scaleRoot = intent.scale.length > 0 ? (intent.scale[0] ?? 0) : 0;
  const basePitch = scaleRoot + 60;

  const phrases = generateSectionPhrases(
    section.type,
    section.length,
    motif,
    basePitch,
    octave,
    intent.scale,
    densityMul,
    `${token}:melody-${section.id}`,
    harmonicPlan,
  );
  const allNotes = phrasesToNotes(phrases);
  return notesToGenNotes(allNotes, channel, `${token}:melody-${section.id}`);
}

function buildDrumsForSection(
  section: SongIntent['sections'][number],
  energy: number,
  genre: string,
  channel: number,
  token: string,
): GenNote[] {
  const drumNotes = generateDrumTrack(
    section.length,
    section.type,
    energy,
    genre,
    `${token}:drums-${section.id}`,
  );
  return notesToGenNotes(drumNotes, channel, `${token}:drums-${section.id}`);
}

function buildBassForSection(
  section: SongIntent['sections'][number],
  energy: number,
  harmonicPlan: SectionHarmonyPlan,
  intent: SongIntent,
  channel: number,
  token: string,
): GenNote[] {
  const bassNotes = generateBassLine(
    section.length,
    energy,
    harmonicPlan,
    intent,
    `${token}:bass-${section.id}`,
  );
  return notesToGenNotes(bassNotes, channel, `${token}:bass-${section.id}`);
}

function buildChordsForSection(
  section: SongIntent['sections'][number],
  energy: number,
  harmonicPlan: SectionHarmonyPlan,
  intent: SongIntent,
  octave: number,
  channel: number,
  token: string,
): GenNote[] {
  const chordNotes = generateChordVoicing(
    section.length,
    energy,
    harmonicPlan,
    intent,
    octave,
    `${token}:chords-${section.id}`,
  );
  return notesToGenNotes(chordNotes, channel, `${token}:chords-${section.id}`);
}

function buildTextureForSection(
  section: SongIntent['sections'][number],
  energy: number,
  harmonicPlan: SectionHarmonyPlan,
  intent: SongIntent,
  channel: number,
  token: string,
): GenNote[] {
  const padNotes = generateTexturePad(
    section.length,
    energy,
    harmonicPlan,
    intent,
    `${token}:pad-${section.id}`,
  );
  return notesToGenNotes(padNotes, channel, `${token}:pad-${section.id}`);
}

// ---------------------------------------------------------------------------
// Transition collection
// ---------------------------------------------------------------------------

function collectTransitions(
  intent: SongIntent,
  token: string,
): Map<string, GenNote[]> {
  const transitionMap = new Map<string, GenNote[]>();

  for (const transition of intent.transitions) {
    const fromSection = intent.sections.find(s => s.id === transition.fromSection);
    const toSection = intent.sections.find(s => s.id === transition.toSection);
    if (!fromSection || !toSection) continue;

    const transitionNotes = generateTransitionNotes(
      fromSection,
      toSection,
      transition.type,
      intent.scale,
      `${token}:trans-${transition.id}`,
    );
    transitionMap.set(transition.id, notesToGenNotes(transitionNotes, 9, `${token}:trans-${transition.id}`));
  }

  return transitionMap;
}

// ---------------------------------------------------------------------------
// Main generation pipeline
// ---------------------------------------------------------------------------

export function generateSong(options: GenerateOptions): GenSong {
  const token = createGenToken(options.seed?.toString());

  // Phase 1: Planning Stage — Create SongDNA master blueprint
  const dna = buildSongDNA({
    tempo: options.tempo,
    key: options.key,
    genre: options.genre,
    mood: options.mood,
    seed: options.seed ?? undefined,
    durationBars: options.durationBars,
  });

  // Phase 2: SongBrain — Plan Musical Structure from SongDNA (NEVER generates notes)
  const songBrain = new SongBrain();
  const structurePlan = songBrain.planStructure(dna);

  const intent = buildSongIntent({
    tempo: options.tempo,
    key: options.key,
    genre: options.genre,
    mood: options.mood,
    seed: options.seed ?? undefined,
    durationBars: options.durationBars,
  });
  intent.dna = dna;
  intent.structurePlan = structurePlan;

  // Phase 2: Build harmonic architecture
  const harmonicPlans = buildFullSongHarmonicPlan(intent, token);

  // Phase 3: Build arrangement plan (which instruments in which sections)
  const arrangementPlan = buildArrangementPlan(intent, token);

  // Phase 4: Generate transitions
  const transitionNotes = collectTransitions(intent, token);

  // Phase 5: Generate per-section, per-track content
  const sectionClips = new Map<string, Map<string, GenNote[]>>();
  const rawSectionClips = new Map<string, Map<string, GenNote[]>>();

  for (const section of intent.sections) {
    const energy = section.energy;
    const harmonicPlan = harmonicPlans.find(p => p.sectionId === section.id);
    if (!harmonicPlan) continue;

    const activeTracks = getActiveTracksForSection(arrangementPlan, section.id);
    const sectionClipsMap = new Map<string, GenNote[]>();
    const rawMap = new Map<string, GenNote[]>();

    for (const track of activeTracks) {
      let notes: GenNote[] = [];

      switch (track.role) {
        case 'rhythm': {
          notes = buildDrumsForSection(section, energy, intent.genre, track.channel, token);
          break;
        }
        case 'bass': {
          notes = buildBassForSection(section, energy, harmonicPlan, intent, track.channel, token);
          break;
        }
        case 'harmony': {
          notes = buildChordsForSection(section, energy, harmonicPlan, intent, track.octave, track.channel, token);
          break;
        }
        case 'melody': {
          notes = buildMelodyForSection(section, intent, track.channel, token, track.octave, track.densityMultiplier, harmonicPlan);
          break;
        }
        case 'texture': {
          notes = buildTextureForSection(section, energy, harmonicPlan, intent, track.channel, token);
          break;
        }
        case 'fx': {
          // FX plays sparse melodic content in climactic sections
          if (section.dominantRole === 'climax' || section.dominantRole === 'release') {
            notes = buildMelodyForSection(section, intent, track.channel, token, track.octave + 1, 0.3, harmonicPlan);
          }
          break;
        }
      }

      if (notes.length > 0) {
        const previousSection = intent.sections.find((candidate, index) => candidate.type === section.type && index < section.index);
        const previousRaw = previousSection ? rawSectionClips.get(previousSection.id)?.get(track.id) : undefined;
        rawMap.set(track.id, (previousRaw ?? notes).map((note) => ({ ...note })));
        notes = applyExpressivePerformance(notes, section, track, intent, previousRaw);
      }

      sectionClipsMap.set(track.id, notes);
    }

    sectionClips.set(section.id, sectionClipsMap);
    rawSectionClips.set(section.id, rawMap);
  }

  // Phase 7: Assemble tracks and clips
  const tracks: GenTrack[] = arrangementPlan.tracks.map(track => {
    const clips: GenClip[] = [];

    for (const section of intent.sections) {
      const sectionNotes = sectionClips.get(section.id);
      const trackNotes = sectionNotes?.get(track.id);

      if (!sectionNotes?.has(track.id)) continue;

      const allNotes: GenNote[] = (trackNotes ?? [])
        .map(n => ({
          ...n,
          startBeat: n.startBeat + (section.startBar - 1) * 4,
        }))
        .sort((a, b) => a.startBeat - b.startBeat);

      if (allNotes.length === 0) continue;

      clips.push({
        trackId: track.id,
        sectionId: section.id,
        startBar: section.startBar,
        length: section.length,
        notes: allNotes,
        type: 'midi',
      });
    }

    return {
      id: track.id,
      name: track.name,
      type: track.type,
      gmProgram: track.gmProgram,
      channel: track.channel,
      clips,
    };
  });

  // Phase 8: Place transitions on appropriate tracks
  for (const transition of intent.transitions) {
    const transNotes = transitionNotes.get(transition.id);
    if (!transNotes || transNotes.length === 0) continue;
    const drumsTrack = tracks.find(t => t.type === 'drums');
    if (!drumsTrack) continue;

    const toSection = intent.sections.find(s => s.id === transition.toSection);
    if (!toSection) continue;

    const { startBar, length } = transitionClipBounds(transNotes, toSection.startBar - 1);
    drumsTrack.clips.push({
      trackId: drumsTrack.id,
      sectionId: `trans-${transition.id}`,
      startBar,
      length,
      notes: transNotes,
      type: 'midi',
    });
  }

  return {
    id: `song-${token}`,
    tempo: intent.tempo,
    key: intent.key,
    tracks: tracks.filter(t => t.clips.length > 0),
    totalBars: intent.totalBars,
    dna: intent.dna,
  };
}

// ---------------------------------------------------------------------------
// Generate from existing intent (for edit workflows)
// ---------------------------------------------------------------------------

export function generateSongFromIntent(intent: SongIntent): GenSong {
  if (!intent.dna) {
    intent.dna = buildSongDNA({
      tempo: intent.tempo,
      key: intent.key,
      genre: intent.genre,
      mood: intent.mood,
      seed: intent.seed,
      durationBars: intent.totalBars,
    });
  }
  if (!intent.structurePlan && intent.dna) {
    const songBrain = new SongBrain();
    intent.structurePlan = songBrain.planStructure(intent.dna);
  }
  const token = createGenToken(intent.seed.toString());
  const harmonicPlans = buildFullSongHarmonicPlan(intent, token);
  const arrangementPlan = buildArrangementPlan(intent, token);
  const transitionNotes = collectTransitions(intent, token);

  const sectionClips = new Map<string, Map<string, GenNote[]>>();
  const rawSectionClips = new Map<string, Map<string, GenNote[]>>();

  for (const section of intent.sections) {
    const energy = section.energy;
    const harmonicPlan = harmonicPlans.find(p => p.sectionId === section.id);
    if (!harmonicPlan) continue;

    const activeTracks = getActiveTracksForSection(arrangementPlan, section.id);
    const sectionClipsMap = new Map<string, GenNote[]>();
    const rawMap = new Map<string, GenNote[]>();

    for (const track of activeTracks) {
      let notes: GenNote[] = [];

      switch (track.role) {
        case 'rhythm':
          notes = buildDrumsForSection(section, energy, intent.genre, track.channel, token);
          break;
        case 'bass':
          notes = buildBassForSection(section, energy, harmonicPlan, intent, track.channel, token);
          break;
        case 'harmony':
          notes = buildChordsForSection(section, energy, harmonicPlan, intent, track.octave, track.channel, token);
          break;
        case 'melody':
          notes = buildMelodyForSection(section, intent, track.channel, token, track.octave, track.densityMultiplier, harmonicPlan);
          break;
        case 'texture':
          notes = buildTextureForSection(section, energy, harmonicPlan, intent, track.channel, token);
          break;
        case 'fx': {
          if (section.dominantRole === 'climax' || section.dominantRole === 'release') {
            notes = buildMelodyForSection(section, intent, track.channel, token, track.octave + 1, 0.3, harmonicPlan);
          }
          break;
        }
      }

      if (notes.length > 0) {
        const previousSection = intent.sections.find((candidate, index) => candidate.type === section.type && index < section.index);
        const previousRaw = previousSection ? rawSectionClips.get(previousSection.id)?.get(track.id) : undefined;
        rawMap.set(track.id, (previousRaw ?? notes).map((note) => ({ ...note })));
        notes = applyExpressivePerformance(notes, section, track, intent, previousRaw);
      }

      sectionClipsMap.set(track.id, notes);
    }
    sectionClips.set(section.id, sectionClipsMap);
    rawSectionClips.set(section.id, rawMap);
  }

  const tracks: GenTrack[] = arrangementPlan.tracks.map(track => {
    const clips: GenClip[] = [];
    for (const section of intent.sections) {
      const sectionNotes = sectionClips.get(section.id);
      const trackNotes = sectionNotes?.get(track.id);
      if (!sectionNotes?.has(track.id)) continue;

      const allNotes: GenNote[] = (trackNotes ?? [])
        .map(n => ({ ...n, startBeat: n.startBeat + (section.startBar - 1) * 4 }))
        .sort((a, b) => a.startBeat - b.startBeat);
      if (allNotes.length === 0) continue;

      clips.push({
        trackId: track.id,
        sectionId: section.id,
        startBar: section.startBar,
        length: section.length,
        notes: allNotes,
        type: 'midi',
      });
    }
    return { id: track.id, name: track.name, type: track.type, gmProgram: track.gmProgram, channel: track.channel, clips };
  });

  for (const transition of intent.transitions) {
    const transNotes = transitionNotes.get(transition.id);
    if (!transNotes || transNotes.length === 0) continue;
    const drumsTrack = tracks.find(t => t.type === 'drums');
    if (!drumsTrack) continue;
    const toSection = intent.sections.find(s => s.id === transition.toSection);
    if (!toSection) continue;
    const { startBar, length } = transitionClipBounds(transNotes, toSection.startBar - 1);
    drumsTrack.clips.push({
      trackId: drumsTrack.id,
      sectionId: `trans-${transition.id}`,
      startBar,
      length,
      notes: transNotes,
      type: 'midi',
    });
  }

  return {
    id: `song-${intent.seed}`,
    tempo: intent.tempo,
    key: intent.key,
    tracks: tracks.filter(t => t.clips.length > 0),
    totalBars: intent.totalBars,
    dna: intent.dna,
  };
}
