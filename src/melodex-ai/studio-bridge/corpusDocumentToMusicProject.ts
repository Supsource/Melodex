/**
 * Convert a Melodex AI {@link CorpusDocument} into a Studio {@link MusicProject}
 * so generated projects open on the timeline and remain fully editable.
 *
 * Does not render audio. Notes stay as MIDI events on clips.
 */

import type {
  ArrangementSection,
  Clip,
  MidiNoteEvent,
  MusicProject,
  Section,
  Track,
  TrackRole,
  TrackType,
} from '../../common/types';
import { PPQ, PROJECT_VERSION } from '../../common/types';
import type { CorpusDocument } from '../corpus/document/types';
import type { CorpusClip } from '../corpus/clips/types';
import type { CorpusTrack } from '../corpus/tracks/types';

const ROLE_TO_TRACK_TYPE: Record<string, TrackType> = {
  'role.drums': 'drums',
  'role.bass': 'bass',
  'role.harmony': 'piano',
  'role.lead': 'lead',
  'role.pad': 'pads',
  'role.fx': 'fx',
  'role.rhythm': 'percussion',
  'role.texture': 'ambient',
  'role.counter_melody': 'lead',
  'role.other': 'other',
};

const ROLE_TO_STUDIO_ROLE: Record<string, TrackRole> = {
  'role.drums': 'drums',
  'role.bass': 'bass',
  'role.harmony': 'harmony',
  'role.lead': 'lead',
  'role.pad': 'texture',
  'role.fx': 'fx',
  'role.rhythm': 'rhythm',
  'role.texture': 'texture',
  'role.counter_melody': 'melody',
  'role.other': 'texture',
};

const TRACK_COLORS: Partial<Record<TrackType, string>> = {
  drums: '#ff7a59',
  bass: '#58d5ff',
  piano: '#ffd166',
  pads: '#b785ff',
  lead: '#ff9ecf',
  fx: '#6e9684',
  percussion: '#ff9b71',
  ambient: '#6a9388',
  other: '#798088',
};

