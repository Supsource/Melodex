import { PROGRESSIONS_MAP } from '../../../src/music/chordLibrary';
import { createMidiNotesFromPattern, midiPatterns } from '../../../src/music/midiPatterns';
import { generateTrackMidi } from '../../../src/music/midiGenerators';
import { chordSymbolsFromProgression, chordsFromRomanProgression, getChordProgression } from '../../../src/music/musicTheory';
import { bassGrooves } from '../../../src/musicTheory/bassGrooves';
import { brassPhrases } from '../../../src/musicTheory/brassPhrases';
import { drumPatterns, tablaPatterns, worldPercPatterns } from '../../../src/musicTheory/drumPatterns';
import { guitarFigures } from '../../../src/musicTheory/guitarFigures';
import { melodyMotifs } from '../../../src/musicTheory/melodyMotifs';
import { woodwindPhrases } from '../../../src/musicTheory/woodwindPhrases';
import type { MidiLibraryCategory } from '../../../src/common/midiContentPack';
import {
  canonicalScale,
  renderArpeggio,
  renderBassGroove,
  renderBassOctave,
  renderBassWalk,
  renderBlockChords,
  renderBrokenChords,
  renderCompChords,
  renderFxImpact,
  renderFxRiser,
  renderGuitarFigure,
  renderMotif,
  renderPadSwell,
  renderPhrase,
  renderStaccatoChords
} from './transforms';
import { hitsToNotes, qualityOk, ruleNotesToMidiEvents, slug, titleCase } from './noteUtils';
import { CANONICAL_KEY, type MidiCoreCandidate } from './types';

function progressionSources() {
  return Object.entries(PROGRESSIONS_MAP).flatMap(([genre, rows]) =>
    rows.map((row, index) => ({ genre, row, index, sourceId: `prog:${genre}:${index}` }))
  );
}

function normalizeGenre(genre: string): 'lofi' | 'pop' | 'hiphop' | 'cinematic' {
  const lowered = genre.toLowerCase();
  if (lowered === 'pop' || lowered === 'hiphop' || lowered === 'cinematic') {
    return lowered;
  }
  return 'lofi';
}

function makeCandidate(
  partial: Omit<MidiCoreCandidate, 'priority'> & { priority?: number }
): MidiCoreCandidate | null {
  const isDrums = partial.category === 'Drums' || partial.category === 'World';
  if (!qualityOk(partial.notes, partial.bars, isDrums)) {
    return null;
  }
  return { ...partial, priority: partial.priority ?? 0 };
}

function authoredCandidates(): MidiCoreCandidate[] {
  const out: MidiCoreCandidate[] = [];
  for (const pattern of midiPatterns) {
    const category: MidiLibraryCategory =
      pattern.category === 'Lead'
        ? pattern.id.includes('arp')
          ? 'Arpeggios'
          : 'Melodies'
        : (pattern.category as MidiLibraryCategory);
    const notes = createMidiNotesFromPattern(pattern, 1, category === 'Drums' ? 9 : 0);
    const candidate = makeCandidate({
      id: pattern.id,
      name: pattern.name,
      category,
      sourceId: `authored:${pattern.id}`,
      transformId: 'authored.pattern',
      sourceFamily: 'authored-pattern',
      musicalRole: category.toLowerCase(),
      bars: pattern.durationBars,
      bpm: 90,
      notes,
      tags: [...pattern.tags, 'authored'],
      instrumentId: category === 'Drums' ? 'drum_acoustic' : category === 'Bass' ? 'bass_round' : 'rhodes',
      provenance: 'melodex-authored',
      priority: 1000
    });
    if (candidate) {
      out.push(candidate);
    }
  }
  return out;
}

