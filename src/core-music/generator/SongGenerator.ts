import type {
  SongIntent, PhraseNote, GenSong, GenTrack, GenClip, GenNote,
  SectionHarmonyPlan,
} from '../types';
import { buildSongIntent } from '../song-brain/SongBrain';
import { buildSongDNA } from '../song-dna/SongDNAPlanner';
import { buildFullSongHarmonicPlan } from '../harmony/HarmonicArchitect';
import { generateSectionPhrases, buildMotifSignature, phrasesToNotes } from '../melody/MelodyArchitect';
import { MotifEngine } from '../motif-engine/MotifEngine';
import type { MotifTransformationType, MotifTransformationOptions } from '../types/motifEngine';
import type { Hook } from '../types/hook';
import { generateDrumTrack } from '../rhythm/GrooveEngine';
import { generateBassLine } from './BassLine';
import { generateChordVoicing } from './ChordVoicer';
import { generateTexturePad } from './TexturePad';
import { generateSitarMelodyForSection, isSitarTrack } from '../../music/generators/sitar';
import {
  generateAcousticGuitarPartForSection,
  isAcousticGuitarTrack,
  projectHasBassFloor,
} from '../../music/generators/acousticGuitar';
import { generateTransitionNotes } from '../transitions/TransitionEngine';
import { buildArrangementPlan, getActiveTracksForSection } from '../arrangement/ArrangementEngine';
import { applyPerformancePlan } from '../performance/applyPerformancePlan';
import { applyProductionElementsToSong } from '../production-brain/applyProductionPlan';
import { ensureCompositionBrains } from '../song-brain/ensureCompositionBrains';
import { LAUNCH_GENERATION_BASELINE } from '../../services/launchGenerationBaseline';
import { createGenToken } from '../prng';
import { prefersSustainedHarmony } from '../taste/genreFamily';
import { resolveRoleNotes } from '../composer/resolveRoleNotes';
import { throwIfAborted } from '../../services/aiJob';

export interface GenerateOptions {
  tempo: number;
  key: string;
  genre: string;
  mood: string;
  seed?: number | undefined;
  durationBars?: number | undefined;
  signal?: AbortSignal;
}

function humanizeRoleNotes(
  notes: GenNote[],
  track: { id: string; role: string },
  section: SongIntent['sections'][number],
  intent: SongIntent,
  token: string,
): GenNote[] {
  if (notes.length === 0) return notes;
  const grooveRole = track.role === 'rhythm' || track.role === 'bass';
  if (!grooveRole && LAUNCH_GENERATION_BASELINE) return notes;
  return applyPerformancePlan(notes, {
    genre: intent.genre,
    role: track.role,
    energy: section.energy,
    seed: `${token}:human-${section.id}-${track.id}`,
    sectionType: section.type,
    trackId: track.id,
    ...(intent.performancePlan ? { plan: intent.performancePlan } : {}),
  });
}

function assembleSong(
  intent: SongIntent,
  token: string,
  tracks: GenTrack[],
  transitionNotes: Map<string, GenNote[]>,
): GenSong {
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

  const song: GenSong = {
    id: `song-${token}`,
    tempo: intent.tempo,
    key: intent.key,
    tracks: tracks.filter(t => t.clips.length > 0),
    totalBars: intent.totalBars,
    ...(intent.dna ? { dna: intent.dna } : {}),
  };
  return applyProductionElementsToSong(song, intent, token);
}

