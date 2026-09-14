# Melodex Studio v1.0.2 desktop release

This is the production packaging checklist for the public macOS and Windows desktop build. It does **not** claim the installer is fully validated until someone has installed the artifacts **outside this repository** and walked the core flow below.

## What this release ships

- Version **1.0.2**
- macOS **Apple Silicon (arm64)** DMG + ZIP
- Windows **x64** NSIS installer
- Bundled `MuseScore_General.sf3`, one-shot samples, impulse responses, synth presets, app icons
- Prompt → generate via Cloud AI (logged-in packaged app → `https://api.melodexstudio.com/v1/ai/chat/completions`) plus local compose
- WAV 24-bit master and stem export (JavaScript encoder)
- Attached library MIDI hydration: planner `replaceNotes` without notes is filled from the attached clip before compile (for example Breakbeat + “use this instead of trap kit”)

## What this release does not ship

- `.env` files or AIRouter / Tansen / Anthropic / Gemini / OpenAI keys
- `ffmpeg-static` (no MP3, FLAC, or loudnorm in the installed app)
- Python, local Tansen checkpoints, remix/Demucs, JUCE VST hosting
- Intel Mac, universal Mac, Windows portable, Windows ZIP, auto-update

Development (`npm run dev`) still loads `.env` from the repo and can use host `ffmpeg-static` for MP3/FLAC/loudnorm, and can call AIRouter directly with a local `AIROUTER_API_KEY`.

Packaged Cloud AI requires the production Go API to be deployed with **server-only** `AIROUTER_API_KEY` (and optional `AIROUTER_BASE_URL`). The installer must not contain that key. This patch does not change the Cloud AI proxy transport.

## Build (from a clean checkout)

```bash
git status --short   # should be empty for a release candidate
npm ci
npm test
npm run build
```

### macOS Apple Silicon

On an arm64 Mac:

```bash
npm run package:mac
```

Artifacts land in `release/`:

- `Melodex Studio-1.0.2-arm64.dmg`
- `Melodex Studio-1.0.2-arm64-mac.zip`

Do not claim Intel Mac support from this command.

### Windows x64

On a Windows x64 machine (preferred):

```bash
npm run package:win
```

Artifact: NSIS installer under `release/` (name includes `1.0.2` and `x64`).

Cross-packing Windows from macOS is unsupported for this release.

## Installer checks (required before calling the release validated)

Install the DMG/NSIS **without** the git repo present (copy the artifact to another folder/user account).

1. Launch Melodex Studio.
2. Confirm the in-app version is **1.0.2**.
3. Confirm login against production (`https://www.melodexstudio.com` / `https://api.melodexstudio.com`).
4. Sign in, submit a create-song prompt, and confirm MIDI appears on the timeline (Cloud AI, not a silent deterministic substitute).
5. Play back using the bundled SoundFont.
6. Edit the timeline (move/resize a clip) and confirm Copilot/planner still talk to Cloud AI.
7. Attach a library MIDI clip (for example Breakbeat), ask to use it instead of Trap Kit, and confirm the attached notes apply.
8. Export **WAV** stems and stereo mix. Confirm files exist. MP3/FLAC must be hidden or disabled.
9. Save a `.musicproj`, quit, reopen it.
10. Confirm `Melodex Studio.app/Contents/Resources/` (macOS) or the install `resources` folder (Windows) contains **no** `.env`.
11. Confirm Copilot works while signed in. Signed out, Cloud AI errors ask the user to sign in (no “not included” copy).
12. Confirm Mixer **Plug** is disabled.

## Signing and notarization (future — not implemented in v1.0.2)

No Apple Developer ID or Windows Authenticode certificates are configured. v1.0.2 sets `build.mac.identity` to `null` so electron-builder will not attempt to sign. Do not distribute Gatekeeper-clean or SmartScreen-trusted builds until certificates exist.

When certificates are available:

### macOS (electron-builder)

Environment:

- `CSC_LINK` — Developer ID Application `.p12` (or keychain identity)
- `CSC_KEY_PASSWORD`
- `APPLE_ID`
- `APPLE_APP_SPECIFIC_PASSWORD`
- `APPLE_TEAM_ID`

Then add (do not invent values now):

- `mac.hardenedRuntime: true`
- `mac.gatekeeperAssess: false`
- `mac.entitlements` / `entitlementsInherit` plist with `com.apple.security.cs.allow-unsigned-executable-memory` only if Electron requires it after testing
- `afterSign` notarize via `@electron/notarize`

Until then, users may see an unidentified-developer warning on first launch.

### Windows

- `CSC_LINK` — Authenticode `.pfx`
- `CSC_KEY_PASSWORD`

NSIS signing is then handled by electron-builder. Without it, SmartScreen will warn.

## License note (FFmpeg)

v1.0.2 does **not** bundle FFmpeg, so there is no GPL-3 `ffmpeg-static` obligation in the installer. WAV export is encoded in-process. The main process resolves `ffmpeg-static` lazily so omitting that package from the installer does not crash launch.
