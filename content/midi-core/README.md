# MIDI Core content pack

Build locally (not shipped inside Electron extraResources):

```bash
npm run content:build-midi-core
```

Outputs `content/midi-core/v1/manifest.json`, `clips/**/*.mid`, `pack.zip`, and `pack.sha256`.

Upload with `npx vite-node scripts/upload-midi-core-pack.ts` after setting `MELODEX_CONTENT_UPLOAD_BASE_URL`. Point melodex-web at the public origin via `MELODEX_CONTENT_BASE_URL` and publish the zip SHA-256 as `MELODEX_MIDI_CORE_SHA256`.
