# Melodex AI — Python Training Environment

Python **3.12** workspace for future Melodex Transformer training.

This milestone provides **project structure, configuration, checkpoints, logging,
and Dataset Builder loading only**. It does **not** implement a Transformer or
run optimization.

## Layout

```
training/
  configs/          Hydra / OmegaConf configs
  models/           Placeholder nn.Module (no Transformer yet)
  datasets/         Dataset Builder JSON → PyTorch Dataset / DataLoader
  training/         checkpoints, logging, seeding
  evaluation/       Evaluation framework (CE, PPL, top-k, music metric interfaces)
  export/           ONNX export for placeholder
  fixtures/         tiny synthetic Dataset Builder artifact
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

## Dataset Builder input

The loader consumes Melodex AI Dataset Builder output:

1. **`dataset.json`** — full `build.serialize()` object  
   `{ manifest, vocabularyManifest, shards }`
2. **Directory layout** — `manifest.json` + `vocabulary.json` + `shards/*.json`

Point configs at the artifact:

```bash
export MELODEX_DATASET_ROOT=/path/to/builder/export
# or
python train.py data.root=/path/to/builder/export
```

Default config uses `fixtures/sample_dataset`.

## Commands (scaffold)

```bash
python train.py          # load data, build placeholder, write checkpoint — no training loop
python evaluate.py       # run evaluation framework → JSON + console + TensorBoard + best_* ckpts
python export_onnx.py    # export PlaceholderModel to ONNX
pytest
```

## Evaluation framework

```python
from evaluation import evaluate, format_console_report, write_report_json

report = evaluate(model, dataset, split="validation", pad_id=0)
print(format_console_report(report))
write_report_json(report, "evaluation_report.json")
```

Core metrics: cross entropy, perplexity, top-1 / top-5 accuracy.  
Music metrics (chord/rhythm/note/velocity/timing/structure) are registered placeholders.  
`BestMetricTracker` writes `best_validation_loss.pt`, `best_perplexity.pt`, and optional custom best checkpoints.

## Stack

| Piece | Role |
|-------|------|
| PyTorch | tensors / DataLoader / placeholder module |
| Hydra + OmegaConf | configs |
| TensorBoard | logging (default on) |
| W&B | optional (`trainer.logging.wandb=true`, extra `wandb`) |
| Lightning | optional extra — not required by scaffold |
| HF Tokenizers | optional extra — reserved for later |

## Non-goals (current milestones)

- Transformer architecture
- Loss / optimizer / full training loop
- Music generation / inference server
- Tokenization (done in TypeScript Melodex AI)
