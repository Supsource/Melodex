import type { CorpusDocument } from '../../corpus/document/types';
import type { TokenizationResult } from '../token/types';
import { TOKENIZER_SCHEMA_VERSION } from '../schema/version';
import { TokenType } from '../vocabulary/tokenTypes';
import { TokenWriter } from './writer';
import {
  sortClips,
  sortControls,
  sortHarmonySpans,
  sortMeterSpans,
  sortNotes,
  sortRegions,
  sortStrings,
  sortTempoSpans,
  sortTracks,
} from './order';

/**
 * Encode a CorpusDocument into a deterministic Melodex token stream.
 */
export function encodeCorpusDocument(document: CorpusDocument): TokenizationResult {
  const w = new TokenWriter();

  w.emit(TokenType.ProjectStart);
  w.emit(TokenType.SchemaCorpus, document.schema.corpusSchemaVersion);
  w.emit(TokenType.SchemaKnowledge, document.schema.knowledgeSchemaVersion);
  w.emit(TokenType.DocId, String(document.id));

  // Metadata
  w.emit(TokenType.MetadataStart);
  w.emit(TokenType.Title, document.metadata.title);
  if (document.metadata.description !== undefined) {
    w.emit(TokenType.Description, document.metadata.description);
  }
  for (const g of sortStrings((document.metadata.genreIds ?? []).map(String))) {
    w.emit(TokenType.Genre, g);
  }
  for (const m of sortStrings((document.metadata.moodIds ?? []).map(String))) {
    w.emit(TokenType.Mood, m);
  }
  for (const t of sortStrings(document.metadata.tags ?? [])) {
    w.emit(TokenType.Tag, t);
  }
  if (document.metadata.locale !== undefined) {
    w.emit(TokenType.Locale, document.metadata.locale);
  }
  w.emit(TokenType.MetadataEnd);

  // Provenance (essential fields for round-trip)
  w.emit(TokenType.ProvenanceStart);
  w.emit(TokenType.ProvenanceSource, document.provenance.source);
  if (document.provenance.sourceItemId !== undefined) {
    w.emit(TokenType.ProvenanceItemId, document.provenance.sourceItemId);
  }
  if (document.provenance.license?.spdxOrLabel !== undefined) {
    w.emit(TokenType.ProvenanceLicense, document.provenance.license.spdxOrLabel);
  }
  w.emit(TokenType.ProvenanceEnd);

  // Timeline
  w.emit(TokenType.TimelineStart);
  w.emit(TokenType.Ppq, document.timeline.ppq);
  if (document.timeline.defaultBpm !== undefined) {
    w.emit(TokenType.DefaultBpm, document.timeline.defaultBpm);
  }
  if (document.timeline.lengthTicks !== undefined) {
    w.emit(TokenType.LengthTicks, document.timeline.lengthTicks);
  }

  for (const tempo of sortTempoSpans(document.timeline.tempoSpans)) {
    w.emit(TokenType.TempoStart);
    w.emit(TokenType.SpanStartTick, tempo.startTick);
    if (tempo.endTick !== undefined) {
      w.emit(TokenType.SpanEndTick, tempo.endTick);
    }
    w.emit(TokenType.TempoBpm, tempo.bpm);
    w.emit(TokenType.TempoEnd);
  }

  for (const meter of sortMeterSpans(document.timeline.meterSpans)) {
    w.emit(TokenType.TimeSignatureStart);
    w.emit(TokenType.SpanStartTick, meter.startTick);
    if (meter.endTick !== undefined) {
      w.emit(TokenType.SpanEndTick, meter.endTick);
    }
    w.emit(TokenType.TimeSignatureId, String(meter.timeSignatureId));
    if (meter.numerator !== undefined) {
      w.emit(TokenType.MeterNumerator, meter.numerator);
    }
    if (meter.denominator !== undefined) {
      w.emit(TokenType.MeterDenominator, meter.denominator);
    }
    w.emit(TokenType.TimeSignatureEnd);
  }

  for (const region of sortRegions(document.timeline.regions)) {
    w.emit(TokenType.SectionStart);
    w.emit(TokenType.SectionId, String(region.id));
    w.emit(TokenType.SectionKind, region.kind);
    w.emit(TokenType.SpanStartTick, region.span.startTick);
    w.emit(TokenType.SpanLengthTicks, region.span.lengthTicks);
    if (region.name !== undefined) {
      w.emit(TokenType.SectionName, region.name);
    }
    w.emit(TokenType.SectionEnd);
  }
  w.emit(TokenType.TimelineEnd);

  // Tracks
  for (const track of sortTracks(document.tracks)) {
    w.emit(TokenType.TrackStart);
    w.emit(TokenType.TrackId, String(track.id));
    w.emit(TokenType.TrackName, track.name);
    w.emit(TokenType.Role, String(track.role));
    if (track.instrumentId === null) {
      w.emit(TokenType.InstrumentNull);
    } else {
      w.emit(TokenType.Instrument, String(track.instrumentId));
    }
    w.emit(TokenType.TrackOrder, track.order);
    w.emit(TokenType.TrackEnd);
  }

  // Clips — preserve boundaries, region links, and inter-clip silence (no flatten)
  const orderedClips = sortClips(document.clips);
  const lastEndByTrack = new Map<string, number>();
  for (const clip of orderedClips) {
    const trackKey = String(clip.trackId);
    const prevEnd = lastEndByTrack.get(trackKey);
    if (prevEnd !== undefined && clip.startTick > prevEnd) {
      const gapTicks = clip.startTick - prevEnd;
      // Half-bar or longer gaps are structural silence / track exits–entrances
      if (gapTicks >= document.timeline.ppq * 2) {
        w.emit(TokenType.TrackSilence, gapTicks);
        w.emit(TokenType.ClipTrackId, trackKey);
        w.emit(TokenType.SpanStartTick, prevEnd);
        w.emit(TokenType.SpanLengthTicks, gapTicks);
      }
    }

    w.emit(TokenType.ClipStart);
    w.emit(TokenType.ClipId, String(clip.id));
    w.emit(TokenType.ClipTrackId, String(clip.trackId));
    w.emit(TokenType.SpanStartTick, clip.startTick);
    w.emit(TokenType.SpanLengthTicks, clip.lengthTicks);
    w.emit(TokenType.ClipKind, clip.kind);
    if (clip.regionId !== undefined) {
      w.emit(TokenType.ClipRegionId, String(clip.regionId));
    }
    if (clip.name !== undefined) {
      w.emit(TokenType.ClipName, clip.name);
    }

    if (clip.content.kind === 'midi' || clip.content.kind === 'hybrid') {
      for (const tech of sortStrings((clip.content.techniqueIds ?? []).map(String))) {
        w.emit(TokenType.Technique, tech);
      }

      // Milestone 18: emit phrase boundaries around note groups separated by rests
      const sorted = sortNotes(clip.content.notes);
      const ppq = document.timeline.ppq || 480;
      const gapTicks = ppq / 2;
      const groups: (typeof sorted)[] = [];
      for (const note of sorted) {
        const last = groups[groups.length - 1];
        if (!last || last.length === 0) {
          groups.push([note]);
          continue;
        }
        const prev = last[last.length - 1]!;
        if (note.startTick - (prev.startTick + prev.durationTicks) >= gapTicks) {
          groups.push([note]);
        } else {
          last.push(note);
        }
      }

      for (const group of groups) {
        if (group.length >= 2) {
          w.emit(TokenType.PhraseStart);
        }
        for (const note of group) {
          const offTick = note.startTick + note.durationTicks;
          w.emit(TokenType.NoteOn);
          w.emit(TokenType.NoteId, String(note.id));
          w.emitPitch(note.pitch);
          w.emit(TokenType.Time, note.startTick);
          w.emitVelocity(note.velocity);
          w.emit(TokenType.Duration, note.durationTicks);
          if (note.channel !== undefined) {
            w.emit(TokenType.Channel, note.channel);
          }
          w.emit(TokenType.NoteOff);
          w.emitPitch(note.pitch);
          w.emit(TokenType.Time, offTick);
        }
        if (group.length >= 2) {
          w.emit(TokenType.PhraseEnd);
        }
      }

      const controls = clip.content.controls ?? [];
      for (const cc of sortControls(controls)) {
        w.emit(TokenType.ControlStart);
        w.emit(TokenType.ControlId, String(cc.id));
        w.emit(TokenType.Time, cc.startTick);
        w.emit(TokenType.Controller, String(cc.controller));
        w.emit(TokenType.ControlValue, cc.value);
        if (cc.channel !== undefined) {
          w.emit(TokenType.Channel, cc.channel);
        }
        if (cc.techniqueId !== undefined) {
          w.emit(TokenType.Technique, String(cc.techniqueId));
        }
        w.emit(TokenType.ControlEnd);
      }
    }

    if (clip.content.kind === 'audio' || clip.content.kind === 'hybrid') {
      // Reserved audio-ref range — payload "assetId\nuri" for round-trip
      w.emit(
        TokenType.AudioRefReserved,
        `${String(clip.content.asset.id)}\n${clip.content.asset.uri}`
      );
    }

    w.emit(TokenType.ClipEnd);
    lastEndByTrack.set(trackKey, clip.startTick + clip.lengthTicks);
  }

  // Harmony / chords
  for (const span of sortHarmonySpans(document.harmony.spans)) {
    w.emit(TokenType.ChordStart);
    w.emit(TokenType.ChordSpanId, String(span.id));
    w.emit(TokenType.SpanStartTick, span.span.startTick);
    w.emit(TokenType.SpanLengthTicks, span.span.lengthTicks);
    if (span.chordId !== undefined) {
      w.emit(TokenType.ChordId, String(span.chordId));
    }
    if (span.keyId !== undefined) {
      w.emit(TokenType.KeyId, String(span.keyId));
    }
    if (span.scaleId !== undefined) {
      w.emit(TokenType.ScaleId, String(span.scaleId));
    }
    if (span.root !== undefined) {
      w.emit(TokenType.ChordRoot, span.root);
    }
    if (span.romanOrFunction !== undefined) {
      w.emit(TokenType.RomanOrFunction, span.romanOrFunction);
    }
    w.emit(TokenType.ChordEnd);
  }

  w.emit(TokenType.ProjectEnd);
  w.emit(TokenType.Eos);

  const tokens = w.tokens();
  return {
    schemaVersion: TOKENIZER_SCHEMA_VERSION,
    tokens,
    typeIds: tokens.map((t) => t.typeId),
    payloads: tokens.map((t) => t.payload),
    tokenCount: tokens.length,
  };
}
