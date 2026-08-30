"""Tansen v1 — TES-1 compound-word Transformer (PFM v2 fork, 8 field heads)."""

from __future__ import annotations

import math
from typing import Any

import torch
from omegaconf import DictConfig
from torch import nn

from generation.structured_request import CONTROL_DIM
from generation.tansen_control import GENRE_BUCKETS, KEY_BUCKET_COUNT, MOOD_BUCKETS
from generation.tes1 import (
    BANNED_SAMPLED_EVENT_TYPES,
    EVENT_EOS,
    EVENT_NOTE,
    FIELD_VOCAB_SIZES,
    NUM_FIELDS,
    ROLE_MELODY,
    constrain_sampled_event_type,
    forced_prefix_from_plan,
)

PREV_MELODY_VOCAB = 129  # 0 = none; 1–128 = MIDI 0–127
TANSEN_LOCAL_PITCH_VERSION = "1.1.0-local-pitch"


def prev_melody_ids(input_ids: torch.Tensor) -> torch.Tensor:
    """Last melody NOTE pitch in input_ids[:, :t+1] (inclusive of t).

    Returns [B, T] with 0=none and 1–128 = MIDI 0–127.
    REST / bass / chords do not update state (preserve last melody).
    """
    event_type = input_ids[:, :, 0]
    role = input_ids[:, :, 1]
    pitch = input_ids[:, :, 2].clamp(0, 127)
    is_mel_note = (event_type == EVENT_NOTE) & (role == ROLE_MELODY)
    raw = torch.where(is_mel_note, pitch + 1, torch.zeros_like(pitch))
    seq_len = raw.size(1)
    idx = torch.arange(seq_len, device=raw.device).unsqueeze(0).expand_as(raw)
    marked = torch.where(raw > 0, idx, torch.full_like(idx, -1))
    last_idx = marked.cummax(dim=1).values
    gathered = raw.gather(1, last_idx.clamp(min=0))
    return torch.where(last_idx < 0, torch.zeros_like(gathered), gathered)


