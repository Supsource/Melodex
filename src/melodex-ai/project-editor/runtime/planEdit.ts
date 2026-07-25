import type { CorpusDocument } from '../../corpus/document/types';
import type { CorpusClip } from '../../corpus/clips/types';
import type { NoteEvent } from '../../corpus/clips/events';
import type { CorpusTrack } from '../../corpus/tracks/types';
import { MusicalRole } from '../../knowledge/roles/types';
import { asInstrumentId } from '../../knowledge/primitives/ids';
import {
  asClipId,
  asNoteEventId,
  asTrackId,
  type ClipId,
  type TrackId,
} from '../../corpus/primitives/ids';
import type {
  CorpusEditOp,
  EditIntent,
  EditPlan,
  EditScope,
} from '../types/ops';
import { captureVelocities, midiNotesOf } from './applyOps';

function tracksByRole(document: CorpusDocument, role: string): CorpusTrack[] {
  return document.tracks.filter((t) => String(t.role) === role);
}

function tracksMatchingName(
  document: CorpusDocument,
  needle: string,
): CorpusTrack[] {
  const n = needle.toLowerCase();
  return document.tracks.filter(
    (t) =>
      t.name.toLowerCase().includes(n) ||
      String(t.instrumentId ?? '')
        .toLowerCase()
        .includes(n) ||
      String(t.role).toLowerCase().includes(n),
  );
}

function resolveScopeTrackIds(
  document: CorpusDocument,
  scope: EditScope,
  fallback: readonly CorpusTrack[],
): TrackId[] {
  if (scope.trackIds && scope.trackIds.length > 0) {
    return [...scope.trackIds];
  }
  if (scope.roles && scope.roles.length > 0) {
    return document.tracks
      .filter((t) => scope.roles!.includes(String(t.role)))
      .map((t) => t.id);
  }
  return fallback.map((t) => t.id);
}

function thinNotes(notes: readonly NoteEvent[], keepEvery: number): NoteEvent[] {
  if (keepEvery <= 1 || notes.length <= 2) return [...notes];
  const sorted = [...notes].sort((a, b) => a.startTick - b.startTick);
  return sorted.filter((_, i) => i % keepEvery === 0);
}

function buildCounterMelodyNotes(
  source: readonly NoteEvent[],
  channel: number,
): NoteEvent[] {
  if (source.length === 0) {
    return [
      {
        id: asNoteEventId('nte.cm.0'),
        startTick: 0,
        durationTicks: 480,
        pitch: 72,
        velocity: 70,
        channel,
      },
    ];
  }
  // Answer phrase: take every other note, transpose +7, slightly quieter
  return source
    .filter((_, i) => i % 2 === 0)
    .slice(0, Math.max(4, Math.ceil(source.length / 2)))
    .map((n, i) => ({
      id: asNoteEventId(`nte.cm.${i}`),
      startTick: n.startTick,
      durationTicks: Math.max(60, Math.floor(n.durationTicks * 0.85)),
      pitch: Math.min(127, n.pitch + 7),
      velocity: Math.max(1, Math.min(127, Math.round(n.velocity * 0.85))),
      channel,
    }));
}

function clipLength(document: CorpusDocument): number {
  return (
    document.timeline.lengthTicks ??
    Math.max(document.timeline.ppq * 4 * 4, ...document.clips.map((c) => c.startTick + c.lengthTicks))
  );
}

/**
 * Parse natural language into edit intents (deterministic heuristics).
 * LLM planners can replace this later without changing apply/history.
 */
