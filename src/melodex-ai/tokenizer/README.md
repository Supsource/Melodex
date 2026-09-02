<p align="center">
  <img src="../../../assets/images/icon.png" alt="Melodex Studio" width="220" />
</p>

# Melodex AI Corpus Tokenizer

Canonical symbolic language for Melodex AI models:

```
CorpusDocument  →  tokenize()  →  tokens / typeIds
tokens          →  detokenize() →  CorpusDocument
```

**Schema version:** `1.0.0` (`TOKENIZER_SCHEMA_VERSION`)

Round-trip of musical structure is required. Given identical documents,
tokenization is deterministic.

## Quick start

```ts
import { createCorpusTokenizer } from '../tokenizer';

const tokenizer = createCorpusTokenizer();
const { tokens, typeIds } = tokenizer.tokenize(document);
const { document: roundTrip } = tokenizer.detokenize(tokens);
```

## Vocabulary (core)

Project, Metadata, Tempo, Time Signature, Track, Instrument, Role, Clip,
Section, Chord, Note On / Note Off, Duration, Velocity, Technique, Control Events,
End of Sequence.

Pitch `100–227` and velocity `228–355` use dense type ids. Exact ticks / BPM /
knowledge ids travel in token **payloads** for lossless round-trip.

## Reserved ranges (extensible)

| Range | Purpose |
|-------|---------|
| 10000–10999 | Lyrics |
| 11000–11999 | Automation |
| 12000–12999 | Audio references |
| 13000–13999 | Plugin parameters |
| 14000–14999 | Editing actions |

## Determinism

Tracks, clips, notes, tempo/meter/regions, harmony, and metadata id lists are
emitted in a fixed sort order (independent of input array order).

## Non-goals

- Model training / inference
- Quantized lossy encodings that break round-trip
- Studio DAW `MusicProject` conversion
