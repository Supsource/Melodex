# Melodex Studio - Development Plan
**Project:** Melodex Studio (Cursor-like AI environment for music production)  
**Developer:** Solo Engineer  
**Goal:** Build a functional MVP in 6–8 weeks using Cursor  
**MVP Definition:** A desktop app where users can type natural language prompts to generate and semantically edit multitrack MIDI-based music projects with real-time preview and export.

Last Updated: August 21, 2026

**See also:** [`roadmap-gap-analysis.md`](roadmap-gap-analysis.md) (FL Studio gap analysis & phased roadmap) · [`comparison-fl-studio.md`](comparison-fl-studio.md)

## 1. Project Vision & Philosophy

**Core Idea**  
Melodex Studio is a desktop "Music Operating System" where the primary interface is natural language, not manual DAW controls.  
Users work at the level of musical ideas ("chill lo-fi beat at 85 BPM", "make the chorus more emotional") while the AI handles composition, arrangement, and editing across the entire project — exactly like Cursor does for code.

**Key Principles**
- AI always has full project context (like Cursor with a codebase)
- Everything stays editable (MIDI-first for MVP)
- Fast iteration loop: Prompt → See & Hear changes instantly
- Desktop-first experience (Electron)
- Start simple, stay reliable, then expand
- "It just works" UX > flashy features

## 2. MVP Scope (What We Will Ship)

### In Scope
- Electron desktop app (macOS, Windows, Linux)
- AI Chat sidebar for natural language interaction
- Prompt → Generate complete multitrack MIDI project
- Basic timeline viewer with tracks and sections
- Semantic editing via prompts (e.g., "make drums punchier", "add strings in chorus")
- Real-time audio preview using WebAudio + Tone.js
- Project save/load (.musicproj format)
- Basic undo/redo
- Export: Full mix + individual stems (WAV/MP3)
- Dark DAW-style UI

### Out of Scope for MVP
- Full neural audio generation (use virtual instruments)
- ~~Advanced mixing/mastering (simple volume/pan only)~~ **Done** — full mixer with per-track FX chains and master fader
- ~~Plugin system~~ **In progress** — VST3/AU plugin host architecture defined, sidecar stub in place
- Collaboration
- JUCE native audio engine
- Offline local heavy models (cloud LLM + simple MIDI gen for now)
- ~~Piano roll editor (view only)~~ **Done** — full interactive piano roll + drum grid editor with note editing

## 3. Detailed Phase Breakdown & Timeline

### Phase 0: Project Setup (Days 1–2)
- Initialize Electron + Vite + React + TypeScript
- Set up Tailwind + shadcn/ui
- Configure Electron window, menu, and basic layout (Chat sidebar + Main timeline area)
- Create clean folder structure
- Set up `.cursorrules` and Cursor best practices
- Git init + initial commit

### Phase 1: Core Project System & UI Foundation (Days 3–7)
- Define `.musicproj` file format (ZIP + JSON manifest + MIDI files)
- Implement Project Manager (load, save, auto-save, track metadata)
- Build main UI layout:
  - Left: Track list (add/remove, mute/solo, volume)
  - Center: Timeline with playhead and section blocks
  - Right: AI Chat panel
  - Top: Transport controls (Play/Pause, BPM, Key)
- Basic playback engine using Tone.js
- Project creation from template

### Phase 2: AI Command Interpreter (Days 8–14)
- Set up LLM integration (Claude 4 or Grok via API — start with one)
- Design structured action schema (Zod + JSON output)
- Implement reliable prompt → structured actions pipeline
- Define core actions:
  - `create_song`
  - `add_track` / `modify_track`
  - `modify_section` (energy, emotion, instrumentation)
  - `change_global` (tempo, key)
- Context builder: Compact project summary for LLM

### Phase 3: Music Generation & MIDI Handling (Days 15–21)
- Integrate MIDI generation backend (simple rule-based + API or open-source model)
- Convert prompt + actions → multitrack MIDI
- Parse and display MIDI on timeline
- Map tracks to virtual instruments (drums, bass, piano, pads, etc.)
- Real-time playback of generated MIDI via Tone.js samplers/synths

### Phase 4: Semantic Editing Loop (Days 22–28)
- Full prompt → interpret → apply edits → re-generate affected tracks → preview
- Implement common semantic commands
- Add "Show AI reasoning" feature
- History & undo/redo system (project snapshots)
- Visual feedback when tracks change

### Phase 5: Polish, Export & Packaging (Days 29–35)
- Improve timeline visuals and responsiveness
- Add progress indicators and error handling
- Implement WAV/MP3 export using FFmpeg.wasm or local FFmpeg
- Export individual stems
- Keyboard shortcuts (Space = play/pause, Cmd/Ctrl + S = save, etc.)
- Dark theme refinement
- Build installers with Electron Builder

### Phase 6: Testing & MVP Release (Days 36–42)
- End-to-end testing of core flows
- Bug fixing and performance tweaks
- Create README with screenshots and setup instructions
- Package final MVP builds
- Write launch notes

**Total Estimated Time:** 6–8 weeks (full-time)

## 4. Technical Architecture (High-Level)

- **Frontend:** Electron + React 19 + TypeScript + Tailwind + shadcn/ui + Konva.js (timeline)
- **Audio:** Tone.js + WebAudio API (preview & playback)
- **AI:** LLM with structured output (Claude 4 recommended for quality)
- **Project Storage:** Custom `.musicproj` (ZIP container with JSON + MIDI)
- **MIDI Handling:** tonejs/Midi or @tonejs/midi + custom utilities
- **Export:** FFmpeg.wasm for audio rendering

## 5. Folder Structure (Target)
melodex-studio/
├── src/
│   ├── main/                 # Electron main process
│   ├── renderer/             # React UI
│   │   ├── components/
│   │   ├── hooks/
│   │   ├── lib/
│   │   └── stores/           # Zustand or Jotai for state
│   ├── common/               # Shared types & schemas
│   ├── services/
│   │   ├── project/
│   │   ├── ai/
│   │   ├── audio/
│   │   └── midi/
│   └── utils/
├── public/
├── .cursorrules
├── plan.md                   # ← This file
├── TODO.md
└── package.json

## 6. Cursor Usage Guidelines (For Myself)

- Always start new features with a detailed plan in chat: "Plan and implement X feature following the architecture in plan.md"
- Use Composer mode for multi-file changes
- After major changes: "Review this implementation for bugs, consistency, and improvements"
- Keep context focused — one feature at a time
- Maintain this plan.md and update it weekly
- Document every major decision in `decisions.md`

## 7. Risks & Mitigation

- **LLM output reliability** → Use strict Zod schemas + retries + fallback actions
- **Audio latency** → Keep MVP MIDI + Tone.js (very fast)
- **Scope creep** → Strict "Out of Scope" list above
- **API costs** → Monitor usage, add local fallback later
- **Timeline performance** → Use canvas (Konva) and virtual rendering

## 8. Success Criteria for MVP

1. User can create a new project with a single prompt and hear a full multitrack song.
2. User can edit the song meaningfully with natural language ("make it more energetic", "add piano").
3. Changes appear in timeline and audio preview within <10 seconds.
4. User can save/load projects and export a playable WAV file.
5. App feels responsive and professional (DAW-like).

---

**Next Step:**  
Start with **Phase 0** today.  

Once the project is initialized, update this file with actual completion dates and move completed phases to a "Done" section.

Let's build this.

---
*Melodex Studio — Making music creation as natural as thought.*