function notesToGenNotes(notes: PhraseNote[], channel: number, token?: string): GenNote[] {
  return notes.map((n, i) => ({
    pitch: n.pitch,
    startBeat: n.startBeat,
    duration: n.duration,
    velocity: n.velocity,
    channel,
    id: token ? `${token}-note-${i}` : `n-${n.startBeat}-${n.pitch}-${i}`,
    ...(n.articulation && n.articulation !== 'normal' ? { articulation: n.articulation } : {}),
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

export function buildMelodyForSection(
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

  // Phase 1: HookBrain wiring. When the interpreter/HookBrain has populated
  // `intent.hooks.mainHook`, prefer its interval pattern + rhythm as the motif
  // signature for hook-carrying sections (chorus / drop / release). This is
  // what makes the chorus sound recognizably "the hook" instead of a fresh
  // random motif — the previous behavior discarded HookBrain output entirely.
  //
  // Phase 1: Chorus-2 mutation pass. When the same hook is reused across
  // multiple choruses, transform it on the second (and later) occurrence via
  // `MotifEngine.transformHook` so chorus 2 does not sound identical to
  // chorus 1. The transformation is preferred from `intent.motifPlan`
  // (ArrangementBrain / MotifEngine.buildMotifStructurePlan output) when
  // present; otherwise a deterministic fallback is used based on how many
  // hook-carrying sections came before this one.
  const mainHook = intent.hooks?.mainHook;
  const useHookMotif =
    Boolean(mainHook) &&
    (section.type === 'chorus' || section.type === 'drop');

  const motif = useHookMotif && mainHook
    ? (() => {
        // Look up the planned transformation for this section, if any.
        const planned = intent.motifPlan?.assignments.find(
          (a) => a.sectionId === section.id
        );
        // Fallback: count prior hook-carrying sections in intent.sections up to
        // (but excluding) this one. First occurrence -> no transform. Later
        // occurrences alternate between rhythmic_variation and octave_displacement.
        let priorHookSections = 0;
        for (const prev of intent.sections) {
          if (prev.id === section.id) break;
          if (
            prev.type === 'chorus' ||
            prev.type === 'drop'
          ) {
            priorHookSections++;
          }
        }
        const fallbackTransformation: MotifTransformationType | undefined =
          priorHookSections === 0
            ? undefined
            : priorHookSections % 2 === 1
              ? 'rhythmic_variation'
              : 'octave_displacement';
        const transformation: MotifTransformationType | undefined =
          planned?.transformation ?? fallbackTransformation;

        // Apply transformation (if any) to the hook, then extract motif signature.
        const transformOpts: MotifTransformationOptions = {
          seed: `${section.id}:${transformation}`
        };
        if (transformation === 'rhythmic_variation') transformOpts.rhythmFactor = 1.25;
        if (transformation === 'octave_displacement') transformOpts.octaves = 1;
        const finalHook: Hook = transformation
          ? new MotifEngine().transformHook(mainHook, transformation, transformOpts)
          : mainHook;
        return {
          intervals: finalHook.intervalPattern.slice(),
          rhythm: finalHook.rhythm.slice(),
          length: Math.min(finalHook.intervalPattern.length, finalHook.rhythm.length)
        };
      })()
    : buildMotifSignature(`melody-${section.id}-${motifSeed}`, 6);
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
    {
      ...(intent.expressive?.melodicContour ? { contour: intent.expressive.melodicContour } : {}),
      ...(intent.expressive?.phraseLengthBars ? { phraseLengthBars: intent.expressive.phraseLengthBars } : {}),
      ...(intent.expressive?.repetitionVsVariation !== undefined
        ? { repetitionVsVariation: intent.expressive.repetitionVsVariation }
        : {}),
    },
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
  intent?: SongIntent,
): GenNote[] {
  const groovePlan = intent?.rhythmPlan?.sectionGrooves.find(
    (g) => g.sectionId === section.id || g.sectionType === section.type
  );
  const drumNotes = groovePlan
    ? generateDrumTrack(
        section.length,
        section.type,
        energy,
        genre,
        `${token}:drums-${section.id}`,
        groovePlan,
      )
    : generateDrumTrack(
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
  trackId: string,
  trackType: string,
): GenNote[] {
  const bassNotes = generateBassLine(
    section.length,
    energy,
    harmonicPlan,
    intent,
    `${token}:bass-${section.id}-${trackId}`,
    trackType === 'sub_bass' ? { pitchShift: -12 } : undefined,
  );
  return notesToGenNotes(bassNotes, channel, `${token}:bass-${section.id}-${trackId}`);
}

function buildChordsForSection(
  section: SongIntent['sections'][number],
  energy: number,
  harmonicPlan: SectionHarmonyPlan,
  intent: SongIntent,
  octave: number,
  channel: number,
  token: string,
  trackId: string,
  trackType: string,
): GenNote[] {
  const chill = prefersSustainedHarmony(intent.genre, intent.mood);
  const support = !chill && (trackType === 'guitar' || trackType === 'acoustic_guitar' || trackType === 'electric_guitar' || octave >= 4);
  const chordNotes = generateChordVoicing(
    section.length,
    energy,
    harmonicPlan,
    intent,
    octave,
    `${token}:chords-${section.id}-${trackId}`,
    chill
      ? {
        voicingStyle: 'sustained',
        toneCount: 4,
        velocityScale: section.type === 'chorus' || section.type === 'drop' ? 0.7 : 0.55,
      }
      : support
        ? { voicingStyle: 'arpeggio', registerCenter: 72, toneCount: 3, velocityScale: 0.78 }
        : undefined,
  );
  return notesToGenNotes(chordNotes, channel, `${token}:chords-${section.id}-${trackId}`);
}

function buildTextureForSection(
  section: SongIntent['sections'][number],
  energy: number,
  harmonicPlan: SectionHarmonyPlan,
  intent: SongIntent,
  channel: number,
  token: string,
  trackId: string,
): GenNote[] {
  const padNotes = generateTexturePad(
    section.length,
    energy,
    harmonicPlan,
    intent,
    `${token}:pad-${section.id}-${trackId}`,
    section.type,
  );
  return notesToGenNotes(padNotes, channel, `${token}:pad-${section.id}-${trackId}`);
}

function buildFxForSection(
  section: SongIntent['sections'][number],
  harmonicPlan: SectionHarmonyPlan,
  channel: number,
  token: string,
  trackId: string,
  densityMultiplier: number,
): GenNote[] {
  const root = harmonicPlan.progression.chords[0]?.rootMidi ?? 48;
  const low = Math.max(24, Math.min(48, root - 12));
  const high = Math.max(72, Math.min(96, root + 36));
  const energy = Math.max(0, Math.min(1, section.energy));
  const density = Math.max(0.25, Math.min(1.25, densityMultiplier || 1));
  const notes: PhraseNote[] = [];

  if (section.type === 'intro') {
    notes.push({ pitch: high - 7, startBeat: 0, duration: Math.min(2, section.length * 2), velocity: 0.34 + energy * 0.18, articulation: 'legato' });
  }
  if (section.type === 'build' || section.type === 'pre_chorus') {
    const start = Math.max(0, section.length * 4 - 4);
    notes.push({ pitch: high - 12, startBeat: start, duration: 3.5, velocity: 0.42 + energy * 0.22, articulation: 'legato' });
    notes.push({ pitch: high - 5, startBeat: start + 2, duration: 1.75, velocity: 0.36 + energy * 0.18 });
  }
  if (section.type === 'chorus' || section.type === 'drop' || section.dominantRole === 'climax' || section.dominantRole === 'release') {
    notes.push({ pitch: low, startBeat: 0, duration: 0.5, velocity: 0.58 + energy * 0.28, articulation: 'staccato' });
    if (section.length >= 8 && density > 0.5) {
      notes.push({ pitch: high, startBeat: section.length * 2, duration: 0.25, velocity: 0.34 + energy * 0.16, articulation: 'staccato' });
    }
  }
  if (section.type === 'bridge' || section.type === 'break') {
    notes.push({ pitch: high - 19, startBeat: 0, duration: 1, velocity: 0.32 + energy * 0.2 });
  }
  if (section.type === 'outro') {
    notes.push({ pitch: low - 5, startBeat: Math.max(0, section.length * 4 - 2), duration: 1.5, velocity: 0.34 + energy * 0.18, articulation: 'legato' });
  }

  return notesToGenNotes(notes, channel, `${token}:fx-${section.id}-${trackId}`);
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
  throwIfAborted(options.signal);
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

  const intent = buildSongIntent({
    tempo: options.tempo,
    key: options.key,
    genre: options.genre,
    mood: options.mood,
    seed: options.seed ?? undefined,
    durationBars: options.durationBars,
  });
  intent.dna = dna;
  ensureCompositionBrains(intent);

  // Phase 2: Build harmonic architecture
  const harmonicPlans = buildFullSongHarmonicPlan(intent, token);

  // Phase 3: Build arrangement plan (which instruments in which sections)
  const arrangementPlan = buildArrangementPlan(intent, token);

  // Phase 4: Generate transitions
  const transitionNotes = collectTransitions(intent, token);

  // Phase 5: Generate per-section, per-track content
  const sectionClips = new Map<string, Map<string, GenNote[]>>();

  for (const section of intent.sections) {
    throwIfAborted(options.signal);
    const energy = section.energy;
    const harmonicPlan = harmonicPlans.find(p => p.sectionId === section.id);
    if (!harmonicPlan) continue;

    const activeTracks = getActiveTracksForSection(arrangementPlan, section.id);
    const sectionClipsMap = new Map<string, GenNote[]>();

    for (const track of activeTracks) {
      let notes: GenNote[] = [];

      if (isAcousticGuitarTrack(track)) {
        notes = generateAcousticGuitarPartForSection(
          section,
          intent,
          harmonicPlan,
          token,
          track.densityMultiplier,
          track.channel,
          `${intent.genre} ${intent.mood}`,
          { bassPresent: projectHasBassFloor(intent.instrumentRoles), role: track.role }
        ).notes;
      } else switch (track.role) {
        case 'rhythm': {
          notes = buildDrumsForSection(section, energy, intent.genre, track.channel, token, intent);
          break;
        }
        case 'bass': {
          notes = buildBassForSection(section, energy, harmonicPlan, intent, track.channel, token, track.id, track.type);
          break;
        }
        case 'harmony': {
          notes = buildChordsForSection(section, energy, harmonicPlan, intent, track.octave, track.channel, token, track.id, track.type);
          break;
        }
        case 'melody': {
          notes = isSitarTrack(track)
            ? generateSitarMelodyForSection(
              section,
              intent,
              harmonicPlan,
              token,
              track.densityMultiplier,
              track.channel,
              `${intent.genre} ${intent.mood}`
            ).notes
            : buildMelodyForSection(section, intent, track.channel, token, track.octave, track.densityMultiplier, harmonicPlan);
          break;
        }
        case 'texture': {
          notes = buildTextureForSection(section, energy, harmonicPlan, intent, track.channel, token, track.id);
          break;
        }
        case 'fx': {
          notes = buildFxForSection(section, harmonicPlan, track.channel, token, track.id, track.densityMultiplier);
          break;
        }
      }

      notes = humanizeRoleNotes(notes, track, section, intent, token);

      sectionClipsMap.set(track.id, notes);
    }

    sectionClips.set(section.id, sectionClipsMap);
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

  return assembleSong(intent, token, tracks, transitionNotes);
}

// ---------------------------------------------------------------------------
// Generate from existing intent (for edit workflows)
// ---------------------------------------------------------------------------

export function generateSongFromIntent(intent: SongIntent, signal?: AbortSignal): GenSong {
  throwIfAborted(signal);
  ensureCompositionBrains(intent);
  const token = createGenToken(intent.seed.toString());
  const harmonicPlans = buildFullSongHarmonicPlan(intent, token);
  const arrangementPlan = buildArrangementPlan(intent, token);
  const transitionNotes = collectTransitions(intent, token);

  const sectionClips = new Map<string, Map<string, GenNote[]>>();

  for (const section of intent.sections) {
    throwIfAborted(signal);
    const energy = section.energy;
    const harmonicPlan = harmonicPlans.find(p => p.sectionId === section.id);
    if (!harmonicPlan) continue;

    const activeTracks = getActiveTracksForSection(arrangementPlan, section.id);
    const sectionClipsMap = new Map<string, GenNote[]>();

    for (const track of activeTracks) {
      const resolved = resolveRoleNotes({
        intent,
        section,
        role: track.role,
        channel: track.channel,
        generateAlgorithmic: () => {
          if (isAcousticGuitarTrack(track)) {
            return generateAcousticGuitarPartForSection(
              section,
              intent,
              harmonicPlan,
              token,
              track.densityMultiplier,
              track.channel,
              `${intent.genre} ${intent.mood}`,
              { bassPresent: projectHasBassFloor(intent.instrumentRoles), role: track.role }
            ).notes;
          }
          switch (track.role) {
            case 'rhythm':
              return buildDrumsForSection(section, energy, intent.genre, track.channel, token, intent);
            case 'bass':
              return buildBassForSection(section, energy, harmonicPlan, intent, track.channel, token, track.id, track.type);
            case 'harmony':
              return buildChordsForSection(section, energy, harmonicPlan, intent, track.octave, track.channel, token, track.id, track.type);
            case 'melody':
              return isSitarTrack(track)
                ? generateSitarMelodyForSection(
                  section,
                  intent,
                  harmonicPlan,
                  token,
                  track.densityMultiplier,
                  track.channel,
                  `${intent.genre} ${intent.mood}`
                ).notes
                : buildMelodyForSection(section, intent, track.channel, token, track.octave, track.densityMultiplier, harmonicPlan);
            case 'texture':
              return buildTextureForSection(section, energy, harmonicPlan, intent, track.channel, token, track.id);
            case 'fx':
              return buildFxForSection(section, harmonicPlan, track.channel, token, track.id, track.densityMultiplier);
            default:
              return [];
          }
        },
      });
      let notes = resolved.notes;
      if (resolved.source !== 'composer') {
        notes = humanizeRoleNotes(notes, track, section, intent, token);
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

  return assembleSong(intent, token, tracks, transitionNotes);
}
