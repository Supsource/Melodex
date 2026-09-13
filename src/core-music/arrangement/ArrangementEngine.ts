import type { SongIntent, InstrumentRole, SectionIntent } from '../types';
import { deterministicPick, deterministicUnit, deterministicInt } from '../prng';
import { LAUNCH_GENERATION_BASELINE } from '../../services/launchGenerationBaseline';

export interface TrackConfig {
  id: string;
  name: string;
  type: string;
  gmProgram: number;
  channel: number;
  role: InstrumentRole['role'];
  octave: number;
  densityMultiplier: number;
  activeInSections: string[];
  explicitActiveIn?: string[];
}

export interface ArrangementPlan {
  tracks: TrackConfig[];
  sectionTrackMap: Record<string, TrackConfig[]>;
}

const CHANNEL_MAP: Record<string, number> = {
  drums: 9, bass: 1, piano: 2, chords: 2, melody: 3, lead: 3,
  strings: 4, texture: 5, pad: 5, texture2: 5, fx: 6, guitar: 7,
  brass: 8, woodwind: 10, organ: 11, pluck: 12, arp: 13,
  bell: 14, vibes: 14, trumpet: 15, sitar: 15, harmonium: 7,
  perc: 9, vocal: 16,
};

// ---------------------------------------------------------------------------
// Intelligent section-based activation rules
// Each role has entry/exit rules based on section type and energy
// ---------------------------------------------------------------------------

interface ActivationRule {
  role: InstrumentRole['role'];
  activeSections: string[];   // Always active in these section types
  conditionalSections: { type: string; minEnergy: number }[]; // Active if energy threshold met
  neverSections: string[];    // Never active in these section types
}

const ACTIVATION_RULES: ActivationRule[] = [
  {
    role: 'rhythm',
    activeSections: ['verse', 'pre_chorus', 'chorus', 'drop', 'build'],
    conditionalSections: [
      { type: 'intro', minEnergy: 0.35 },
      { type: 'bridge', minEnergy: 0.45 },
      { type: 'outro', minEnergy: 0.3 },
      { type: 'interlude', minEnergy: 0.4 },
    ],
    neverSections: ['break'],
  },
  {
    role: 'bass',
    activeSections: ['verse', 'pre_chorus', 'chorus', 'drop', 'build', 'bridge'],
    conditionalSections: [
      { type: 'intro', minEnergy: 0.25 },
      { type: 'outro', minEnergy: 0.2 },
      { type: 'break', minEnergy: 0.3 },
      { type: 'interlude', minEnergy: 0.25 },
    ],
    neverSections: [],
  },
  {
    role: 'harmony',
    activeSections: ['verse', 'pre_chorus', 'chorus', 'bridge', 'drop', 'interlude', 'outro'],
    conditionalSections: [
      { type: 'intro', minEnergy: 0.15 },
      { type: 'build', minEnergy: 0.4 },
      { type: 'break', minEnergy: 0.2 },
    ],
    neverSections: [],
  },
  {
    role: 'melody',
    activeSections: ['verse', 'chorus', 'drop'],
    conditionalSections: [
      { type: 'pre_chorus', minEnergy: 0.55 },
      { type: 'bridge', minEnergy: 0.4 },
      { type: 'outro', minEnergy: 0.3 },
      { type: 'break', minEnergy: 0.3 },
      { type: 'interlude', minEnergy: 0.3 },
    ],
    neverSections: ['build'],
  },
  {
    role: 'texture',
    activeSections: ['intro', 'chorus', 'bridge', 'break', 'outro', 'interlude'],
    conditionalSections: [
      { type: 'verse', minEnergy: 0.4 },
      { type: 'pre_chorus', minEnergy: 0.5 },
      { type: 'build', minEnergy: 0.5 },
      { type: 'drop', minEnergy: 0.6 },
    ],
    neverSections: [],
  },
  {
    role: 'fx',
    activeSections: ['drop', 'chorus'],
    conditionalSections: [
      { type: 'build', minEnergy: 0.7 },
      { type: 'pre_chorus', minEnergy: 0.65 },
      { type: 'intro', minEnergy: 0.3 },
      { type: 'outro', minEnergy: 0.25 },
    ],
    neverSections: ['verse', 'bridge', 'break', 'interlude'],
  },
];