/** Map Melodex AI instrumentId / role → Studio AudioInstrumentId. */
function studioInstrumentFor(
  role: string,
  corpusInstrumentId: string | undefined,
): string | undefined {
  const raw = (corpusInstrumentId || '').trim();
  const id = raw.toLowerCase();

  // Pass through known studio InstrumentIds (from plan hints / assemble)
  const STUDIO_PASS_THROUGH = new Set([
    'vinylkit',
    'dustydrums',
    'lofibreakbeat',
    'trapkit',
    'boombapkit',
    'housekit',
    'bigroomkit',
    'jazzbrushkit',
    'swingkit',
    'rockkit',
    'cinematicdrums',
    '808drums',
    'drum_lofi',
    'drum_acoustic',
    'drum_trap',
    'drum_house',
    'lofisubbass',
    'warmtapebass',
    '808bass',
    'uprightbass',
    'sawbass',
    'reesebass',
    'futurebass',
    'bass_sub',
    'bass_finger',
    'bass_round',
    'electric_bass_finger',
    'rhodes',
    'feltpiano',
    'detunedpiano',
    'grandpiano',
    'jazzpiano',
    'hiphopkeys',
    'piano_neo',
    'organ',
    'harmonium',
    'guitar_jazz',
    'guitar_acoustic',
    'guitar_muted',
    'guitar_electric',
    'leadelectricguitar',
    'stringensemble',
    'warmpad',
    'tapepad',
    'analogpad',
    'darktrappad',
    'vintagepad',
    'sidechainpad',
    'airypad',
    'atmospad',
    'darkpad',
    'ambientpad',
    'spacepad',
    'shimmerpad',
    'pad_warm',
    'pad_glass',
    'softlead',
    'belllead',
    'traplead',
    'supersawlead',
    'pluckylead',
    'saxophone',
    'trumpet',
    'bansuriflute',
    'sitar',
  ]);

  // Exact / case-preserving pass-through when raw matches a known id shape
  if (raw && !raw.includes('instrument.') && !raw.includes(' ')) {
    const compact = id.replace(/[\s_-]+/g, '');
    for (const known of STUDIO_PASS_THROUGH) {
      if (compact === known.replace(/_/g, '')) {
        // Prefer original camelCase from assemble when provided
        return raw;
      }
    }
  }

  if (id.includes('rhodes') || (id.includes('electric') && id.includes('piano'))) {
    return 'rhodes';
  }
  if (id.includes('felt')) return 'feltPiano';
  if (id.includes('detuned')) return 'detunedPiano';
  if (id.includes('jazz') && id.includes('piano')) return 'jazzPiano';
  if (id.includes('hiphop') && id.includes('key')) return 'hiphopKeys';
  if (id.includes('lofi') && id.includes('sub')) return 'lofiSubBass';
  if (id.includes('warm') && id.includes('tape') && id.includes('bass')) return 'warmTapeBass';
  if (id.includes('808') && id.includes('bass')) return '808Bass';
  if (id.includes('upright')) return 'uprightBass';
  if (id.includes('saw') && id.includes('bass')) return 'sawBass';
  if (id.includes('dusty')) return 'dustyDrums';
  if (id.includes('vinyl')) return 'vinylKit';
  if (id.includes('boom') && id.includes('bap')) return 'boomBapKit';
  if (id.includes('trap') && id.includes('kit')) return 'trapKit';
  if (id.includes('house') && id.includes('kit')) return 'houseKit';
  if (id.includes('jazz') && id.includes('brush')) return 'jazzBrushKit';
  if (id.includes('rock') && id.includes('kit')) return 'rockKit';
  if (id.includes('cinematic') && id.includes('drum')) return 'cinematicDrums';
  if (id.includes('tape') && id.includes('pad')) return 'tapePad';
  if (id.includes('dark') && id.includes('trap') && id.includes('pad')) return 'darkTrapPad';
  if (id.includes('sidechain')) return 'sidechainPad';
  if (id.includes('soft') && id.includes('lead')) return 'softLead';
  if (id.includes('bell')) return 'bellLead';
  if (id.includes('supersaw')) return 'supersawLead';
  if (id.includes('sax')) return 'saxophone';
  if (id.includes('bass')) return 'bass_finger';
  if (id.includes('pad') || id.includes('new_age')) return 'warmPad';
  if (id.includes('lead') || id.includes('square')) return 'softLead';
  if (id.includes('kit') || id.includes('percussion') || role === 'role.drums') {
    // Genre-neutral default kit (not always vinyl)
    return 'drum_acoustic';
  }
  if (id.includes('piano') || id.includes('grand')) return 'grandPiano';
  if (role === 'role.bass') return 'bass_finger';
  if (role === 'role.harmony') return 'grandPiano';
  if (role === 'role.pad') return 'warmPad';
  if (role === 'role.lead') return 'softLead';
  if (role === 'role.drums') return 'drum_acoustic';
  if (role === 'role.fx') return 'fx_4_atmosphere';
  return undefined;
}

function ticksToBars(ticks: number, ppq: number): number {
  const ticksPerBar = ppq * 4;
  return Math.max(1, Math.round(ticks / ticksPerBar));
}

function shortId(value: string, fallback: string): string {
  const cleaned = value.replace(/[^a-zA-Z0-9._-]/g, '');
  return cleaned.slice(0, 64) || fallback;
}

function mapNotes(
  clip: CorpusClip,
  channelFallback: number,
): MidiNoteEvent[] {
  const content = clip.content;
  if (content.kind !== 'midi') {
    return [];
  }
  return content.notes.map((n, i) => ({
    id: shortId(String(n.id), `n${i}`),
    pitch: n.pitch,
    startTick: n.startTick,
    durationTicks: n.durationTicks,
    velocity: n.velocity,
    channel: n.channel ?? channelFallback,
  }));
}

