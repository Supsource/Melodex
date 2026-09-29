"""Text2MIDI inference wrapper.

Loads the upstream Text2midi tokenizer, model and weights ONCE, auto-selects the
best device (CUDA -> MPS -> CPU) and exposes `generate(caption, max_len, temperature)`
returning a symusic Score. The upstream model code is NOT vendored: `setup.sh`
clones it (pinned commit) into `.vendor/Text2midi` and it is imported from there.
"""
from __future__ import annotations

import os

os.environ.setdefault("HF_HUB_DISABLE_XET", "1")
import pickle
import sys
import threading
from pathlib import Path

HERE = Path(__file__).resolve().parent
VENDOR = Path(os.environ.get("TEXT2MIDI_UPSTREAM", HERE / ".vendor" / "Text2midi"))
HF_REPO = "amaai-lab/text2midi"
T5_NAME = "google/flan-t5-base"
T5_LOCAL = HERE / ".vendor" / "flan-t5-base"  # optional pre-fetched tokenizer files (setup.sh)


def pick_device() -> str:
    import torch

    forced = os.environ.get("TEXT2MIDI_DEVICE")
    if forced:
        return forced
    if torch.cuda.is_available():
        return "cuda"
    if getattr(torch.backends, "mps", None) and torch.backends.mps.is_available():
        return "mps"
    return "cpu"


class Text2MidiEngine:
    def __init__(self) -> None:
        if not (VENDOR / "model" / "transformer_model.py").exists():
            raise RuntimeError(
                f"Upstream Text2midi code not found at {VENDOR}. Run python/text2midi/setup.sh."
            )
        sys.path.insert(0, str(VENDOR))
        import torch
        from huggingface_hub import hf_hub_download
        from transformers import T5Tokenizer
        import transformers

        # Upstream hardcodes T5EncoderModel.from_pretrained("google/flan-t5-base"). Point that at the
        # pre-fetched local copy when present (keeps startup offline-capable and avoids slow hub transfers).
        if (T5_LOCAL / "model.safetensors").exists():
            _orig = transformers.T5EncoderModel.from_pretrained.__func__

            def _local(cls, name, *a, **kw):
                return _orig(cls, str(T5_LOCAL) if name == T5_NAME else name, *a, **kw)

            transformers.T5EncoderModel.from_pretrained = classmethod(_local)
        from model.transformer_model import Transformer  # upstream

        self.torch = torch
        self.device = pick_device()
        weights = hf_hub_download(repo_id=HF_REPO, filename="pytorch_model.bin")
        vocab = hf_hub_download(repo_id=HF_REPO, filename="vocab_remi.pkl")
        with open(vocab, "rb") as fh:
            self.remi = pickle.load(fh)
        model = Transformer(len(self.remi), 768, 8, 2048, 18, 1024, False, 8, device=self.device)
        model.load_state_dict(torch.load(weights, map_location=self.device))
        model.eval()
        # Real progress: the upstream decoder runs exactly one forward pass per generated token, so counting
        # completed forward passes during generate() is the true number of tokens produced so far.
        self.progress = {"active": False, "done": 0, "total": 0}
        orig_forward = model.forward

        def counted_forward(*args, **kwargs):
            out = orig_forward(*args, **kwargs)
            if self.progress["active"]:
                self.progress["done"] += 1
            return out

        model.forward = counted_forward
        self.model = model
        self.tokenizer = T5Tokenizer.from_pretrained(str(T5_LOCAL) if (T5_LOCAL / "spiece.model").exists() else T5_NAME)
        self._lock = threading.Lock()  # one generation at a time

    def generate(self, caption: str, max_len: int, temperature: float, seed: int | None):
        torch = self.torch
        with self._lock:
            if seed is not None:
                torch.manual_seed(seed)
            enc = self.tokenizer(caption, return_tensors="pt", padding=True, truncation=True)
            ids = enc.input_ids.to(self.device)
            mask = enc.attention_mask.to(self.device)
            self.progress.update(active=True, done=0, total=max_len)
            try:
                with torch.no_grad():
                    out = self.model.generate(ids, mask, max_len=max_len, temperature=temperature)
            finally:
                self.progress["active"] = False
            tokens = out[0].tolist()
        return self.remi.decode(tokens)