function drumCandidates(): MidiCoreCandidate[] {
  const out: MidiCoreCandidate[] = [];
  const kicks = drumPatterns.kick;
  const snares = drumPatterns.snare;
  const hats = drumPatterns.hats;

  for (let i = 0; i < kicks.length; i += 1) {
    for (const bars of [2, 4] as const) {
      const kick = kicks[i]!;
      const snare = snares[i % snares.length]!;
      const hat = hats[i % hats.length]!;
      const notes = [
        ...hitsToNotes(kick, 36, bars, 9, 0.4, 118),
        ...hitsToNotes(snare, 38, bars, 9, 0.3, 108),
        ...hitsToNotes(hat, 42, bars, 9, 0.12, 72)
      ];
      const candidate = makeCandidate({
        id: `drum-groove-${i}-${bars}`,
        name: titleCase(`Groove ${i}`),
        category: 'Drums',
        sourceId: `drum:${i}`,
        transformId: 'drum.full-groove',
        sourceFamily: 'drum-combo',
        musicalRole: 'groove',
        bars,
        bpm: 90,
        notes,
        tags: ['drums', 'groove'],
        instrumentId: 'drum_acoustic',
        provenance: 'melodex-generated',
        priority: 80
      });
      if (candidate) {
        out.push(candidate);
      }

      const halfSnare = snare.map((beat) => (beat >= 2 ? beat - 1 : beat));
      const halfNotes = [
        ...hitsToNotes(kick, 36, bars, 9, 0.4, 112),
        ...hitsToNotes(halfSnare, 38, bars, 9, 0.3, 100),
        ...hitsToNotes(hat, 42, bars, 9, 0.12, 68)
      ];
      const halfCandidate = makeCandidate({
        id: `drum-halftime-${i}-${bars}`,
        name: titleCase(`Half-Time ${i}`),
        category: 'Drums',
        sourceId: `drum:${i}`,
        transformId: 'drum.half-time-variant',
        sourceFamily: 'drum-combo',
        musicalRole: 'half-time',
        bars,
        bpm: 88,
        notes: halfNotes,
        tags: ['drums', 'half-time'],
        instrumentId: 'drum_acoustic',
        provenance: 'melodex-generated',
        priority: 70
      });
      if (halfCandidate) {
        out.push(halfCandidate);
      }
    }
  }
  return out;
}

function bassCandidates(): MidiCoreCandidate[] {
  const out: MidiCoreCandidate[] = [];
  const chords = getChordProgression(CANONICAL_KEY, 'lofi', 'bass:canonical');
  const root = Math.max(28, Math.min(48, (chords[0]?.root ?? 45) - 12));

  for (let i = 0; i < bassGrooves.length; i += 1) {
    const groove = bassGrooves[i]!;
    for (const bars of [2, 4] as const) {
      const transforms = [
        {
          id: 'bass.groove-root',
          notes: renderBassGroove(groove.pattern, root, bars),
          role: 'root-groove'
        },
        {
          id: 'bass.groove-walk',
          notes: renderBassWalk(chords, `bass-walk:${groove.name}`),
          role: 'walking'
        },
        {
          id: 'bass.groove-octave',
          notes: renderBassOctave(groove.pattern, root, bars),
          role: 'octave-groove'
        }
      ];

      for (const transform of transforms) {
        const candidate = makeCandidate({
          id: `bass-${slug(groove.name)}-${slug(transform.id)}-${bars}`,
          name: titleCase(`${groove.name} ${transform.role}`),
          category: 'Bass',
          sourceId: `bass:${slug(groove.name)}`,
          transformId: transform.id,
          sourceFamily: 'bass-groove',
          musicalRole: transform.role,
          bars,
          bpm: 88,
          notes: transform.notes,
          tags: ['bass', groove.name],
          instrumentId: 'bass_round',
          provenance: 'melodex-generated',
          key: CANONICAL_KEY,
          priority: 75
        });
        if (candidate) {
          out.push(candidate);
        }
      }
    }
  }
  return out;
}

