"""
Milestone 18 — Musical Phrase Intelligence.

Extract recurring melodic phrases, build a phrase vocabulary, place phrase
boundaries in typeId streams, and reshape model melodies into memorable
question/answer + motif-repeat forms.

Optimise for recognizable ideas — not more notes.
"""

from __future__ import annotations

import hashlib
import json
from collections import Counter, defaultdict
from dataclasses import asdict, dataclass, field
from pathlib import Path
from typing import Any, Iterable, Literal

from generation.melody_decode import (
    PPQ,
    SIXTEENTH,
    MelodyNote,
    encode_melody_event_type_ids,
)

# Melodex tokenizer free slots (after TRACK_SILENCE=67, before NOTE_ON=70)
PHRASE_START_ID = 68
PHRASE_END_ID = 69

# Default: rest ≥ eighth note starts a new phrase
DEFAULT_GAP_TICKS = PPQ // 2
MIN_PHRASE_NOTES = 3
MAX_MOTIF_NOTES = 5


@dataclass(frozen=True)
class Phrase:
    """A contiguous melodic idea (absolute ticks)."""

    notes: tuple[MelodyNote, ...]
    start_tick: int
    end_tick: int

    @property
    def length_ticks(self) -> int:
        return max(0, self.end_tick - self.start_tick)

    @property
    def length_beats(self) -> float:
        return self.length_ticks / PPQ

    @property
    def pitches(self) -> tuple[int, ...]:
        return tuple(n.pitch for n in self.notes)


@dataclass(frozen=True)
class MotifSignature:
    """Transpose-invariant contour + coarse rhythm fingerprint."""

    contour: tuple[int, ...]  # successive pitch intervals
    rhythm: tuple[int, ...]  # duration in sixteenths
    pitch_classes: tuple[int, ...]  # relative to first pitch class

    @property
    def key(self) -> str:
        return (
            "c"
            + ",".join(str(x) for x in self.contour)
            + "|r"
            + ",".join(str(x) for x in self.rhythm)
        )


@dataclass
class PhraseVocabEntry:
    signature: MotifSignature
    count: int
    example_pitches: tuple[int, ...]
    example_durations: tuple[int, ...]


@dataclass
class PhraseVocabulary:
    entries: list[PhraseVocabEntry] = field(default_factory=list)

    def top(self, n: int = 32) -> list[PhraseVocabEntry]:
        return sorted(self.entries, key=lambda e: e.count, reverse=True)[:n]

    def to_json(self) -> dict[str, Any]:
        return {
            "version": 1,
            "entries": [
                {
                    "key": e.signature.key,
                    "count": e.count,
                    "contour": list(e.signature.contour),
                    "rhythm": list(e.signature.rhythm),
                    "pitchClasses": list(e.signature.pitch_classes),
                    "examplePitches": list(e.example_pitches),
                    "exampleDurations": list(e.example_durations),
                }
                for e in self.top(64)
            ],
        }

    @classmethod
    def from_json(cls, raw: dict[str, Any]) -> PhraseVocabulary:
        entries: list[PhraseVocabEntry] = []
        for item in raw.get("entries") or []:
            sig = MotifSignature(
                contour=tuple(int(x) for x in item.get("contour") or []),
                rhythm=tuple(int(x) for x in item.get("rhythm") or []),
                pitch_classes=tuple(int(x) for x in item.get("pitchClasses") or []),
            )
            entries.append(
                PhraseVocabEntry(
                    signature=sig,
                    count=int(item.get("count") or 1),
                    example_pitches=tuple(int(x) for x in item.get("examplePitches") or []),
                    example_durations=tuple(
                        int(x) for x in item.get("exampleDurations") or []
                    ),
                )
            )
        return cls(entries=entries)


@dataclass
class PhraseMetrics:
    motif_count: int
    repeated_motifs: int
    phrase_count: int
    phrase_lengths_beats: list[float]
    mean_phrase_length_beats: float
    phrase_similarity: float  # 0–1 mean pairwise motif overlap
    phrase_diversity: float  # 0–1 unique signatures / phrases
    cadence_locations: list[int]  # bar indices (1-based) near phrase ends
    phrase_boundary_count: int


