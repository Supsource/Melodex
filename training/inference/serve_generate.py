"""One generate call using the in-memory Tansen model. Same CorpusDocument contract as the sidecar."""

from __future__ import annotations

import time
from typing import Any

from generation import generate_project
from inference.runtime import TansenRuntime


def _count_notes(document: dict[str, Any]) -> int:
    n = 0
    for clip in document.get("clips") or []:
        content = clip.get("content") or {}
        if content.get("kind") == "midi":
            n += len(content.get("notes") or [])
    return n


def wrap_document(
    document: dict[str, Any],
    *,
    runtime: TansenRuntime,
    seed: int | None,
    temperature: float,
    inference_ms: float,
) -> dict[str, Any]:
    pf = (document.get("extensions") or {}).get("projectFoundation") or {}
    melody_source = pf.get("melodySource") or "absent"
    metrics = {
        "inferenceMs": round(inference_ms, 2),
        "trackCount": len(document.get("tracks") or []),
        "noteCount": _count_notes(document),
        "clipCount": len(document.get("clips") or []),
        "usedCheckpoint": True,
        "documentId": document.get("id"),
        "device": runtime.device,
        "checkpointType": runtime.load_info.get("checkpointType") or "TansenV1",
        "melodySource": melody_source,
        "melodyFallbackReason": pf.get("melodyFallbackReason"),
        "bassFromModel": pf.get("bassFromModel"),
        "chordsFromModel": pf.get("chordsFromModel"),
        "drumsSource": pf.get("drumsSource") or "recipe",
        "generationSource": pf.get("generationSource"),
        "tansenVersion": runtime.model_version,
        "representationVersion": runtime.tes_version,
        "tokenizerVersion": "tes1-1.0.0",
        "generationSeed": seed,
        "temperature": temperature,
    }
    diagnostics = {
        k: v
        for k, v in {**runtime.load_info, "melodySource": melody_source, "device": runtime.device}.items()
        if k not in {"checkpointPath", "checkpoint"}
    }
    return {"document": document, "metrics": metrics, "diagnostics": diagnostics}


def run_loaded_generate(
    runtime: TansenRuntime,
    *,
    production_plan: dict[str, Any],
    seed: int | None,
    temperature: float,
) -> dict[str, Any]:
    t0 = time.perf_counter()
    fn = runtime.generate_fn or generate_project
    raw = fn(
        production_plan,
        model=runtime.model,
        production_plan=production_plan,
        device=runtime.device,
        temperature=temperature,
        seed=seed,
    )
    inference_ms = (time.perf_counter() - t0) * 1000.0
    if isinstance(raw, dict) and "document" in raw:
        return raw
    if not isinstance(raw, dict) or "tracks" not in raw:
        raise RuntimeError("Generator returned no CorpusDocument. Refusing to invent music.")
    return wrap_document(
        raw,
        runtime=runtime,
        seed=seed,
        temperature=temperature,
        inference_ms=inference_ms,
    )
