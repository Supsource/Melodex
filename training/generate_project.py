#!/usr/bin/env python3
"""
Generate an editable Melodex CorpusDocument via Project Foundation Model v0.

Examples:
  python generate_project.py --prompt "Generate a melodic house groove."
  python generate_project.py --genre house --mood melodic --energy 0.75 --bars 8
  python generate_project.py --prompt "lofi chill" --checkpoint runs/.../last.pt
"""

from __future__ import annotations

import argparse
import json
import sys
from pathlib import Path

import torch
from omegaconf import OmegaConf

from generation import StructuredGenerationRequest, generate_project
from models.project_foundation import ProjectFoundationModel, build_project_foundation_model


def _parse_args() -> argparse.Namespace:
    p = argparse.ArgumentParser(description="Project Foundation Model v0 → CorpusDocument")
    p.add_argument("--prompt", type=str, default=None, help="Free-text generation hint")
    p.add_argument("--genre", type=str, default=None)
    p.add_argument("--mood", type=str, default=None)
    p.add_argument("--energy", type=float, default=None)
    p.add_argument("--tempo", type=float, default=None, dest="tempo_bpm")
    p.add_argument("--key", type=str, default=None)
    p.add_argument("--style", type=str, default=None, dest="reference_style")
    p.add_argument("--bars", type=int, default=8)
    p.add_argument("--title", type=str, default=None)
    p.add_argument(
        "--checkpoint",
        type=str,
        default=None,
        help="Optional .pt checkpoint (model_state). Without it, scaffold-only assemble.",
    )
    p.add_argument("--vocab-size", type=int, default=15000)
    p.add_argument("--device", type=str, default="cpu")
    p.add_argument("--temperature", type=float, default=1.0)
    p.add_argument(
        "--out",
        type=str,
        default="generated_project.json",
        help="Output CorpusDocument JSON path",
    )
    return p.parse_args()


def _build_request(args: argparse.Namespace) -> StructuredGenerationRequest:
    if args.prompt and not any(
        [args.genre, args.mood, args.energy is not None]
    ):
        return StructuredGenerationRequest.from_prompt(
            args.prompt,
            bars=args.bars,
            tempo_bpm=args.tempo_bpm,
            key=args.key,
            reference_style=args.reference_style,
            title=args.title,
        )
    base = (
        StructuredGenerationRequest.from_prompt(args.prompt)
        if args.prompt
        else StructuredGenerationRequest()
    )
    return StructuredGenerationRequest(
        genre=args.genre or base.genre,
        mood=args.mood or base.mood,
        energy=args.energy if args.energy is not None else base.energy,
        tempo_bpm=args.tempo_bpm,
        key=args.key,
        reference_style=args.reference_style,
        bars=args.bars,
        title=args.title,
        prompt=args.prompt or base.prompt,
    )


def main() -> int:
    args = _parse_args()
    request = _build_request(args)

    model: ProjectFoundationModel | None = None
    if args.checkpoint:
        cfg = OmegaConf.create(
            {
                "model": {
                    "d_model": 256,
                    "n_heads": 8,
                    "n_layers": 6,
                    "dim_feedforward": 1024,
                    "dropout": 0.1,
                    "max_seq_len": 512,
                    "control_dim": 32,
                }
            }
        )
        model = build_project_foundation_model(
            cfg, vocab_size=args.vocab_size, pad_id=0
        )
        payload = torch.load(args.checkpoint, map_location="cpu", weights_only=False)
        state = payload.get("model_state", payload)
        model.load_state_dict(state, strict=False)
        model.to(args.device)
        model.eval()

    document = generate_project(
        request,
        model=model,
        temperature=args.temperature,
        device=args.device if model is not None else None,
    )

    out = Path(args.out)
    out.parent.mkdir(parents=True, exist_ok=True)
    out.write_text(json.dumps(document, indent=2) + "\n", encoding="utf-8")
    print(f"Wrote CorpusDocument → {out.resolve()}", file=sys.stderr)
    print(
        f"tracks={len(document['tracks'])} bars={request.bars} "
        f"bpm={document['timeline']['defaultBpm']} id={document['id']}",
        file=sys.stderr,
    )
    return 0


if __name__ == "__main__":
    raise SystemExit(main())