function progressionCandidates(): MidiCoreCandidate[] {
  const out: MidiCoreCandidate[] = [];
  const scale = canonicalScale();

  for (const source of progressionSources()) {
    const genre = normalizeGenre(source.genre);
    const chords = chordsFromRomanProgression(CANONICAL_KEY, source.row);
    const symbols = chordSymbolsFromProgression(chords);
    const baseTags = [source.genre, 'progression'];

    const chordTransforms = [
      { id: 'chords.block', role: 'harmony-block', bars: 4 as const, render: () => renderBlockChords(chords, 4) },
      { id: 'chords.block-2', role: 'harmony-block', bars: 2 as const, render: () => renderBlockChords(chords, 2) },
      { id: 'chords.block-inv1', role: 'harmony-inversion', bars: 4 as const, render: () => renderBlockChords(chords, 4, 1) },
      { id: 'chords.broken', role: 'harmony-broken', bars: 4 as const, render: () => renderBrokenChords(chords, 4) },
      { id: 'chords.staccato', role: 'harmony-staccato', bars: 4 as const, render: () => renderStaccatoChords(chords, 4) },
      { id: 'chords.pad-swell', role: 'harmony-pad', bars: 8 as const, render: () => renderPadSwell(chords, 8) }
    ];

    for (let rhythmIndex = 0; rhythmIndex < 14; rhythmIndex += 1) {
      const compNotes = renderCompChords(chords, 4, rhythmIndex);
      const compCandidate = makeCandidate({
        id: `chords-${source.genre}-${source.index}-comp-${rhythmIndex}`,
        name: titleCase(`${source.genre} Comp ${source.index} ${rhythmIndex}`),
        category: 'Chords',
        sourceId: source.sourceId,
        transformId: `chords.comp.${rhythmIndex}`,
        sourceFamily: 'chord-progression',
        musicalRole: 'harmony-comp',
        bars: 4,
        bpm: 84,
        notes: compNotes,
        tags: [...baseTags, 'comp'],
        instrumentId: 'rhodes',
        provenance: 'melodex-generated',
        genre: source.genre,
        key: CANONICAL_KEY,
        subCategory: 'comp',
        priority: 65
      });
      if (compCandidate) {
        out.push(compCandidate);
      }
    }

    for (const transform of chordTransforms) {
      const candidate = makeCandidate({
        id: `chords-${source.genre}-${source.index}-${slug(transform.id)}`,
        name: titleCase(`${source.genre} ${transform.role}`),
        category: 'Chords',
        sourceId: source.sourceId,
        transformId: transform.id,
        sourceFamily: 'chord-progression',
        musicalRole: transform.role,
        bars: transform.bars,
        bpm: 84,
        notes: transform.render(),
        tags: [...baseTags, transform.role],
        instrumentId: 'rhodes',
        provenance: 'melodex-generated',
        genre: source.genre,
        key: CANONICAL_KEY,
        subCategory: transform.role,
        priority: 68
      });
      if (candidate) {
        out.push(candidate);
      }
    }

    const arpModes = ['ascending', 'descending', 'alternate', 'spread', 'triplet', 'syncopated'] as const;
    for (const mode of arpModes) {
      for (const bars of [2, 4, 8] as const) {
        const candidate = makeCandidate({
          id: `arp-${source.genre}-${source.index}-${mode}-${bars}`,
          name: titleCase(`${source.genre} Arp ${mode}`),
          category: 'Arpeggios',
          sourceId: source.sourceId,
          transformId: `arp.${mode}`,
          sourceFamily: 'chord-progression',
          musicalRole: `arp-${mode}`,
          bars,
          bpm: 96,
          notes: renderArpeggio(chords, bars, mode, source.index),
          tags: [...baseTags, 'arp', mode],
          instrumentId: 'pluck_crystal',
          provenance: 'melodex-generated',
          genre: source.genre,
          key: CANONICAL_KEY,
          priority: 62
        });
        if (candidate) {
          out.push(candidate);
        }
      }
    }

    const pianoSections = [
      { section: 'verse' as const, id: 'piano.verse', role: 'piano-verse', bars: 4 },
      { section: 'chorus' as const, id: 'piano.chorus', role: 'piano-chorus', bars: 4 }
    ];
    for (const piano of pianoSections) {
      const notes = ruleNotesToMidiEvents(
        generateTrackMidi('piano', piano.section, CANONICAL_KEY, genre, piano.bars, {
          seed: `${source.sourceId}:${piano.id}`,
          progression: symbols
        }),
        0
      );
      const candidate = makeCandidate({
        id: `piano-${source.genre}-${source.index}-${piano.section}`,
        name: titleCase(`${source.genre} Piano ${piano.section}`),
        category: 'Piano',
        sourceId: source.sourceId,
        transformId: piano.id,
        sourceFamily: 'role-renderer',
        musicalRole: piano.role,
        bars: piano.bars,
        bpm: 84,
        notes,
        tags: [...baseTags, 'piano'],
        instrumentId: 'grandPiano',
        provenance: 'melodex-generated',
        genre: source.genre,
        key: CANONICAL_KEY,
        priority: 60
      });
      if (candidate) {
        out.push(candidate);
      }
    }

    for (let figureIndex = 0; figureIndex < guitarFigures.length; figureIndex += 1) {
      const figure = guitarFigures[figureIndex]!;
      for (const bars of [2, 4] as const) {
        const notes = renderGuitarFigure(chords, figure.beats, bars, figure.fingerpick);
        const candidate = makeCandidate({
          id: `guitar-${source.genre}-${source.index}-${slug(figure.name)}-${bars}`,
          name: titleCase(`${source.genre} ${figure.name}`),
          category: 'Guitar',
          sourceId: source.sourceId,
          transformId: `guitar.${figure.fingerpick ? 'fingerpick' : 'strum'}.${slug(figure.name)}`,
          sourceFamily: 'guitar-figure',
          musicalRole: figure.fingerpick ? 'fingerpick' : 'strum',
          bars,
          bpm: 86,
          notes,
          tags: [...baseTags, 'guitar', figure.name],
          instrumentId: 'guitar_clean',
          provenance: 'melodex-generated',
          genre: source.genre,
          key: CANONICAL_KEY,
          priority: 58
        });
        if (candidate) {
          out.push(candidate);
        }
      }
    }

    const stringSections = [
      { section: 'verse' as const, bars: 4, id: 'strings.sustain' },
      { section: 'chorus' as const, bars: 8, id: 'strings.sustain-chorus' }
    ];
    for (const strings of stringSections) {
      const notes = ruleNotesToMidiEvents(
        generateTrackMidi('strings', strings.section, CANONICAL_KEY, genre, strings.bars, {
          seed: `${source.sourceId}:${strings.id}`,
          progression: symbols
        }),
        0
      );
      const candidate = makeCandidate({
        id: `strings-${source.genre}-${source.index}-${strings.section}`,
        name: titleCase(`${source.genre} Strings ${strings.section}`),
        category: 'Strings',
        sourceId: source.sourceId,
        transformId: strings.id,
        sourceFamily: 'role-renderer',
        musicalRole: 'strings-sustain',
        bars: strings.bars,
        bpm: 80,
        notes,
        tags: [...baseTags, 'strings'],
        instrumentId: 'stringEnsemble',
        provenance: 'melodex-generated',
        genre: source.genre,
        key: CANONICAL_KEY,
        priority: 55
      });
      if (candidate) {
        out.push(candidate);
      }
    }

    if (source.index % 2 === 0) {
      const leadNotes = ruleNotesToMidiEvents(
        generateTrackMidi('lead', 'chorus', CANONICAL_KEY, genre, 4, {
          seed: `${source.sourceId}:synth.lead`,
          progression: symbols
        }),
        0
      );
      const leadCandidate = makeCandidate({
        id: `synth-${source.genre}-${source.index}-lead`,
        name: titleCase(`${source.genre} Synth Lead`),
        category: 'Synth',
        sourceId: source.sourceId,
        transformId: 'synth.lead',
        sourceFamily: 'role-renderer',
        musicalRole: 'synth-lead',
        bars: 4,
        bpm: 98,
        notes: leadNotes,
        tags: [...baseTags, 'synth', 'lead'],
        instrumentId: 'synth_analog',
        provenance: 'melodex-generated',
        genre: source.genre,
        key: CANONICAL_KEY,
        priority: 54
      });
      if (leadCandidate) {
        out.push(leadCandidate);
      }
    }
  }

  for (let i = 0; i < melodyMotifs.length; i += 1) {
    const motif = melodyMotifs[i]!;
    const modes = ['straight', 'syncopated', 'octave-double', 'call-response'] as const;
    for (const mode of modes) {
      for (const bars of [2, 4] as const) {
        const candidate = makeCandidate({
          id: `melody-${i}-${mode}-${bars}`,
          name: titleCase(`Motif ${i} ${mode}`),
          category: 'Melodies',
          sourceId: `motif:${i}`,
          transformId: `melody.${mode}`,
          sourceFamily: 'melody-motif',
          musicalRole: `melody-${mode}`,
          bars,
          bpm: 96,
          notes: renderMotif(motif, scale, bars, mode),
          tags: ['melody', 'motif', mode],
          instrumentId: 'lead_bell',
          provenance: 'melodex-generated',
          key: CANONICAL_KEY,
          priority: 72
        });
        if (candidate) {
          out.push(candidate);
        }
      }
    }

    const pluckNotes = renderMotif(motif, scale, 2, 'straight').map((note) => ({
      ...note,
      durationTicks: Math.max(1, Math.round(note.durationTicks * 0.45)),
      velocity: Math.max(1, note.velocity - 8)
    }));
    const pluckCandidate = makeCandidate({
      id: `synth-motif-${i}-pluck`,
      name: titleCase(`Motif ${i} Pluck`),
      category: 'Synth',
      sourceId: `motif:${i}`,
      transformId: 'synth.pluck',
      sourceFamily: 'melody-motif',
      musicalRole: 'synth-pluck',
      bars: 2,
      bpm: 100,
      notes: pluckNotes,
      tags: ['synth', 'pluck', 'motif'],
      instrumentId: 'pluck_crystal',
      provenance: 'melodex-generated',
      key: CANONICAL_KEY,
      priority: 53
    });
    if (pluckCandidate) {
      out.push(pluckCandidate);
    }
  }

  return out;
}

