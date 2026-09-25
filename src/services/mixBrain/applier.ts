import type { FxKind, FxSlotState, MusicProject, Track, TrackType } from '../../common/types';
import { defaultKickSidechain } from '../../common/sidechain';
import { isDrumFamilyTrack } from '../neuralRender/drumStem';
import { DEFAULT_AUX_REVERB_ID, defaultAuxBuses } from '../../common/mixerSends';
import { getMasterReference } from '../../renderer/audio/masterReferences';
import { isElectronicAdjacentGenre, prefersKickBassSidechain } from '../../core-music/taste/genreFamily';
import { isSitarTrack } from '../../music/generators/sitar';
import { isAcousticGuitarTrack } from '../../music/generators/acousticGuitar';

export interface MixFinding {
  code: string;
  message: string;
  trackIds: string[];
  severity: 'info' | 'warn';
}

export interface MixAnalysis {
  genre: string;
  findings: MixFinding[];
  kickTrackId?: string;
  bassTrackId?: string;
  padTrackIds: string[];
  drumTrackIds: string[];
  leadTrackIds: string[];
}

function isDrumType(type: TrackType): boolean {
  return ['drums', 'kick', 'snare', 'hihat', 'clap', 'percussion'].includes(type);
}

function isDrumTrack(track: Track): boolean {
  return isDrumType(track.type) || isDrumFamilyTrack(track);
}

function isBassType(type: TrackType): boolean {
  return type === 'bass' || type === 'sub_bass' || type === 'synth_bass';
}

function isPadType(type: TrackType): boolean {
  return type === 'pads' || type === 'ambient' || type === 'ambient_pad' || type === 'choir_pad';
}

function isLeadType(type: TrackType): boolean {
  return type === 'lead' || type === 'synth_lead' || type === 'pluck' || type === 'sitar';
}

function noteCount(track: Track): number {
  const clips = track.midiData?.clips?.length ? track.midiData.clips : track.clips;
  return (clips ?? []).reduce((n, clip) => n + (clip.notes?.length ?? 0), 0);
}

export function analyzeProjectMix(project: MusicProject, genre = 'lofi'): MixAnalysis {
  const drums = project.tracks.filter((t) => isDrumTrack(t) && !t.muted);
  const basses = project.tracks.filter((t) => isBassType(t.type) && !t.muted);
  const pads = project.tracks.filter((t) => isPadType(t.type) && !t.muted);
  const leads = project.tracks.filter((t) => isLeadType(t.type) && !t.muted);
  const kick = drums.find((t) => t.type === 'kick' || /kick|kit|drum/i.test(t.name)) ?? drums[0];
  const bass = basses[0];

  const findings: MixFinding[] = [];
  if (kick && bass) {
    findings.push({
      code: 'masking.kick_bass',
      message: `Kick and bass share the 60–120 Hz region — sidechain ${bass.name} from ${kick.name}.`,
      trackIds: [kick.id, bass.id],
      severity: 'warn'
    });
  }
  if (pads.length > 0 && leads.length > 0) {
    findings.push({
      code: 'masking.pad_lead',
      message: 'Pads compete with leads in the presence band — carve 2–4 kHz on pads.',
      trackIds: [...pads.map((t) => t.id), ...leads.map((t) => t.id)],
      severity: 'warn'
    });
  }
  const loud = project.tracks.filter((t) => !t.muted && t.volume > 2);
  if (loud.length > 0) {
    findings.push({
      code: 'gain.hot',
      message: 'Some tracks sit above +2 dB — restage before the limiter.',
      trackIds: loud.map((t) => t.id),
      severity: 'info'
    });
  }
  const emptyFx = project.tracks.filter((t) => !t.muted && noteCount(t) > 0 && !(t.insertFx && t.insertFx.length > 0));
  if (emptyFx.length > 0) {
    findings.push({
      code: 'fx.missing',
      message: 'Tracks have no insert FX — Mix Brain will add genre-appropriate processing.',
      trackIds: emptyFx.map((t) => t.id),
      severity: 'info'
    });
  }

  const analysis: MixAnalysis = {
    genre,
    findings,
    padTrackIds: pads.map((t) => t.id),
    drumTrackIds: drums.map((t) => t.id),
    leadTrackIds: leads.map((t) => t.id)
  };
  if (kick) analysis.kickTrackId = kick.id;
  if (bass) analysis.bassTrackId = bass.id;
  return analysis;
}

function upsertSlot(slots: FxSlotState[], id: string, kind: FxKind, params: Record<string, number>): FxSlotState[] {
  const hit = slots.find((s) => s.id === id);
  if (hit) {
    return slots.map((s) =>
      s.id === id ? { ...s, kind, bypass: false, params: { ...s.params, ...params } } : s
    );
  }
  return [...slots, { id, kind, bypass: false, params }];
}

