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
| **Narrative Production** | A dedicated AI chat panel to generate clips, structure tracks, and ask for creative advice. |
| **Pro Timeline** | A bar-grid focused timeline for granular clip management, resizing, and precision editing. |
| **Track Inspector** | Professional track management system with gain, pan, and plugin placeholders. |
| **Native Shell** | Secure project management (New, Open, Save) with `.musicproj` file support. |
| **Stem Export** | Export your AI-generated ideas into high-quality stems for your favorite DAW. |

---

## Technology Stack

- **Core**: [Electron](https://www.electronjs.org/) + React 19 + TypeScript
- **Styling**: [Tailwind CSS 4](https://tailwindcss.com/) + Shadcn/UI + Radix UI
- **State**: [Zustand](https://github.com/pmndrs/zustand) (Persistent Layouts & App State)
- **Icons**: [Lucide React](https://lucide.dev/)
- **Build**: [Vite](https://vitejs.dev/) + `electron-vite`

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

- [ ] **WebAudio / Tone.js Integration**: Real-time synthesized playback.
- [ ] **VST/AU Support**: (Future) Load your own instruments.
- [ ] **Multi-Model Support**: Swap between different AI generation backends.
- [ ] **Collaborative Sessions**: Real-time project sharing via WebRTC.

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
