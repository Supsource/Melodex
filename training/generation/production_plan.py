"""ProductionPlan → StructuredGenerationRequest (planner-agnostic)."""

from __future__ import annotations

from typing import Any

from generation.structured_request import (
    CONTROL_DIM,
    StructuredGenerationRequest,
    request_to_control_vector,
)


def production_plan_to_request(plan: dict[str, Any]) -> StructuredGenerationRequest:
    """Map a ProductionPlan JSON object to the PFM structured request."""
    genre = str(plan.get("genre") or "electronic")
    mood = str(plan.get("mood") or "energetic")
    energy = plan.get("energy")
    if energy is None:
        m = mood.lower()
        energy = {
            "energetic": 0.85,
            "focused": 0.65,
            "emotional": 0.55,
            "chill": 0.35,
        }.get(m, 0.7)
    bars = int(plan.get("bars") or 8)
    tempo = plan.get("tempoBpm")
    if tempo is None:
        tempo = plan.get("tempo_bpm")
    key = plan.get("key")
    prompt = plan.get("prompt")
    title = None
    if isinstance(prompt, str) and prompt.strip():
        title = prompt.strip()[:64]

    # Enrich reference_style from orchestration hints
    tracks = plan.get("tracks") or []
    track_types = ",".join(
        sorted({str(t.get("type")) for t in tracks if isinstance(t, dict)})
    )
    harmony = plan.get("harmony") or {}
    progression = harmony.get("progression") if isinstance(harmony, dict) else None
    ref_parts = [track_types]
    if progression:
        ref_parts.append("-".join(str(x) for x in progression[:8]))
    expressive = plan.get("expressive") or {}
    if isinstance(expressive, dict) and expressive.get("melodicRole"):
        ref_parts.append(str(expressive["melodicRole"]))
    reference_style = "|".join(p for p in ref_parts if p) or None

    return StructuredGenerationRequest(
        genre=genre,
        mood=mood,
        energy=float(energy),
        tempo_bpm=float(tempo) if tempo is not None else None,
        key=str(key) if key else None,
        reference_style=reference_style,
        bars=bars,
        title=title,
        prompt=str(prompt) if prompt else None,
    )


def production_plan_control_vector(plan: dict[str, Any]) -> list[float]:
    """Denser control vector: base request vector + plan structure hashes."""
    req = production_plan_to_request(plan)
    vec = request_to_control_vector(req)
    # Fold progression / density into unused tail slots without changing CONTROL_DIM
    harmony = plan.get("harmony") or {}
    progression = harmony.get("progression") if isinstance(harmony, dict) else []
    if progression:
        h = 0
        for token in progression[:8]:
            for ch in str(token):
                h = (h * 31 + ord(ch)) & 0xFFFFFFFF
        for i in range(4):
            idx = 28 + i
            if idx < CONTROL_DIM:
                vec[idx] = min(1.0, vec[idx] + ((h >> (i * 4)) % 16) / 32.0)
    density = plan.get("noteDensity")
    if isinstance(density, (int, float)) and CONTROL_DIM > 0:
        vec[2] = min(1.0, max(vec[2], float(density)))
    drum = plan.get("drumComplexity")
    if isinstance(drum, (int, float)) and CONTROL_DIM > 1:
        vec[0] = min(1.0, (vec[0] + float(drum)) / 2.0)
    return vec


__all__ = [
    "production_plan_control_vector",
    "production_plan_to_request",
]
