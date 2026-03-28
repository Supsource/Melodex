# AI Music OS

AI Music OS is a modern Electron + React + TypeScript desktop scaffold for an AI-native music production environment. This starter gives you a secure Electron foundation, a polished three-panel DAW-style shell, and room to expand into project management, MIDI generation, playback, and export workflows.

## Stack

- Electron + `electron-vite`
- React 19 + TypeScript (strict)
- Tailwind CSS 4
- shadcn/ui conventions + Radix primitives
- Zustand for UI state
- Lucide React icons
- Secure `contextBridge` preload API

## Features In This Initial Scaffold

- Cross-platform Electron app shell for macOS, Windows, and Linux
- Native `File` menu with:
  - `New Project`
  - `Open Project`
  - `Save Project`
  - `Export Stems`
- Secure preload bridge exposed as `window.aiMusicOS`
- Resizable three-panel layout with persisted panel sizing
- Premium dark DAW-inspired styling
- Left AI chat panel
- Center timeline placeholder with bar grid and welcome state
- Right track manager / inspector placeholder

## Folder Structure

```text
flows/
├── src/
│   ├── main/
│   ├── preload/
│   ├── renderer/
│   │   ├── components/
│   │   ├── hooks/
│   │   └── lib/
│   ├── common/
│   └── services/
├── electron.vite.config.ts
├── vite.config.ts
├── tailwind.config.ts
├── package.json
├── tsconfig.json
└── README.md
```

## Getting Started

Install dependencies:

```bash
npm install
```

Start the desktop app in development:

```bash
npm run dev
```

## Available Scripts

- `npm run dev` starts the Electron + Vite development workflow
- `npm run build` runs strict type-checking and creates production builds
- `npm run preview` previews the production Electron app
- `npm run typecheck` runs TypeScript in no-emit mode
- `npm run package` packages the current platform with Electron Builder
- `npm run package:mac` packages for macOS
- `npm run package:win` packages for Windows
- `npm run package:linux` packages for Linux

## Architecture Notes

- `src/main/` owns native Electron lifecycle, window creation, menus, and IPC handlers.
- `src/preload/` exposes a narrow, typed bridge to the renderer through `contextBridge`.
- `src/common/` holds shared types used by main, preload, and renderer.
- `src/services/` is the expansion seam for `.musicproj`, audio, AI, and export logic.
- `src/renderer/` contains the React UI shell and UI state.

## Next Steps

- Wire the chat panel into a structured AI action pipeline
- Define the `.musicproj` format and persistence layer
- Add transport controls and real timeline clips
- Introduce WebAudio / Tone.js playback
- Connect export flows to actual audio rendering