function isTrackActiveInSection(
  track: { role: InstrumentRole['role']; densityMultiplier: number; explicitActiveIn?: string[] },
  section: SectionIntent,
  seed: string
): boolean {
  if (track.explicitActiveIn && track.explicitActiveIn.length > 0) {
    const kinds = new Set(track.explicitActiveIn.map((k) => k.toLowerCase()));
    const type = section.type.toLowerCase();
    if (kinds.has(type)) return true;
    if (type === 'pre_chorus' && (kinds.has('verse') || kinds.has('chorus'))) return true;
    if (type === 'drop' && kinds.has('chorus')) return true;
    if (type === 'interlude' && kinds.has('bridge')) return true;
    return false;
  }

  const rule = ACTIVATION_RULES.find(r => r.role === track.role);
  if (!rule) return true; // No rule = always active

  // Never active
  if (rule.neverSections.includes(section.type)) return false;

  // Always active
  if (rule.activeSections.includes(section.type)) return true;

  // Conditional based on energy
  const conditional = rule.conditionalSections.find(c => c.type === section.type);
  if (conditional) {
    return section.energy >= conditional.minEnergy;
  }

  // Default: use density multiplier as probability
  return deterministicUnit(`${seed}:active-${track.role}-${section.id}`) < track.densityMultiplier;
}

// ---------------------------------------------------------------------------
// Progressive layering — instruments enter/exit gradually
// ---------------------------------------------------------------------------

function applyProgressiveLayering(
  tracks: TrackConfig[],
  sections: SectionIntent[],
  seed: string
): void {
  // For multi-instance roles (e.g., two harmony tracks), stagger their entry
  const roleTrackGroups = new Map<string, TrackConfig[]>();
  for (const track of tracks) {
    const existing = roleTrackGroups.get(track.role) ?? [];
    existing.push(track);
    roleTrackGroups.set(track.role, existing);
  }

  for (const [role, groupTracks] of roleTrackGroups) {
    if (groupTracks.length <= 1) continue;

    // Secondary instruments enter later than primary unless the palette already scheduled them.
    for (let i = 1; i < groupTracks.length; i++) {
      const track = groupTracks[i]!;
      if (track.explicitActiveIn && track.explicitActiveIn.length > 0) continue;
      const cutoff = Math.min(2, Math.floor(sections.length * 0.3));
      for (let s = 0; s < cutoff; s++) {
        const section = sections[s];
        if (section && section.energy < 0.6) {
          const idx = track.activeInSections.indexOf(section.id);
          if (idx >= 0) track.activeInSections.splice(idx, 1);
        }
      }
    }
  }
}

// ---------------------------------------------------------------------------
// Main arrangement plan builder
// ---------------------------------------------------------------------------

export function buildArrangementPlan(intent: SongIntent, seed: string): ArrangementPlan {
  const tracks: TrackConfig[] = intent.instrumentRoles.map((role, index) => ({
    id: role.trackId,
    name: role.name,
    type: role.type,
    gmProgram: role.gmProgram,
    channel: CHANNEL_MAP[role.type] ?? (index + 1),
    role: role.role,
    octave: role.octave,
    densityMultiplier: role.densityMultiplier,
    activeInSections: [],
    ...(role.activeIn && role.activeIn.length > 0 ? { explicitActiveIn: [...role.activeIn] } : {}),
  }));

  if (LAUNCH_GENERATION_BASELINE) {
    const sectionTrackMap: Record<string, TrackConfig[]> = {};
    for (const section of intent.sections) {
      for (const track of tracks) {
        if (track.explicitActiveIn && track.explicitActiveIn.length > 0) {
          if (isTrackActiveInSection(track, section, `${seed}:act-${track.id}`)) {
            track.activeInSections.push(section.id);
          }
        } else {
          track.activeInSections.push(section.id);
        }
      }
      sectionTrackMap[section.id] = tracks.filter((track) => track.activeInSections.includes(section.id));
    }
    return { tracks, sectionTrackMap };
  }

  // Determine activation for each track in each section
  for (const section of intent.sections) {
    for (const track of tracks) {
      if (isTrackActiveInSection(track, section, `${seed}:act-${track.id}`)) {
        track.activeInSections.push(section.id);
      }
    }
  }

  // Apply progressive layering rules
  applyProgressiveLayering(tracks, intent.sections, seed);

  // Build section -> track map
  const sectionTrackMap: Record<string, TrackConfig[]> = {};
  for (const section of intent.sections) {
    sectionTrackMap[section.id] = tracks.filter(t => t.activeInSections.includes(section.id));
  }

  // Ensure minimum instrumentation: at least one track in every section
  for (const section of intent.sections) {
    const activeTracks = sectionTrackMap[section.id] ?? [];
    if (activeTracks.length === 0) {
      // Activate texture as minimum
      const textureTrack = tracks.find(t => t.role === 'texture');
      if (textureTrack) {
        textureTrack.activeInSections.push(section.id);
        sectionTrackMap[section.id] = [textureTrack];
      }
    }
  }

  if (!LAUNCH_GENERATION_BASELINE) {
    applyArrangementTimeline(tracks, sectionTrackMap, intent);
  }

  return { tracks, sectionTrackMap };
}