class TansenV1(nn.Module):
    """
    Causal Transformer over TES-1 8-field steps.

    Conditioning: 8 continuous plan features + learned genre/mood/key tables
    projected to CONTROL_DIM, then added at every timestep.
    """

    def __init__(
        self,
        *,
        d_model: int = 384,
        n_heads: int = 8,
        n_layers: int = 8,
        dim_feedforward: int = 1536,
        dropout: float = 0.1,
        max_seq_len: int = 1024,
        pad_id: int = 0,
        control_dim: int = CONTROL_DIM,
        n_genre: int = len(GENRE_BUCKETS),
        n_mood: int = len(MOOD_BUCKETS),
        n_key: int = KEY_BUCKET_COUNT,
        embed_dim: int = 16,
        use_prev_melody_pitch: bool = False,
    ) -> None:
        super().__init__()
        if d_model % n_heads != 0:
            raise ValueError("d_model must be divisible by n_heads")
        self.d_model = d_model
        self.max_seq_len = max_seq_len
        self.pad_id = pad_id
        self.control_dim = control_dim
        self.field_vocab_sizes = list(FIELD_VOCAB_SIZES)
        self.use_prev_melody_pitch = bool(use_prev_melody_pitch)
        self.tansen_version = TANSEN_LOCAL_PITCH_VERSION if self.use_prev_melody_pitch else "1.0.0"
        self.tes_version = "1.0.0"

        self.field_embeds = nn.ModuleList(
            [
                nn.Embedding(vs, d_model, padding_idx=pad_id if i == 0 else None)
                for i, vs in enumerate(self.field_vocab_sizes)
            ]
        )
        self.pos_embed = nn.Embedding(max_seq_len, d_model)
        self.genre_embed = nn.Embedding(n_genre, embed_dim)
        self.mood_embed = nn.Embedding(n_mood, embed_dim)
        self.key_embed = nn.Embedding(n_key, embed_dim)
        # continuous 8 + 3*embed_dim → control_dim
        self.control_mlp = nn.Linear(8 + embed_dim * 3, control_dim)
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
        self.field_heads = nn.ModuleList(
            [nn.Linear(d_model, vs, bias=False) for vs in self.field_vocab_sizes]
        )
        if self.use_prev_melody_pitch:
            self.prev_melody_embed = nn.Embedding(PREV_MELODY_VOCAB, d_model, padding_idx=0)
            self.prev_melody_to_pitch = nn.Linear(d_model, d_model)
            self.pitch_cond_norm = nn.LayerNorm(d_model)
        else:
            self.prev_melody_embed = None
            self.prev_melody_to_pitch = None
            self.pitch_cond_norm = None
        self._reset_parameters()

    def _reset_parameters(self) -> None:
        for embed in self.field_embeds:
            nn.init.normal_(embed.weight, mean=0.0, std=0.02)
        with torch.no_grad():
            self.field_embeds[0].weight[self.pad_id].zero_()
        nn.init.normal_(self.pos_embed.weight, mean=0.0, std=0.02)
        for emb in (self.genre_embed, self.mood_embed, self.key_embed):
            nn.init.normal_(emb.weight, mean=0.0, std=0.02)
        nn.init.xavier_uniform_(self.control_mlp.weight)
        nn.init.zeros_(self.control_mlp.bias)
        nn.init.xavier_uniform_(self.control_proj.weight)
        nn.init.zeros_(self.control_proj.bias)
        for head in self.field_heads:
            nn.init.normal_(head.weight, mean=0.0, std=0.02)
        if self.prev_melody_embed is not None:
            nn.init.normal_(self.prev_melody_embed.weight, mean=0.0, std=0.02)
            with torch.no_grad():
                self.prev_melody_embed.weight[0].zero_()
            nn.init.xavier_uniform_(self.prev_melody_to_pitch.weight)
            nn.init.zeros_(self.prev_melody_to_pitch.bias)

    def encode_control(
        self,
        control: torch.Tensor,
        genre_id: torch.Tensor | None,
        mood_id: torch.Tensor | None,
        key_id: torch.Tensor | None,
    ) -> torch.Tensor:
        """control: [B, 32] or [B, 8]. Discrete ids optional."""
        bsz = control.size(0)
        device = control.device
        cont = control[:, :8] if control.size(-1) >= 8 else control
        if genre_id is None:
            genre_id = torch.zeros(bsz, dtype=torch.long, device=device)
        if mood_id is None:
            mood_id = torch.zeros(bsz, dtype=torch.long, device=device)
        if key_id is None:
            key_id = torch.zeros(bsz, dtype=torch.long, device=device)
        packed = torch.cat(
            [
                cont,
                self.genre_embed(genre_id),
                self.mood_embed(mood_id),
                self.key_embed(key_id),
            ],
            dim=-1,
        )
        return self.control_mlp(packed)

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
        genre_id: torch.Tensor | None = None,
        mood_id: torch.Tensor | None = None,
        key_id: torch.Tensor | None = None,
        **kwargs: Any,
    ) -> dict[str, Any]:
        del kwargs
        bsz, seq_len, n_fields = input_ids.shape
        if seq_len > self.max_seq_len:
            raise ValueError(f"Sequence length {seq_len} exceeds max_seq_len {self.max_seq_len}")
        if n_fields != NUM_FIELDS:
            raise ValueError(f"Expected {NUM_FIELDS} TES-1 fields, got {n_fields}")

        positions = torch.arange(seq_len, device=input_ids.device).unsqueeze(0)
        x = sum(self.field_embeds[i](input_ids[:, :, i]) for i in range(n_fields))
        x = x * math.sqrt(self.d_model)
        x = x + self.pos_embed(positions)
        if control is not None:
            ctrl32 = self.encode_control(control, genre_id, mood_id, key_id)
            x = x + self.control_proj(ctrl32).unsqueeze(1)
        x = self.embed_dropout(x)
        key_padding = attention_mask.eq(0) if attention_mask is not None else None
        hidden = self.encoder(
            x,
            mask=self._causal_mask(seq_len, input_ids.device),
            src_key_padding_mask=key_padding,
        )
        hidden = self.norm(hidden)
        prev = prev_melody_ids(input_ids) if self.use_prev_melody_pitch else None
        logits = []
        for f_idx, head in enumerate(self.field_heads):
            h = hidden
            if f_idx == 2 and prev is not None and self.prev_melody_embed is not None:
                h = self.pitch_cond_norm(hidden + self.prev_melody_to_pitch(self.prev_melody_embed(prev)))
            logits.append(head(h))
        return {"logits": logits, "hidden": hidden, "prev_melody_ids": prev}

    @torch.no_grad()
    def generate(
        self,
        prompt_ids: torch.Tensor,
        *,
        control: torch.Tensor | None = None,
        genre_id: torch.Tensor | None = None,
        mood_id: torch.Tensor | None = None,
        key_id: torch.Tensor | None = None,
        max_new_tokens: int = 256,
        eos_id: int = EVENT_EOS,
        temperature: float = 1.0,
        pitch_temperature: float | None = None,
        top_k: int = 50,
        constrain_plan_tokens: bool = True,
        max_bar_index: int = 31,
    ) -> torch.Tensor:
        self.eval()
        device = next(self.parameters()).device
        ids = prompt_ids.to(device)
        if control is not None:
            control = control.to(device)
        if genre_id is not None:
            genre_id = genre_id.to(device)
        if mood_id is not None:
            mood_id = mood_id.to(device)
        if key_id is not None:
            key_id = key_id.to(device)

        for _ in range(max_new_tokens):
            if ids.size(1) >= self.max_seq_len:
                break
            window = ids[:, -self.max_seq_len :, :]
            attn = torch.ones(window.size(0), window.size(1), device=device)
            logits_list = self(
                window,
                attn,
                control=control,
                genre_id=genre_id,
                mood_id=mood_id,
                key_id=key_id,
            )["logits"]

            next_step_ids = []
            for f_idx, logits in enumerate(logits_list):
                field_logits = logits[:, -1, :]
                if f_idx == 0 and constrain_plan_tokens:
                    for banned in BANNED_SAMPLED_EVENT_TYPES:
                        field_logits[:, banned] = -1e9
                # Field 2 is TES-1 pitch. None → same temperature as all other fields.
                field_t = (
                    pitch_temperature
                    if f_idx == 2 and pitch_temperature is not None
                    else temperature
                )
                if field_t <= 0:
                    next_id = field_logits.argmax(dim=-1, keepdim=True)
                else:
                    scaled = field_logits / max(field_t, 1e-5)
                    if top_k > 0:
                        topv, topi = torch.topk(scaled, min(top_k, scaled.size(-1)))
                        probs = torch.softmax(topv, dim=-1)
                        choice = torch.multinomial(probs, num_samples=1)
                        next_id = topi.gather(1, choice)
                    else:
                        probs = torch.softmax(scaled, dim=-1)
                        next_id = torch.multinomial(probs, num_samples=1)
                if f_idx == 0 and constrain_plan_tokens:
                    next_id = next_id.clone()
                    for b in range(next_id.size(0)):
                        next_id[b, 0] = constrain_sampled_event_type(int(next_id[b, 0].item()))
                next_step_ids.append(next_id)

            next_step = torch.stack(next_step_ids, dim=-1).squeeze(-2)
            if next_step.dim() == 2:
                next_step = next_step.unsqueeze(1)
            # Clamp bar_index
            next_step[:, :, 6] = next_step[:, :, 6].clamp(0, max_bar_index)
            ids = torch.cat([ids, next_step], dim=1)
            if bool((next_step[:, 0, 0] == eos_id).all().item()):
                break
        return ids

    @torch.no_grad()
    def generate_from_plan(
        self,
        plan: dict[str, Any],
        *,
        control: torch.Tensor,
        genre_id: torch.Tensor,
        mood_id: torch.Tensor,
        key_id: torch.Tensor,
        max_new_tokens: int = 256,
        temperature: float = 1.0,
        pitch_temperature: float | None = None,
        top_k: int = 50,
    ) -> list[list[int]]:
        prefix = forced_prefix_from_plan(plan)
        prompt = torch.tensor([prefix], dtype=torch.long)
        bars = int(plan.get("bars") or 8)
        room = max(1, self.max_seq_len - len(prefix) - 1)
        generated = self.generate(
            prompt,
            control=control,
            genre_id=genre_id,
            mood_id=mood_id,
            key_id=key_id,
            max_new_tokens=min(max_new_tokens, room),
            temperature=temperature,
            pitch_temperature=pitch_temperature,
            top_k=top_k,
            max_bar_index=max(0, bars - 1),
        )
        return generated[0].cpu().tolist()


