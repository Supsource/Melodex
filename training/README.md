# Melodex AI — Python Training Environment

Python **3.12** workspace for Melodex symbolic-model training.

**Current milestone:** Harmony Transformer v0 — next-chord prediction from
harmonic context. Not a song / melody / audio generator.

## Layout

```
training/
  configs/          Hydra / OmegaConf configs (harmony defaults)
  models/           HarmonyTransformer + placeholder scaffold
  datasets/         Dataset Builder loader + HarmonyDataset
  training/         checkpoints, logging, HarmonyTrainer
  evaluation/       CE, PPL, top-k (+ music metric placeholders)
  export/           ONNX export
  fixtures/         sample_dataset + harmony_sample
  train.py
  evaluate.py
  export_onnx.py
```

## Setup

```bash
cd training
python3.12 -m venv .venv
source .venv/bin/activate
pip install -e ".[dev]"
# optional: pip install -e ".[lightning,wandb,tokenizers]"
```

## Harmony Transformer v0

Small causal Transformer (~6×256×8) that predicts the next chord given previous chords.

### Data

Prefer Dataset Builder exports (MAESTRO first; POP909 later for denser chords).

`HarmonyDataset` resolves chords from:

1. `harmony.json` / `harmony_sequences.json` beside the export
2. `CHORD_ID` (typeId 93) payloads in builder shards

Synthetic fixture: `fixtures/harmony_sample/harmony.json`.

```bash
export MELODEX_DATASET_ROOT=/path/to/builder/export   # or harmony_sample
python train.py data.root=/path/to/export
```

### Train / evaluate / export

```bash
python train.py                 # train + val metrics + checkpoint + ONNX
python evaluate.py checkpoint_path=.../best_validation_loss.pt
python export_onnx.py checkpoint_path=.../last.pt
pytest
```

Reports: validation loss (cross entropy), perplexity, top-1 / top-5 accuracy.
Logging: TensorBoard (default); optional W&B via `trainer.logging.wandb=true`.

## Dataset Builder input (general)

1. **`dataset.json`** — full `build.serialize()` object
2. **Directory layout** — `manifest.json` + `vocabulary.json` + `shards/*.json`

## Stack

| Piece | Role |
|-------|------|
| PyTorch | HarmonyTransformer + DataLoader |
| Hydra + OmegaConf | configs |
| TensorBoard | logging (default on) |
| W&B | optional (`trainer.logging.wandb=true`) |

## Non-goals (this milestone)

- Full song generation
- Melody / note models
- Audio generation
- Inference server
