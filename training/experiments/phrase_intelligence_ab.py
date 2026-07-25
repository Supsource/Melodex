#!/usr/bin/env python3
"""
Experiment 1 — Validate Phrase Intelligence (Milestone 18)

Trains two Project Foundation checkpoints on the same melodic corpus:
  - baseline: typeId streams WITHOUT PHRASE_START/END
  - experimental: typeId streams WITH phrase boundary tokens

Then generates fixed benchmark prompts with both checkpoints and writes a
side-by-side comparison report + exportable CorpusDocuments.

Does NOT add new generation features — uses existing generate_project / assemble.

Usage:
  cd training && . .venv/bin/activate
  python -m experiments.phrase_intelligence_ab
"""

from __future__ import annotations

import json
import sys
import time
from datetime import datetime, timezone
from pathlib import Path
from typing import Any

import torch
from omegaconf import OmegaConf
from torch.utils.data import DataLoader

ROOT = Path(__file__).resolve().parents[1]
if str(ROOT) not in sys.path:
    sys.path.insert(0, str(ROOT))

from datasets.project_lm_dataset import ProjectLMDataset, collate_project_lm
from evaluation.tracking import BestMetricTracker
from generation import generate_project
from generation.assemble import encode_arrangement_type_ids
from generation.melody_decode import PPQ
from generation.phrase_intelligence import (
    PHRASE_END_ID,
    PHRASE_START_ID,
    evaluate_melody_phrases,
    extract_phrases_from_corpus_document,
)
from models.project_foundation import build_project_foundation_model
from training.checkpoint import CheckpointManager
from training.logging import TrainLogger
from training.project_foundation_trainer import (
    ProjectFoundationTrainer,
    ProjectFoundationTrainerConfig,
)
from training.seed import seed_everything

PROMPTS: list[dict[str, Any]] = [
    {
        "id": "chill_lofi",
        "prompt": "chill lofi beat",
        "plan": {
            "schemaVersion": "1.0.0",
            "prompt": "chill lofi beat",
            "genre": "lofi",
            "mood": "chill",
            "tempoBpm": 85,
            "key": "A minor",
            "bars": 8,
            "energy": 0.35,
            "structure": [
                {"section": "intro", "bars": 2},
                {"section": "verse", "bars": 6},
            ],
            "harmony": {
                "progression": ["Am7", "Dm7", "G7", "Cmaj7"],
                "rhythmPattern": "laid-back",
            },
            "expressive": {"phraseLengthBars": 2},
            "tracks": [
                {"type": "drums"},
                {"type": "bass"},
                {"type": "chords", "instrumentHint": "rhodes"},
                {"type": "pads"},
                {"type": "melody"},
            ],
        },
    },
    {
        "id": "emotional_piano_ballad",
        "prompt": "emotional piano ballad",
        "plan": {
            "schemaVersion": "1.0.0",
            "prompt": "emotional piano ballad",
            "genre": "ballad",
            "mood": "emotional",
            "tempoBpm": 72,
            "key": "C major",
            "bars": 8,
            "energy": 0.4,
            "structure": [
                {"section": "verse", "bars": 4},
                {"section": "chorus", "bars": 4},
            ],
            "harmony": {
                "progression": ["C", "G", "Am", "F"],
                "rhythmPattern": "sustained",
            },
            "expressive": {"phraseLengthBars": 2},
            "tracks": [
                {"type": "drums", "density": 0.3},
                {"type": "bass"},
                {"type": "chords", "instrumentHint": "piano"},
                {"type": "pads"},
                {"type": "melody"},
            ],
        },
    },
    {
        "id": "synthwave",
        "prompt": "synthwave",
        "plan": {
            "schemaVersion": "1.0.0",
            "prompt": "synthwave",
            "genre": "synthwave",
            "mood": "energetic",
            "tempoBpm": 110,
            "key": "F minor",
            "bars": 8,
            "energy": 0.75,
            "structure": [
                {"section": "intro", "bars": 2},
                {"section": "verse", "bars": 3},
                {"section": "chorus", "bars": 3},
            ],
            "harmony": {
                "progression": ["Fm", "Db", "Eb", "Cm"],
                "rhythmPattern": "driving",
            },
            "expressive": {"phraseLengthBars": 2},
            "tracks": [
                {"type": "drums"},
                {"type": "bass"},
                {"type": "chords"},
                {"type": "pads"},
                {"type": "melody"},
            ],
        },
    },
    {
        "id": "ambient_soundtrack",
        "prompt": "ambient soundtrack",
        "plan": {
            "schemaVersion": "1.0.0",
            "prompt": "ambient soundtrack",
            "genre": "ambient",
            "mood": "chill",
            "tempoBpm": 70,
            "key": "D minor",
            "bars": 8,
            "energy": 0.25,
            "structure": [
                {"section": "intro", "bars": 4},
                {"section": "verse", "bars": 4},
            ],
            "harmony": {
                "progression": ["Dm", "Bb", "F", "C"],
                "rhythmPattern": "pad",
            },
            "expressive": {"phraseLengthBars": 4},
            "tracks": [
                {"type": "pads"},
                {"type": "chords"},
                {"type": "bass"},
                {"type": "melody"},
            ],
        },
    },
    {
        "id": "jazz_trio",
        "prompt": "jazz trio",
        "plan": {
            "schemaVersion": "1.0.0",
            "prompt": "jazz trio",
            "genre": "jazz",
            "mood": "chill",
            "tempoBpm": 110,
            "key": "Bb major",
            "bars": 8,
            "energy": 0.5,
            "structure": [
                {"section": "verse", "bars": 4},
                {"section": "chorus", "bars": 4},
            ],
            "harmony": {
                "progression": ["Bbmaj7", "Gm7", "Cm7", "F7"],
                "rhythmPattern": "swing",
            },
            "expressive": {"phraseLengthBars": 2},
            "tracks": [
                {"type": "drums"},
                {"type": "bass"},
                {"type": "chords"},
                {"type": "melody"},
            ],
        },
    },
    {
        "id": "pop_song",
        "prompt": "pop song",
        "plan": {
            "schemaVersion": "1.0.0",
            "prompt": "pop song",
            "genre": "pop",
            "mood": "energetic",
            "tempoBpm": 118,
            "key": "G major",
            "bars": 8,
            "energy": 0.7,
            "structure": [
                {"section": "verse", "bars": 4},
                {"section": "chorus", "bars": 4},
            ],
            "harmony": {
                "progression": ["G", "D", "Em", "C"],
                "rhythmPattern": "on-the-beat",
            },
            "expressive": {"phraseLengthBars": 2},
            "tracks": [
                {"type": "drums"},
                {"type": "bass"},
                {"type": "chords"},
                {"type": "pads"},
                {"type": "melody"},
            ],
        },
    },
]