function volumeForRole(track: Track, genre: string): number {
  const type = track.type;
  const lofi = genre === 'lofi' || genre === 'ambient';
  if (isDrumTrack(track)) return genre === 'edm' ? -6 : lofi ? -11 : -8;
  if (type === 'sub_bass') return -5;
  if (isBassType(type)) return lofi ? -4 : -5;
  if (isPadType(type) || type === 'strings') return lofi ? -8 : -9;
  if (isSitarTrack(track)) return lofi ? -12 : -9;
  if (isLeadType(type)) return lofi ? -12 : -7;
  if (type === 'fx' || type === 'riser' || type === 'noise') return -12;
  if (type === 'piano' || type === 'electric_piano') return lofi ? -9 : -7;
  if (type === 'guitar' || type === 'acoustic_guitar' || type === 'electric_guitar') return -7;
  return -6;
}

function sendLevelForRole(track: Track, genre: string): number {
  const type = track.type;
  const electronic = isElectronicAdjacentGenre(genre);
  if (isDrumTrack(track)) return genre === 'lofi' ? 0.1 : 0.05;
  if (isPadType(type) || type === 'strings') {
    if (genre === 'cinematic') return 0.28;
    return electronic ? 0.35 : 0.18;
  }
  if (isSitarTrack(track)) return genre === 'lofi' || genre === 'ambient' ? 0.14 : 0.12;
  if (isAcousticGuitarTrack(track)) return genre === 'lofi' || genre === 'ambient' ? 0.14 : 0.11;
  if (isLeadType(type)) return 0.08;
  if (isBassType(type)) return 0.02;
  return 0.08;
}

function fxForTrack(track: Track, analysis: MixAnalysis, genre: string): FxSlotState[] {
  let slots = [...(track.insertFx ?? [])];
  const tid = track.id.slice(0, 8);

  if (isDrumTrack(track)) {
    slots = upsertSlot(slots, `mix:${tid}:trans`, 'transient', {
      attack: genre === 'edm' ? 0.7 : 0.55,
      sustain: genre === 'lofi' ? 0.45 : 0.35
    });
    slots = upsertSlot(slots, `mix:${tid}:comp`, 'compressor', {
      threshold: -18,
      ratio: 3.5,
      attack: 0.004,
      release: 0.12
    });
    slots = upsertSlot(slots, `mix:${tid}:drive`, 'distortion', {
      drive: genre === 'lofi' ? 0.22 : 0.16,
      tone: 2800
    });
  }

  if (isBassType(track.type)) {
    slots = upsertSlot(slots, `mix:${tid}:eq`, 'eq', {
      lowGain: 1.5,
      lowFreq: 80,
      midGain: analysis.kickTrackId ? -2.5 : -0.5,
      midFreq: 220,
      midQ: 1.1,
      highGain: -6,
      highFreq: 3500
    });
    slots = upsertSlot(slots, `mix:${tid}:comp`, 'compressor', {
      threshold: -20,
      ratio: 4,
      attack: 0.012,
      release: 0.18
    });
  }

  if (isPadType(track.type) || track.type === 'strings') {
    slots = upsertSlot(slots, `mix:${tid}:eq`, 'eq', {
      lowGain: -3,
      lowFreq: 140,
      midGain: analysis.leadTrackIds.length > 0 ? -2 : 0,
      midFreq: 2800,
      midQ: 1.2,
      highGain: genre === 'cinematic' ? 1 : 0,
      highFreq: 8000
    });
    slots = upsertSlot(slots, `mix:${tid}:chorus`, 'chorus', { rate: 0.22, depth: 0.0025, wet: 0.22 });
  }

  if (isAcousticGuitarTrack(track)) {
    slots = upsertSlot(slots, `mix:${tid}:eq`, 'eq', {
      lowGain: genre === 'lofi' ? -4.5 : -3.5,
      lowFreq: 160,
      midGain: 0.8,
      midFreq: 1600,
      midQ: 0.85,
      highGain: genre === 'lofi' ? -1.2 : 0.6,
      highFreq: genre === 'lofi' ? 4800 : 6200
    });
    slots = upsertSlot(slots, `mix:${tid}:comp`, 'compressor', {
      threshold: -18,
      ratio: 2.4,
      attack: 0.018,
      release: 0.16
    });
    slots = upsertSlot(slots, `mix:${tid}:drive`, 'distortion', {
      drive: genre === 'lofi' ? 0.1 : 0.08,
      tone: genre === 'lofi' ? 2400 : 2800
    });
    return slots;
  }

  if (track.type === 'guitar' || track.type === 'electric_guitar') {
    slots = upsertSlot(slots, `mix:${tid}:eq`, 'eq', {
      lowGain: -1.5,
      lowFreq: 140,
      midGain: 1.2,
      midFreq: 1800,
      midQ: 0.9,
      highGain: 1,
      highFreq: 6500
    });
    slots = upsertSlot(slots, `mix:${tid}:drive`, 'distortion', {
      drive: track.type === 'electric_guitar' ? 0.32 : 0.16,
      tone: 3200
    });
  }

  if (isSitarTrack(track)) {
    slots = upsertSlot(slots, `mix:${tid}:eq`, 'eq', {
      lowGain: -5,
      lowFreq: 160,
      midGain: 1.2,
      midFreq: 2400,
      midQ: 0.9,
      highGain: 0.8,
      highFreq: 6800
    });
    slots = upsertSlot(slots, `mix:${tid}:drive`, 'distortion', {
      drive: genre === 'lofi' ? 0.1 : 0.12,
      tone: 2800
    });
    slots = upsertSlot(slots, `mix:${tid}:delay`, 'delay', {
      timeBeats: 0.375,
      feedback: 0.18,
      wet: genre === 'lofi' ? 0.12 : 0.16
    });
    return slots;
  }

  if (isLeadType(track.type) || track.type === 'piano' || track.type === 'electric_piano') {
    slots = upsertSlot(slots, `mix:${tid}:eq`, 'eq', {
      lowGain: -1.5,
      lowFreq: 160,
      midGain: 1.5,
      midFreq: 2200,
      midQ: 0.9,
      highGain: 1,
      highFreq: 7000
    });
  }

  if (isLeadType(track.type)) {
    slots = upsertSlot(slots, `mix:${tid}:delay`, 'delay', {
      timeBeats: 0.375,
      feedback: 0.22,
      wet: 0.22
    });
  }

  return slots;
}

