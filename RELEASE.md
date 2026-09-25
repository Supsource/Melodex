# Melodex Studio v1.1.0 desktop release

This is the production packaging checklist for the public macOS and Windows desktop build. It does **not** claim the installer is fully validated until someone has installed the artifacts **outside this repository** and walked the core flow below.

## What this release ships

- Version **1.1.0**
- macOS **Apple Silicon (arm64)** DMG + ZIP
- Windows **x64** NSIS installer and portable ZIP
- Bundled `MuseScore_General.sf3`, one-shot samples, impulse responses, synth presets, app icons
- Prompt → generate via Cloud AI (logged-in packaged app → `https://api.melodexstudio.com/v1/ai/chat/completions`) plus local compose
- WAV 24-bit master and stem export (JavaScript encoder)
- Attached library MIDI hydration: planner `replaceNotes` without notes is filled from the attached clip before compile (for example Breakbeat + “use this instead of trap kit”)

## What this release does not ship

- `.env` files or AIRouter / Tansen / Anthropic / Gemini / OpenAI keys
- `ffmpeg-static` (no MP3, FLAC, or loudnorm in the installed app)
- Python, local Tansen checkpoints, remix/Demucs, JUCE VST hosting
- Intel Mac, universal Mac
- Forced or silent auto-install (the in-app banner downloads only after Update, and relaunches only after Restart)

Development (`npm run dev`) still loads `.env` from the repo and can use host `ffmpeg-static` for MP3/FLAC/loudnorm, and can call AIRouter directly with a local `AIROUTER_API_KEY`.
The unpackaged app does not check for updates. Packaged builds read `desktop/updates/latest-mac.yml` (macOS ZIP) and `latest.yml` (Windows NSIS) from the content bucket. After `npm run package:mac` / `package:win`, `npm run content:upload-desktop-release` publishes those yml/blockmap files alongside the versioned website installers. macOS Restart needs Developer ID signing and notarization; ad-hoc signatures will not apply the update.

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

- `Melodex Studio-1.1.0-arm64.dmg`
- `Melodex Studio-1.1.0-arm64-mac.zip`

Do not claim Intel Mac support from this command.

### Windows x64

On a Windows x64 machine (preferred):

```bash
npm run package:win
```

Artifacts under `release/`:

- `Melodex Studio Setup 1.1.0.exe` (NSIS)
- `Melodex Studio-1.1.0-win.zip` (portable)

Cross-packing Windows from macOS uses electron-builder’s cached Wine/NSIS toolchain.

## Installer checks (required before calling the release validated)

Install the DMG/NSIS **without** the git repo present (copy the artifact to another folder/user account).

1. Launch Melodex Studio.
2. Confirm the in-app version is **1.1.0**.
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

## Signing and notarization

**Never set `build.mac.identity` to `null`.** That skips bundle signing. Apple Silicon Electron binaries still carry an ld64 linker-signed ad-hoc Mach-O signature, but packaging removes `Contents/_CodeSignature/CodeResources`. Gatekeeper then reports `code has no resources but signature indicates they must be present` and Finder shows **“is damaged and can’t be opened”** — not an unidentified-developer warning.

This tree omits `mac.identity`. On arm64, electron-builder falls back to an ad-hoc **bundle** signature (sealed resources). `afterSign` (`scripts/afterMacSign.cjs`) fails the build if `CodeResources` is missing or `codesign --verify --deep --strict` fails.

- `mac.hardenedRuntime: true`
- `mac.gatekeeperAssess: false` (do not fail the packager on `spctl`; ad-hoc is not notarized)
- `mac.entitlements` / `entitlementsInherit`: `build/entitlements.mac.plist`

A quarantined ad-hoc app is structurally valid. It is **not** Gatekeeper-clean. Download → double-click without a warning still requires:

- `CSC_LINK` / keychain **Developer ID Application** (not Apple Development)
- `APPLE_ID`, `APPLE_APP_SPECIFIC_PASSWORD`, `APPLE_TEAM_ID`
- notarize via electron-builder / `@electron/notarize`, then staple

Do not ship another Mac build with `identity: null`.

### Windows

- `CSC_LINK` — Authenticode `.pfx`
- `CSC_KEY_PASSWORD`

NSIS signing is then handled by electron-builder. Without it, SmartScreen will warn.

## License note (FFmpeg)

v1.1.0 does **not** bundle FFmpeg, so there is no GPL-3 `ffmpeg-static` obligation in the installer. WAV export is encoded in-process. The main process resolves `ffmpeg-static` lazily so omitting that package from the installer does not crash launch.
