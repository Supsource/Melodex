# Text2MIDI sidecar

Melodex generates MIDI with [Text2MIDI](https://github.com/AMAAI-Lab/Text2midi) (AAAI 2025): a pretrained
T5 caption encoder plus an autoregressive Transformer decoder. The agent (AIRouter LLM) plans and writes the
caption; Text2MIDI writes the notes. This folder is only a thin wrapper — the upstream model code is cloned
at a pinned commit by `setup.sh` (into `.vendor/`, git-ignored), and weights come from Hugging Face
(`amaai-lab/text2midi`, downloaded on first start, cached by `huggingface_hub`).

## Setup

```bash
cd python/text2midi
./setup.sh                 # clone upstream @ pinned commit, create .venv, install pinned deps
SYSTEM_SITE=1 ./setup.sh   # reuse an already-installed torch instead of downloading another copy
```

| Machine | Device | Notes |
| --- | --- | --- |
| Apple Silicon Mac | `mps` | default PyPI torch wheel |
| NVIDIA GPU | `cuda` | install the CUDA torch wheel for your driver if the default is CPU-only |
| anything else | `cpu` | works, but a phrase can take minutes |

Force a device with `TEXT2MIDI_DEVICE=cpu|mps|cuda`.
Override locations with `MELODEX_TEXT2MIDI_DIR` and `MELODEX_TEXT2MIDI_PYTHON`.

## Protocol (JSON only)

- Start: `python server.py [--port N]`. After the model is loaded, stdout carries exactly one line:
  `{"ready": true, "device": "mps", "port": 51234}` (or `{"ready": false, "error": "..."}`). Logs go to stderr.
- `GET /health` -> `{"ready": true, "device": "mps"}`
- `POST /generate` `{"caption","maxLen","temperature","seed"}` ->
  `{"ok": true, "device", "elapsedMs", "midi": {"ppq":480,"tempos":[],"timeSignatures":[],"tracks":[{"program","isDrum","notes":[{"pitch","startTick","durationTicks","velocity"}]}],"midiBase64"}}`
  or `{"ok": false, "error"}`.

Electron's main process (`src/main/services/text2midiSidecar.ts`) starts it lazily on the first request and
talks to it over HTTP on 127.0.0.1; it never parses terminal output.

## Limits of the published checkpoint

It is conditioned on the caption text only. It does not take existing MIDI as input, so "continue",
"variation" and "replace" are placement modes in Melodex, not model modes. The provider interface
(`src/services/midiGeneration/types.ts`) already carries `existingMidi` and `referenceTracks` so a
context-conditioned model can be swapped in later. Generation length is set by a token budget, not bars:
Melodex asks for a budget from the requested bars and trims notes to the bar window.