function channelForRole(role: string): number {
  if (role === 'role.drums') return 9;
  if (role === 'role.bass') return 1;
  if (role === 'role.harmony') return 2;
  if (role === 'role.pad') return 3;
  if (role === 'role.fx') return 4;
  return 0;
}

function projectFoundationRecord(
  document: CorpusDocument | undefined,
): Record<string, unknown> {
  const pf = document?.extensions?.projectFoundation;
  return pf && typeof pf === 'object' ? (pf as Record<string, unknown>) : {};
}

/** Note authorship for a corpus role using existing projectFoundation flags. */
export function trackNoteSourceForRole(
  corpusRole: string,
  pf: Record<string, unknown>,
): string | undefined {
  switch (corpusRole) {
    case 'role.lead':
    case 'role.counter_melody':
      return typeof pf.melodySource === 'string' ? pf.melodySource : undefined;
    case 'role.bass':
      if (typeof pf.bassFromModel === 'boolean') {
        return pf.bassFromModel ? 'model_generated' : 'recipe';
      }
      return 'recipe';
    case 'role.harmony':
      if (typeof pf.chordsFromModel === 'boolean') {
        return pf.chordsFromModel ? 'model_generated' : 'recipe';
      }
      return 'recipe';
    case 'role.drums':
      return typeof pf.drumsSource === 'string' ? pf.drumsSource : 'recipe';
    case 'role.pad':
    case 'role.fx':
      return 'recipe';
    default:
      return undefined;
  }
}

function mapTrack(
  track: CorpusTrack,
  clips: readonly CorpusClip[],
  ppq: number,
  now: string,
  regions: readonly { id: unknown; kind: string }[],
  pf: Record<string, unknown>,
): Track {
  const role = String(track.role);
  const type = ROLE_TO_TRACK_TYPE[role] ?? 'other';
  const trackClips: Clip[] = clips
    .filter((c) => c.trackId === track.id)
    .map((c, i) => {
      const startBar = Math.floor(c.startTick / (ppq * 4)) + 1;
      const lengthBars = ticksToBars(c.lengthTicks, ppq);
      const region = regions.find((r) => String(r.id) === String(c.regionId));
      const sectionType = (
        region &&
        ['intro', 'verse', 'chorus', 'bridge', 'outro'].includes(String(region.kind))
          ? String(region.kind)
          : 'verse'
      ) as ArrangementSection;
      return {
        id: shortId(String(c.id), `clp${i}`),
        trackId: shortId(String(track.id), `trk${track.order}`),
        section: sectionType,
        startBar,
        lengthBars,
        pattern: c.name ?? track.name,
        name: c.name ?? track.name,
        muted: Boolean(c.mute),
        loop: Boolean(c.loop),
        ...(typeof c.gainDb === 'number' ? { gainDb: c.gainDb } : {}),
        ...(typeof c.transpose === 'number' ? { transpose: c.transpose } : {}),
        notes: mapNotes(c, channelForRole(role)),
        updatedAt: now,
      };
    });

  const studioRole = ROLE_TO_STUDIO_ROLE[role];
  const instrumentId = studioInstrumentFor(
    role,
    typeof track.instrumentId === 'string' ? track.instrumentId : undefined,
  );
  const base: Track = {
    id: shortId(String(track.id), `trk${track.order}`),
    name: track.name,
    type,
    clips: trackClips,
    color: TRACK_COLORS[type] ?? '#798088',
    volume: -6,
    pan: 0,
    muted: false,
    solo: false,
    midiData: {
      clips: trackClips,
      noteDensity: 0.5,
      intensity: 0.7,
    },
  };
  if (studioRole !== undefined) {
    base.role = studioRole;
  }
  if (instrumentId) {
    base.instrumentId = instrumentId as NonNullable<Track['instrumentId']>;
  }
  const noteSource = trackNoteSourceForRole(role, pf);
  if (noteSource) {
    base.source = noteSource;
  }
  return base;
}

