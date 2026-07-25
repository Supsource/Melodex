"""
Project Foundation Model v0 — generation / detokenize.

Structured request → (optional) model tokens → CorpusDocument assemble.
No audio, lyrics, or vocals.
"""

from __future__ import annotations

from typing import Any

import torch

from generation.assemble import assemble_corpus_document, encode_minimal_type_ids
from generation.structured_request import (
    CONTROL_DIM,
    StructuredGenerationRequest,
    request_to_control_vector,
)
from models.project_foundation import ProjectFoundationModel


def generate_project(
    request: StructuredGenerationRequest | dict[str, Any] | str,
    *,
    model: ProjectFoundationModel | None = None,
    temperature: float = 1.0,
    max_new_tokens: int = 128,
    n_pitch_samples: int = 32,
    device: str | torch.device | None = None,
) -> dict[str, Any]:
    """
    End-to-end: structured request → CorpusDocument JSON.

    With a model: sample typeIds + pitch band for musical content.
    Without a model: assemble a valid multi-track scaffold from the request
    (still editable; useful for wiring / smoke tests).
    """
    if isinstance(request, str):
        req = StructuredGenerationRequest.from_prompt(request)
    elif isinstance(request, dict):
        req = StructuredGenerationRequest.from_dict(request)
    else:
        req = request

    type_ids: list[int] = []
    model_pitches: list[int] | None = None

    if model is not None:
        ctrl = torch.tensor(
            [request_to_control_vector(req)], dtype=torch.float32
        )
        if device is not None:
            model = model.to(device)
            ctrl = ctrl.to(device)
        model.eval()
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

    document = assemble_corpus_document(
        req,
        type_ids=type_ids or None,
        model_pitches=model_pitches,
    )
    # Attach compact token stream for training/debug (not full Melodex encode)
    document.setdefault("extensions", {}).setdefault("projectFoundation", {})[
        "assembledTypeIds"
    ] = encode_minimal_type_ids(document)
    return document


__all__ = [
    "CONTROL_DIM",
    "StructuredGenerationRequest",
    "assemble_corpus_document",
    "encode_minimal_type_ids",
    "generate_project",
    "request_to_control_vector",
]
