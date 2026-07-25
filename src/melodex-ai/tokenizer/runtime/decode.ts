import {
  asAssetId,
  asClipId,
  asControlEventId,
  asCorpusDocumentId,
  asHarmonySpanId,
  asNoteEventId,
  asRegionId,
  asTrackId,
  type CorpusDocument,
  type CorpusClip,
  type CorpusTrack,
  type NoteEvent,
  type ControlEvent,
  type TempoSpan,
  type MeterSpan,
  type ArrangementRegion,
  type ArrangementRegionKind,
  type HarmonySpan,
  type ClipKind,
  type CorpusAssetRef,
} from '../../corpus';
import {
  asChordId,
  asGenreId,
  asInstrumentId,
  asKeyId,
  asMoodId,
  asScaleId,
  asTechniqueId,
  asTimeSignatureId,
  MusicalRole,
} from '../../knowledge';
import type { CorpusToken, DetokenizationResult, TokenPayload } from '../token/types';
import { TOKENIZER_SCHEMA_VERSION } from '../schema/version';
import { TokenType } from '../vocabulary/tokenTypes';
import {
  tokenTypeFromId,
  pitchFromTypeId,
  velocityFromTypeId,
} from '../vocabulary/catalog';
import { VocabRange } from '../vocabulary/ranges';

class TokenReader {
  private i = 0;
  constructor(private readonly tokens: readonly CorpusToken[]) {}

  get done(): boolean {
    return this.i >= this.tokens.length;
  }

  peek(): CorpusToken | undefined {
    return this.tokens[this.i];
  }

  next(): CorpusToken {
    const t = this.tokens[this.i];
    if (!t) {
      throw new Error('Unexpected end of token stream');
    }
    this.i += 1;
    return t;
  }

  expect(type: string): CorpusToken {
    const t = this.next();
    if (t.type !== type) {
      throw new Error(`Expected ${type}, got ${t.type} (typeId=${t.typeId})`);
    }
    return t;
  }

  accept(type: string): CorpusToken | undefined {
    if (this.peek()?.type === type) {
      return this.next();
    }
    return undefined;
  }

  requirePayload(token: CorpusToken): TokenPayload {
    if (token.payload === undefined) {
      throw new Error(`Token ${token.type} missing payload`);
    }
    return token.payload;
  }

  requireString(token: CorpusToken): string {
    return String(this.requirePayload(token));
  }

  requireNumber(token: CorpusToken): number {
    const p = this.requirePayload(token);
    if (typeof p !== 'number' || !Number.isFinite(p)) {
      throw new Error(`Token ${token.type} expected number payload`);
    }
    return p;
  }
}

function asRole(value: string): MusicalRole {
  const roles = Object.values(MusicalRole) as string[];
  if (roles.includes(value)) {
    return value as MusicalRole;
  }
  return MusicalRole.Other;
}

function readUntil(
  r: TokenReader,
  endType: string,
  handlers: Partial<Record<string, (token: CorpusToken) => void>>
): void {
  while (!r.done && r.peek()?.type !== endType) {
    const t = r.next();
    const handler = handlers[t.type];
    if (handler) {
      handler(t);
    } else if (t.type === TokenType.Eos) {
      throw new Error(`Unexpected EOS before ${endType}`);
    }
    // ignore unknown future tokens inside a block for forward-compat
  }
  r.expect(endType);
}

/**
 * Decode a Melodex token stream back into a CorpusDocument.
 */