function brassWoodwindCandidates(): MidiCoreCandidate[] {
  const out: MidiCoreCandidate[] = [];
  const basePitch = 60;

  for (let i = 0; i < brassPhrases.length; i += 1) {
    const phrase = brassPhrases[i]!;
    for (const mode of ['stab', 'swell'] as const) {
      for (const bars of [2, 4] as const) {
        const candidate = makeCandidate({
          id: `brass-${slug(phrase.name)}-${mode}-${bars}`,
          name: titleCase(`${phrase.name} ${mode}`),
          category: 'Brass',
          sourceId: `brass:${i}`,
          transformId: `brass.${mode}`,
          sourceFamily: 'brass-phrase',
          musicalRole: `brass-${mode}`,
          bars,
          bpm: 92,
          notes: renderPhrase(phrase.intervals, phrase.rhythm, basePitch, bars, mode),
          tags: ['brass', phrase.name, mode],
          instrumentId: 'gm-056',
          provenance: 'melodex-generated',
          key: CANONICAL_KEY,
          priority: 50
        });
        if (candidate) {
          out.push(candidate);
        }
      }
    }
  }

  for (let i = 0; i < woodwindPhrases.length; i += 1) {
    const phrase = woodwindPhrases[i]!;
    for (const mode of ['line', 'call'] as const) {
      for (const bars of [2, 4] as const) {
        const candidate = makeCandidate({
          id: `woodwind-${slug(phrase.name)}-${mode}-${bars}`,
          name: titleCase(`${phrase.name} ${mode}`),
          category: 'Woodwinds',
          sourceId: `woodwind:${i}`,
          transformId: `woodwind.${mode}`,
          sourceFamily: 'woodwind-phrase',
          musicalRole: `woodwind-${mode}`,
          bars,
          bpm: 88,
          notes: renderPhrase(phrase.intervals, phrase.rhythm, basePitch + 12, bars, mode),
          tags: ['woodwind', phrase.name, mode],
          instrumentId: 'gm-073',
          provenance: 'melodex-generated',
          key: CANONICAL_KEY,
          priority: 50
        });
        if (candidate) {
          out.push(candidate);
        }
      }
    }
  }

  return out;
}

