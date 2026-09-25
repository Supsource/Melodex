# Melodex Go API

Control-plane API for identity, Dodo subscriptions, entitlements, AI usage meters, generation jobs, and project metadata.

Local ports in this repo:

- **Adminer** = `:8080`
- **Go API** = `:18080`

Electron and melodex-web keep their existing Supabase auth flows. They send `Authorization: Bearer <access_token>` to this API for entitlements, usage, generations, and project metadata. PKCE exchange/refresh and Dodo checkout stay on melodex-web. Production Dodo webhooks stay on Next.js until an explicit dashboard cutover.

## Local setup

```bash
cd backend
cp .env.example .env
# Set SUPABASE_URL and DATABASE_URL
go run ./cmd/migrate
PORT=18080 go run ./cmd/api
```

Optional: `MELODEX_AUTO_MIGRATE=1` applies SQL on API boot.

```bash
curl -sS http://127.0.0.1:18080/health
curl -sS http://127.0.0.1:18080/ready
curl -sS -H "Authorization: Bearer $SUPABASE_ACCESS_TOKEN" http://127.0.0.1:18080/v1/me
```

Do not commit `.env`, tokens, or secrets.

## Environment

| Variable | Required | Notes |
|---|---|---|
| `PORT` | no | Local default in `.env.example` is `18080` |
| `HTTP_ADDR` | no | Overrides bind address |
| `SUPABASE_URL` | yes | JWT issuer + JWKS |
| `SUPABASE_JWT_SECRET` | no | HS256 fallback only |
| `DATABASE_URL` | yes | Postgres (session pooler or direct, `sslmode=require` on Supabase) |
| `CORS_ORIGINS` | no | Default `http://localhost:3000` |
| `DODO_PAYMENTS_API_KEY` | checkout/portal | Server only |
| `DODO_PAYMENTS_WEBHOOK_KEY` | webhooks | Server only |
| `DODO_PAYMENTS_ENVIRONMENT` | no | `test_mode` or `live_mode` |
| `DODO_PRODUCT_HOBBY_MONTHLY` | checkout | Same as melodex-web |
| `DODO_PRODUCT_CREATOR_MONTHLY` | checkout | Same as melodex-web |
| `DODO_PRODUCT_PRODUCER_MONTHLY` | checkout | Producer plan product id. `DODO_PRODUCT_LABEL_MONTHLY` is still accepted as a legacy alias. |
| `DODO_RETURN_BASE_URL` | no | Default `http://localhost:3000` |
| `MELODEX_TANSEN_API_URL` | remote gen | Server only |
| `MELODEX_TANSEN_API_KEY` | remote gen | Server only; never ship to Electron |
| `AIROUTER_API_KEY` | packaged Cloud AI | Server only; never ship to Electron or the installer |
| `AIROUTER_BASE_URL` | no | Default `https://api.airouter.in/v1` |
| `OPENROUTER_API_KEY` | Lyria instrument gen | Server only; never ship to Electron |
| `OPENROUTER_BASE_URL` | no | Default `https://openrouter.ai/api/v1` |
| `OPENROUTER_LYRIA_MODEL` | no | Default `google/lyria-3-pro-preview` |
| `OPENROUTER_LYRIA_TIMEOUT_MS` | no | Default `240000` |
| `MIRELO_API_KEY` | instrument MIDI transcription | Server only; never ship to Electron |
| `MIRELO_BASE_URL` | no | Default `https://api.mirelo.ai` |
| `MIRELO_MAX_TRANSCRIPTION_SECONDS` | no | Default `60`; Go refuses longer audio |
| `MIRELO_POLL_INTERVAL_MS` | no | Default `1500`, clamped to 1000–2000 |
| `MIRELO_POLL_TIMEOUT_MS` | no | Default `300000` (5 minutes) |
| `MELODEX_AUTO_MIGRATE` | no | `1` to apply SQL on boot |

Never set `SUPABASE_SERVICE_ROLE_KEY` on this service.

## Database migrations

SQL lives in `backend/migrations/` (local) and is mirrored for Supabase at `webapps/melodex-web/supabase/migrations/20260904_control_plane.sql`.

