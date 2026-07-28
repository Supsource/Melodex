import type {
  SongDNA,
  SectionDNA,
  InstrumentDNA,
  DynamicLevel,
  SongDNAPlanningInput,
} from '../types/songDNA';
import type { SongBrainInput, EmotionalArc } from '../types/song';
import { buildSongIntent } from '../song-brain/SongBrain';
import { deterministicInt, deterministicPick } from '../prng';

function mapEnergyToDensity(energy: number): DynamicLevel {
  if (energy < 40) return 'Sparse';
  if (energy < 75) return 'Medium';
  return 'Dense';
}

function deriveTheme(prompt?: string, mood?: string, genre?: string): string {
  if (prompt && prompt.trim().length > 0) {
    return prompt.trim();
  }
  const moodStr = mood ?? 'uplifting';
  const genreStr = genre ?? 'modern pop';

  const THEMES: Record<string, string[]> = {
    uplifting: ['hope after heartbreak', 'rising up together', 'triumph of the spirit', 'chasing golden sunsets'],
    chill: ['late night memories', 'quiet reflection', 'cozy rain drops', 'drifting through clouds'],
    energetic: ['electric pulse', 'stadium anthem', 'unstoppable momentum', 'high-voltage night'],
    dark: ['shadows in the fog', 'midnight mysteries', 'unspoken secrets', 'haunted echo'],
    happy: ['joyful reunion', 'carefree summer', 'dancing in the sunlight', 'pure optimism'],
  };

  const pool = THEMES[moodStr.toLowerCase()] ?? ['emotional journey through sound'];
  return pool[0]!;
}

function formatSectionName(type: string, occurrence: number, totalOfSameType: number): string {
  const cap = type.charAt(0).toUpperCase() + type.slice(1);
  if (type === 'pre_chorus') return 'Pre';
  if (type === 'chorus') {
    if (occurrence === 0 && totalOfSameType > 2) return 'Chorus';
    if (occurrence === totalOfSameType - 1 && totalOfSameType > 1) return 'Final Chorus';
    return occurrence === 0 ? 'Chorus' : `Chorus ${occurrence + 1}`;
  }
  if (type === 'verse') {
    return occurrence === 0 ? 'Verse' : `Verse${occurrence + 1}`;
  }
  return cap;
}

export function buildSongDNA(input: SongDNAPlanningInput): SongDNA {
  const seedNum = input.seed ?? Date.now();
  const seed = `dna-${seedNum}`;

  const genre = input.genre ?? 'modern pop';
  const mood = input.mood ?? 'uplifting';
  const theme = input.theme ?? deriveTheme(input.prompt, mood, genre);
  const tempo = input.tempo ?? 118;
  const key = input.key ?? 'G Major';
  const timeSignature: [number, number] = input.timeSignature ?? [4, 4];

  // Delegate structural planning to deterministic SongBrain intent
  const intentInput: SongBrainInput = {
    tempo,
    key,
    genre,
    mood,
    seed: seedNum,
    durationBars: input.durationBars,
  };

  const intent = buildSongIntent(intentInput);

  // Section occurrences count for naming
  const typeCounts: Record<string, number> = {};
  for (const s of intent.sections) {
    typeCounts[s.type] = (typeCounts[s.type] ?? 0) + 1;
  }
  const typeOccurrences: Record<string, number> = {};

  const sections: SectionDNA[] = intent.sections.map((s) => {
    const occ = typeOccurrences[s.type] ?? 0;
    typeOccurrences[s.type] = occ + 1;
    const name = formatSectionName(s.type, occ, typeCounts[s.type] ?? 1);
    const energy100 = Math.round(s.energy * 100);

    return {
      id: s.id,
      name,
      type: s.type,
      startBar: s.startBar,
      lengthBars: s.length,
      energy: energy100,
      density: mapEnergyToDensity(energy100),
      role: s.dominantRole,
    };
  });

  const energyCurve = sections.map((s) => s.energy);
  const dynamics = sections.map((s) => s.density);

  const instrumentPalette: InstrumentDNA[] = intent.instrumentRoles.map((r) => ({
    id: r.trackId,
    name: r.name,
    type: r.type,
    gmProgram: r.gmProgram,
    role: r.role,
    octave: r.octave,
    densityMultiplier: r.densityMultiplier,
  }));

  const mainHookId = intent.motifs[0]?.id ?? 'hook_001';
  const secondaryMotifIds = intent.motifs.slice(1).map((m) => m.id);

  if (secondaryMotifIds.length === 0) {
    secondaryMotifIds.push('motif_A', 'motif_B');
  }

  const avgEnergy = energyCurve.reduce((a, b) => a + b, 0) / (energyCurve.length || 1);
  const arrangementDensity = Number((avgEnergy / 100).toFixed(2));

  const dna: SongDNA = {
    id: `dna-${seedNum}`,
    theme,
    mood,
    genre,
    tempo,
    key,
    timeSignature,
    sections,
    energyCurve,
    emotionalArc: intent.emotionalArc,
    instrumentPalette,
    mainHookId,
    secondaryMotifIds,
    dynamics,
    arrangementDensity,
    seed: seedNum,
    totalBars: intent.totalBars,
  };

  return dna;
}
