"""
Project Foundation Model v0 — generation / detokenize.

Structured request → (optional) model tokens → CorpusDocument assemble.
No audio, lyrics, or vocals.
"""

from __future__ import annotations

from typing import TYPE_CHECKING, Any

import torch

from generation.assemble import assemble_corpus_document, encode_minimal_type_ids
from generation.production_plan import (
    production_plan_control_vector,
    production_plan_to_request,
)
from generation.structured_request import (
    CONTROL_DIM,
    StructuredGenerationRequest,
    request_to_control_vector,
)

if TYPE_CHECKING:
    from models.project_foundation import ProjectFoundationModel
    from models.tansen_v1 import TansenV1


def generate_project(
    request: StructuredGenerationRequest | dict[str, Any] | str,
    *,
    model: Any = None,
    temperature: float = 1.0,
    max_new_tokens: int = 128,
    n_pitch_samples: int = 32,
    device: str | torch.device | None = None,
    production_plan: dict[str, Any] | None = None,
    melody_note_budget: int | None = None,
    seed: int | None = None,
) -> dict[str, Any]:
    """
    End-to-end: structured request or ProductionPlan → CorpusDocument JSON.

    Prefer ``production_plan`` when provided (planner-agnostic contract).

    ``melody_note_budget`` overrides the default densified lead note count
    ``max(8, min(32, bars * 3))``. Pass an explicit int for inference experiments.

    ``seed`` seeds torch RNG and arrangement recipe variants for run-to-run diversity.
    """
    if seed is not None:
        torch.manual_seed(int(seed) & 0xFFFFFFFF)
        if torch.cuda.is_available():
            torch.cuda.manual_seed_all(int(seed) & 0xFFFFFFFF)

    plan = production_plan
    if plan is None and isinstance(request, dict) and (
        "schemaVersion" in request or "tempoBpm" in request or "harmony" in request
    ):
        plan = request

    if plan is not None:
        req = production_plan_to_request(plan)
        control_list = production_plan_control_vector(plan)
    elif isinstance(request, str):
        req = StructuredGenerationRequest.from_prompt(request)
        control_list = request_to_control_vector(req)
    elif isinstance(request, dict):
        req = StructuredGenerationRequest.from_dict(request)
        control_list = request_to_control_vector(req)
    else:
        req = request
        control_list = request_to_control_vector(req)

    type_ids: list[int] = []
    melody_type_ids: list[int] = []
    bass_type_ids: list[int] = []
    tes1_steps: list[list[int]] | None = None
    model_pitches: list[int] | None = None

    if model is not None and type(model).__name__ == "TansenV1":
        from generation.tansen_control import tansen_control_from_plan
        from generation.tes1 import forced_prefix_from_plan

        plan_for_ctrl = plan if isinstance(plan, dict) else {}
        packed = tansen_control_from_plan(plan_for_ctrl)
        ctrl = torch.tensor([packed["control"]], dtype=torch.float32)
        g = torch.tensor([packed["genre_id"]], dtype=torch.long)
        mo = torch.tensor([packed["mood_id"]], dtype=torch.long)
        k = torch.tensor([packed["key_id"]], dtype=torch.long)
        if device is not None:
            model = model.to(device)
            ctrl, g, mo, k = ctrl.to(device), g.to(device), mo.to(device), k.to(device)
        model.eval()
        tes1_steps = model.generate_from_plan(
            plan_for_ctrl or {"bars": req.bars, "structure": []},
            control=ctrl,
            genre_id=g,
            mood_id=mo,
            key_id=k,
            max_new_tokens=max(64, min(768, max_new_tokens * 4)),
            temperature=temperature,
        )
    elif model is not None:
        ctrl = torch.tensor([control_list], dtype=torch.float32)
        if device is not None:
            model = model.to(device)
            ctrl = ctrl.to(device)
        model.eval()
        # Densified melody events — note budget is the primary length gate
        if melody_note_budget is not None:
            n_melody = max(1, int(melody_note_budget))
        else:
            n_melody = max(8, min(32, req.bars * 3))
        melody_type_ids = model.sample_melody_events(
            control=ctrl,
            n_notes=n_melody,
            temperature=temperature,
            bars=req.bars,
        )
        # Phase 3: densified bass events
        n_bass = max(4, min(16, req.bars * 2))
        bass_type_ids = model.sample_bass_events(
            control=ctrl,
            n_notes=n_bass,
            temperature=temperature,
            bars=req.bars,
        )
        model_pitches = model.sample_pitches(
            control=ctrl,
            n=n_pitch_samples,
            temperature=temperature,
        )
        prompt = torch.tensor([[10]], dtype=torch.long)  # PROJECT_START
        if device is not None:
            prompt = prompt.to(device)
        generated = model.generate(
            prompt,
            control=ctrl,
            max_new_tokens=max_new_tokens,
            temperature=temperature,
        )
        type_ids = [int(x) for x in generated[0].tolist()]
        # Prefer dedicated melody stream; also try free generate() as supplement
        if not melody_type_ids:
            melody_type_ids = type_ids

    document = assemble_corpus_document(
        req,
        type_ids=type_ids or None,
        model_pitches=model_pitches,
        production_plan=plan,
        melody_type_ids=melody_type_ids or None,
        bass_type_ids=bass_type_ids or None,
        arrangement_seed=seed,
        tes1_steps=tes1_steps,
    )
    pf = document.setdefault("extensions", {}).setdefault("projectFoundation", {})
    pf["assembledTypeIds"] = encode_minimal_type_ids(document)
    pf["melodyNoteBudget"] = (
        int(melody_note_budget)
        if melody_note_budget is not None
        else max(8, min(32, req.bars * 3))
    )
    if seed is not None:
        pf["generationSeed"] = int(seed)
    pf["temperature"] = float(temperature)
    if plan is not None:
        pf["productionPlan"] = {
            "schemaVersion": plan.get("schemaVersion"),
            "genre": plan.get("genre"),
            "mood": plan.get("mood"),
            "tempoBpm": plan.get("tempoBpm"),
            "key": plan.get("key"),
            "bars": plan.get("bars"),
        }
    return document


__all__ = [
    "CONTROL_DIM",
    "StructuredGenerationRequest",
    "assemble_corpus_document",
    "encode_minimal_type_ids",
    "generate_project",
    "production_plan_to_request",
    "request_to_control_vector",
]
