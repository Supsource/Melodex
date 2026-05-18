import type {
  SongIntent, SectionIntent, MotifIntent, InstrumentRole,
  TransitionIntent, EnergyPoint, SongBrainInput, SectionType,
  DominantRole, EmotionalArc
} from '../types';
import { deterministicInt, deterministicPick, deterministicUnit } from '../prng';

const SECTION_PROTOTYPES: Record<SectionType, {
  energy: number; density: number; intensity: number; tension: number;
  minBars: number; maxBars: number; role: DominantRole;
}> = {
  intro:       { energy: 0.25, density: 0.30, intensity: 0.20, tension: 0.15, minBars: 4,  maxBars: 8,  role: 'build_up' },
  verse:       { energy: 0.50, density: 0.50, intensity: 0.45, tension: 0.30, minBars: 8,  maxBars: 16, role: 'build_up' },
  pre_chorus:  { energy: 0.70, density: 0.65, intensity: 0.70, tension: 0.70, minBars: 4,  maxBars: 8,  role: 'transition' },
  chorus:      { energy: 0.90, density: 0.85, intensity: 0.90, tension: 0.50, minBars: 8,  maxBars: 16, role: 'climax' },
  bridge:      { energy: 0.55, density: 0.45, intensity: 0.60, tension: 0.60, minBars: 8,  maxBars: 16, role: 'cooldown' },
  build:       { energy: 0.75, density: 0.60, intensity: 0.80, tension: 0.85, minBars: 4,  maxBars: 8,  role: 'build_up' },
  break:       { energy: 0.20, density: 0.20, intensity: 0.15, tension: 0.10, minBars: 2,  maxBars: 8,  role: 'cooldown' },
  drop:        { energy: 0.95, density: 0.90, intensity: 0.95, tension: 0.30, minBars: 8,  maxBars: 16, role: 'release' },
  interlude:   { energy: 0.30, density: 0.25, intensity: 0.25, tension: 0.20, minBars: 4,  maxBars: 8,  role: 'transition' },
  outro:       { energy: 0.20, density: 0.25, intensity: 0.15, tension: 0.10, minBars: 4,  maxBars: 8,  role: 'cooldown' },
};

function parseKey(key: string): { tonic: number; isMinor: boolean; scale: number[] } {
  const NOTE_MAP: Record<string, number> = {
    'C': 60, 'C#': 61, 'Db': 61, 'D': 62, 'D#': 63, 'Eb': 63,
    'E': 64, 'F': 65, 'F#': 66, 'Gb': 66, 'G': 67, 'G#': 68,
    'Ab': 68, 'A': 69, 'A#': 70, 'Bb': 70, 'B': 71,
  };
  const keyName = key.trim();
  const isMinor = /minor|min$/i.test(keyName);
  const rootName = keyName.replace(/\s+(minor|min|major|maj).*/i, '').trim();
  const tonic = NOTE_MAP[rootName] ?? 60;

  const MAJOR_SCALE = [0, 2, 4, 5, 7, 9, 11];
  const MINOR_SCALE = [0, 2, 3, 5, 7, 8, 10];
  const scaleIntervals = isMinor ? MINOR_SCALE : MAJOR_SCALE;
  const scale = scaleIntervals.map(i => (tonic + i) % 12);

  return { tonic, isMinor, scale };
}

function buildDefaultStructure(): { type: SectionType; bars: number }[] {
  return [
    { type: 'intro', bars: 4 },
    { type: 'verse', bars: 8 },
    { type: 'chorus', bars: 8 },
    { type: 'verse', bars: 8 },
    { type: 'chorus', bars: 8 },
    { type: 'bridge', bars: 8 },
    { type: 'chorus', bars: 12 },
    { type: 'outro', bars: 4 },
  ];
}

function buildMotifs(intent: { seed: string; tempo: number; key: string; genre: string }): MotifIntent[] {
  const motifs: MotifIntent[] = [];
  const numMotifs = deterministicInt(`${intent.seed}:num-motifs`, 2, 3);

  for (let i = 0; i < numMotifs; i++) {
    const length = deterministicInt(`${intent.seed}:motif-len-${i}`, 4, 8);
    const intervals: number[] = [];
    const rhythm: number[] = [];

    let lastPitch = 0;
    for (let j = 0; j < length; j++) {
      const step = deterministicInt(`${intent.seed}:motif-interval-${i}-${j}`, -5, 5);
      intervals.push(step);
      lastPitch += step;
      const dur = deterministicPick(`${intent.seed}:motif-rhythm-${i}-${j}`, [1, 0.5, 0.5, 0.25, 0.25, 2]);
      rhythm.push(dur);
    }

    const contourIdx = deterministicInt(`${intent.seed}:motif-contour-${i}`, 0, 4);
    const contours: ('ascending' | 'descending' | 'arch' | 'wave' | 'jagged')[] = ['ascending', 'descending', 'arch', 'wave', 'jagged'];
    const selectedContour = contours[contourIdx] ?? 'arch';

    motifs.push({
      id: `motif-${i}`,
      intervals,
      rhythm,
      contour: selectedContour,
      phraseLength: 2,
      seed: deterministicInt(`${intent.seed}:motif-seed-${i}`, 0, 999999),
    });
  }

  return motifs;
}

