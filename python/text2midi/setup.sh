#!/usr/bin/env bash
# Sets up the Text2MIDI sidecar: pinned upstream clone + virtualenv + pinned deps.
#   Apple Silicon Mac -> runs on MPS      NVIDIA GPU -> CUDA      otherwise -> CPU
# Set SYSTEM_SITE=1 to reuse an already-installed torch instead of downloading another copy.
set -euo pipefail
cd "$(dirname "$0")"
UPSTREAM_COMMIT=f3245ee402b29ba00b86c6eb9813032f3f05954f
if [ ! -d .vendor/Text2midi ]; then
  mkdir -p .vendor
  git clone https://github.com/AMAAI-Lab/Text2midi .vendor/Text2midi
fi
git -C .vendor/Text2midi fetch --quiet origin && git -C .vendor/Text2midi checkout --quiet "$UPSTREAM_COMMIT"
PY="${PYTHON:-python3}"
if [ ! -d .venv ]; then
  if [ "${SYSTEM_SITE:-0}" = "1" ]; then "$PY" -m venv --system-site-packages .venv; else "$PY" -m venv .venv; fi
fi
.venv/bin/pip install --upgrade pip
.venv/bin/pip install -r requirements.txt
# Tokenizer files via curl: some networks stall huggingface_hub on these small files.
mkdir -p .vendor/flan-t5-base
for f in spiece.model tokenizer_config.json special_tokens_map.json config.json model.safetensors; do
  [ -s ".vendor/flan-t5-base/$f" ] || curl -fSL -C - --retry 5 -o ".vendor/flan-t5-base/$f" "https://huggingface.co/google/flan-t5-base/resolve/main/$f"
done
echo "Done. Start with: .venv/bin/python server.py"
