"""Project Foundation Model v2 — PFM v2 Compound Word transformer."""

from __future__ import annotations

import math
from typing import Any

import torch
from omegaconf import DictConfig
from torch import nn

from generation.structured_request import CONTROL_DIM

try:
    from generation.compound_word import FIELD_VOCAB_SIZES
except ImportError:
    FIELD_VOCAB_SIZES = [3, 128, 128, 16, 16]


class ProjectFoundationModelV2(nn.Module):
    """
    Causal Transformer that models Melodex Compound Word streams (PFM v2).
    Generates 5 fields per timestep.
    """

    def __init__(
        self,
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

        self.d_model = d_model
        self.max_seq_len = max_seq_len
        self.pad_id = pad_id
        self.control_dim = control_dim
        self.field_vocab_sizes = FIELD_VOCAB_SIZES

        self.field_embeds = nn.ModuleList([
            nn.Embedding(vs, d_model, padding_idx=pad_id if i == 0 else None)
            for i, vs in enumerate(self.field_vocab_sizes)
        ])
        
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
        
        self.field_heads = nn.ModuleList([
            nn.Linear(d_model, vs, bias=False)
            for vs in self.field_vocab_sizes
        ])
        
        self._reset_parameters()

    def _reset_parameters(self) -> None:
        for embed in self.field_embeds:
            nn.init.normal_(embed.weight, mean=0.0, std=0.02)
        with torch.no_grad():
            self.field_embeds[0].weight[self.pad_id].zero_()
            
        nn.init.normal_(self.pos_embed.weight, mean=0.0, std=0.02)
        nn.init.xavier_uniform_(self.control_proj.weight)
        nn.init.zeros_(self.control_proj.bias)
        
        for head in self.field_heads:
            nn.init.normal_(head.weight, mean=0.0, std=0.02)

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
    ) -> dict[str, Any]:
        del kwargs
        bsz, seq_len, n_fields = input_ids.shape
        if seq_len > self.max_seq_len:
            raise ValueError(
                f"Sequence length {seq_len} exceeds max_seq_len {self.max_seq_len}"
            )
        if n_fields != len(self.field_vocab_sizes):
            raise ValueError(f"Expected {len(self.field_vocab_sizes)} fields, got {n_fields}")

        positions = torch.arange(seq_len, device=input_ids.device).unsqueeze(0)
        
        x = sum(
            self.field_embeds[i](input_ids[:, :, i]) 
            for i in range(n_fields)
        ) * math.sqrt(self.d_model)
        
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
        
        logits = [head(hidden) for head in self.field_heads]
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
        Autoregressive compound word generation.

        prompt_ids: [B, T, 5]
        returns: [B, T + new, 5] including prompt
        """
        self.eval()
        device = next(self.parameters()).device
        ids = prompt_ids.to(device)
        if control is not None:
            control = control.to(device)

        for _ in range(max_new_tokens):
            if ids.size(1) >= self.max_seq_len:
                break
            window = ids[:, -self.max_seq_len :, :]
            attn = torch.ones(window.size(0), window.size(1), device=device)
            logits_list = self(window, attn, control=control)["logits"]
            
            next_step_ids = []
            for logits in logits_list:
                field_logits = logits[:, -1, :]
                if temperature <= 0:
                    next_id = field_logits.argmax(dim=-1, keepdim=True)
                else:
                    field_logits = field_logits / max(temperature, 1e-5)
                    if top_k > 0:
                        topv, topi = torch.topk(field_logits, min(top_k, field_logits.size(-1)))
                        probs = torch.softmax(topv, dim=-1)
                        choice = torch.multinomial(probs, num_samples=1)
                        next_id = topi.gather(1, choice)
                    else:
                        probs = torch.softmax(field_logits, dim=-1)
                        next_id = torch.multinomial(probs, num_samples=1)
                next_step_ids.append(next_id)
            
            next_step = torch.stack(next_step_ids, dim=-1).squeeze(-2)
            if next_step.dim() == 2:
                next_step = next_step.unsqueeze(1)
                
            ids = torch.cat([ids, next_step], dim=1)
            if bool((next_step[:, 0, 0] == eos_id).all().item()):
                break
        return ids

    @torch.no_grad()
    def sample_melody_events_v2(
        self,
        *,
        control: torch.Tensor,
        n_notes: int = 16,
        temperature: float = 1.0,
    ) -> list[list[int]]:
        """
        Sample densified melody event compound steps.
        Returns a list of [5]-element lists.
        """
        device = next(self.parameters()).device
        ids = torch.zeros((1, 1, len(self.field_vocab_sizes)), dtype=torch.long, device=device)
        ctrl = control.to(device)
        if ctrl.dim() == 1:
            ctrl = ctrl.unsqueeze(0)

        out: list[list[int]] = []

        def _sample_field(logits: torch.Tensor) -> int:
            if temperature <= 0:
                return int(logits.argmax(dim=-1).item())
            else:
                probs = torch.softmax(logits / max(temperature, 1e-5), dim=-1)
                return int(torch.multinomial(probs, 1).item())

        for _ in range(max(1, n_notes)):
            window = ids[:, -self.max_seq_len :, :]
            logits_list = self(window, torch.ones(window.size(0), window.size(1), device=device), control=ctrl)["logits"]
            
            step = []
            for logits in logits_list:
                field_logits = logits[:, -1, :].squeeze(0)
                step.append(_sample_field(field_logits))
                
            out.append(step)
            next_step = torch.tensor([[step]], device=device, dtype=torch.long)
            ids = torch.cat([ids, next_step], dim=1)

        return out


def build_project_foundation_model_v2(
    cfg: DictConfig,
    pad_id: int = 0,
) -> ProjectFoundationModelV2:
    m = cfg.model
    return ProjectFoundationModelV2(
        d_model=int(m.get("d_model", 256)),
        n_heads=int(m.get("n_heads", 8)),
        n_layers=int(m.get("n_layers", 6)),
        dim_feedforward=int(m.get("dim_feedforward", 1024)),
        dropout=float(m.get("dropout", 0.1)),
        max_seq_len=int(m.get("max_seq_len", 512)),
        pad_id=pad_id,
        control_dim=int(m.get("control_dim", CONTROL_DIM)),
    )