function instrumentMatchesTrack(instrumentName: string, track: TrackConfig): boolean {
  const n = instrumentName.toLowerCase();
  if (n.includes('drum') || n === 'kick') return track.role === 'rhythm';
  if (n.includes('bass')) return track.role === 'bass';
  if (n.includes('pad') || n.includes('string') || n.includes('choir')) {
    return track.role === 'texture' || track.role === 'harmony';
  }
  if (n.includes('lead') || n.includes('vocal') || n.includes('melody')) return track.role === 'melody';
  if (n.includes('piano') || n.includes('guitar')) return track.role === 'harmony' || track.role === 'melody';
  if (n.includes('fx')) return track.role === 'fx';
  return track.name.toLowerCase().includes(n) || track.type.toLowerCase().includes(n);
}

function applyArrangementTimeline(
  tracks: TrackConfig[],
  sectionTrackMap: Record<string, TrackConfig[]>,
  intent: SongIntent
): void {
  const timeline = intent.arrangementTimeline;
  if (!timeline?.sectionArrangements.length) return;

  for (const section of intent.sections) {
    const arr =
      timeline.sectionArrangements.find((a) => a.sectionId === section.id) ??
      timeline.sectionArrangements.find((a) => a.sectionType === section.type);
    if (!arr) continue;

    let next = tracks.filter((track) => {
      if (track.explicitActiveIn && track.explicitActiveIn.length > 0) {
        return track.activeInSections.includes(section.id);
      }
      if (arr.mutedInstruments.some((name) => instrumentMatchesTrack(name, track))) return false;
      if (arr.activeInstruments.length === 0) return true;
      return arr.activeInstruments.some((name) => instrumentMatchesTrack(name, track));
    });
    if (next.length === 0) {
      next = tracks.filter((t) => t.role === 'rhythm' || t.role === 'bass');
    }
    sectionTrackMap[section.id] = next;
    for (const track of tracks) {
      const on = next.some((t) => t.id === track.id);
      if (on && !track.activeInSections.includes(section.id)) {
        track.activeInSections.push(section.id);
      }
      if (!on) {
        track.activeInSections = track.activeInSections.filter((id) => id !== section.id);
      }
    }
  }
}

export function getActiveTracksForSection(plan: ArrangementPlan, sectionId: string): TrackConfig[] {
  return plan.sectionTrackMap[sectionId] ?? [];
}

export function getBassTracks(plan: ArrangementPlan): TrackConfig[] {
  return plan.tracks.filter(t => t.role === 'bass');
}

export function getRhythmTracks(plan: ArrangementPlan): TrackConfig[] {
  return plan.tracks.filter(t => t.role === 'rhythm');
}

export function getMelodyTracks(plan: ArrangementPlan): TrackConfig[] {
  return plan.tracks.filter(t => t.role === 'melody');
}

export function getHarmonyTracks(plan: ArrangementPlan): TrackConfig[] {
  return plan.tracks.filter(t => t.role === 'harmony');
}
