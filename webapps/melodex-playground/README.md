# Melodex Playground

Browser playground for a short, editable Melodex idea. This is not the desktop DAW.

- Prompt → Go meters + AI plan → TypeScript `core-music` compose → `MusicProject` JSON
- Browser playback (native AudioContext + SpessaSynth AudioWorklet + MuseScore_General.sf3, started from the Play click)
- Edits regenerate from PatchEngine + stored `coreMusicIntent` (no Mix Brain / `projectComposer`)
- Free usage via existing Studio meters; 402 sends people to [download Studio](https://www.melodexstudio.com/download)

## Local

```bash
cp .env.example .env
# Same NEXT_PUBLIC_SUPABASE_* as melodex-web
# MELODEX_API_URL=http://127.0.0.1:18080
npm install
npm run dev
```

Open http://localhost:3002

The Go control plane must be running (`cd backend && PORT=18080 go run ./cmd/api`). Add `http://localhost:3002/auth/callback` to Supabase Auth redirect URLs.

Optional: `NEXT_PUBLIC_SOUNDFONT_URL` for a hosted GM bank. Otherwise `/api/soundfont` streams `assets/soundfonts/MuseScore_General.sf3` (not bundled into JS).

## Compose boundary

The BFF deep-imports `SongGenerator` / `adapter` / `PatchEngine` / `interpretPrompt`. It does **not** import `executeAIPlan`, `generateProjectMidi`, or `generationService.ts` (those pull Mix Brain → Tone into the server).

Product loop: `POST /api/playground/generate` (reserve → interpret → compose → complete/fail).
Verification: `POST /api/playground/interpret`, `POST /api/playground/compose`.

## Production

New Vercel project, root `webapps/melodex-playground`, domain `playground.melodexstudio.com`.

- `MELODEX_API_URL=https://api.melodexstudio.com`
- `NEXT_PUBLIC_SITE_URL=https://playground.melodexstudio.com`
- Optional `NEXT_PUBLIC_SOUNDFONT_URL` for the 38MB GM bank (otherwise `/api/soundfont` streams `assets/soundfonts/MuseScore_General.sf3`)