export function parseEditInstruction(instruction: string): EditIntent[] {
  const text = instruction.trim();
  const lower = text.toLowerCase();
  const intents: EditIntent[] = [];

  if (
    /punchier|punchy|harder\s+hit|more\s+attack/.test(lower) &&
    /drum|kick|snare|hat|perc/.test(lower)
  ) {
    intents.push({
      kind: 'punchier_drums',
      instruction: text,
      confidence: 0.9,
      params: { factor: 1.25 },
    });
  } else if (/punchier|punchy/.test(lower) && !/bass|piano|lead|synth/.test(lower)) {
    intents.push({
      kind: 'punchier_drums',
      instruction: text,
      confidence: 0.75,
      params: { factor: 1.25 },
    });
  }

  const replaceMatch = lower.match(
    /replace\s+(\w[\w\s-]*)\s+with\s+(\w[\w\s-]*)/,
  );
  if (replaceMatch || (/synth/.test(lower) && /piano|keys/.test(lower))) {
    const from = replaceMatch?.[1]?.trim() ?? 'piano';
    const to = replaceMatch?.[2]?.trim() ?? 'synth';
    intents.push({
      kind: 'replace_instrument',
      instruction: text,
      confidence: 0.88,
      params: { from, to },
    });
  }

  if (/counter[\s-]?melody|countermelody|add\s+a\s+counter/.test(lower)) {
    intents.push({
      kind: 'add_counter_melody',
      instruction: text,
      confidence: 0.9,
    });
  }

  if (/simplif(y|ied)|thin(ner)?|less\s+busy|reduce/.test(lower) && /bass/.test(lower)) {
    intents.push({
      kind: 'simplify_bass',
      instruction: text,
      confidence: 0.9,
      params: { keepEvery: 2 },
    });
  }

  if (
    /double\s+(the\s+)?energy|more\s+energy|increase\s+energy|boost\s+energy/.test(
      lower,
    )
  ) {
    intents.push({
      kind: 'scale_energy',
      instruction: text,
      confidence: 0.9,
      params: { factor: 2 },
    });
  } else if (/half\s+(the\s+)?energy|less\s+energy|lower\s+energy/.test(lower)) {
    intents.push({
      kind: 'scale_energy',
      instruction: text,
      confidence: 0.85,
      params: { factor: 0.5 },
    });
  }

  if (intents.length === 0) {
    intents.push({
      kind: 'unknown',
      instruction: text,
      confidence: 0.1,
    });
  }

  return intents;
}

function synthInstrumentFor(to: string): ReturnType<typeof asInstrumentId> {
  const t = to.toLowerCase();
  if (t.includes('pad')) return asInstrumentId('instrument.synth.pad_new_age');
  return asInstrumentId('instrument.synth.lead_square');
}

