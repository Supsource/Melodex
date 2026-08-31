# Private Tansen CPU deployment (Fly.io)

Frozen serving checkpoint: Tansen v2 `1.1.0-local-pitch`.

- Local files (gitignored, never commit):
  - `training/outputs/tansen/exp_real_v2_local_pitch/tansen-1.0.0.safetensors`
  - `training/outputs/tansen/exp_real_v2_local_pitch/tansen_meta.json`
- Image contains serving code only. Weights go on a **private Fly volume**.
- Push the image to **registry.fly.io** (org-private). Do **not** use Docker Hub.
- `*.fly.dev` is HTTPS on the public internet. Access control is the API key plus an unlisted hostname. Do not publish the URL.
- Melodex default remains `MELODEX_TANSEN_PROVIDER=local`. Remote is opt-in.

Tansen is **not** the product default generator. Do not change `legalHold` or `default_create_song_uses_tansen()`.

## Prerequisites

- Docker Desktop (daemon running)
- [`flyctl`](https://fly.io/docs/flyctl/install/) installed and `fly auth login`
- Frozen v2 files on disk (paths above)
- A long random `TANSEN_API_KEY` (do not commit it)

## Docker build (local)

From `training/`:

```bash
docker build -f inference/Dockerfile -t melodex-tansen-infer:v2 .
```

## Local container verification

```bash
docker run --rm -p 8000:8000 \
  -e TANSEN_API_KEY=local-dev-key \
  -e TANSEN_DEVICE=cpu \
  -e TANSEN_CKPT=/models/tansen-1.0.0.safetensors \
  -v "$PWD/outputs/tansen/exp_real_v2_local_pitch:/models:ro" \
  melodex-tansen-infer:v2
```

Health / ready:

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

Expect `ok`, `generationId`, `generationStatus`, `modelVersion`, `tesVersion`, `document`, `metrics`. Repeat once more for two sequential requests.

Auth failure (expect 401, `document: null`):

```bash
curl -sS -o /dev/stderr -w '%{http_code}\n' http://127.0.0.1:8000/v1/generate \
  -H 'content-type: application/json' \
  -d '{"productionPlan":{"schemaVersion":"1.0.0","genre":"lofi","mood":"chill","tempoBpm":85,"key":"A minor","bars":8}}'
```

Unsupported model (expect 400 `unsupported_model`, `document: null`):

```bash
curl -sS http://127.0.0.1:8000/v1/generate \
  -H 'content-type: application/json' \
  -H 'x-api-key: local-dev-key' \
  -d '{"productionPlan":{"schemaVersion":"1.0.0","genre":"lofi","mood":"chill","tempoBpm":85,"key":"A minor","bars":8},"modelVersion":"9.9.9"}'
```

## Fly deployment

From `training/` (this directory contains `fly.toml`):

```bash
fly auth whoami
fly apps create melodex-tansen-infer
fly volumes create tansen_models --size 1 --region iad --yes
fly secrets set \
  TANSEN_API_KEY='replace-with-a-long-random-secret' \
  TANSEN_CKPT=/models/tansen-1.0.0.safetensors
fly deploy
```

Upload **only** the frozen v2 files onto the volume (after the machine exists):

```bash
fly ssh sftp shell
# in the sftp prompt:
# mkdir /models
# put outputs/tansen/exp_real_v2_local_pitch/tansen-1.0.0.safetensors /models/tansen-1.0.0.safetensors
# put outputs/tansen/exp_real_v2_local_pitch/tansen_meta.json /models/tansen_meta.json
```

If SFTP cannot see the local `outputs/` path, copy from the repo root with `fly ssh sftp`:

```bash
cd outputs/tansen/exp_real_v2_local_pitch
fly ssh sftp put tansen-1.0.0.safetensors /models/tansen-1.0.0.safetensors -a melodex-tansen-infer
fly ssh sftp put tansen_meta.json /models/tansen_meta.json -a melodex-tansen-infer
```

Then restart so the process loads the files:

```bash
fly machines restart -a melodex-tansen-infer
```

VM size is 2 shared vCPU / 4096 MB, one machine, `TANSEN_MAX_INFLIGHT=1`. HTTPS is Fly's `force_https`.

## Secret configuration

| Name | Where | Value |
|---|---|---|
| `TANSEN_API_KEY` | `fly secrets set` | random secret, never git |
| `TANSEN_CKPT` | `fly secrets set` | `/models/tansen-1.0.0.safetensors` |
| `TANSEN_DEVICE` | `fly.toml` `[env]` | `cpu` |

## Health / ready (after deploy)

Replace `APP` with the real hostname from `fly status` (do not invent it):

```bash
curl -sS https://APP.fly.dev/health
curl -sS https://APP.fly.dev/ready
```

`/ready` should report `modelVersion` `1.1.0-local-pitch`, `tesVersion` `1.0.0`, `device` `cpu`. It must **not** include a filesystem checkpoint path.

## Melodex (remote opt-in; default stays local)

Default:

```bash
export MELODEX_TANSEN_PROVIDER=local
```

Remote (restart Electron after setting):

```bash
export MELODEX_TANSEN_PROVIDER=remote
export MELODEX_TANSEN_API_URL=https://APP.fly.dev
export MELODEX_TANSEN_API_KEY='the-same-secret-as-TANSEN_API_KEY'
```

## Rollback

```bash
fly releases -a melodex-tansen-infer
fly releases rollback -a melodex-tansen-infer
```

Or scale to zero without destroying the volume:

```bash
fly scale count 0 -a melodex-tansen-infer
```

## Shutdown

```bash
fly scale count 0 -a melodex-tansen-infer
# or permanently:
# fly apps destroy melodex-tansen-infer
```

Destroying the app deletes the machine. Destroy the volume only if you intend to remove the private weights from Fly.
