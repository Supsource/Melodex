import type { SongIntent, InstrumentRole, SectionIntent } from '../types';
import { deterministicUnit } from '../prng';

export interface TrackConfig {
  id: string;
  name: string;
  type: string;
  gmProgram: number;
  channel: number;
  role: InstrumentRole['role'];
  octave: number;
  densityMultiplier: number;
  priority: number;
  layerIndex: number;
  activeInSections: string[];
}

export interface ArrangementPlan {
  tracks: TrackConfig[];
  sectionTrackMap: Record<string, TrackConfig[]>;
}

/**
 * Max concurrent tracks — intentionally sparse vs a full roster of 20+.
 * Real productions rarely stack everything; layers enter over the form.
 */
const SECTION_LIVE_BUDGET: Record<string, number> = {
  intro: 3,
  break: 3,
  outro: 4,
  interlude: 5,
  verse: 6,
  bridge: 6,
  pre_chorus: 8,
  build: 8,
  chorus: 10,
  drop: 10,
};

const DEFAULT_LIVE_BUDGET = 6;

/** Highest priority (accent tier) allowed to enter each section type. */
const SECTION_MAX_PRIORITY: Record<string, number> = {
  intro: 0,       // foundation only
  break: 0,
  outro: 1,       // foundation + color
  interlude: 1,
  verse: 1,
  bridge: 1,
  pre_chorus: 2,  // accents may enter
  build: 2,
  chorus: 2,
  drop: 2,
};

// ---------------------------------------------------------------------------
// Role × section activation — sparse early, dense at climax
// ---------------------------------------------------------------------------

interface ActivationRule {
  role: InstrumentRole['role'];
  activeSections: string[];
  conditionalSections: { type: string; minEnergy: number }[];
  neverSections: string[];
}

const ACTIVATION_RULES: ActivationRule[] = [
  {
    role: 'rhythm',
    // Drums stay out of intro/outro/break — enter with the groove
    activeSections: ['verse', 'pre_chorus', 'chorus', 'drop', 'build'],
    conditionalSections: [
      { type: 'bridge', minEnergy: 0.5 },
      { type: 'interlude', minEnergy: 0.55 },
    ],
    neverSections: ['intro', 'break', 'outro'],
  },
  {
    role: 'bass',
    activeSections: ['verse', 'pre_chorus', 'chorus', 'drop', 'build', 'bridge'],
    conditionalSections: [
      { type: 'outro', minEnergy: 0.25 },
      { type: 'interlude', minEnergy: 0.35 },
    ],
    neverSections: ['intro', 'break'],
  },
  {
    role: 'harmony',
    // Soft harmony can color intro; full stack from verse on
    activeSections: ['verse', 'pre_chorus', 'chorus', 'bridge', 'drop', 'interlude'],
    conditionalSections: [
      { type: 'intro', minEnergy: 0.12 },
      { type: 'outro', minEnergy: 0.15 },
      { type: 'build', minEnergy: 0.4 },
      { type: 'break', minEnergy: 0.25 },
    ],
    neverSections: [],
  },
  {
    role: 'melody',
    // Melody never in intro — wait for verse/chorus hook
    activeSections: ['verse', 'chorus', 'drop'],
    conditionalSections: [
      { type: 'pre_chorus', minEnergy: 0.55 },
      { type: 'bridge', minEnergy: 0.45 },
      { type: 'outro', minEnergy: 0.35 },
    ],
    neverSections: ['intro', 'build', 'break'],
  },
  {
    role: 'texture',
    // One sparse pad bed in intro; richer textures later
    activeSections: ['chorus', 'bridge', 'break', 'outro', 'interlude'],
    conditionalSections: [
      { type: 'intro', minEnergy: 0.1 },
      { type: 'verse', minEnergy: 0.45 },
      { type: 'pre_chorus', minEnergy: 0.5 },
      { type: 'build', minEnergy: 0.55 },
      { type: 'drop', minEnergy: 0.55 },
    ],
    neverSections: [],
  },
  {
    role: 'fx',
    activeSections: ['drop', 'chorus'],
    conditionalSections: [
      { type: 'build', minEnergy: 0.7 },
      { type: 'pre_chorus', minEnergy: 0.7 },
    ],
    neverSections: ['intro', 'verse', 'bridge', 'break', 'interlude', 'outro'],
  },
];

function isTrackRoleEligible(
  track: {
    id: string;
    role: InstrumentRole['role'];
    densityMultiplier: number;
    priority: number;
    layerIndex: number;
  },
  section: SectionIntent,
  seed: string
): boolean {
  const rule = ACTIVATION_RULES.find(r => r.role === track.role);
  if (!rule) return true;

  if (rule.neverSections.includes(section.type)) return false;

  const maxPriority = SECTION_MAX_PRIORITY[section.type] ?? 1;
  if (track.priority > maxPriority) return false;

  // Within intro: only the primary foundation texture/harmony (layerIndex 0)
  if (section.type === 'intro' && track.layerIndex > 0) return false;

  // Secondary foundation rhythm (shaker/perc) waits until verse is established
  if (
    track.role === 'rhythm' &&
    track.layerIndex > 0 &&
    (section.type === 'verse' || section.type === 'interlude')
  ) {
    return section.energy >= 0.55;
  }

  // Second bass (sub) enters after primary bass is established
  if (track.role === 'bass' && track.layerIndex > 0 && section.type === 'verse') {
    return false;
  }

  if (rule.activeSections.includes(section.type)) {
    // Primary melody/harmony/bass/rhythm always play when role is active
    if (track.layerIndex === 0) return true;
    // Secondary color layers: density roll so not everything stacks
    if (track.priority >= 1 && (section.type === 'verse' || section.type === 'bridge')) {
      return deterministicUnit(`${seed}:color-${track.id}-${section.id}`) < track.densityMultiplier * 0.75;
    }
    return true;
  }

  const conditional = rule.conditionalSections.find(c => c.type === section.type);
  if (conditional) {
    if (section.energy < conditional.minEnergy) return false;
    // Intro: only one harmony + one texture — prefer lowest layerIndex via budget sort
    if (section.type === 'intro' && track.priority > 0) return false;
    return true;
  }

  // No open-ended density fallback for unspecified sections — stay off
  return false;
}