function materializeIntent(
  document: CorpusDocument,
  intent: EditIntent,
  scope: EditScope,
  warnings: string[],
): CorpusEditOp[] {
  switch (intent.kind) {
    case 'punchier_drums': {
      const drums = tracksByRole(document, MusicalRole.Drums);
      const trackIds = resolveScopeTrackIds(document, scope, drums);
      if (trackIds.length === 0) {
        warnings.push('No drum tracks found for punchier edit.');
        return [];
      }
      const factor = Number(intent.params?.factor ?? 1.25);
      return [
        {
          kind: 'scale_velocities',
          trackIds,
          ...(scope.clipIds ? { clipIds: scope.clipIds } : {}),
          factor,
          previousByNoteId: captureVelocities(document, trackIds, scope.clipIds),
        },
      ];
    }
    case 'replace_instrument': {
      const from = String(intent.params?.from ?? 'piano');
      const to = String(intent.params?.to ?? 'synth');
      let candidates = tracksMatchingName(document, from);
      if (candidates.length === 0) {
        candidates = tracksByRole(document, MusicalRole.Harmony);
      }
      const trackIds = resolveScopeTrackIds(document, scope, candidates);
      const track = document.tracks.find((t) => String(t.id) === String(trackIds[0]));
      if (!track) {
        warnings.push(`No track matching "${from}" to replace.`);
        return [];
      }
      const nextId = synthInstrumentFor(to);
      const nextName =
        to.toLowerCase().includes('synth') ? 'Synth' : track.name;
      return [
        {
          kind: 'set_instrument',
          trackId: track.id,
          instrumentId: nextId,
          previousInstrumentId: track.instrumentId,
          previousName: track.name,
          nextName,
        },
      ];
    }
    case 'simplify_bass': {
      const bassTracks = tracksByRole(document, MusicalRole.Bass);
      const trackIds = resolveScopeTrackIds(document, scope, bassTracks);
      if (trackIds.length === 0) {
        warnings.push('No bass tracks found to simplify.');
        return [];
      }
      const keepEvery = Number(intent.params?.keepEvery ?? 2);
      const ops: CorpusEditOp[] = [];
      for (const clip of document.clips) {
        if (!trackIds.map(String).includes(String(clip.trackId))) continue;
        if (scope.clipIds && !scope.clipIds.map(String).includes(String(clip.id))) {
          continue;
        }
        const prev = midiNotesOf(document, clip.id as ClipId);
        if (prev.length === 0) continue;
        const next = thinNotes(prev, keepEvery);
        if (next.length === prev.length) continue;
        ops.push({
          kind: 'replace_clip_notes',
          clipId: clip.id,
          notes: next,
          previousNotes: prev,
        });
      }
      if (ops.length === 0) {
        warnings.push('Bass already sparse — nothing to simplify.');
      }
      return ops;
    }
    case 'scale_energy': {
      const factor = Number(intent.params?.factor ?? 1.5);
      // Velocity scale across all pitched tracks (preserve drums less aggressively)
      const trackIds =
        scope.trackIds && scope.trackIds.length > 0
          ? [...scope.trackIds]
          : document.tracks.map((t) => t.id);
      const velFactor = Math.sqrt(Math.max(0.25, Math.min(4, factor)));
      const ops: CorpusEditOp[] = [
        {
          kind: 'scale_velocities',
          trackIds,
          ...(scope.clipIds ? { clipIds: scope.clipIds } : {}),
          factor: velFactor,
          previousByNoteId: captureVelocities(document, trackIds, scope.clipIds),
        },
      ];
      // Mild tempo nudge for "double energy" without rewriting arrangement
      if (factor >= 1.5) {
        const prev = document.timeline.defaultBpm ?? 120;
        const bpm = Math.min(
          200,
          Math.round(prev * Math.min(1.15, 1 + (factor - 1) * 0.08)),
        );
        if (bpm !== prev) {
          ops.push({
            kind: 'set_default_bpm',
            bpm,
            previousBpm: prev,
          });
        }
      }
      return ops;
    }
    case 'add_counter_melody': {
      if (document.tracks.some((t) => String(t.role) === MusicalRole.CounterMelody)) {
        warnings.push('Counter melody track already present — skipped add.');
        return [];
      }
      const lead =
        tracksByRole(document, MusicalRole.Lead)[0] ??
        tracksByRole(document, MusicalRole.Harmony)[0];
      const sourceClip = lead
        ? document.clips.find((c) => String(c.trackId) === String(lead.id))
        : undefined;
      const sourceNotes = sourceClip
        ? midiNotesOf(document, sourceClip.id as ClipId)
        : [];
      const order =
        document.tracks.reduce((m, t) => Math.max(m, t.order), -1) + 1;
      const trackId = asTrackId(`trk.cm.${order}`);
      const clipId = asClipId(`clp.cm.${order}`);
      const length = clipLength(document);
      const track: CorpusTrack = {
        id: trackId,
        name: 'Counter Melody',
        role: MusicalRole.CounterMelody,
        instrumentId: asInstrumentId('instrument.synth.lead_square'),
        order,
      };
      const clips: CorpusClip[] = [
        {
          id: clipId,
          trackId,
          startTick: 0,
          lengthTicks: length,
          kind: 'midi',
          name: 'Counter Melody',
          content: {
            kind: 'midi',
            notes: buildCounterMelodyNotes(sourceNotes, 5),
          },
        },
      ];
      return [{ kind: 'add_track_with_clips', track, clips }];
    }
    case 'unknown':
      warnings.push(
        `Could not map instruction to a supported edit: "${intent.instruction}"`,
      );
      return [];
    default: {
      const _exhaustive: never = intent.kind;
      return _exhaustive;
    }
  }
}

export function planEdit(
  document: CorpusDocument,
  instruction: string,
  scope: EditScope = {},
): { plan: EditPlan; warnings: string[] } {
  const intents = parseEditInstruction(instruction);
  const warnings: string[] = [];
  const ops: CorpusEditOp[] = [];

  for (const intent of intents) {
    ops.push(...materializeIntent(document, intent, scope, warnings));
  }

  const summary =
    ops.length === 0
      ? `No changes planned for: ${instruction}`
      : `Planned ${ops.length} op(s): ${ops.map((o) => o.kind).join(', ')}`;

  return {
    plan: {
      instruction,
      intents,
      ops,
      scope,
      summary,
    },
    warnings,
  };
}