def build_tansen_v1(cfg: DictConfig | dict[str, Any] | None = None, pad_id: int = 0) -> TansenV1:
    m = cfg.get("model", cfg) if isinstance(cfg, dict) else (cfg.model if cfg is not None else {})
    if hasattr(m, "get"):
        getter = m.get
    else:
        getter = lambda k, d=None: getattr(m, k, d)  # noqa: E731
    return TansenV1(
        d_model=int(getter("d_model", 384)),
        n_heads=int(getter("n_heads", 8)),
        n_layers=int(getter("n_layers", 8)),
        dim_feedforward=int(getter("dim_feedforward", 1536)),
        dropout=float(getter("dropout", 0.1)),
        max_seq_len=int(getter("max_seq_len", 1024)),
        pad_id=pad_id,
        control_dim=int(getter("control_dim", CONTROL_DIM)),
        use_prev_melody_pitch=bool(getter("use_prev_melody_pitch", False)),
    )


def count_parameters(model: nn.Module) -> dict[str, int]:
    total = sum(p.numel() for p in model.parameters())
    trainable = sum(p.numel() for p in model.parameters() if p.requires_grad)
    return {"total": total, "trainable": trainable}


__all__ = [
    "PREV_MELODY_VOCAB",
    "TANSEN_LOCAL_PITCH_VERSION",
    "TansenV1",
    "build_tansen_v1",
    "count_parameters",
    "prev_melody_ids",
]