export interface CorpusToMusicProjectOptions {
  /** Override project display name. */
  name?: string;
  /** ISO timestamp; defaults to now. */
  now?: string;
}

/**
 * Bridge PFM / corpus output into a playable, editable Studio project.
 */
export function corpusDocumentToMusicProject(
  document: CorpusDocument,
  options: CorpusToMusicProjectOptions = {},
): MusicProject {
  const now = options.now ?? new Date().toISOString();
  const ppq = document.timeline.ppq || PPQ;
  const lengthTicks =
    document.timeline.lengthTicks ??
    Math.max(
      0,
      ...document.clips.map((c) => c.startTick + c.lengthTicks),
    );
  const durationBars = ticksToBars(lengthTicks || ppq * 4 * 8, ppq);

  const arrangement: Section[] = (() => {
    const regions = document.timeline.regions ?? [];
    if (regions.length === 0) {
      return [
        {
          id: 'sec.idea',
          type: 'verse' as ArrangementSection,
          startBar: 1,
          length: durationBars,
        },
      ];
    }
    return regions.map((reg, i) => {
      const startBar = Math.floor(reg.span.startTick / (ppq * 4)) + 1;
      const length = ticksToBars(reg.span.lengthTicks, ppq);
      const kind = String(reg.kind);
      const sectionType = (
        ['intro', 'verse', 'chorus', 'bridge', 'outro'].includes(kind)
          ? kind
          : 'verse'
      ) as ArrangementSection;
      return {
        id: shortId(String(reg.id), `sec${i}`),
        type: sectionType,
        startBar,
        length,
      };
    });
  })();

  const pf = projectFoundationRecord(document);

  const tracks = [...document.tracks]
    .sort((a, b) => a.order - b.order)
    .map((t) => mapTrack(t, document.clips, ppq, now, document.timeline.regions ?? [], pf));

  const roman = document.harmony.spans.find((s) => s.romanOrFunction)?.romanOrFunction;
  const rootSpan = document.harmony.spans.find((s) => typeof s.root === 'number');
  const keyLabel =
    (typeof roman === 'string' && roman.trim() ? roman : undefined) ??
    (typeof rootSpan?.root === 'number' ? `PC${rootSpan.root}` : 'C major');

  return {
    version: PROJECT_VERSION,
    id: shortId(String(document.id), 'doc.pfm'),
    name: options.name ?? document.metadata.title ?? 'Generated Idea',
    createdAt: now,
    updatedAt: now,
    bpm: document.timeline.defaultBpm ?? 120,
    key: keyLabel,
    timeSignature: '4/4',
    arrangement,
    tracks,
    durationBars,
    metadata: {
      source: 'melodex-ai.project_foundation_v0',
      corpusDocumentId: String(document.id),
      editable: true,
      noAudio: true,
      noLyrics: true,
      genreIds: document.metadata.genreIds ?? [],
      moodIds: document.metadata.moodIds ?? [],
      tags: document.metadata.tags ?? [],
      ...(pf.productionPlan !== undefined
        ? { productionPlan: pf.productionPlan as never }
        : {}),
      ...(Array.isArray(document.automation) && document.automation.length > 0
        ? { corpusAutomation: document.automation as never }
        : {}),
      ...(typeof pf.ownership === 'object' && pf.ownership
        ? { ownership: pf.ownership as never }
        : {}),
      ...(typeof pf.melodySource === 'string' ? { melodySource: pf.melodySource } : {}),
      ...(typeof pf.generationSource === 'string' ? { generationSource: pf.generationSource } : {}),
      ...(typeof pf.bassFromModel === 'boolean' ? { bassFromModel: pf.bassFromModel } : {}),
      ...(typeof pf.chordsFromModel === 'boolean' ? { chordsFromModel: pf.chordsFromModel } : {}),
      ...(typeof pf.drumsSource === 'string' ? { drumsSource: pf.drumsSource } : {}),
      ...(typeof pf.tansenVersion === 'string' ? { tansenVersion: pf.tansenVersion } : {}),
    },
  };
}