export interface ApplyMixOptions {
  genre?: string;
  intent?: 'default' | 'punchier' | 'cleaner' | 'bigger_drums' | 'more_space';
}

/**
 * Deterministic Mix Brain applier. Mutates insert FX, sends, volume staging, and kick→bass sidechain.
 */
export function applyMixToProject(project: MusicProject, options: ApplyMixOptions = {}): MusicProject {
  const genre = (options.genre ??
    (typeof project.metadata?.style === 'string' ? project.metadata.style : 'lofi')).toLowerCase();
  const analysis = analyzeProjectMix(project, genre);
  const intent = options.intent ?? 'default';
  const buses = project.auxBuses?.length ? project.auxBuses : defaultAuxBuses();

  const tracks = project.tracks.map((track) => {
    if (track.muted) return track;
    let volume = volumeForRole(track, genre);
    let send = sendLevelForRole(track, genre);
    if (intent === 'punchier' && isDrumTrack(track)) volume += 1.2;
    if (intent === 'cleaner') send *= 0.55;
    if (intent === 'bigger_drums' && isDrumTrack(track)) volume += 1.8;
    if (intent === 'more_space') send = Math.min(0.4, send + 0.12);

    const reverbSend = { busId: DEFAULT_AUX_REVERB_ID, level: send, preFader: false };
    const otherSends = (track.sends ?? []).filter((s) => s.busId !== DEFAULT_AUX_REVERB_ID);
    return {
      ...track,
      volume: Math.min(-2, volume),
      insertFx: fxForTrack(track, analysis, genre),
      sends: [...otherSends, reverbSend]
    };
  });

  let sidechain = project.sidechain ?? null;
  if (analysis.kickTrackId && analysis.bassTrackId && prefersKickBassSidechain(genre)) {
    const route = defaultKickSidechain(analysis.kickTrackId, analysis.bassTrackId);
    if (intent === 'punchier' || intent === 'bigger_drums') {
      route.depth = 0.7;
    }
    sidechain = route;
  }

  const ref = getMasterReference(genre);

  return {
    ...project,
    tracks,
    auxBuses: buses,
    ...(sidechain ? { sidechain } : {}),
    metadata: {
      ...project.metadata,
      mixBrainApplied: true,
      mixBrainGenre: genre,
      mixBrainIntent: intent,
      masterReference: ref.id,
      vibeWet: ref.vibeWet,
      targetLufs: ref.targetLufs
    },
    updatedAt: new Date().toISOString()
  };
}

export function formatMixAnalysis(analysis: MixAnalysis): string {
  if (analysis.findings.length === 0) {
    return `Mix looks balanced for ${analysis.genre}.`;
  }
  return analysis.findings.map((f) => `• ${f.message}`).join('\n');
}
