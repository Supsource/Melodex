"""Structured generation request for Project Foundation Model v0."""

from __future__ import annotations

from dataclasses import asdict, dataclass, field
from typing import Any


@dataclass(frozen=True)
class StructuredGenerationRequest:
    """
    Input to Project Foundation Model v0.

    Produces a short editable multi-track idea (typically 4–16 bars).
    No lyrics, vocals, or audio rendering.
    """

    genre: str = "electronic"
    mood: str = "energetic"
    energy: float = 0.7  # [0, 1]
    tempo_bpm: float | None = None
    key: str | None = None  # e.g. "A minor", "C major"
    reference_style: str | None = None
    bars: int = 8
    title: str | None = None
    prompt: str | None = None  # free-text hint, e.g. "melodic house groove"

    def __post_init__(self) -> None:
        energy = max(0.0, min(1.0, float(self.energy)))
        bars = max(4, min(16, int(self.bars)))
        object.__setattr__(self, "energy", energy)
        object.__setattr__(self, "bars", bars)

    def resolved_tempo(self) -> float:
        if self.tempo_bpm is not None and self.tempo_bpm > 0:
            return float(self.tempo_bpm)
        g = self.genre.lower()
        if "house" in g or "techno" in g or "dance" in g:
            return 124.0
        if "lofi" in g or "chill" in g:
            return 84.0
        if "hip" in g or "trap" in g:
            return 140.0
        if "rock" in g:
            return 118.0
        if "jazz" in g:
            return 100.0
        if "classical" in g:
            return 96.0
        return 110.0 + 30.0 * self.energy

    def resolved_title(self) -> str:
        if self.title:
            return self.title
        if self.prompt:
            return self.prompt.strip()[:64]
        return f"{self.genre} · {self.mood}"

    def to_dict(self) -> dict[str, Any]:
        return asdict(self)

    @classmethod
    def from_dict(cls, raw: dict[str, Any]) -> StructuredGenerationRequest:
        return cls(
            genre=str(raw.get("genre", "electronic")),
            mood=str(raw.get("mood", "energetic")),
            energy=float(raw.get("energy", 0.7)),
            tempo_bpm=(
                float(raw["tempo_bpm"])
                if raw.get("tempo_bpm") is not None
                else None
            ),
            key=raw.get("key"),
            reference_style=raw.get("reference_style"),
            bars=int(raw.get("bars", 8)),
            title=raw.get("title"),
            prompt=raw.get("prompt"),
        )

    @classmethod
    def from_prompt(cls, prompt: str, **kwargs: Any) -> StructuredGenerationRequest:
        """Heuristic parse of free text like 'Generate a melodic house groove.'"""
        text = prompt.strip()
        lower = text.lower()
        genre = "electronic"
        mood = "energetic"
        energy = 0.7
        if "house" in lower:
            genre = "house"
            mood = "melodic" if "melodic" in lower else "groovy"
            energy = 0.75
        elif "lofi" in lower or "lo-fi" in lower:
            genre = "lofi"
            mood = "chill"
            energy = 0.35
        elif "techno" in lower:
            genre = "techno"
            mood = "dark"
            energy = 0.85
        elif "jazz" in lower:
            genre = "jazz"
            mood = "relaxed"
            energy = 0.45
        elif "rock" in lower:
            genre = "rock"
            mood = "energetic"
            energy = 0.8
        elif "pop" in lower:
            genre = "pop"
            mood = "happy"
            energy = 0.65
        if "chill" in lower or "calm" in lower:
            mood = "chill"
            energy = min(energy, 0.4)
        if "dark" in lower:
            mood = "dark"
        if "uplifting" in lower or "happy" in lower:
            mood = "happy"
            energy = max(energy, 0.65)
        return cls(
            genre=genre,
            mood=mood,
            energy=energy,
            prompt=text,
            **kwargs,
        )


# Fixed control vector size for model conditioning
CONTROL_DIM = 32


def request_to_control_vector(request: StructuredGenerationRequest) -> list[float]:
    """
    Deterministic dense control vector in R^CONTROL_DIM.
    No learned text encoder — research prototype conditioning.
    """
    vec = [0.0] * CONTROL_DIM
    vec[0] = request.energy
    vec[1] = request.resolved_tempo() / 200.0
    vec[2] = request.bars / 16.0

    def bump(start: int, text: str, n: int = 8) -> None:
        h = 0
        for ch in text.lower():
            h = (h * 31 + ord(ch)) & 0xFFFFFFFF
        for i in range(n):
            idx = start + (h >> (i * 3)) % n
            if 0 <= idx < CONTROL_DIM:
                vec[idx] = min(1.0, vec[idx] + 0.25)

    bump(3, request.genre, 8)
    bump(11, request.mood, 8)
    if request.key:
        bump(19, request.key, 6)
    if request.reference_style:
        bump(25, request.reference_style, 6)
    if request.prompt:
        bump(3, request.prompt, 4)
    return vec