Existing Dodo tables (`billing_customers`, `subscriptions`, `user_entitlements`, `billing_events`) are reused. New tables: `plans`, `credit_accounts`, `credit_transactions`, `usage_events`, `generation_jobs`, `projects`. `subscriptions.current_period_start` is additive.

```bash
go run ./cmd/migrate
```

Monthly credit allowances on `plans` (hobby 50 / creator 250 / label 1000) come from current marketing copy; Dodo product IDs stay in env, matching melodex-web.

## API overview

Unauthenticated: `GET /health`, `GET /ready`  
Webhook (Dodo signature): `POST /v1/webhooks/dodo`  
JWT: `GET /v1/me`, `/v1/me/entitlements`, `/v1/me/credits`, `/v1/me/usage`  
Billing: `POST /v1/billing/checkout`, `POST /v1/billing/portal`  
Jobs: `POST /v1/generations`, `GET /v1/generations/{id}`, `POST .../complete`, `POST .../fail`  
Cloud AI proxy: `POST /v1/ai/chat/completions` (JWT required; server holds `AIROUTER_API_KEY`; OpenAI-compatible + SSE)  
Lyria instrument audio: `POST /v1/ai/instruments/generate` (JWT required; server holds `OPENROUTER_API_KEY`; returns audio bytes)  
Instrument MIDI transcription: `POST /v1/ai/instruments/transcribe` (JWT required; server holds `MIRELO_API_KEY`; duration-capped Audio-to-MIDI Pro; returns notes or `midiFailed` without vendor payloads)  
Projects (metadata only): `/v1/projects`

Identity is JWT `sub`. Clients cannot set plan, usage limits, or subscription status.

## AI usage meters

Two independent meters: **generation** and **edit**. One user prompt = one unit on one meter. Limits come from the `plans` table.

Free is a UTC calendar month (10 generations / 30 edits, no rollover). Paid periods follow Dodo. Melodex Studio stays usable at 0 AI.

`sync_ai_usage_period` is the only grant path. Next.js persist and Go both derive the effective plan and period, then call that function. Callers do not pass counts. Idempotency keys are built in SQL:

- Paid: `usage_period:{userId}:{planId}:{subscriptionId}:{periodEnd}`
- Free: `usage_period:{userId}:free:cal:{YYYY-MM}`

`POST /v1/generations` classifies the prompt + track types on the server, then reserves one unit. Desktop still runs local generation, then `complete` (commit + usage event) or `fail` (release, no usage event). Client `kind` / meter fields are ignored.

Packaged Electron sends Copilot/planner/interpreter chat to `POST /v1/ai/chat/completions` with the same Supabase access token. This API injects `AIROUTER_API_KEY` and forwards to AIRouter. The proxy does **not** reserve credits; reuse `/v1/generations`. Production must set `AIROUTER_API_KEY` on the Go host (dashboard secret). Never put that key in Electron, `.env` extraResources, or the installer.

## Dodo webhook cutover (production)

Today melodex-web `POST /api/webhooks/dodo` is the live writer. This Go endpoint is implemented for testing.

**Do not point Dodo at both URLs.** Dual writers will race on `subscriptions` / `user_entitlements`.

Cutover:

1. Run Go API with the same `DATABASE_URL` and Dodo env as melodex-web.
2. In Dodo dashboard, add the Go URL on staging and replay events.
3. Switch the production webhook URL to `https://<go-host>/v1/webhooks/dodo`.
4. Leave Next.js route in place as a 410/proxy or unused fallback; do not delete until Go is confirmed.
5. Rollback: switch the Dodo URL back to melodex-web.

## Tests

```bash
cd backend
go test ./...
go vet ./...
```

Set `TEST_DATABASE_URL` (or `DATABASE_URL`) to run Postgres integration tests. Tests do not call production Dodo, Tansen, or Supabase Auth.

## Docker

```bash
docker build -t melodex-api ./backend
docker run --rm -p 18080:8080 \
  -e PORT=8080 \
  -e SUPABASE_URL -e DATABASE_URL \
  melodex-api
```

Do not copy `.env` into the image. Do not change `render.yaml` (Tansen). Deploy Go as a separate service when ready.
