# Project Foundation Model smoke fixture

Minimal trained-weight shape for Producer Brain integration tests.

```
checkpoints/last.pt          # ProjectFoundationModel state_dict (control_proj present)
project_foundation_meta.json # vocab_size / pad_id
```

Regenerate (from `training/` with `.venv` active):

```bash
python -c "..."  # see tests / Milestone 15.1 setup
```

Never place Harmony Transformer checkpoints here.
