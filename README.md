# Melodex Studio

> **The AI-Native Music Operating System.**  
> Effortlessly transform ideas into full-scale musical compositions with the power of generative AI and a professional DAW-grade interface.

[![License: MIT](https://img.shields.io/badge/License-MIT-yellow.svg)](https://opensource.org/licenses/MIT)
[![React 19](https://img.shields.io/badge/React-19-61DAFB?logo=react&logoColor=white)](https://react.dev/)
[![Electron](https://img.shields.io/badge/Electron-Latest-47848F?logo=electron&logoColor=white)](https://www.electronjs.org/)
[![Tailwind CSS 4](https://img.shields.io/badge/Tailwind-4.0-38B2AC?logo=tailwind-css&logoColor=white)](https://tailwindcss.com/)

---

## Overview

Melodex Studio is a high-performance desktop workstation designed for the next generation of music producers. By blending the precision of a Digital Audio Workstation (DAW) with the creative flexibility of Large Language Models, Melodex allows you to "chat" your music into existence.

### Why Melodex?
- **AI-First Workflow**: Don't start from a blank screen. Use prompt-to-MIDI generation to kickstart your creative process.
- **Desktop Native**: Built with Electron for maximum performance, offline capability, and deep OS integration.
- **Modern Stack**: Leverages React 19, TypeScript, and Tailwind CSS 4 for a smooth, lag-free UI.

---

## Key Features

| Feature | Description |
| :--- | :--- |
| **Narrative Production** | AI Copilot chat panel to generate clips, structure tracks, and perform surgical edits via natural language. |
| **Pro Timeline** | Bar-grid timeline with clip move, resize, split, duplicate, copy/cut/paste and multi-select. |
| **Piano Roll & Drum Grid** | Full interactive MIDI note editor with velocity editing, quantize, transpose, and draw tools. |
| **Mixer + FX** | Per-track gain, pan, solo/mute, insert effects (reverb, delay, EQ, compressor, chorus, distortion), and master fader. |
| **Metronome & Count-in** | Scheduled click track with optional one-bar count-in before playback. |
| **AI Copilot Tools** | Scoped MIDI regeneration, clip/note editing, section management, and mixer control — all available to the AI. |
| **Plugin System** | VST3/AU plugin host architecture (sidecar pattern) with scan, load, and parameter control IPC. |
| **Native Shell** | Secure project management (New, Open, Save) with `.musicproj` file support and undo/redo. |
| **Stem Export** | Export full mix or individual stems as WAV/MP3. |

---

## Technology Stack

- **Core**: [Electron](https://www.electronjs.org/) + React 19 + TypeScript
- **Audio**: [Tone.js](https://tonejs.github.io/) + Web Audio API (soundfont playback, FX, metering)
- **Styling**: [Tailwind CSS 4](https://tailwindcss.com/) + Shadcn/UI + Radix UI
- **State**: [Zustand](https://github.com/pmndrs/zustand) (Persistent Layouts & App State)
- **AI**: Anthropic Claude (structured tool-use Copilot) + modular `core-music` generation engine
- **Icons**: [Lucide React](https://lucide.dev/)
- **Build**: [Vite](https://vitejs.dev/) + `electron-vite`
- **Test**: [Vitest](https://vitest.dev/)

---

## Getting Started

### Prerequisites
- [Node.js](https://nodejs.org/) (v18+)
- `npm` or `yarn`

### Installation
 
1. **Clone the repository**
   ```bash
   git clone https://github.com/Supsource/Melodex.git
   cd Melodex
   ```

2. **Install dependencies**
   ```bash
   npm install
   ```

3. **Launch the development environment**
   ```bash
   npm run electron:dev
   ```

---

## Project Architecture

```text
flows/
├── electron/           # Main process, lifecycle & preload bridge
├── src/
│   ├── renderer/       # React UI (Timeline, Chat, Tracks)
│   ├── services/       # Audio engines, AI connectors & project logic
│   └── common/         # Shared types and constants
├── public/             # Static assets
└── electron.vite.config.ts
```

---

## Roadmap

- [x] **WebAudio / Tone.js Playback**: Real-time soundfont-based playback with per-track instruments.
- [x] **Piano Roll Editor**: Full interactive MIDI note editing (no longer view-only).
- [x] **AI Copilot Parity**: Unified mutation layer so AI and manual edits share the same pipeline.
- [x] **Scoped AI Edits**: Bounded MIDI generation — edit specific tracks/sections without full regeneration.
- [x] **Mixer & Master Fader**: Per-track FX chains, master bus with soft clipper, and master volume control.
- [x] **Metronome & Count-in**: Transport click track with count-in support.
- [x] **Timeline Clipboard**: Cmd/Ctrl+C/X/V for timeline clip operations.
- [ ] **VST/AU Plugin Host**: Native sidecar for loading third-party instruments and effects (architecture defined, sidecar build pending).
- [ ] **MIDI & Audio Recording**: Record from MIDI controllers and microphones.
- [ ] **Automation Lanes**: Visual parameter automation editing.
- [ ] **Multi-Model Support**: Swap between different AI generation backends.
- [ ] **Collaborative Sessions**: Real-time project sharing.

---

## Contributing

We love contributions! Whether it's a bug report, a feature request, or a pull request, we welcome all help to make Melodex the best AI music tool in the world.

1. Fork the Project
2. Create your Feature Branch (`git checkout -b feature/AmazingFeature`)
3. Commit your Changes (`git commit -m 'Add some AmazingFeature'`)
4. Push to the Branch (`git push origin feature/AmazingFeature`)
5. Open a Pull Request

---

## License

Distributed under the MIT License. See `LICENSE` for more information.

Built with ❤️ by the **Melodex Studio Team**.