MODEL_CFG = {
    "d_model": 64,
    "n_heads": 4,
    "n_layers": 2,
    "dim_feedforward": 128,
    "dropout": 0.0,
    "max_seq_len": 128,
    "control_dim": 32,
}
VOCAB_SIZE = 512
MAX_LEN = 128
EPOCHS = 8
BATCH_SIZE = 4


def _motif_doc(doc_id: str, pitches: list[int], *, transpose: int = 0) -> dict[str, Any]:
    """Build a lead-focused CorpusDocument with two clear phrases (motif + repeat)."""
    notes_a: list[dict[str, Any]] = []
    t = 0
    for i, p in enumerate(pitches):
        notes_a.append(
            {
                "id": f"n.a.{i}",
                "startTick": t,
                "durationTicks": 240,
                "pitch": p + transpose,
                "velocity": 80 + (i % 4) * 3,
                "channel": 0,
            }
        )
        t += 240
    # Gap then repeat motif (phrase 2)
    gap = 480
    notes_b: list[dict[str, Any]] = []
    t2 = t + gap
    for i, p in enumerate(pitches):
        notes_b.append(
            {
                "id": f"n.b.{i}",
                "startTick": t2,
                "durationTicks": 240 if i < len(pitches) - 1 else 480,
                "pitch": p + transpose,
                "velocity": 75 + (i % 3) * 4,
                "channel": 0,
            }
        )
        t2 += 240
    all_notes = notes_a + notes_b
    length = max(n["startTick"] + n["durationTicks"] for n in all_notes) + PPQ
    return {
        "id": doc_id,
        "schema": {
            "corpusSchemaVersion": "1.0.0",
            "knowledgeSchemaVersion": "2.0.0",
        },
        "metadata": {"title": doc_id, "tags": ["phrase_ab"]},
        "provenance": {"source": "experiment.phrase_ab"},
        "timeline": {
            "ppq": PPQ,
            "defaultBpm": 100,
            "tempoSpans": [{"startTick": 0, "bpm": 100}],
            "meterSpans": [
                {
                    "startTick": 0,
                    "timeSignatureId": "time_signature.4_4",
                    "numerator": 4,
                    "denominator": 4,
                }
            ],
            "regions": [
                {
                    "id": "reg.verse",
                    "kind": "verse",
                    "span": {"startTick": 0, "lengthTicks": length},
                    "name": "verse",
                }
            ],
            "lengthTicks": length,
        },
        "tracks": [
            {
                "id": "trk.0",
                "name": "Lead",
                "role": "role.lead",
                "instrumentId": "instrument.synth.lead_square",
                "order": 0,
            }
        ],
        "clips": [
            {
                "id": "clp.0",
                "trackId": "trk.0",
                "startTick": 0,
                "lengthTicks": length,
                "kind": "midi",
                "content": {"kind": "midi", "notes": all_notes},
            }
        ],
        "harmony": {"spans": []},
        "automation": [],
        "relationships": [],
    }


