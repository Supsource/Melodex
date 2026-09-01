# Private Tansen CPU deployment (Render Free)

Frozen serving checkpoint: Tansen v2 `1.1.0-local-pitch`.

This is the **current** first-cloud target (no credit card). Fly.io remains documented only as a future paid option.

- Local files (gitignored, **never commit**):
  - `training/outputs/tansen/exp_real_v2_local_pitch/tansen-1.0.0.safetensors` (~58 MB)
  - `training/outputs/tansen/exp_real_v2_local_pitch/tansen_meta.json`
- The Docker image contains serving code only. Render Free has **no persistent disk**. Render secret files are capped at **1 MB**, so the checkpoint cannot be a secret file.
- At boot the process downloads weights from **private HTTPS URLs** you configure (`TANSEN_CKPT_URL`, `TANSEN_META_URL`) into ephemeral `/tmp/tansen/`. After spin-down those files are gone and will be fetched again.
- HTTPS is Render’s managed TLS on `*.onrender.com`.
- Access control is the API key plus an unlisted hostname. Do not publish the URL.
- Melodex default remains `MELODEX_TANSEN_PROVIDER=local`. Remote is opt-in.

Tansen is **not** the product default generator. Do not change `legalHold` or `default_create_song_uses_tansen()`.

## Render Free limits (expected)

| Item | Value |
|---|---|
| RAM | **512 MB** |
| CPU | **0.1** |
| Disk | ephemeral only (lost on sleep/restart) |
| Idle | spins down after **15 minutes** with no traffic |
| Wake | about **1 minute** plus model load plus checkpoint download |

Measured local container RSS for this frozen checkpoint was about **315–346 MiB**, so it can fit in 512 MB with modest headroom. If Render OOMs on boot or generate, **stop** — do not shrink or retrain the model. The blocker is Free RAM; the next step is a paid 2 GB instance (credit card), not another Tansen experiment.

**Cold start:** the first Melodex generate after sleep can take well over 45s (Render wake + ~60 MB download + load). `RemoteTansenProvider` times out at 45s and **falls back to recipes**. A second request on a warm instance should hit Tansen. That fallback is intended.

## Prerequisites

- Render account (no credit card required for Free)
- Docker Desktop for local image checks
- Frozen v2 files on disk
- A private HTTPS place to host the two files (not GitHub git). Examples: a private object-store signed URL, or a private GitHub Release asset with a token in `TANSEN_CKPT_URL_AUTH`
- A long random `TANSEN_API_KEY`

## Docker build (local)

From `training/`:

```bash
docker build -f inference/Dockerfile -t melodex-tansen-infer:v2 .
```

## Local container verification (volume, no URL)

```bash
docker run --rm -p 8000:8000 \
  -e TANSEN_API_KEY=local-dev-key \
  -e TANSEN_DEVICE=cpu \
  -e TANSEN_CKPT=/models/tansen-1.0.0.safetensors \
  -v "$PWD/outputs/tansen/exp_real_v2_local_pitch:/models:ro" \
  melodex-tansen-infer:v2
```

```bash
curl -sS http://127.0.0.1:8000/health
curl -sS http://127.0.0.1:8000/ready
```

Generate (real ProductionPlan):

```bash
curl -sS http://127.0.0.1:8000/v1/generate \
  -H 'content-type: application/json' \
  -H 'x-api-key: local-dev-key' \
  -d '{
    "productionPlan": {
      "schemaVersion": "1.0.0",
      "genre": "lofi",
      "mood": "chill",
      "tempoBpm": 85,
      "key": "A minor",
      "bars": 8,
      "structure": [{"section": "verse", "bars": 8}],
      "harmony": {"progression": ["Am7"], "rhythmPattern": "pad"},
      "prompt": "local verify"
    },
    "modelVersion": "1.1.0-local-pitch",
    "tesVersion": "1.0.0",
    "seed": 7
  }'
```

Expect `ok`, `generationId`, `generationStatus`, `modelVersion`, `tesVersion`, `document`, `metrics`. Repeat once for two sequential requests.

Missing key → 401, `document: null`. `modelVersion` `9.9.9` → 400 `unsupported_model`, `document: null`.

## Render deployment

Repo root contains [render.yaml](../../render.yaml).

1. Push this branch (without `*.safetensors`) to GitHub.
2. Render Dashboard → **New** → **Blueprint** (or **Web Service**) → connect the Melodex repo.
3. Root directory: repo root. Docker context `./training`, Dockerfile `./training/inference/Dockerfile`, plan **Free**.
4. Set environment variables in the Render Dashboard (Environment). Mark the API key, HF auth header, and (optionally) the URLs as **secret**. Do **not** put the Hugging Face token in git or in [render.yaml](../../render.yaml).

| Name | Secret? | Value |
|---|---|---|
| `TANSEN_API_KEY` | yes | a long random string you generate (Melodex uses the same value) |
| `TANSEN_CKPT` | no | `/tmp/tansen/tansen-1.0.0.safetensors` |
| `TANSEN_CKPT_URL` | no | `https://huggingface.co/Supsource/tansen/resolve/main/tansen-1.0.0.safetensors` |
| `TANSEN_META_URL` | no | `https://huggingface.co/Supsource/tansen/resolve/main/tansen_meta.json` |
| `TANSEN_CKPT_URL_AUTH` | **yes** | `Authorization: Bearer ` plus your Hugging Face token (one space after `Bearer`) |
| `TANSEN_DEVICE` | no | `cpu` |
| `TANSEN_MAX_INFLIGHT` | no | `1` |

`TANSEN_CKPT_URL_AUTH` is consumed by [fetch_weights.py](fetch_weights.py) as an HTTP header. The token is never logged. The Hugging Face repo is private; unauthenticated requests to those URLs must fail.

Do not deploy until those secrets are saved in Render and confirmed.

5. Deploy. First boot downloads weights, then loads the model once.
6. Health: `GET https://YOUR-SERVICE.onrender.com/health`
7. Ready: `GET https://YOUR-SERVICE.onrender.com/ready` — expect `modelVersion` `1.1.0-local-pitch`, `tesVersion` `1.0.0`, `device` `cpu`, **no** checkpoint path.

Do **not** enable a persistent disk (not available on Free). Do **not** attach a GPU. Do **not** push weights to Docker Hub or commit them to GitHub.

## Melodex (remote opt-in; default stays local)

Default:

```bash
export MELODEX_TANSEN_PROVIDER=local
```

After you have a real Render URL:

```bash
export MELODEX_TANSEN_PROVIDER=remote
export MELODEX_TANSEN_API_URL=https://YOUR-SERVICE.onrender.com
export MELODEX_TANSEN_API_KEY='the-same-secret-as-TANSEN_API_KEY'
```

Restart Electron. Recipe fallback still runs if the remote call fails or times out.

## Rollback

Render Dashboard → the service → **Rollbacks** (Free keeps the two most recent deploys).

## Shutdown

Render Dashboard → the service → **Suspend** or **Delete**.

## Fly.io (not used)

Fly still requires a credit card. [training/fly.toml](../fly.toml) is leftover config only.