function worldCandidates(): MidiCoreCandidate[] {
  const out: MidiCoreCandidate[] = [];
  const dha = tablaPatterns.dha;
  const shaker = worldPercPatterns.shaker;
  const conga = worldPercPatterns.conga;
  const djembe = worldPercPatterns.djembe;
  const cajon = worldPercPatterns.cajon;

  for (let i = 0; i < dha.length; i += 1) {
    for (const bars of [2, 4] as const) {
      const notes = [
        ...hitsToNotes(dha[i]!, 45, bars, 9, 0.2, 100),
        ...hitsToNotes(shaker[i % shaker.length]!, 54, bars, 9, 0.1, 70)
      ];
      const candidate = makeCandidate({
        id: `world-tabla-${i}-${bars}`,
        name: titleCase(`Tabla Groove ${i}`),
        category: 'World',
        sourceId: `tabla:${i}`,
        transformId: 'world.tabla-groove',
        sourceFamily: 'world-perc',
        musicalRole: 'tabla-groove',
        bars,
        bpm: 92,
        notes,
        tags: ['tabla', 'world'],
        instrumentId: 'tabla',
        provenance: 'melodex-generated',
        priority: 48
      });
      if (candidate) {
        out.push(candidate);
      }
    }
  }

  const percBanks = [
    { name: 'conga', patterns: conga, pitch: 62 },
    { name: 'djembe', patterns: djembe, pitch: 60 },
    { name: 'cajon', patterns: cajon, pitch: 64 }
  ];
  for (const bank of percBanks) {
    for (let i = 0; i < bank.patterns.length; i += 1) {
      for (const bars of [2, 4] as const) {
        const notes = hitsToNotes(bank.patterns[i]!, bank.pitch, bars, 9, 0.25, 95);
        const candidate = makeCandidate({
          id: `world-${bank.name}-${i}-${bars}`,
          name: titleCase(`${bank.name} ${i}`),
          category: 'World',
          sourceId: `world:${bank.name}:${i}`,
          transformId: 'world.perc-groove',
          sourceFamily: 'world-perc',
          musicalRole: `${bank.name}-groove`,
          bars,
          bpm: 94,
          notes,
          tags: ['world', bank.name],
          instrumentId: 'tabla',
          provenance: 'melodex-generated',
          priority: 46
        });
        if (candidate) {
          out.push(candidate);
        }
      }
    }
  }

  return out;
}

