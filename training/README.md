<p align="center">
  <img src="../assets/images/icon.png" alt="Melodex Studio" width="220" />
</p>

# Melodex AI — Python Training Environment

Python **3.12** workspace for Melodex symbolic-model training.

Melodex is an AI-native DAW. Models generate **editable projects**
(`CorpusDocument` → Studio `MusicProject`), never audio, lyrics, or vocals.

**Milestones:**

1. **Harmony Transformer v0** — next-chord prediction
2. **Project Foundation Model v0** — short multi-track ideas (4–8 bars)

## Layout

```
training/
  configs/          Hydra configs (harmony default; PFM via overrides)
  models/           HarmonyTransformer + ProjectFoundationModel
  datasets/         Dataset Builder loader, HarmonyDataset, ProjectLMDataset
  generation/       Structured request → assemble / detokenize CorpusDocument
  training/         trainers, checkpoints, logging
  evaluation/       CE, PPL, top-k
  export/           ONNX export
  fixtures/         sample_dataset + harmony_sample
  train.py
  generate_project.py
  evaluate.py
  export_onnx.py
```

## Setup

```bash
cd training
python3.12 -m venv .venv
source .venv/bin/activate
pip install -e ".[dev]"
```

## Project Foundation Model v0

Causal Transformer over Dataset Builder **typeIds**, conditioned on a
structured generation request (genre / mood / energy / tempo / key / style).

**Output:** canonical multi-track `CorpusDocument` (drums, bass, chords, lead,
pads, optional FX). Immediately assembled/detokenized for Melodex.

### Train

```bash
python train.py \
  model=project_foundation \
  data=project_foundation \
  trainer=project_foundation \
  experiment=project_foundation_v0
```

Uses `fixtures/sample_dataset` by default (`MELODEX_DATASET_ROOT` for real exports).

### Generate

```bash
# Scaffold + assemble (no checkpoint) — still a valid editable project
python generate_project.py --prompt "Generate a melodic house groove." --out idea.json

# With a trained checkpoint
python generate_project.py \
  --prompt "Generate a melodic house groove." \
  --checkpoint outputs/.../checkpoints/last.pt \
  --out idea.json
```

Load `idea.json` in Melodex via the TypeScript bridge:

`corpusDocumentToMusicProject` in `src/melodex-ai/studio-bridge/`.

### App inference checkpoint (released pack)

The Electron app resolves a PFM `.pt` automatically (see `src/services/producerBrainResolve.ts`):

1. `MELODEX_PFM_CHECKPOINT` if set
2. `training/outputs/project_foundation/released/checkpoints/best_validation_loss.pt`
3. Newest `training/outputs/experiments/exp*/**/checkpoints/best_validation_loss.pt`
4. Smoke fixture last (dev only)

Install / refresh the released pack after training:

```bash
python training/tools/install_pfm_checkpoint.py
# or: python training/tools/install_pfm_checkpoint.py --src path/to/best_validation_loss.pt
```

**Other machines:** copy `training/outputs/project_foundation/released/` and use `training/.venv`.
You do **not** need the POP909 MIDI dataset for generation — only the released checkpoint.

### Success path

User: “Generate a melodic house groove.” → model → `CorpusDocument` → Studio
timeline → Play → edit notes / clips / instruments.

## Harmony Transformer v0

```bash
python train.py                 # defaults: harmony
python evaluate.py checkpoint_path=.../best_validation_loss.pt
pytest
```

## Dataset Builder input

1. **`dataset.json`** — full `build.serialize()` object
2. **Directory layout** — `manifest.json` + `vocabulary.json` + `shards/*.json`

## Non-goals

- Audio / WAV / MP3 generation
- Lyrics / vocals
- Finished full-song production (PFM v0 targets 4–8 bar ideas)