def _synthetic_corpus() -> list[dict[str, Any]]:
    motifs = [
        [60, 62, 64, 67],
        [67, 65, 64, 62],
        [72, 71, 69, 67, 65],
        [60, 64, 67, 64],
        [62, 65, 69, 65, 62],
        [64, 67, 71, 67],
        [69, 67, 65, 64, 62],
        [60, 63, 67, 70],
    ]
    docs: list[dict[str, Any]] = []
    for i, motif in enumerate(motifs):
        docs.append(_motif_doc(f"doc.motif.{i}", motif, transpose=0))
        docs.append(_motif_doc(f"doc.motif.{i}.t", motif, transpose=2))
    return docs


def _strip_phrase_tokens(type_ids: list[int]) -> list[int]:
    return [t for t in type_ids if t not in (PHRASE_START_ID, PHRASE_END_ID)]


def _pad_seq(ids: list[int], length: int, pad_id: int = 0) -> tuple[list[int], int]:
    valid = min(len(ids), length)
    clipped = ids[:length]
    if len(clipped) < length:
        clipped = clipped + [pad_id] * (length - len(clipped))
    return clipped, valid


def _write_dataset(
    docs: list[dict[str, Any]],
    out_dir: Path,
    *,
    include_phrase_tokens: bool,
    dataset_id: str,
) -> Path:
    out_dir.mkdir(parents=True, exist_ok=True)
    train_seqs: list[dict[str, Any]] = []
    val_seqs: list[dict[str, Any]] = []

    for i, doc in enumerate(docs):
        ids = encode_arrangement_type_ids(doc)
        if not include_phrase_tokens:
            ids = _strip_phrase_tokens(ids)
        # Ensure EOS
        if not ids or ids[-1] != 1:
            ids = ids + [1]
        padded, valid = _pad_seq(ids, MAX_LEN, 0)
        entry = {
            "documentId": str(doc.get("id") or f"doc.{i}"),
            "windowIndex": 0,
            "typeIds": padded,
            "payloads": [None] * len(padded),
            "validTokenCount": valid,
        }
        if i % 5 == 0:
            val_seqs.append(entry)
        else:
            train_seqs.append(entry)

    if not train_seqs:
        train_seqs = list(val_seqs)
    if not val_seqs:
        val_seqs = train_seqs[:1]

    def shard(sid: str, split: str, seqs: list[dict[str, Any]], index: int) -> dict:
        return {
            "id": sid,
            "split": split,
            "index": index,
            "sequenceCount": len(seqs),
            "tokenCount": sum(s["validTokenCount"] for s in seqs),
            "sequences": seqs,
        }

    artifact = {
        "manifest": {
            "schemaVersion": "1.0.0",
            "datasetId": dataset_id,
            "createdAt": datetime.now(timezone.utc).isoformat(),
            "tokenizerVersion": "1.0.0",
            "corpusSchemaVersion": "1.0.0",
            "vocabularyVersion": "1.0.0",
            "knowledgeCatalogVersion": "2.0.0",
            "datasetBuilderVersion": "experiment.phrase_ab",
            "sourceDatasets": ["experiment.synthetic_phrases"],
            "packing": {
                "mode": "document",
                "contextLength": MAX_LEN,
                "insertEos": True,
                "padId": 0,
                "overflow": "truncate",
            },
            "split": {"mode": "metadata", "defaultSplit": "train"},
            "shardSizeSequences": 64,
            "shardIds": ["train-00000", "validation-00000"],
            "statistics": {
                "documentCount": len(docs),
                "sequenceCount": len(train_seqs) + len(val_seqs),
                "tokenCount": sum(s["validTokenCount"] for s in train_seqs + val_seqs),
                "includePhraseTokens": include_phrase_tokens,
            },
        },
        "vocabularyManifest": {
            "vocabularyVersion": "1.0.0",
            "tokenizerVersion": "1.0.0",
            "padId": 0,
            "eosId": 1,
            "unkId": 2,
            "vocabSizeHint": VOCAB_SIZE,
            "ranges": {
                "Special": {"start": 0, "end": 99},
                "Pitch": {"start": 100, "end": 227},
                "Velocity": {"start": 228, "end": 355},
            },
            "typeIds": {
                "PAD": 0,
                "EOS": 1,
                "PHRASE_START": PHRASE_START_ID,
                "PHRASE_END": PHRASE_END_ID,
            },
        },
        "shards": [
            shard("train-00000", "train", train_seqs, 0),
            shard("validation-00000", "validation", val_seqs, 0),
        ],
    }
    path = out_dir / "dataset.json"
    path.write_text(json.dumps(artifact, indent=2) + "\n", encoding="utf-8")
    # Sanity: phrase token presence
    sample_ids = train_seqs[0]["typeIds"]
    has_phrase = PHRASE_START_ID in sample_ids
    (out_dir / "meta.json").write_text(
        json.dumps(
            {
                "includePhraseTokens": include_phrase_tokens,
                "sampleHasPhraseStart": has_phrase,
                "trainSequences": len(train_seqs),
                "valSequences": len(val_seqs),
            },
            indent=2,
        )
        + "\n",
        encoding="utf-8",
    )
    return path


