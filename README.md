<div align="center">

<img src="assets/images/icon.png" alt="Melodex Studio" width="220" />

# 🎹 Melodex Studio

### The AI-Native Music Operating System

Transform ideas into full-scale musical compositions — powered by generative AI, wrapped in a professional DAW-grade interface.

[![License: MIT](https://img.shields.io/badge/License-MIT-yellow.svg)](https://opensource.org/licenses/MIT)
[![React 19](https://img.shields.io/badge/React-19-61DAFB?logo=react&logoColor=white)](https://react.dev/)
[![Electron](https://img.shields.io/badge/Electron-Latest-47848F?logo=electron&logoColor=white)](https://www.electronjs.org/)
[![Tailwind CSS 4](https://img.shields.io/badge/Tailwind-4.0-38B2AC?logo=tailwind-css&logoColor=white)](https://tailwindcss.com/)
[![TypeScript](https://img.shields.io/badge/TypeScript-Strict-3178C6?logo=typescript&logoColor=white)](https://www.typescriptlang.org/)

[Getting Started](#-getting-started) • [Features](#-key-features) • [Architecture](#-project-architecture) • [Roadmap](#-roadmap) • [Contributing](#-contributing)

</div>

---

## 📖 Overview

**Melodex Studio** is a high-performance desktop workstation built for the next generation of music producers. It blends the precision of a traditional **Digital Audio Workstation (DAW)** with the creative flexibility of **Large Language Models** — letting you "chat" your music into existence.

<table>
<tr>
<td width="33%" valign="top">

### 🤖 AI-First Workflow
Skip the blank screen. Use prompt-to-MIDI generation to kickstart every session, then refine with natural language.

</td>
<td width="33%" valign="top">

### 🖥️ Desktop Native
Built with Electron for maximum performance, full offline capability, and deep OS integration.

</td>
<td width="33%" valign="top">

### ⚡ Modern Stack
React 19, TypeScript, and Tailwind CSS 4 power a smooth, lag-free interface.

</td>
</tr>
</table>

---

## ✨ Key Features

| Feature | Description |
| :-- | :-- |
| 🗣️ **Narrative Production** | AI Copilot chat panel to generate clips, structure tracks, and perform surgical edits via natural language |
| 🎚️ **Pro Timeline** | Bar-grid timeline with clip move, resize, split, duplicate, and copy/cut/paste multi-select |
| 🎹 **Piano Roll & Drum Grid** | Full interactive MIDI note editor — velocity editing, quantize, transpose, and draw tools |
| 🎛️ **Mixer + FX** | Per-track gain, pan, solo/mute, insert effects (reverb, delay, EQ, compressor, chorus, distortion), and master fader |
| ⏱️ **Metronome & Count-in** | Scheduled click track with optional one-bar count-in before playback |
| 🧠 **AI Copilot Tools** | Scoped MIDI regeneration, clip/note editing, section management, and mixer control — all exposed to the AI |
| 🔌 **Plugin System** | VST3/AU plugin host architecture (sidecar pattern) with scan, load, and parameter control IPC |
| 💾 **Native Shell** | Secure project management (New, Open, Save) with `.musicproj` file support and undo/redo |
| 🎧 **Stem Export** | Export full mix or individual stems as WAV/MP3 |

---

## 🛠️ Technology Stack

<table>
<tr><td><b>Core</b></td><td><a href="https://www.electronjs.org/">Electron</a> + React 19 + TypeScript</td></tr>
<tr><td><b>Audio</b></td><td><a href="https://tonejs.github.io/">Tone.js</a> + Web Audio API (soundfont playback, FX, metering)</td></tr>
<tr><td><b>Styling</b></td><td><a href="https://tailwindcss.com/">Tailwind CSS 4</a> + Shadcn/UI + Radix UI</td></tr>
<tr><td><b>State</b></td><td><a href="https://github.com/pmndrs/zustand">Zustand</a> (persistent layouts & app state)</td></tr>
<tr><td><b>AI</b></td><td>Anthropic Claude (structured tool-use Copilot) + modular <code>core-music</code> generation engine</td></tr>
<tr><td><b>Icons</b></td><td><a href="https://lucide.dev/">Lucide React</a></td></tr>
<tr><td><b>Build</b></td><td><a href="https://vitejs.dev/">Vite</a> + <code>electron-vite</code></td></tr>
<tr><td><b>Test</b></td><td><a href="https://vitest.dev/">Vitest</a></td></tr>
</table>

---

## 🚀 Getting Started

### Prerequisites
- [Node.js](https://nodejs.org/) v18+
- `npm` or `yarn`

### Installation

```bash
# 1. Clone the repository
git clone https://github.com/Supsource/Melodex.git
cd Melodex

# 2. Install dependencies
npm install

# 3. Launch the development environment
npm run electron:dev
```

---

## 🏗️ Project Architecture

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

## 🤝 Contributing

We love contributions! Whether it's a bug report, a feature request, or a pull request, all help is welcome in making Melodex the best AI music tool in the world.

1. Fork the project
2. Create your feature branch — `git checkout -b feature/AmazingFeature`
3. Commit your changes — `git commit -m 'Add some AmazingFeature'`
4. Push to the branch — `git push origin feature/AmazingFeature`
5. Open a Pull Request

---

## 📄 License

Distributed under the **MIT License**. See [`LICENSE`](LICENSE) for details.

<div align="center">

Built with ❤️ by the **Melodex Studio Team**

</div>