function sectionBudget(sectionType: string): number {
  return SECTION_LIVE_BUDGET[sectionType] ?? DEFAULT_LIVE_BUDGET;
}

/**
 * Keep only the top `budget` eligible tracks, preferring foundation → color → accent
 * and earlier layerIndex so instruments enter progressively across the form.
 */
function applySectionBudgets(
  tracks: TrackConfig[],
  sections: SectionIntent[],
  seed: string
): void {
  for (const section of sections) {
    const eligible = tracks.filter((t) =>
      isTrackRoleEligible(t, section, `${seed}:act`)
    );
    eligible.sort((a, b) => {
      if (a.priority !== b.priority) return a.priority - b.priority;
      // Primary voices (layerIndex 0) before doubles/extras
      if (a.layerIndex !== b.layerIndex) return a.layerIndex - b.layerIndex;
      const roleOrder = roleSortKey(a.role) - roleSortKey(b.role);
      if (roleOrder !== 0) return roleOrder;
      return a.id.localeCompare(b.id);
    });
    const budget = sectionBudget(section.type);
    const kept = new Set(eligible.slice(0, budget).map((t) => t.id));
    for (const track of tracks) {
      const idx = track.activeInSections.indexOf(section.id);
      if (kept.has(track.id)) {
        if (idx < 0) track.activeInSections.push(section.id);
      } else if (idx >= 0) {
        track.activeInSections.splice(idx, 1);
      }
    }
  }
}

function roleSortKey(role: InstrumentRole['role']): number {
  // Core groove + hook first; atmosphere fills remaining budget
  switch (role) {
    case 'rhythm': return 0;
    case 'bass': return 1;
    case 'harmony': return 2;
    case 'melody': return 3;
    case 'texture': return 4;
    case 'fx': return 5;
    default: return 6;
  }
}

function assignUniqueChannels(tracks: TrackConfig[]): void {
  const melodicChannels = [0, 1, 2, 3, 4, 5, 6, 7, 8, 10, 11, 12, 13, 14, 15];
  let melodicIdx = 0;
  for (const track of tracks) {
    const isDrum =
      track.role === 'rhythm' ||
      ['drums', 'kick', 'snare', 'hihat', 'clap', 'perc', 'percussion'].includes(track.type);
    if (isDrum) {
      track.channel = 9;
    } else {
      track.channel = melodicChannels[melodicIdx % melodicChannels.length]!;
      melodicIdx += 1;
    }
  }
}

// ---------------------------------------------------------------------------
// Main arrangement plan builder
// ---------------------------------------------------------------------------

export function buildArrangementPlan(intent: SongIntent, seed: string): ArrangementPlan {
  const tracks: TrackConfig[] = intent.instrumentRoles.map((role) => ({
    id: role.trackId,
    name: role.name,
    type: role.type,
    gmProgram: role.gmProgram,
    channel: 0,
    role: role.role,
    octave: role.octave,
    densityMultiplier: role.densityMultiplier,
    priority: role.priority ?? 0,
    layerIndex: role.layerIndex ?? 0,
    activeInSections: [],
  }));

  assignUniqueChannels(tracks);
  applySectionBudgets(tracks, intent.sections, seed);

  const sectionTrackMap: Record<string, TrackConfig[]> = {};
  for (const section of intent.sections) {
    sectionTrackMap[section.id] = tracks.filter(t => t.activeInSections.includes(section.id));
  }

  // Ensure minimum instrumentation: at least one track in every section
  for (const section of intent.sections) {
    const activeTracks = sectionTrackMap[section.id] ?? [];
    if (activeTracks.length === 0) {
      const fallback =
        tracks.find(t => t.role === 'harmony' && t.priority === 0 && t.layerIndex === 0) ??
        tracks.find(t => t.role === 'texture' && t.priority === 0 && t.layerIndex === 0) ??
        tracks.find(t => t.role === 'texture') ??
        tracks[0];
      if (fallback) {
        fallback.activeInSections.push(section.id);
        sectionTrackMap[section.id] = [fallback];
      }
    }
  }

  // Intro prefers pad/keys bed: if budget allows, ensure primary texture is present
  for (const section of intent.sections) {
    if (section.type !== 'intro') continue;
    const active = sectionTrackMap[section.id] ?? [];
    const hasTexture = active.some((t) => t.role === 'texture');
    if (!hasTexture && active.length < sectionBudget('intro')) {
      const pad =
        tracks.find((t) => t.role === 'texture' && t.priority === 0 && t.layerIndex === 0) ??
        tracks.find((t) => t.role === 'texture' && t.layerIndex === 0);
      if (pad && !pad.activeInSections.includes(section.id)) {
        pad.activeInSections.push(section.id);
        sectionTrackMap[section.id] = [...active, pad];
      }
    }
  }

  return { tracks, sectionTrackMap };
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