def _train_checkpoint(dataset_root: Path, run_dir: Path, *, label: str) -> Path:
    seed_everything(42)
    run_dir.mkdir(parents=True, exist_ok=True)

    from datasets.builder_dataset import load_builder_artifact

    art = load_builder_artifact(dataset_root / "dataset.json")
    train_ds = ProjectLMDataset(
        dataset_root / "dataset.json",
        split="train",
        max_length=MAX_LEN,
        artifact=art,
    )
    try:
        val_ds = ProjectLMDataset(
            dataset_root / "dataset.json",
            split="validation",
            max_length=MAX_LEN,
            artifact=art,
        )
    except ValueError:
        val_ds = train_ds

    train_loader = DataLoader(
        train_ds,
        batch_size=BATCH_SIZE,
        shuffle=True,
        collate_fn=collate_project_lm,
    )
    val_loader = DataLoader(
        val_ds,
        batch_size=BATCH_SIZE,
        shuffle=False,
        collate_fn=collate_project_lm,
    )

    cfg = OmegaConf.create({"model": MODEL_CFG})
    model = build_project_foundation_model(cfg, vocab_size=VOCAB_SIZE, pad_id=0)
    ckpt = CheckpointManager(
        directory=run_dir / "checkpoints",
        filename_pattern="pfm-epoch-{epoch:04d}",
        save_last=True,
    )
    best = BestMetricTracker(
        run_dir / "checkpoints",
        custom_metric="top_1_accuracy",
        custom_higher_is_better=True,
    )
    logger = TrainLogger(run_dir / "logs")
    trainer = ProjectFoundationTrainer(
        model=model,
        train_loader=train_loader,
        val_loader=val_loader,
        logger=logger,
        checkpoint=ckpt,
        best_tracker=best,
        config=ProjectFoundationTrainerConfig(
            max_epochs=EPOCHS,
            lr=3e-4,
            warmup_steps=5,
            early_stopping_patience=0,
            device="cpu",
            log_every_n_steps=5,
        ),
    )
    result = trainer.fit()
    (run_dir / "train_result.json").write_text(
        json.dumps(
            {
                "label": label,
                "stopped_epoch": result.get("stopped_epoch"),
                "best": result.get("best"),
                "vocab_size": VOCAB_SIZE,
                "model": MODEL_CFG,
            },
            indent=2,
            default=str,
        )
        + "\n",
        encoding="utf-8",
    )
    (run_dir / "project_foundation_meta.json").write_text(
        json.dumps({"vocab_size": VOCAB_SIZE, "pad_id": 0, "model": MODEL_CFG}, indent=2)
        + "\n",
        encoding="utf-8",
    )
    for name in ("best_top_1_accuracy.pt", "best_validation_loss.pt", "last.pt"):
        cand = run_dir / "checkpoints" / name
        if cand.is_file():
            return cand
    return run_dir / "checkpoints" / "last.pt"