function buildEnergyCurve(sections: SectionIntent[], totalBars: number, seed: string): EnergyPoint[] {
  const curve: EnergyPoint[] = [];
  for (const section of sections) {
    for (let i = 0; i < section.length; i++) {
      const bar = section.startBar + i;
      const phase = section.length > 0 ? i / section.length : 0;
      let energy = section.energy;
      let density = section.density;
      let tension = section.harmonicTension;

      if (section.dominantRole === 'build_up') {
        energy = section.energy + (1 - section.energy) * phase * 0.5;
        tension = section.harmonicTension + (1 - section.harmonicTension) * phase * 0.4;
        density = section.density + (1 - section.density) * phase * 0.3;
      } else if (section.dominantRole === 'release') {
        energy = section.energy - (section.energy - 0.3) * phase * 0.3;
        tension = section.harmonicTension * (1 - phase * 0.6);
      } else if (section.dominantRole === 'cooldown') {
        energy = section.energy * (1 - phase * 0.5);
        density = section.density * (1 - phase * 0.4);
        tension = section.harmonicTension * (1 - phase * 0.3);
      }

      curve.push({
        bar,
        energy: Math.min(1, Math.max(0, energy)),
        density: Math.min(1, Math.max(0, density)),
        tension: Math.min(1, Math.max(0, tension)),
      });
    }
  }
  return curve;
}

function buildSectionIntents(structure: { type: SectionType; bars: number }[], seed: string): SectionIntent[] {
  let startBar = 1;
  return structure.map((entry, index) => {
    const proto = SECTION_PROTOTYPES[entry.type];
    const variance = deterministicUnit(`${seed}:section-var-${index}`) * 0.15 - 0.075;
    const section: SectionIntent = {
      id: `${entry.type}-${index}`,
      type: entry.type,
      index,
      startBar,
      length: entry.bars,
      energy: Math.min(1, Math.max(0, proto.energy + variance)),
      density: Math.min(1, Math.max(0, proto.density + variance * 0.7)),
      intensity: Math.min(1, Math.max(0, proto.intensity + variance * 0.5)),
      harmonicTension: Math.min(1, Math.max(0, proto.tension + variance * 0.3)),
      dominantRole: proto.role,
      transitionIn: index > 0 ? `${structure[index - 1]?.type ?? 'unknown'}-${index - 1}` : null,
      transitionOut: index < structure.length - 1 ? `${structure[index + 1]?.type ?? 'unknown'}-${index + 1}` : null,
    };
    startBar += entry.bars;
    return section;
  });
}

function buildInstrumentRoles(genre: string, sections: SectionIntent[], seed: string): InstrumentRole[] {
  const genreRoles: Record<string, { type: string; name: string; gmProgram: number; role: InstrumentRole['role']; octave: number; densityMultiplier: number }[]> = {
    lofi: [
      { type: 'drums', name: 'Drums', gmProgram: 0, role: 'rhythm', octave: 3, densityMultiplier: 1 },
      { type: 'bass', name: 'Bass', gmProgram: 33, role: 'bass', octave: 2, densityMultiplier: 1 },
      { type: 'chords', name: 'Piano', gmProgram: 4, role: 'harmony', octave: 3, densityMultiplier: 0.8 },
      { type: 'melody', name: 'Lead', gmProgram: 81, role: 'melody', octave: 4, densityMultiplier: 0.7 },
      { type: 'texture', name: 'Pad', gmProgram: 89, role: 'texture', octave: 3, densityMultiplier: 0.4 },
    ],
    bollywood: [
      { type: 'drums', name: 'Drums', gmProgram: 0, role: 'rhythm', octave: 3, densityMultiplier: 1 },
      { type: 'bass', name: 'Bass', gmProgram: 34, role: 'bass', octave: 2, densityMultiplier: 1 },
      { type: 'chords', name: 'Harmonium', gmProgram: 24, role: 'harmony', octave: 3, densityMultiplier: 0.9 },
      { type: 'melody', name: 'Bansuri', gmProgram: 74, role: 'melody', octave: 4, densityMultiplier: 0.8 },
      { type: 'strings', name: 'Strings', gmProgram: 49, role: 'texture', octave: 3, densityMultiplier: 0.6 },
    ],
    edm: [
      { type: 'drums', name: 'Drums', gmProgram: 0, role: 'rhythm', octave: 3, densityMultiplier: 1.2 },
      { type: 'bass', name: 'Synth Bass', gmProgram: 39, role: 'bass', octave: 1, densityMultiplier: 1 },
      { type: 'chords', name: 'Synth Pad', gmProgram: 91, role: 'harmony', octave: 3, densityMultiplier: 0.9 },
      { type: 'melody', name: 'Synth Lead', gmProgram: 81, role: 'melody', octave: 5, densityMultiplier: 0.7 },
      { type: 'fx', name: 'FX', gmProgram: 100, role: 'fx', octave: 4, densityMultiplier: 0.2 },
    ],
  };

  const roles = genreRoles[genre] ?? genreRoles.lofi;
  if (!roles) return [];
  return roles.map((r, i) => ({
    trackId: `track-${i}`,
    name: r.name,
    type: r.type,
    gmProgram: r.gmProgram,
    role: r.role,
    octave: r.octave,
    densityMultiplier: r.densityMultiplier,
  }));
}

