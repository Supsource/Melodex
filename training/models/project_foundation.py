"""Project Foundation Model v0 — editable multi-track project generator."""

from __future__ import annotations

import math
from typing import Any

import torch
from omegaconf import DictConfig
from torch import nn

from generation.structured_request import CONTROL_DIM


class ProjectFoundationModel(nn.Module):
    """
    Causal Transformer that models Melodex Dataset Builder typeId streams
    and is conditioned on a structured generation request (control vector).

    Research prototype: generates short editable multi-track ideas (4–8 bars).
    Does not generate audio, lyrics, or vocals.
    """

    def __init__(
        self,
        vocab_size: int,
        *,
        d_model: int = 256,
        n_heads: int = 8,
        n_layers: int = 6,
        dim_feedforward: int = 1024,
        dropout: float = 0.1,
        max_seq_len: int = 512,
        pad_id: int = 0,
        control_dim: int = CONTROL_DIM,
    ) -> None:
        super().__init__()
        if d_model % n_heads != 0:
            raise ValueError("d_model must be divisible by n_heads")

        self.vocab_size = vocab_size
        self.d_model = d_model
        self.max_seq_len = max_seq_len
        self.pad_id = pad_id
        self.control_dim = control_dim

        self.token_embed = nn.Embedding(vocab_size, d_model, padding_idx=pad_id)
        self.pos_embed = nn.Embedding(max_seq_len, d_model)
        self.control_proj = nn.Linear(control_dim, d_model)
        self.embed_dropout = nn.Dropout(dropout)

        layer = nn.TransformerEncoderLayer(
            d_model=d_model,
            nhead=n_heads,
            dim_feedforward=dim_feedforward,
            dropout=dropout,
            batch_first=True,
            activation="gelu",
            norm_first=True,
        )
        self.encoder = nn.TransformerEncoder(
            layer, num_layers=n_layers, enable_nested_tensor=False
        )
        self.norm = nn.LayerNorm(d_model)
        self.lm_head = nn.Linear(d_model, vocab_size, bias=False)
        self.lm_head.weight = self.token_embed.weight
        self._reset_parameters()

    def _reset_parameters(self) -> None:
        nn.init.normal_(self.token_embed.weight, mean=0.0, std=0.02)
        with torch.no_grad():
            self.token_embed.weight[self.pad_id].zero_()
        nn.init.normal_(self.pos_embed.weight, mean=0.0, std=0.02)
        nn.init.xavier_uniform_(self.control_proj.weight)
        nn.init.zeros_(self.control_proj.bias)

    def _causal_mask(self, seq_len: int, device: torch.device) -> torch.Tensor:
        return torch.triu(
            torch.ones(seq_len, seq_len, device=device, dtype=torch.bool),
            diagonal=1,
        )

    def forward(
        self,
        input_ids: torch.Tensor,
        attention_mask: torch.Tensor | None = None,
        control: torch.Tensor | None = None,
        **kwargs: Any,
    ) -> dict[str, torch.Tensor]:
        del kwargs
        bsz, seq_len = input_ids.shape
        if seq_len > self.max_seq_len:
            raise ValueError(
                f"Sequence length {seq_len} exceeds max_seq_len {self.max_seq_len}"
            )

        positions = torch.arange(seq_len, device=input_ids.device).unsqueeze(0)
        x = self.token_embed(input_ids) * math.sqrt(self.d_model)
        x = x + self.pos_embed(positions)
        if control is not None:
            # control: [B, C] → [B, 1, D] broadcast over time
            x = x + self.control_proj(control).unsqueeze(1)
        x = self.embed_dropout(x)

        key_padding = attention_mask.eq(0) if attention_mask is not None else None
        hidden = self.encoder(
            x,
            mask=self._causal_mask(seq_len, input_ids.device),
            src_key_padding_mask=key_padding,
        )
        hidden = self.norm(hidden)
        logits = self.lm_head(hidden)
        return {"logits": logits, "hidden": hidden}

    @torch.no_grad()
    def generate(
        self,
        prompt_ids: torch.Tensor,
        *,
        control: torch.Tensor | None = None,
        max_new_tokens: int = 256,
        eos_id: int = 1,
        temperature: float = 1.0,
        top_k: int = 50,
    ) -> torch.Tensor:
        """
        Autoregressive typeId generation.

        prompt_ids: [B, T]
        returns: [B, T + new] including prompt
        """
        self.eval()
        device = next(self.parameters()).device
        ids = prompt_ids.to(device)
        if control is not None:
            control = control.to(device)

        for _ in range(max_new_tokens):
            if ids.size(1) >= self.max_seq_len:
                break
            window = ids[:, -self.max_seq_len :]
            attn = torch.ones_like(window)
            logits = self(window, attn, control=control)["logits"][:, -1, :]
            if temperature <= 0:
                next_id = logits.argmax(dim=-1, keepdim=True)
            else:
                logits = logits / max(temperature, 1e-5)
                if top_k > 0:
                    topv, topi = torch.topk(logits, min(top_k, logits.size(-1)))
                    probs = torch.softmax(topv, dim=-1)
                    choice = torch.multinomial(probs, num_samples=1)
                    next_id = topi.gather(1, choice)
                else:
                    probs = torch.softmax(logits, dim=-1)
                    next_id = torch.multinomial(probs, num_samples=1)
            ids = torch.cat([ids, next_id], dim=1)
            if bool((next_id.squeeze(-1) == eos_id).all().item()):
                break
        return ids

    @torch.no_grad()
    def sample_pitches(
        self,
        *,
        control: torch.Tensor,
        n: int,
        temperature: float = 1.0,
        pitch_lo: int = 100,
        pitch_hi: int = 227,
    ) -> list[int]:
        """
        Sample MIDI pitches (0–127) from the pitch typeId band using the LM head
        conditioned on a PROJECT_START prompt + control vector.
        """
        device = next(self.parameters()).device
        # PROJECT_START = 10 in Melodex tokenizer
        prompt = torch.tensor([[10]], dtype=torch.long, device=device)
        ctrl = control.to(device)
        if ctrl.dim() == 1:
            ctrl = ctrl.unsqueeze(0)
        pitches: list[int] = []
        ids = prompt
        for _ in range(n):
            window = ids[:, -self.max_seq_len :]
            logits = self(window, torch.ones_like(window), control=ctrl)["logits"][
                :, -1, :
            ]
            band = logits[:, pitch_lo : pitch_hi + 1]
            if temperature <= 0:
                idx = int(band.argmax(dim=-1).item())
            else:
                probs = torch.softmax(band / max(temperature, 1e-5), dim=-1)
                idx = int(torch.multinomial(probs, 1).item())
            midi = idx  # pitch typeId offset: typeId 100 → pitch 0
            pitches.append(midi)
            type_id = pitch_lo + midi
            ids = torch.cat(
                [ids, torch.tensor([[type_id]], device=device, dtype=torch.long)],
                dim=1,
            )
        return pitches

    @torch.no_grad()
    def sample_bass_events(
        self,
        *,
        control: torch.Tensor,
        n_notes: int = 12,
        temperature: float = 1.0,
        bars: int = 8,
    ) -> list[int]:
        """
        Phase 3 — densified bass events (same typeId bands as melody).
        Prefer lower MIDI pitches via sampling from the pitch band then
        octave-folding is applied at assemble time.
        """
        return self.sample_melody_events(
            control=control,
            n_notes=n_notes,
            temperature=temperature,
            bars=bars,
        )

    @torch.no_grad()
    def sample_melody_events(
        self,
        *,
        control: torch.Tensor,
        n_notes: int = 16,
        temperature: float = 1.0,
        bars: int = 8,
    ) -> list[int]:
        """
        Milestone 17 Phase 1 — sample densified melody event typeIds.

        For each note, sample (pitch, velocity, onset, duration) from the LM head
        restricted to densified bands. Returns a flat typeId list for
        ``melody_decode.decode_melody_events_from_type_ids``.

        When the checkpoint vocab is smaller than densified onset/duration ranges,
        pitch+velocity are sampled from the model and onset/duration tokens are
        filled with sequential densified placeholders so decode still yields events.
        """
        from generation.melody_decode import (
            DUR_HI,
            DUR_LO,
            ONSET_HI,
            ONSET_LO,
            PITCH_HI,
            PITCH_LO,
            VEL_HI,
            VEL_LO,
        )

        device = next(self.parameters()).device
        ids = torch.tensor([[10]], dtype=torch.long, device=device)  # PROJECT_START
        ctrl = control.to(device)
        if ctrl.dim() == 1:
            ctrl = ctrl.unsqueeze(0)

        vocab = int(self.vocab_size)
        full_bands = vocab > DUR_HI
        # Relative-delta onset uses the full 0–127 band (inter-onset gaps),
        # not absolute song position clamped to bars*16.
        max_onset = min(ONSET_HI, vocab - 1)

        def _append(type_id: int) -> None:
            nonlocal ids
            ids = torch.cat(
                [ids, torch.tensor([[type_id]], device=device, dtype=torch.long)],
                dim=1,
            )

        def _logits() -> torch.Tensor:
            window = ids[:, -self.max_seq_len :]
            return self(window, torch.ones_like(window), control=ctrl)["logits"][
                :, -1, :
            ].squeeze(0)

        def _sample_band(logits: torch.Tensor, lo: int, hi: int) -> int:
            hi_c = min(hi, logits.size(0) - 1)
            if lo > hi_c:
                return lo
            band = logits[lo : hi_c + 1]
            if temperature <= 0:
                idx = int(band.argmax(dim=-1).item())
            else:
                probs = torch.softmax(band / max(temperature, 1e-5), dim=-1)
                idx = int(torch.multinomial(probs, 1).item())
            return lo + idx

        out: list[int] = []
        for _ in range(max(1, n_notes)):
            if not full_bands:
                break
            logits = _logits()
            pitch_id = _sample_band(logits, PITCH_LO, min(PITCH_HI, vocab - 1))
            _append(pitch_id)
            logits = _logits()
            vel_id = _sample_band(logits, VEL_LO, min(VEL_HI, vocab - 1))
            _append(vel_id)
            logits = _logits()
            onset_id = _sample_band(logits, ONSET_LO, min(max_onset, vocab - 1))
            _append(onset_id)
            logits = _logits()
            dur_id = _sample_band(logits, DUR_LO, min(DUR_HI, vocab - 1))
            _append(dur_id)
            out.extend([pitch_id, vel_id, onset_id, dur_id])

        return out


def build_project_foundation_model(
    cfg: DictConfig,
    *,
    vocab_size: int,
    pad_id: int = 0,
) -> ProjectFoundationModel:
    m = cfg.model
    return ProjectFoundationModel(
        vocab_size,
        d_model=int(m.get("d_model", 256)),
        n_heads=int(m.get("n_heads", 8)),
        n_layers=int(m.get("n_layers", 6)),
        dim_feedforward=int(m.get("dim_feedforward", 1024)),
        dropout=float(m.get("dropout", 0.1)),
        max_seq_len=int(m.get("max_seq_len", 512)),
        pad_id=pad_id,
        control_dim=int(m.get("control_dim", CONTROL_DIM)),
    )


def count_parameters(model: nn.Module) -> dict[str, int]:
    total = sum(p.numel() for p in model.parameters())
    trainable = sum(p.numel() for p in model.parameters() if p.requires_grad)
    return {"total": total, "trainable": trainable}