def _load_model(ckpt_path: Path):
    payload = torch.load(str(ckpt_path), map_location="cpu", weights_only=False)
    state = payload.get("model_state", payload)
    meta = payload.get("metadata") if isinstance(payload, dict) else {}
    model_cfg = dict(MODEL_CFG)
    if isinstance(meta, dict) and isinstance(meta.get("model"), dict):
        model_cfg.update(meta["model"])
    cfg = OmegaConf.create({"model": model_cfg})
    model = build_project_foundation_model(cfg, vocab_size=VOCAB_SIZE, pad_id=0)
    model.load_state_dict(state, strict=True)
    model.eval()
    return model


def _lead_note_count(document: dict[str, Any]) -> int:
    lead_ids = {
        str(t.get("id"))
        for t in document.get("tracks") or []
        if str(t.get("role")) in ("role.lead", "role.melody")
    }
    n = 0
    for clip in document.get("clips") or []:
        if str(clip.get("trackId")) not in lead_ids:
            continue
        content = clip.get("content") or {}
        if content.get("kind") == "midi":
            n += len(content.get("notes") or [])
    return n


def _metrics_from_document(document: dict[str, Any]) -> dict[str, Any]:
    pf = (document.get("extensions") or {}).get("projectFoundation") or {}
    pi = pf.get("phraseIntelligence") or {}
    m = dict(pi.get("metrics") or {})

    phrases = extract_phrases_from_corpus_document(document)
    from generation.melody_decode import MelodyNote as MN

    notes: list[MN] = []
    for p in phrases:
        notes.extend(list(p.notes))
    if not notes:
        lead_ids = {
            str(t.get("id"))
            for t in document.get("tracks") or []
            if str(t.get("role")) in ("role.lead", "role.melody")
        }
        for clip in document.get("clips") or []:
            if str(clip.get("trackId")) not in lead_ids:
                continue
            content = clip.get("content") or {}
            if content.get("kind") != "midi":
                continue
            base = int(clip.get("startTick") or 0)
            for n in content.get("notes") or []:
                notes.append(
                    MN(
                        pitch=int(n["pitch"]),
                        velocity=int(n.get("velocity") or 80),
                        start_tick=base + int(n.get("startTick") or 0),
                        duration_ticks=max(1, int(n.get("durationTicks") or 1)),
                    )
                )
        phrases = extract_phrases_from_corpus_document(document)

    eval_m = evaluate_melody_phrases(notes, bars=8, phrases=phrases or None)

    def pick(snake: str, attr: str) -> Any:
        if snake in m:
            return m[snake]
        return getattr(eval_m, attr)

    motif_count = int(pick("motif_count", "motif_count"))
    repeated = int(pick("repeated_motifs", "repeated_motifs"))
    phrase_count = int(pick("phrase_count", "phrase_count"))
    similarity = float(pick("phrase_similarity", "phrase_similarity"))
    diversity = float(pick("phrase_diversity", "phrase_diversity"))
    lengths = pick("phrase_lengths_beats", "phrase_lengths_beats") or []
    mean_len = float(pick("mean_phrase_length_beats", "mean_phrase_length_beats"))
    cadences = pick("cadence_locations", "cadence_locations") or []
    note_count = _lead_note_count(document)
    repeated_rate = (repeated / motif_count) if motif_count else 0.0

    return {
        "motifCount": motif_count,
        "repeatedMotifs": repeated,
        "repeatedMotifRate": round(repeated_rate, 3),
        "phraseSimilarity": round(float(similarity), 3),
        "phraseDiversity": round(float(diversity), 3),
        "cadenceLocations": list(cadences),
        "noteCount": note_count,
        "phraseCount": phrase_count,
        "averagePhraseLengthBeats": round(float(mean_len), 3),
        "phraseLengthsBeats": list(lengths),
        "melodySource": pf.get("melodySource"),
        "phraseForm": (pi.get("form") or {}).get("form"),
    }


def _generate_suite(model, out_dir: Path, label: str) -> list[dict[str, Any]]:
    out_dir.mkdir(parents=True, exist_ok=True)
    rows: list[dict[str, Any]] = []
    for case_i, case in enumerate(PROMPTS):
        # Fixed seed per prompt so A/B differences come from weights, not RNG
        seed_everything(10_000 + case_i)
        t0 = time.perf_counter()
        doc = generate_project(
            case["plan"],
            model=model,
            production_plan=case["plan"],
            device="cpu",
            temperature=0.8,
            n_pitch_samples=24,
        )
        ms = (time.perf_counter() - t0) * 1000
        metrics = _metrics_from_document(doc)
        export_path = out_dir / f"{case['id']}.json"
        export_path.write_text(
            json.dumps({"prompt": case["prompt"], "document": doc, "metrics": metrics}, indent=2)
            + "\n",
            encoding="utf-8",
        )
        rows.append(
            {
                "id": case["id"],
                "prompt": case["prompt"],
                "inferenceMs": round(ms, 1),
                "export": str(export_path),
                **metrics,
            }
        )
        print(
            f"[{label}] {case['id']}: motifs={metrics['motifCount']} "
            f"repeatRate={metrics['repeatedMotifRate']} "
            f"sim={metrics['phraseSimilarity']} notes={metrics['noteCount']}"
        )
    return rows