def motif_signature(notes: Iterable[MelodyNote]) -> MotifSignature | None:
    seq = list(notes)
    if len(seq) < 2:
        return None
    # Use up to MAX_MOTIF_NOTES for the fingerprint
    window = seq[:MAX_MOTIF_NOTES]
    contour = tuple(
        window[i].pitch - window[i - 1].pitch for i in range(1, len(window))
    )
    rhythm = tuple(
        max(1, n.duration_ticks // SIXTEENTH) for n in window
    )
    root_pc = window[0].pitch % 12
    pcs = tuple((n.pitch - root_pc) % 12 for n in window)
    return MotifSignature(contour=contour, rhythm=rhythm, pitch_classes=pcs)


def extract_phrases_from_notes(
    notes: list[MelodyNote],
    *,
    gap_ticks: int = DEFAULT_GAP_TICKS,
    min_notes: int = MIN_PHRASE_NOTES,
) -> list[Phrase]:
    """Segment a melody into phrases at rest gaps (IOI / silence)."""
    if not notes:
        return []
    ordered = sorted(notes, key=lambda n: (n.start_tick, n.pitch))
    groups: list[list[MelodyNote]] = [[ordered[0]]]
    for note in ordered[1:]:
        prev = groups[-1][-1]
        prev_end = prev.start_tick + prev.duration_ticks
        if note.start_tick - prev_end >= gap_ticks:
            groups.append([note])
        else:
            groups[-1].append(note)

    phrases: list[Phrase] = []
    for group in groups:
        if len(group) < min_notes:
            # Keep short cadential tags if ≥ 2 notes
            if len(group) < 2:
                continue
        start = group[0].start_tick
        end = max(n.start_tick + n.duration_ticks for n in group)
        phrases.append(Phrase(notes=tuple(group), start_tick=start, end_tick=end))
    return phrases


def build_phrase_vocabulary(
    phrase_lists: Iterable[list[Phrase]],
    *,
    min_count: int = 2,
) -> PhraseVocabulary:
    """Aggregate recurring motif signatures across documents into a vocabulary."""
    counts: Counter[str] = Counter()
    examples: dict[str, PhraseVocabEntry] = {}
    for phrases in phrase_lists:
        for phrase in phrases:
            sig = motif_signature(phrase.notes)
            if sig is None:
                continue
            key = sig.key
            counts[key] += 1
            if key not in examples:
                examples[key] = PhraseVocabEntry(
                    signature=sig,
                    count=0,
                    example_pitches=phrase.pitches[:MAX_MOTIF_NOTES],
                    example_durations=tuple(
                        n.duration_ticks for n in phrase.notes[:MAX_MOTIF_NOTES]
                    ),
                )
    entries: list[PhraseVocabEntry] = []
    for key, count in counts.items():
        if count < min_count:
            continue
        base = examples[key]
        entries.append(
            PhraseVocabEntry(
                signature=base.signature,
                count=count,
                example_pitches=base.example_pitches,
                example_durations=base.example_durations,
            )
        )
    return PhraseVocabulary(entries=entries)


def extract_phrases_from_corpus_document(document: dict[str, Any]) -> list[Phrase]:
    """Pull lead/melody notes from a CorpusDocument and segment into phrases."""
    tracks = document.get("tracks") or []
    lead_ids = {
        str(t.get("id"))
        for t in tracks
        if str(t.get("role") or "") in ("role.lead", "role.melody")
        or str(t.get("name") or "").lower() in ("lead", "melody")
    }
    if not lead_ids:
        # Fall back: densest non-drum/bass track
        for t in tracks:
            role = str(t.get("role") or "")
            if role not in ("role.drums", "role.bass", "role.fx"):
                lead_ids.add(str(t.get("id")))
                break

    notes: list[MelodyNote] = []
    for clip in document.get("clips") or []:
        if str(clip.get("trackId")) not in lead_ids:
            continue
        content = clip.get("content") or {}
        if content.get("kind") != "midi":
            continue
        base = int(clip.get("startTick") or 0)
        for n in content.get("notes") or []:
            notes.append(
                MelodyNote(
                    pitch=int(n["pitch"]),
                    velocity=int(n.get("velocity") or 80),
                    start_tick=base + int(n.get("startTick") or 0),
                    duration_ticks=max(1, int(n.get("durationTicks") or SIXTEENTH)),
                )
            )
    return extract_phrases_from_notes(notes)


def encode_phrased_melody_type_ids(phrases: list[Phrase]) -> list[int]:
    """Emit PHRASE_START / events / PHRASE_END around densified note quartets."""
    ids: list[int] = []
    for phrase in phrases:
        ids.append(PHRASE_START_ID)
        ids.extend(encode_melody_event_type_ids(list(phrase.notes)))
        ids.append(PHRASE_END_ID)
    return ids


def _variant_notes(
    motif: list[MelodyNote],
    *,
    start_tick: int,
    mode: Literal["repeat", "transpose", "answer", "cadence"],
) -> list[MelodyNote]:
    if not motif:
        return []
    out: list[MelodyNote] = []
    anchor = motif[0].start_tick
    for i, n in enumerate(motif):
        rel = n.start_tick - anchor
        pitch = n.pitch
        dur = n.duration_ticks
        vel = n.velocity
        if mode == "transpose":
            pitch = max(48, min(84, n.pitch + 2))
        elif mode == "answer":
            # Mirror contour around first pitch (question → answer)
            pitch = max(48, min(84, motif[0].pitch - (n.pitch - motif[0].pitch)))
            vel = max(50, vel - 8)
        elif mode == "cadence":
            if i == len(motif) - 1:
                # Longer final note
                dur = max(dur, PPQ)
                pitch = motif[0].pitch  # resolve toward tonic of motif
                vel = max(55, vel - 5)
        out.append(
            MelodyNote(
                pitch=pitch,
                velocity=vel,
                start_tick=start_tick + rel,
                duration_ticks=dur,
            )
        )
    return out


def compose_phrased_melody(
    model_notes: list[MelodyNote],
    *,
    bars: int,
    phrase_length_bars: int = 2,
) -> tuple[list[MelodyNote], list[Phrase], dict[str, Any]]:
    """
    Reshape model-generated notes into a memorable phrase form:

      A (question) → A' (variation) → B (answer) → A (return / cadence)

    Uses model pitch/velocity/duration material as the motif source —
    does not invent a scale template. Prefers fewer, clearer ideas.
    """
    length_ticks = bars * PPQ * 4
    phrase_ticks = max(PPQ * 2, phrase_length_bars * PPQ * 4)

    if not model_notes:
        return [], [], {"form": [], "motifSource": "empty"}

    ordered = sorted(model_notes, key=lambda n: (n.start_tick, n.pitch))
    # Motif seed: first 3 notes (memorable cell — not a long wandering run)
    motif_len = min(3, max(2, len(ordered)))
    seed = ordered[:motif_len]
    if len(seed) < 2:
        return list(ordered), extract_phrases_from_notes(ordered), {
            "form": ["raw"],
            "motifSource": "too_short",
        }

    # Normalize motif to start at 0
    anchor = seed[0].start_tick
    motif = [
        MelodyNote(
            pitch=n.pitch,
            velocity=n.velocity,
            start_tick=n.start_tick - anchor,
            duration_ticks=n.duration_ticks,
        )
        for n in seed
    ]

    # Optional second motif from later model notes (call/response contrast)
    rest = ordered[motif_len:]
    motif_b = motif
    if len(rest) >= 2:
        b_anchor = rest[0].start_tick
        motif_b = [
            MelodyNote(
                pitch=n.pitch,
                velocity=n.velocity,
                start_tick=n.start_tick - b_anchor,
                duration_ticks=n.duration_ticks,
            )
            for n in rest[:motif_len]
        ]

    form_plan: list[tuple[str, list[MelodyNote]]] = [
        ("question", motif),
        ("variation", motif),
        ("answer", motif_b if motif_b is not motif else motif),
        ("return", motif),
    ]

    # Fit into available bars — don't exceed timeline; drop trailing phrases if needed
    max_phrases = max(1, length_ticks // phrase_ticks)
    form_plan = form_plan[:max_phrases]
    # Soft note budget: memorable ideas, not denser streams
    note_budget = max(len(model_notes), motif_len * len(form_plan))
    note_budget = min(note_budget, motif_len * len(form_plan))

    composed: list[MelodyNote] = []
    phrases: list[Phrase] = []
    cursor = 0
    modes = {
        "question": "repeat",
        "variation": "transpose",
        "answer": "answer",
        "return": "cadence",
    }
    for label, cell in form_plan:
        if cursor >= length_ticks:
            break
        if len(composed) >= note_budget:
            break
        notes = _variant_notes(cell, start_tick=cursor, mode=modes[label])  # type: ignore[arg-type]
        # Clamp inside timeline
        notes = [
            n
            for n in notes
            if n.start_tick < length_ticks
            and n.start_tick + n.duration_ticks > 0
        ]
        notes = [
            MelodyNote(
                pitch=n.pitch,
                velocity=n.velocity,
                start_tick=n.start_tick,
                duration_ticks=min(n.duration_ticks, length_ticks - n.start_tick),
            )
            for n in notes
            if length_ticks - n.start_tick > 0
        ]
        # Respect budget
        room = note_budget - len(composed)
        if room <= 0:
            break
        notes = notes[:room]
        if not notes:
            cursor += phrase_ticks
            continue
        composed.extend(notes)
        phrases.append(
            Phrase(
                notes=tuple(notes),
                start_tick=notes[0].start_tick,
                end_tick=max(x.start_tick + x.duration_ticks for x in notes),
            )
        )
        cursor += phrase_ticks

    meta = {
        "form": [label for label, _ in form_plan[: len(phrases)]],
        "motifSource": "model_events",
        "phraseLengthBars": phrase_length_bars,
        "motifNoteCount": len(motif),
        "outputNoteCount": len(composed),
        "inputNoteCount": len(model_notes),
    }
    return composed, phrases, meta


def evaluate_melody_phrases(
    notes: list[MelodyNote],
    *,
    bars: int = 8,
    phrases: list[Phrase] | None = None,
) -> PhraseMetrics:
    """Report motif / phrase quality for a generated melody."""
    ph = phrases if phrases is not None else extract_phrases_from_notes(notes)
    sigs = [motif_signature(p.notes) for p in ph]
    sigs_ok = [s for s in sigs if s is not None]
    keys = [s.key for s in sigs_ok]
    counts = Counter(keys)
    motif_count = len(counts)
    repeated = sum(1 for c in counts.values() if c >= 2)

    lengths = [p.length_beats for p in ph]
    mean_len = sum(lengths) / len(lengths) if lengths else 0.0

    # Pairwise similarity: share of phrase pairs with identical signature
    similarity = 0.0
    if len(keys) >= 2:
        same = 0
        total = 0
        for i in range(len(keys)):
            for j in range(i + 1, len(keys)):
                total += 1
                if keys[i] == keys[j]:
                    same += 1
        similarity = same / total if total else 0.0

    diversity = (len(set(keys)) / len(keys)) if keys else 0.0

    tpb = PPQ * 4
    cadences: list[int] = []
    for p in ph:
        # Cadence ≈ last note of phrase near a bar line or phrase end
        bar = int(p.end_tick // tpb) + 1
        if bar not in cadences:
            cadences.append(bar)

    return PhraseMetrics(
        motif_count=motif_count,
        repeated_motifs=repeated,
        phrase_count=len(ph),
        phrase_lengths_beats=[round(x, 2) for x in lengths],
        mean_phrase_length_beats=round(mean_len, 2),
        phrase_similarity=round(similarity, 3),
        phrase_diversity=round(diversity, 3),
        cadence_locations=cadences,
        phrase_boundary_count=len(ph),
    )


def metrics_to_dict(m: PhraseMetrics) -> dict[str, Any]:
    return asdict(m)


def save_vocabulary(vocab: PhraseVocabulary, path: str | Path) -> None:
    Path(path).write_text(json.dumps(vocab.to_json(), indent=2) + "\n", encoding="utf-8")


def load_vocabulary(path: str | Path) -> PhraseVocabulary:
    return PhraseVocabulary.from_json(
        json.loads(Path(path).read_text(encoding="utf-8"))
    )


def corpus_documents_phrase_lists(
    documents: Iterable[dict[str, Any]],
) -> list[list[Phrase]]:
    return [extract_phrases_from_corpus_document(d) for d in documents]


__all__ = [
    "PHRASE_END_ID",
    "PHRASE_START_ID",
    "MotifSignature",
    "Phrase",
    "PhraseMetrics",
    "PhraseVocabEntry",
    "PhraseVocabulary",
    "build_phrase_vocabulary",
    "compose_phrased_melody",
    "encode_phrased_melody_type_ids",
    "evaluate_melody_phrases",
    "extract_phrases_from_corpus_document",
    "extract_phrases_from_notes",
    "load_vocabulary",
    "metrics_to_dict",
    "motif_signature",
    "save_vocabulary",
]
