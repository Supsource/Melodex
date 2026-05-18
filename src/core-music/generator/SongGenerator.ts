import type {
  SongIntent, PhraseNote, GenSong, GenTrack, GenClip, GenNote,
  SectionHarmonyPlan,
} from '../types';
import { buildSongIntent } from '../song-brain/SongBrain';
import { buildFullSongHarmonicPlan } from '../harmony/HarmonicArchitect';
import { generateSectionPhrases, buildMotifSignature, phrasesToNotes } from '../melody/MelodyArchitect';
import { generateDrumTrack } from '../rhythm/GrooveEngine';
import { generateBassLine } from './BassLine';
import { generateChordVoicing } from './ChordVoicer';
import { generateTexturePad } from './TexturePad';
import { generateTransitionNotes } from '../transitions/TransitionEngine';
import { buildArrangementPlan, type TrackConfig, getActiveTracksForSection } from '../arrangement/ArrangementEngine';
import { applySectionHumanization } from '../humanization/Microtiming';
import { createGenToken, deterministicPick } from '../prng';

export interface GenerateOptions {
  tempo: number;
  key: string;
  genre: string;
  mood: string;
  seed?: number | undefined;
  durationBars?: number | undefined;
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

function buildMelodyForSection(
  section: SongIntent['sections'][number],
  motifSeed: number,
  scale: number[],
  octave: number,
  densityMul: number,
  channel: number,
  token: string,
): GenNote[] {
  const motif = buildMotifSignature(`melody-${section.id}-${motifSeed}`, 6);
  const scaleRoot = scale.length > 0 ? (scale[0] ?? 0) : 0;
  const basePitch = scaleRoot + 60;
  const phrases = generateSectionPhrases(
    section.type,
    section.length,
    motif,
    basePitch,
    octave,
    scale,
    densityMul,
    `${token}:melody-${section.id}`,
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

export function generateSong(options: GenerateOptions): GenSong {
  const token = createGenToken(options.seed?.toString());

  const intent = buildSongIntent({
    tempo: options.tempo,
    key: options.key,
    genre: options.genre,
    mood: options.mood,
    seed: options.seed ?? undefined,
    durationBars: options.durationBars,
  });

  const harmonicPlans = buildFullSongHarmonicPlan(intent, token);

  const arrangementPlan = buildArrangementPlan(intent, token);

  const transitionNotes = collectTransitions(intent, token);

  const sectionClips = new Map<string, Map<string, GenNote[]>>();

  for (const section of intent.sections) {
    const energy = section.energy;
    const harmonicPlan = harmonicPlans.find(p => p.sectionId === section.id);
    if (!harmonicPlan) continue;

    const activeTracks = getActiveTracksForSection(arrangementPlan, section.id);
    const sectionClipsMap = new Map<string, GenNote[]>();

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
          const motifSeed = intent.motifs[0]?.seed ?? intent.seed;
          notes = buildMelodyForSection(section, motifSeed, intent.scale, track.octave, track.densityMultiplier, track.channel, token);
          break;
        }
        case 'texture': {
          notes = buildTextureForSection(section, energy, harmonicPlan, intent, track.channel, token);
          break;
        }
        case 'fx': {
          if (section.dominantRole === 'climax' || section.dominantRole === 'release') {
            notes = buildMelodyForSection(section, intent.seed, intent.scale, track.octave + 1, 0.5, track.channel, token);
          }
          break;
        }
      }

      if (notes.length > 0) {
        const humanized = applySectionHumanization(
          notes,
          energy,
          section.startBar,
          `${token}:human-${section.id}-${track.id}`,
        );
        notes = notes.map((n, i) => ({
          ...n,
          startBeat: humanized[i]?.startBeat ?? n.startBeat,
          duration: humanized[i]?.duration ?? n.duration,
          velocity: humanized[i]?.velocity ?? n.velocity,
        }));
      }

      sectionClipsMap.set(track.id, notes);
    }

    sectionClips.set(section.id, sectionClipsMap);
  }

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

  for (const transition of intent.transitions) {
    const transNotes = transitionNotes.get(transition.id);
    if (!transNotes || transNotes.length === 0) continue;
    const drumsTrack = tracks.find(t => t.type === 'drums');
    if (!drumsTrack) continue;

    const toSection = intent.sections.find(s => s.id === transition.toSection);
    if (!toSection) continue;

    const transClip: GenClip = {
      trackId: drumsTrack.id,
      sectionId: `trans-${transition.id}`,
      startBar: toSection.startBar - 1,
      length: 1,
      notes: transNotes,
      type: 'midi',
    };

    drumsTrack.clips.push(transClip);
  }

  return {
    id: `song-${token}`,
    tempo: intent.tempo,
    key: intent.key,
    tracks: tracks.filter(t => t.clips.length > 0),
    totalBars: intent.totalBars,
  };
}

export function generateSongFromIntent(intent: SongIntent): GenSong {
  const token = createGenToken(intent.seed.toString());
  const harmonicPlans = buildFullSongHarmonicPlan(intent, token);
  const arrangementPlan = buildArrangementPlan(intent, token);
  const transitionNotes = collectTransitions(intent, token);

  const sectionClips = new Map<string, Map<string, GenNote[]>>();

  for (const section of intent.sections) {
    const energy = section.energy;
    const harmonicPlan = harmonicPlans.find(p => p.sectionId === section.id);
    if (!harmonicPlan) continue;

    const activeTracks = getActiveTracksForSection(arrangementPlan, section.id);
    const sectionClipsMap = new Map<string, GenNote[]>();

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
        case 'melody': {
          const motifSeed = intent.motifs[0]?.seed ?? intent.seed;
          notes = buildMelodyForSection(section, motifSeed, intent.scale, track.octave, track.densityMultiplier, track.channel, token);
          break;
        }
        case 'texture':
          notes = buildTextureForSection(section, energy, harmonicPlan, intent, track.channel, token);
          break;
        case 'fx': {
          if (section.dominantRole === 'climax' || section.dominantRole === 'release') {
            notes = buildMelodyForSection(section, intent.seed, intent.scale, track.octave + 1, 0.5, track.channel, token);
          }
          break;
        }
      }

      if (notes.length > 0) {
        const humanized = applySectionHumanization(notes, energy, section.startBar, `${token}:human-${section.id}-${track.id}`);
        notes = notes.map((n, i) => ({
          ...n,
          startBeat: humanized[i]?.startBeat ?? n.startBeat,
          duration: humanized[i]?.duration ?? n.duration,
          velocity: humanized[i]?.velocity ?? n.velocity,
        }));
      }

      sectionClipsMap.set(track.id, notes);
    }
    sectionClips.set(section.id, sectionClipsMap);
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
    drumsTrack.clips.push({
      trackId: drumsTrack.id,
      sectionId: `trans-${transition.id}`,
      startBar: toSection.startBar - 1,
      length: 1,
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
  };
}