def _avg(rows: list[dict[str, Any]], key: str) -> float:
    vals = [float(r[key]) for r in rows if isinstance(r.get(key), (int, float))]
    return round(sum(vals) / len(vals), 4) if vals else 0.0


def _write_report(
    out: Path,
    baseline_rows: list[dict[str, Any]],
    experimental_rows: list[dict[str, Any]],
    *,
    baseline_ckpt: Path,
    experimental_ckpt: Path,
    notes: list[str],
) -> None:
    by_id_b = {r["id"]: r for r in baseline_rows}
    by_id_e = {r["id"]: r for r in experimental_rows}
    comparisons: list[dict[str, Any]] = []
    for case in PROMPTS:
        cid = case["id"]
        b = by_id_b[cid]
        e = by_id_e[cid]
        comparisons.append(
            {
                "id": cid,
                "prompt": case["prompt"],
                "baseline": b,
                "experimental": e,
                "deltas": {
                    "motifCount": e["motifCount"] - b["motifCount"],
                    "repeatedMotifRate": round(
                        e["repeatedMotifRate"] - b["repeatedMotifRate"], 3
                    ),
                    "phraseSimilarity": round(
                        e["phraseSimilarity"] - b["phraseSimilarity"], 3
                    ),
                    "phraseDiversity": round(
                        e["phraseDiversity"] - b["phraseDiversity"], 3
                    ),
                    "noteCount": e["noteCount"] - b["noteCount"],
                    "averagePhraseLengthBeats": round(
                        e["averagePhraseLengthBeats"] - b["averagePhraseLengthBeats"],
                        3,
                    ),
                },
            }
        )

    summary = {
        "experiment": "phrase_intelligence_ab",
        "generatedAt": datetime.now(timezone.utc).isoformat(),
        "baselineCheckpoint": str(baseline_ckpt),
        "experimentalCheckpoint": str(experimental_ckpt),
        "averages": {
            "baseline": {
                "motifCount": _avg(baseline_rows, "motifCount"),
                "repeatedMotifRate": _avg(baseline_rows, "repeatedMotifRate"),
                "phraseSimilarity": _avg(baseline_rows, "phraseSimilarity"),
                "phraseDiversity": _avg(baseline_rows, "phraseDiversity"),
                "noteCount": _avg(baseline_rows, "noteCount"),
                "averagePhraseLengthBeats": _avg(
                    baseline_rows, "averagePhraseLengthBeats"
                ),
            },
            "experimental": {
                "motifCount": _avg(experimental_rows, "motifCount"),
                "repeatedMotifRate": _avg(experimental_rows, "repeatedMotifRate"),
                "phraseSimilarity": _avg(experimental_rows, "phraseSimilarity"),
                "phraseDiversity": _avg(experimental_rows, "phraseDiversity"),
                "noteCount": _avg(experimental_rows, "noteCount"),
                "averagePhraseLengthBeats": _avg(
                    experimental_rows, "averagePhraseLengthBeats"
                ),
            },
        },
        "comparisons": comparisons,
        "methodNotes": notes,
    }
    (out / "comparison.json").write_text(
        json.dumps(summary, indent=2) + "\n", encoding="utf-8"
    )

    avg_b = summary["averages"]["baseline"]
    avg_e = summary["averages"]["experimental"]
    md: list[str] = [
        "# Experiment 1 — Phrase Intelligence A/B",
        "",
        f"Generated: `{summary['generatedAt']}`",
        "",
        "## Setup",
        "",
        "- **Baseline checkpoint**: trained on melodic corpus **without** `PHRASE_START`/`PHRASE_END` tokens.",
        "- **Experimental checkpoint**: trained on the **same** corpus **with** phrase boundary tokens.",
        "- Fixed prompts; identical `generate_project` inference path for both.",
        "- No new generation features were added for this experiment.",
        "",
        f"- Baseline ckpt: `{baseline_ckpt}`",
        f"- Experimental ckpt: `{experimental_ckpt}`",
        "",
        "## Average metrics (lead melody)",
        "",
        "| Metric | Baseline | Experimental | Δ |",
        "|---|---:|---:|---:|",
    ]
    for key, label in [
        ("motifCount", "Motif count"),
        ("repeatedMotifRate", "Repeated motif rate"),
        ("phraseSimilarity", "Phrase similarity"),
        ("phraseDiversity", "Phrase diversity"),
        ("noteCount", "Note count"),
        ("averagePhraseLengthBeats", "Avg phrase length (beats)"),
    ]:
        b, e = avg_b[key], avg_e[key]
        md.append(f"| {label} | {b} | {e} | {round(e - b, 4)} |")

    md.extend(["", "## Per-prompt comparison", ""])
    for c in comparisons:
        md.append(f"### {c['prompt']} (`{c['id']}`)")
        md.append("")
        md.append(
            f"- Motifs: {c['baseline']['motifCount']} → {c['experimental']['motifCount']} "
            f"(Δ {c['deltas']['motifCount']})"
        )
        md.append(
            f"- Repeated motif rate: {c['baseline']['repeatedMotifRate']} → "
            f"{c['experimental']['repeatedMotifRate']} "
            f"(Δ {c['deltas']['repeatedMotifRate']})"
        )
        md.append(
            f"- Phrase similarity: {c['baseline']['phraseSimilarity']} → "
            f"{c['experimental']['phraseSimilarity']} "
            f"(Δ {c['deltas']['phraseSimilarity']})"
        )
        md.append(
            f"- Phrase diversity: {c['baseline']['phraseDiversity']} → "
            f"{c['experimental']['phraseDiversity']} "
            f"(Δ {c['deltas']['phraseDiversity']})"
        )
        md.append(
            f"- Cadences (baseline): {c['baseline']['cadenceLocations']}"
        )
        md.append(
            f"- Cadences (experimental): {c['experimental']['cadenceLocations']}"
        )
        md.append(
            f"- Notes: {c['baseline']['noteCount']} → {c['experimental']['noteCount']} "
            f"(Δ {c['deltas']['noteCount']})"
        )
        md.append(
            f"- Avg phrase length: {c['baseline']['averagePhraseLengthBeats']} → "
            f"{c['experimental']['averagePhraseLengthBeats']}"
        )
        md.append(
            f"- Exports: `projects/baseline/{c['id']}.json` vs "
            f"`projects/experimental/{c['id']}.json`"
        )
        md.append("")

    # Verdict — require majority of prompts to improve on similarity or repeat rate
    improved = 0
    worsened = 0
    unchanged = 0
    for c in comparisons:
        d_sim = c["deltas"]["phraseSimilarity"]
        d_rep = c["deltas"]["repeatedMotifRate"]
        if d_sim > 0.02 or d_rep > 0.05:
            improved += 1
        elif d_sim < -0.02 or d_rep < -0.05:
            worsened += 1
        else:
            unchanged += 1

    sim_delta = avg_e["phraseSimilarity"] - avg_b["phraseSimilarity"]
    rep_delta = avg_e["repeatedMotifRate"] - avg_b["repeatedMotifRate"]
    md.extend(
        [
            "## Verdict",
            "",
            f"Prompts improved / unchanged / worsened (similarity or repeat rate): "
            f"**{improved} / {unchanged} / {worsened}**",
            "",
        ]
    )
    if improved > worsened and improved >= max(2, (len(comparisons) + 1) // 2):
        md.append(
            "**Phrase-token training shows a measurable increase** in phrase similarity "
            "and/or repeated-motif rate on a majority of fixed prompts under this "
            "synthetic corpus and short training schedule."
        )
    elif improved == 0 and worsened == 0:
        md.append(
            "**No measurable improvement from phrase-token training alone** on this run. "
            "Per-prompt phrase similarity and repeated-motif rate are effectively unchanged."
        )
    elif improved <= worsened:
        md.append(
            "**No clear evidence that phrase-token training improved musical phrase quality** "
            "versus baseline. Average deltas are small or driven by a minority of prompts; "
            "most prompts show no gain in similarity / motif reuse."
        )
    else:
        md.append(
            "**Mixed / inconclusive.** Some prompts moved toward more motif reuse, but the "
            "effect is not consistent across the fixed benchmark set."
        )
    md.append("")
    md.append(
        f"Average Δ phraseSimilarity={round(sim_delta, 4)}, "
        f"Δ repeatedMotifRate={round(rep_delta, 4)}."
    )

    md.extend(
        [
            "",
            "### Interpretation notes",
            "",
        ]
        + [f"- {n}" for n in notes]
        + [
            "",
            "## Listening",
            "",
            "Open the paired JSON exports under `projects/baseline/` and "
            "`projects/experimental/` in Melodex (or convert via studio bridge) "
            "for side-by-side listening of the lead melody.",
            "",
        ]
    )
    (out / "REPORT.md").write_text("\n".join(md) + "\n", encoding="utf-8")


def main() -> None:
    seed_everything(42)
    regen_from = None
    if len(sys.argv) > 1 and sys.argv[1] == "--regen-from":
        regen_from = Path(sys.argv[2]).resolve()

    if regen_from is not None:
        out = regen_from
        baseline_ckpt = out / "runs" / "baseline" / "checkpoints" / "best_validation_loss.pt"
        experimental_ckpt = (
            out / "runs" / "experimental" / "checkpoints" / "best_validation_loss.pt"
        )
        if not baseline_ckpt.is_file():
            baseline_ckpt = out / "runs" / "baseline" / "checkpoints" / "last.pt"
        if not experimental_ckpt.is_file():
            experimental_ckpt = out / "runs" / "experimental" / "checkpoints" / "last.pt"
        print(f"[phrase_ab] regen from → {out}")
    else:
        run_id = datetime.now(timezone.utc).strftime("%Y%m%dT%H%M%SZ")
        out = ROOT / "outputs" / "experiments" / "phrase_intelligence_ab" / run_id
        out.mkdir(parents=True, exist_ok=True)
        print(f"[phrase_ab] output → {out}")

        docs = _synthetic_corpus()
        baseline_data = out / "data" / "baseline"
        experimental_data = out / "data" / "experimental"
        _write_dataset(
            docs,
            baseline_data,
            include_phrase_tokens=False,
            dataset_id="phrase_ab.baseline",
        )
        _write_dataset(
            docs,
            experimental_data,
            include_phrase_tokens=True,
            dataset_id="phrase_ab.experimental",
        )

        # Verify token difference
        b_ids = json.loads((baseline_data / "dataset.json").read_text())["shards"][0][
            "sequences"
        ][0]["typeIds"]
        e_ids = json.loads((experimental_data / "dataset.json").read_text())["shards"][0][
            "sequences"
        ][0]["typeIds"]
        assert PHRASE_START_ID not in b_ids
        assert PHRASE_START_ID in e_ids
        print(
            f"[phrase_ab] dataset OK — baseline phrase tokens absent, "
            f"experimental present (sample starts={e_ids.count(PHRASE_START_ID)})"
        )

        print("[phrase_ab] training baseline…")
        baseline_ckpt = _train_checkpoint(
            baseline_data, out / "runs" / "baseline", label="baseline"
        )
        print("[phrase_ab] training experimental…")
        experimental_ckpt = _train_checkpoint(
            experimental_data, out / "runs" / "experimental", label="experimental"
        )

    print("[phrase_ab] generating baseline suite…")
    baseline_model = _load_model(baseline_ckpt)
    baseline_rows = _generate_suite(
        baseline_model, out / "projects" / "baseline", "baseline"
    )
    print("[phrase_ab] generating experimental suite…")
    experimental_model = _load_model(experimental_ckpt)
    experimental_rows = _generate_suite(
        experimental_model, out / "projects" / "experimental", "experimental"
    )

    method_notes = [
        "Both arms use the same inference stack (`sample_melody_events` → "
        "`resolve_model_melody` → `compose_phrased_melody`). "
        "Inference-time phrase shaping is therefore held constant; "
        "this experiment isolates the effect of phrase tokens in the training stream.",
        "Training corpus is synthetic motif-repeat lead lines (16 docs), not full POP909/Slakh. "
        "Results should be read as a controlled smoke validation, not a production music study.",
        "`sample_melody_events` does not currently emit PHRASE_* tokens; "
        "phrase-token training mainly affects the general LM head / pitch conditioning, "
        "not an explicit phrase-boundary sampler.",
        "Per-prompt RNG is seeded identically for both arms so differences reflect weights.",
        "Exported projects include full CorpusDocuments for side-by-side listening.",
    ]
    _write_report(
        out,
        baseline_rows,
        experimental_rows,
        baseline_ckpt=baseline_ckpt,
        experimental_ckpt=experimental_ckpt,
        notes=method_notes,
    )
    print(f"[phrase_ab] wrote {out / 'REPORT.md'}")
    print(f"[phrase_ab] wrote {out / 'comparison.json'}")


if __name__ == "__main__":
    main()
