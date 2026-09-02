<p align="center">
  <img src="../../assets/images/icon.png" alt="Melodex Studio" width="220" />
</p>

# Tansen inference (CPU)

Tansen v2 (`1.1.0-local-pitch`) HTTP serving. Local development default remains the Electron sidecar.

Weights are **not** stored in git. Mount `tansen-1.0.0.safetensors` + `tansen_meta.json` at runtime.

## Local server

```bash
cd training
source .venv/bin/activate
pip install -e ".[serve]"

export TANSEN_API_KEY=local-dev-key
export TANSEN_DEVICE=cpu
export TANSEN_CKPT="$PWD/outputs/tansen/exp_real_v2_local_pitch/tansen-1.0.0.safetensors"

python tools/serve_tansen.py --host 127.0.0.1 --port 8000
```

Health: `GET http://127.0.0.1:8000/health`  
Ready: `GET http://127.0.0.1:8000/ready`

## Melodex

Default remains the local Python sidecar. Remote is **opt-in only**. Never commit `MELODEX_TANSEN_API_KEY`.

Default (sidecar):

```bash
export MELODEX_TANSEN_PROVIDER=local
```

Production HTTPS (operator `.env` or process env; restart Electron after changing):

```bash
export MELODEX_TANSEN_PROVIDER=remote
export MELODEX_TANSEN_API_URL=https://tansen.melodexstudio.com
export MELODEX_TANSEN_API_KEY='<your-key>'
```

- Development: repo-root `.env` (gitignored), loaded by Electron before the Tansen provider is created.
- Packaged app: `resources/.env` (`process.resourcesPath`). Do not bake the API key into source or a shared installer; put the secret only in that file on the machine that should call remote Tansen.

Local HTTP (same machine, not public):

```bash
export MELODEX_TANSEN_PROVIDER=remote
export MELODEX_TANSEN_API_URL=http://127.0.0.1:8000
export MELODEX_TANSEN_API_KEY=local-dev-key
```

Tansen is **not** the product default generator. `legalHold=true`, `defaultGeneratorAllowed=false`.

Serving/ops notes: [DEPLOY.md](DEPLOY.md).

## Bench

```bash
python tools/bench_tansen_inference.py --ckpt outputs/tansen/exp_real_v2_local_pitch/tansen-1.0.0.safetensors
```