export function decodeCorpusTokens(
  tokens: readonly CorpusToken[]
): DetokenizationResult {
  const r = new TokenReader(tokens);
  r.expect(TokenType.ProjectStart);

  const schemaCorpus = r.requireString(r.expect(TokenType.SchemaCorpus));
  const schemaKnowledge = r.requireString(r.expect(TokenType.SchemaKnowledge));
  const docId = r.requireString(r.expect(TokenType.DocId));

  // Metadata
  r.expect(TokenType.MetadataStart);
  let title = '';
  let description: string | undefined;
  const genreIds: string[] = [];
  const moodIds: string[] = [];
  const tags: string[] = [];
  let locale: string | undefined;

  readUntil(r, TokenType.MetadataEnd, {
    [TokenType.Title]: (t) => {
      title = r.requireString(t);
    },
    [TokenType.Description]: (t) => {
      description = r.requireString(t);
    },
    [TokenType.Genre]: (t) => {
      genreIds.push(r.requireString(t));
    },
    [TokenType.Mood]: (t) => {
      moodIds.push(r.requireString(t));
    },
    [TokenType.Tag]: (t) => {
      tags.push(r.requireString(t));
    },
    [TokenType.Locale]: (t) => {
      locale = r.requireString(t);
    },
  });

  // Provenance
  r.expect(TokenType.ProvenanceStart);
  let source = '';
  let sourceItemId: string | undefined;
  let licenseLabel: string | undefined;
  readUntil(r, TokenType.ProvenanceEnd, {
    [TokenType.ProvenanceSource]: (t) => {
      source = r.requireString(t);
    },
    [TokenType.ProvenanceItemId]: (t) => {
      sourceItemId = r.requireString(t);
    },
    [TokenType.ProvenanceLicense]: (t) => {
      licenseLabel = r.requireString(t);
    },
  });

  // Timeline
  r.expect(TokenType.TimelineStart);
  let ppq = 480;
  let defaultBpm: number | undefined;
  let lengthTicks: number | undefined;
  const tempoSpans: TempoSpan[] = [];
  const meterSpans: MeterSpan[] = [];
  const regions: ArrangementRegion[] = [];

  while (!r.done && r.peek()?.type !== TokenType.TimelineEnd) {
    const head = r.peek()!;
    if (head.type === TokenType.Ppq) {
      ppq = r.requireNumber(r.next());
    } else if (head.type === TokenType.DefaultBpm) {
      defaultBpm = r.requireNumber(r.next());
    } else if (head.type === TokenType.LengthTicks) {
      lengthTicks = r.requireNumber(r.next());
    } else if (head.type === TokenType.TempoStart) {
      r.next();
      let startTick = 0;
      let endTick: number | undefined;
      let bpm = 120;
      readUntil(r, TokenType.TempoEnd, {
        [TokenType.SpanStartTick]: (t) => {
          startTick = r.requireNumber(t);
        },
        [TokenType.SpanEndTick]: (t) => {
          endTick = r.requireNumber(t);
        },
        [TokenType.TempoBpm]: (t) => {
          bpm = r.requireNumber(t);
        },
      });
      const span: TempoSpan = { startTick, bpm };
      if (endTick !== undefined) span.endTick = endTick;
      tempoSpans.push(span);
    } else if (head.type === TokenType.TimeSignatureStart) {
      r.next();
      let startTick = 0;
      let endTick: number | undefined;
      let timeSignatureId = 'time_signature.4_4';
      let numerator: number | undefined;
      let denominator: number | undefined;
      readUntil(r, TokenType.TimeSignatureEnd, {
        [TokenType.SpanStartTick]: (t) => {
          startTick = r.requireNumber(t);
        },
        [TokenType.SpanEndTick]: (t) => {
          endTick = r.requireNumber(t);
        },
        [TokenType.TimeSignatureId]: (t) => {
          timeSignatureId = r.requireString(t);
        },
        [TokenType.MeterNumerator]: (t) => {
          numerator = r.requireNumber(t);
        },
        [TokenType.MeterDenominator]: (t) => {
          denominator = r.requireNumber(t);
        },
      });
      const span: MeterSpan = {
        startTick,
        timeSignatureId: asTimeSignatureId(timeSignatureId),
      };
      if (endTick !== undefined) span.endTick = endTick;
      if (numerator !== undefined) span.numerator = numerator;
      if (denominator !== undefined) span.denominator = denominator;
      meterSpans.push(span);
    } else if (head.type === TokenType.SectionStart) {
      r.next();
      let id = 'reg.unknown';
      let kind: ArrangementRegionKind = 'other';
      let startTick = 0;
      let length = 1;
      let name: string | undefined;
      readUntil(r, TokenType.SectionEnd, {
        [TokenType.SectionId]: (t) => {
          id = r.requireString(t);
        },
        [TokenType.SectionKind]: (t) => {
          kind = r.requireString(t) as ArrangementRegionKind;
        },
        [TokenType.SpanStartTick]: (t) => {
          startTick = r.requireNumber(t);
        },
        [TokenType.SpanLengthTicks]: (t) => {
          length = r.requireNumber(t);
        },
        [TokenType.SectionName]: (t) => {
          name = r.requireString(t);
        },
      });
      const region: ArrangementRegion = {
        id: asRegionId(id),
        kind,
        span: { startTick, lengthTicks: length },
      };
      if (name !== undefined) region.name = name;
      regions.push(region);
    } else {
      r.next(); // skip unknown
    }
  }
  r.expect(TokenType.TimelineEnd);

  // Tracks
  const tracks: CorpusTrack[] = [];
  while (r.peek()?.type === TokenType.TrackStart) {
    r.next();
    let id = 'trk.unknown';
    let name = '';
    let role = MusicalRole.Other;
    let instrumentId: ReturnType<typeof asInstrumentId> | null = null;
    let order = tracks.length;
    readUntil(r, TokenType.TrackEnd, {
      [TokenType.TrackId]: (t) => {
        id = r.requireString(t);
      },
      [TokenType.TrackName]: (t) => {
        name = r.requireString(t);
      },
      [TokenType.Role]: (t) => {
        role = asRole(r.requireString(t));
      },
      [TokenType.Instrument]: (t) => {
        instrumentId = asInstrumentId(r.requireString(t));
      },
      [TokenType.InstrumentNull]: () => {
        instrumentId = null;
      },
      [TokenType.TrackOrder]: (t) => {
        order = r.requireNumber(t);
      },
    });
    tracks.push({
      id: asTrackId(id),
      name,
      role,
      instrumentId,
      order,
    });
  }

  // Clips (+ optional TrackSilence markers between clips — structural, not flattened)
  const clips: CorpusClip[] = [];
  while (
    !r.done &&
    (r.peek()?.type === TokenType.ClipStart ||
      r.peek()?.type === TokenType.TrackSilence)
  ) {
    if (r.peek()?.type === TokenType.TrackSilence) {
      // Consume silence marker + optional span fields; silence is structural only
      r.next();
      while (
        !r.done &&
        (r.peek()?.type === TokenType.ClipTrackId ||
          r.peek()?.type === TokenType.SpanStartTick ||
          r.peek()?.type === TokenType.SpanLengthTicks)
      ) {
        r.next();
      }
      continue;
    }

    r.next();
    let clipId = 'clp.unknown';
    let trackId = 'trk.unknown';
    let startTick = 0;
    let lengthTicks = 1;
    let kind: ClipKind = 'empty';
    let clipName: string | undefined;
    let regionId: string | undefined;
    const techniqueIds: string[] = [];
    const notes: NoteEvent[] = [];
    const controls: ControlEvent[] = [];
    let asset: CorpusAssetRef | undefined;

    while (!r.done && r.peek()?.type !== TokenType.ClipEnd) {
      const head = r.peek()!;
      if (head.type === TokenType.ClipId) {
        clipId = r.requireString(r.next());
      } else if (head.type === TokenType.ClipTrackId) {
        trackId = r.requireString(r.next());
      } else if (head.type === TokenType.SpanStartTick) {
        startTick = r.requireNumber(r.next());
      } else if (head.type === TokenType.SpanLengthTicks) {
        lengthTicks = r.requireNumber(r.next());
      } else if (head.type === TokenType.ClipKind) {
        kind = r.requireString(r.next()) as ClipKind;
      } else if (head.type === TokenType.ClipRegionId) {
        regionId = r.requireString(r.next());
      } else if (head.type === TokenType.ClipName) {
        clipName = r.requireString(r.next());
      } else if (head.type === TokenType.PhraseStart) {
        r.next();
      } else if (head.type === TokenType.PhraseEnd) {
        r.next();
      } else if (head.type === TokenType.AudioRefReserved) {
        const raw = r.requireString(r.next());
        const [aid, ...rest] = raw.split('\n');
        asset = {
          id: asAssetId(aid || 'ast.unknown'),
          uri: rest.join('\n'),
        };
      } else if (head.type === TokenType.Technique) {
        techniqueIds.push(r.requireString(r.next()));
      } else if (head.type === TokenType.NoteOn) {
        r.next();
        let noteId = `nte.${notes.length}`;
        let pitch = 60;
        let onset = 0;
        let velocity = 80;
        let duration = 1;
        let channel: number | undefined;
        while (!r.done && r.peek()?.type !== TokenType.NoteOff) {
          const nt = r.next();
          if (nt.type === TokenType.NoteId) noteId = r.requireString(nt);
          else if (nt.type === TokenType.Pitch) {
            pitch =
              typeof nt.payload === 'number'
                ? nt.payload
                : pitchFromTypeId(nt.typeId);
          } else if (nt.type === TokenType.Time) onset = r.requireNumber(nt);
          else if (nt.type === TokenType.Velocity) {
            velocity =
              typeof nt.payload === 'number'
                ? nt.payload
                : velocityFromTypeId(nt.typeId);
          } else if (nt.type === TokenType.Duration) duration = r.requireNumber(nt);
          else if (nt.type === TokenType.Channel) channel = r.requireNumber(nt);
        }
        r.expect(TokenType.NoteOff);
        if (r.peek()?.type === TokenType.Pitch) r.next();
        if (r.peek()?.type === TokenType.Time) r.next();

        const note: NoteEvent = {
          id: asNoteEventId(noteId),
          startTick: onset,
          durationTicks: duration,
          pitch,
          velocity,
        };
        if (channel !== undefined) note.channel = channel;
        notes.push(note);
      } else if (head.type === TokenType.ControlStart) {
        r.next();
        let controlId = `cc.${controls.length}`;
        let ccTime = 0;
        let controller: string | number = 0;
        let value = 0;
        let channel: number | undefined;
        let techniqueId: string | undefined;
        readUntil(r, TokenType.ControlEnd, {
          [TokenType.ControlId]: (t) => {
            controlId = r.requireString(t);
          },
          [TokenType.Time]: (t) => {
            ccTime = r.requireNumber(t);
          },
          [TokenType.Controller]: (t) => {
            const s = r.requireString(t);
            controller = /^\d+$/.test(s) ? Number(s) : s;
          },
          [TokenType.ControlValue]: (t) => {
            value = r.requireNumber(t);
          },
          [TokenType.Channel]: (t) => {
            channel = r.requireNumber(t);
          },
          [TokenType.Technique]: (t) => {
            techniqueId = r.requireString(t);
          },
        });
        const ev: ControlEvent = {
          id: asControlEventId(controlId),
          startTick: ccTime,
          controller,
          value,
        };
        if (channel !== undefined) ev.channel = channel;
        if (techniqueId !== undefined) ev.techniqueId = asTechniqueId(techniqueId);
        controls.push(ev);
      } else {
        r.next();
      }
    }
    r.expect(TokenType.ClipEnd);

    let content: CorpusClip['content'];
    if (kind === 'midi') {
      content = {
        kind: 'midi',
        notes,
        ...(controls.length > 0 ? { controls } : {}),
        ...(techniqueIds.length > 0
          ? { techniqueIds: techniqueIds.map(asTechniqueId) }
          : {}),
      };
    } else if (kind === 'hybrid') {
      content = {
        kind: 'hybrid',
        notes,
        asset: asset ?? { id: asAssetId('ast.unknown'), uri: '' },
        ...(controls.length > 0 ? { controls } : {}),
        ...(techniqueIds.length > 0
          ? { techniqueIds: techniqueIds.map(asTechniqueId) }
          : {}),
      };
    } else if (kind === 'audio') {
      content = {
        kind: 'audio',
        asset: asset ?? { id: asAssetId('ast.unknown'), uri: '' },
      };
    } else {
      content = { kind: 'empty' };
    }

    const clip: CorpusClip = {
      id: asClipId(clipId),
      trackId: asTrackId(trackId),
      startTick,
      lengthTicks,
      kind: content.kind,
      content,
    };
    if (clipName !== undefined) clip.name = clipName;
    if (regionId !== undefined) clip.regionId = asRegionId(regionId);
    clips.push(clip);
  }

  // Harmony
  const harmonySpans: HarmonySpan[] = [];
  while (r.peek()?.type === TokenType.ChordStart) {
    r.next();
    let id = `har.${harmonySpans.length}`;
    let startTick = 0;
    let length = 1;
    let chordId: string | undefined;
    let keyId: string | undefined;
    let scaleId: string | undefined;
    let root: number | undefined;
    let roman: string | undefined;
    readUntil(r, TokenType.ChordEnd, {
      [TokenType.ChordSpanId]: (t) => {
        id = r.requireString(t);
      },
      [TokenType.SpanStartTick]: (t) => {
        startTick = r.requireNumber(t);
      },
      [TokenType.SpanLengthTicks]: (t) => {
        length = r.requireNumber(t);
      },
      [TokenType.ChordId]: (t) => {
        chordId = r.requireString(t);
      },
      [TokenType.KeyId]: (t) => {
        keyId = r.requireString(t);
      },
      [TokenType.ScaleId]: (t) => {
        scaleId = r.requireString(t);
      },
      [TokenType.ChordRoot]: (t) => {
        root = r.requireNumber(t);
      },
      [TokenType.RomanOrFunction]: (t) => {
        roman = r.requireString(t);
      },
    });
    const span: HarmonySpan = {
      id: asHarmonySpanId(id),
      span: { startTick, lengthTicks: length },
    };
    if (chordId !== undefined) span.chordId = asChordId(chordId);
    if (keyId !== undefined) span.keyId = asKeyId(keyId);
    if (scaleId !== undefined) span.scaleId = asScaleId(scaleId);
    if (root !== undefined) span.root = root as import('../../knowledge/primitives/ranges').PitchClass;
    if (roman !== undefined) span.romanOrFunction = roman;
    harmonySpans.push(span);
  }

  r.expect(TokenType.ProjectEnd);
  r.expect(TokenType.Eos);

  const metadata: CorpusDocument['metadata'] = { title };
  if (description !== undefined) metadata.description = description;
  if (genreIds.length > 0) metadata.genreIds = genreIds.map(asGenreId);
  if (moodIds.length > 0) metadata.moodIds = moodIds.map(asMoodId);
  if (tags.length > 0) metadata.tags = tags;
  if (locale !== undefined) metadata.locale = locale;

  const provenance: CorpusDocument['provenance'] = { source };
  if (sourceItemId !== undefined) provenance.sourceItemId = sourceItemId;
  if (licenseLabel !== undefined) {
    provenance.license = { spdxOrLabel: licenseLabel };
  }

  const timeline: CorpusDocument['timeline'] = {
    ppq,
    tempoSpans,
    meterSpans,
    regions,
  };
  if (defaultBpm !== undefined) timeline.defaultBpm = defaultBpm;
  if (lengthTicks !== undefined) timeline.lengthTicks = lengthTicks;

  const document: CorpusDocument = {
    schema: {
      corpusSchemaVersion: schemaCorpus,
      knowledgeSchemaVersion: schemaKnowledge,
    },
    id: asCorpusDocumentId(docId),
    metadata,
    provenance,
    timeline,
    tracks,
    clips,
    harmony: { spans: harmonySpans },
    automation: [],
    relationships: [],
  };

  return {
    schemaVersion: TOKENIZER_SCHEMA_VERSION,
    document,
  };
}

/**
 * Rebuild CorpusToken[] from parallel typeIds + payloads.
 */
export function tokensFromIds(
  typeIds: readonly number[],
  payloads?: readonly (TokenPayload | undefined)[]
): CorpusToken[] {
  return typeIds.map((typeId, i) => {
    let type = tokenTypeFromId(typeId);
    if (!type) {
      if (typeId >= VocabRange.Pitch.start && typeId <= VocabRange.Pitch.end) {
        type = TokenType.Pitch;
      } else if (
        typeId >= VocabRange.Velocity.start &&
        typeId <= VocabRange.Velocity.end
      ) {
        type = TokenType.Velocity;
      } else {
        type = TokenType.Unk;
      }
    }
    const payload = payloads?.[i];
    const token: CorpusToken =
      payload === undefined
        ? { type, typeId }
        : { type, typeId, payload };
    // Recover pitch/velocity payload from dense id when missing
    if (type === TokenType.Pitch && token.payload === undefined) {
      return { type, typeId, payload: pitchFromTypeId(typeId) };
    }
    if (type === TokenType.Velocity && token.payload === undefined) {
      return { type, typeId, payload: velocityFromTypeId(typeId) };
    }
    return token;
  });
}