function buildTransitions(sections: SectionIntent[], seed: string): TransitionIntent[] {
  const transitions: TransitionIntent[] = [];
  for (let i = 0; i < sections.length - 1; i++) {
    const from = sections[i];
    const to = sections[i + 1];
    if (!from || !to) continue;
    const energyJump = to.energy - from.energy;
    let type: TransitionIntent['type'] = 'cut';
    let lengthBars = 0;
    let intensity = 0.5;

    if (energyJump > 0.3) {
      type = 'buildup';
      lengthBars = deterministicInt(`${seed}:trans-length-${i}`, 1, 2);
      intensity = 0.8 + (energyJump * 0.2);
    } else if (energyJump < -0.3) {
      type = 'breakdown';
      lengthBars = 1;
      intensity = 0.6;
    } else if (to.type === 'chorus' || to.type === 'drop') {
      type = 'lift';
      lengthBars = 1;
      intensity = 0.7;
    } else if (from.dominantRole === 'release' && to.dominantRole === 'cooldown') {
      type = 'crossfade';
      lengthBars = 1;
      intensity = 0.3;
    } else {
      type = 'cut';
      lengthBars = 0;
      intensity = 0;
    }

    transitions.push({
      id: `trans-${from.id}-to-${to.id}`,
      fromSection: from.id,
      toSection: to.id,
      type,
      lengthBars,
      intensity,
    });
  }
  return transitions;
}

export function buildSongIntent(input: SongBrainInput): SongIntent {
  const seed = input.seed?.toString() ?? `song-${Date.now()}`;
  const token = `${seed}:main`;
  const { tonic, isMinor, scale } = parseKey(input.key);

  const structure = buildDefaultStructure();
  const totalBars = structure.reduce((sum, s) => sum + s.bars, 0);
  const sections = buildSectionIntents(structure, token);
  const energyCurve = buildEnergyCurve(sections, totalBars, token);
  const motifs = buildMotifs({ seed: token, tempo: input.tempo, key: input.key, genre: input.genre });
  const instrumentRoles = buildInstrumentRoles(input.genre, sections, token);
  const transitions = buildTransitions(sections, token);

  const arcs: EmotionalArc[] = ['dark_to_bright', 'bright_to_dark', 'steady', 'wave', 'climax'];
    const arcIdx = deterministicInt(`${token}:emotional-arc`, 0, arcs.length - 1);
    const selectedArc = arcs[arcIdx] ?? 'steady';

  return {
    id: `song-${seed}`,
    tempo: input.tempo,
    key: input.key,
    tonic,
    isMinor,
    scale,
    timeSignature: [4, 4],
    emotionalArc: selectedArc,
    sections,
    motifs,
    instrumentRoles,
    transitions,
    energyCurve,
    totalBars,
    seed: deterministicInt(`${token}:song-seed`, 0, 999999),
    genre: input.genre,
    mood: input.mood,
  };
}

export function getEnergyAtBar(intent: SongIntent, bar: number): number {
  const point = intent.energyCurve.find(p => p.bar === bar);
  if (point) return point.energy;
  const sorted = [...intent.energyCurve].sort((a, b) => a.bar - b.bar);
  for (let i = 0; i < sorted.length - 1; i++) {
    const current = sorted[i];
    const next = sorted[i + 1];
    if (current && next && current.bar <= bar && next.bar >= bar) {
      const t = (bar - current.bar) / (next.bar - current.bar) || 0;
      return current.energy + (next.energy - current.energy) * t;
    }
  }
  return 0.5;
}

export function getDensityAtBar(intent: SongIntent, bar: number): number {
  const point = intent.energyCurve.find(p => p.bar === bar);
  if (point) return point.density;
  return 0.5;
}

export function getSectionForBar(intent: SongIntent, bar: number): SectionIntent | undefined {
  return intent.sections.find(s => bar >= s.startBar && bar < s.startBar + s.length);
}

export function getSectionEnergy(intent: SongIntent, sectionId: string): number {
  const section = intent.sections.find(s => s.id === sectionId);
  return section?.energy ?? 0.5;
}