function otherCandidates(): MidiCoreCandidate[] {
  const out: MidiCoreCandidate[] = [];
  const scale = canonicalScale();
  const variants = [
    { pitchShift: 0, startShift: 0, durationScale: 1 },
    { pitchShift: 2, startShift: 30, durationScale: 1.1 },
    { pitchShift: -2, startShift: 60, durationScale: 0.9 },
    { pitchShift: 5, startShift: 90, durationScale: 1.2 },
    { pitchShift: 7, startShift: 120, durationScale: 0.8 },
    { pitchShift: -5, startShift: 150, durationScale: 1.15 }
  ];

  for (let i = 0; i < variants.length; i += 1) {
    const variant = variants[i]!;
    for (const bars of [2, 4] as const) {
      const riser = makeCandidate({
        id: `fx-riser-${i}-${bars}`,
        name: titleCase(`Riser ${i}`),
        category: 'Other',
        sourceId: `fx:riser:${i}`,
        transformId: 'fx.riser',
        sourceFamily: 'fx',
        musicalRole: 'riser',
        bars,
        bpm: 80 + i * 2,
        notes: renderFxRiser(scale, bars).map((note, index) => ({
          ...note,
          id: `fxr${i}${index}`,
          pitch: note.pitch + variant.pitchShift,
          startTick: note.startTick + variant.startShift,
          durationTicks: Math.max(1, Math.round(note.durationTicks * variant.durationScale))
        })),
        tags: ['fx', 'riser'],
        instrumentId: 'pad_warm',
        provenance: 'melodex-generated',
        key: CANONICAL_KEY,
        priority: 40
      });
      if (riser) {
        out.push(riser);
      }

      const impact = makeCandidate({
        id: `fx-impact-${i}-${bars}`,
        name: titleCase(`Impact ${i}`),
        category: 'Other',
        sourceId: `fx:impact:${i}`,
        transformId: 'fx.impact',
        sourceFamily: 'fx',
        musicalRole: 'impact',
        bars,
        bpm: 84 + i,
        notes: renderFxImpact(scale, bars).map((note, index) => ({
          ...note,
          id: `fxi${i}${index}`,
          pitch: note.pitch + variant.pitchShift,
          startTick: note.startTick + variant.startShift + index * 20,
          durationTicks: Math.max(1, Math.round(note.durationTicks * variant.durationScale))
        })),
        tags: ['fx', 'impact'],
        instrumentId: 'pad_warm',
        provenance: 'melodex-generated',
        key: CANONICAL_KEY,
        priority: 38
      });
      if (impact) {
        out.push(impact);
      }
    }
  }
  return out;
}

export function generateAllCandidates(fixture = false): MidiCoreCandidate[] {
  const pools = [
    ...authoredCandidates(),
    ...drumCandidates(),
    ...bassCandidates(),
    ...progressionCandidates(),
    ...brassWoodwindCandidates(),
    ...worldCandidates(),
    ...otherCandidates()
  ];

  if (fixture) {
    const byCategory = new Map<string, MidiCoreCandidate[]>();
    for (const candidate of pools) {
      const bucket = byCategory.get(candidate.category) ?? [];
      bucket.push(candidate);
      byCategory.set(candidate.category, bucket);
    }
    const fixtureSelection: MidiCoreCandidate[] = [];
    for (const candidates of byCategory.values()) {
      candidates.sort((left, right) => right.priority - left.priority || left.id.localeCompare(right.id));
      fixtureSelection.push(candidates[0]!);
      if (fixtureSelection.length >= 12) {
        break;
      }
    }
    return fixtureSelection.slice(0, 12);
  }

  return pools;
}
