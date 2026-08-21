# Melodex Studio — Roadmap Gap Analysis (vs FL Studio)

**Purpose:** Decide what to build next to compete with FL Studio in beat-making vs. stay in the AI-composer lane.  
**Last updated:** August 21, 2026  
**Related:** [`plan.md`](plan.md) · [`deferred-phase6.md`](deferred-phase6.md)

---

## Strategic fork

Melodex should not try to become "FL Studio with Copilot." FL wins on **manual production depth** (plugins, routing, recording, automation, ecosystem). Melodex wins on **idea → multitrack → semantic edit → export**.

The right strategy is a **dual lane**:

| Lane | Goal | Compete with FL? |
|------|------|------------------|
| **A — AI Composer (primary)** | Fastest path from intent to editable MIDI project | No — different category |
| **B — Beat Finisher (selective)** | Enough DAW surface to finish hip-hop/trap/lo-fi beats without leaving the app | Partially — only where beat-makers actually feel pain |

**Recommendation:** Ship Lane A continuously. Add Lane B features only when they unblock export-ready beats, not when they merely match FL's feature list.

---

## Gap map: Melodex today vs FL beat-making

```mermaid
flowchart TB
  subgraph laneA [Lane A — AI Composer — KEEP]
    P[Prompt → MusicAction]
    G[10-stage generation + PFM]
    S[Semantic section edits]
    C[Copilot tool calling]
    IR[Music IR for agents]
  end

  subgraph laneB [Lane B — Beat Finisher — BUILD SELECTIVELY]
    VST[VST/AU host]
    REC[MIDI + audio recording]
    AUT[Automation lanes]
    PAT[Pattern / step workflow]
    SND[Better drums + samples]
    LAT[Lower-latency audio]
  end

  subgraph skip [Do NOT chase FL]
    EDISON[Edison / audio surgery]
    PATCH[Patcher / modular]
    MOB[Mobile apps]
    VIDEO[Video score]
  end

  laneA --> laneB
  laneB -.-> skip
```

### Critical gaps (beat-makers will bounce without these)

| Gap | FL has | Melodex today | Impact on beat workflow |
|-----|--------|---------------|-------------------------|
| **Third-party sounds** | Unlimited VSTs | SoundFont + Tone.js only | Can't get "that 808 / that serum lead" |
| **Pattern workflow** | Channel Rack + step seq | Drum Machine panel + timeline clips | Slower loop iteration |
| **Recording** | MIDI + audio in | Record stub | Can't capture ideas live |
| **Automation** | Clip-based everywhere | Not in UI | Beats feel static after mix |
| **Sample library** | Browser + packs | Basic library panel | Weak for trap/hip-hop |
| **Plugin chain depth** | Unlimited inserts | 6 built-in FX types | Mix stays demo-quality |

### Medium gaps (nice for parity, not existential)

| Gap | Priority | Notes |
|-----|----------|-------|
| Sidechain compression | Medium | Huge for EDM/trap; can start as preset on master bus |
| Ghost notes / slide in piano roll | Medium | FL piano roll depth; MIDI Copilot stub exists |
| Multi-pattern arrangement | Medium | FL Playlist vs section model — hybrid possible |
| Time-stretch / slice | Low for Lane B | Edison territory; defer |
| Sends / aux buses | Medium | Needed before "pro mix" claims |

### Melodex advantages to protect (don't dilute)

- Prompt-native full-project generation
- Section-aware semantic edits ("make drop harder")
- Deterministic seeded generation
- Local PFM sidecar (optional, no cloud ML for melody)
- `.musicproj` as self-contained ZIP with history
- Copilot with structured DAW tools (`generateMIDI`, `adjustTrack`, etc.)

---

## Phased roadmap

### Phase 1 — Beat credibility (6–10 weeks)

**Goal:** A trap/lo-fi producer can go prompt → tweak drums → export stems without feeling "stuck in a demo app."

| # | Feature | Why | Builds on |
|---|---------|-----|-----------|
| 1.1 | **Pattern-first drum workflow** | FL's core loop is 16-step patterns, not timeline-first | `DrumMachinePanel.tsx`, drum grid in `ClipEditorPanel.tsx` |
| 1.2 | **Sample browser + drag to track** | Beat-making is sample-driven | `LibraryPanel/`, `SampleList.tsx` |
| 1.3 | **One-shot / loop clip types** | Audio clips on timeline (even without full recording) | `.musicproj` audio assets already exist |
| 1.4 | **Drum kit presets per genre** | Instant genre feel (808 trap, lofi kit) | `projectComposer.ts` genre maps |
| 1.5 | **Export polish** | Progress bar, loudness-normalized master option | `ExportDialog.tsx` |
| 1.6 | **MIDI export per track** | Producers still use FL/Ableton for final mix | IPC export path |

**Exit criteria:** User creates "dark trap beat 140 BPM" → edits hi-hat pattern in step grid → exports WAV stems in under 15 minutes, no FL required for the sketch.

---

### Phase 2 — Production floor (10–16 weeks)

**Goal:** Close the biggest FL gap without becoming a full DAW.

| # | Feature | Why | Technical path |
|---|---------|-----|----------------|
| 2.1 | **VST3/AU sidecar (macOS first)** | #1 blocker for beat-makers | `pluginHostService.ts` + sidecar pattern from `stemSeparationService.ts` |
| 2.2 | **Plugin browser wired to IPC** | UI exists, sidecar missing | `PluginBrowserPanel.tsx`, `plugin:scan` channels in `types.ts` |
| 2.3 | **MIDI recording** | Capture keyboard/pad input | Replace record stub in `TransportBar.tsx` / `TrackSidebar.tsx` |
| 2.4 | **Basic automation (volume, filter, send)** | Beats need filter sweeps, drop builds | Extend `Track` model; renderer lanes on timeline |
| 2.5 | **Mixer sends + sidechain preset** | Trap/EDM essential | Extend `MixerPanel.tsx`, `effectsChain.ts` |
| 2.6 | **MIDI Copilot v1 (tiny model or better rules)** | FL has no equivalent — double down on Lane A | `sidecars/midiCopilot/predict.py` |

**Decision point:** Evaluate **Carla vs JUCE** for plugin host before writing the sidecar. See spike comment in `pluginHostService.ts`.

**Exit criteria:** User loads a favorite VST drum plugin, records a MIDI bass line, automates a filter on the drop, exports mix.

---

### Phase 3 — AI-native beat OS (ongoing, Lane A)

**Goal:** Widen the moat FL can't copy quickly.

| # | Feature | Why |
|---|---------|-----|
| 3.1 | **Wire Music IR into runtime** | Agents edit projects deterministically | `musicIR/`, `musicContext/` (Phase 1 read-mostly today) |
| 3.2 | **Reference-track analysis** | "Make it sound like X" | Stem separation sidecar in `remixPipeline.ts` |
| 3.3 | **Style mutation panel (production)** | A/B genre variants from same seed | `StyleMutationPanel.tsx` |
| 3.4 | **Section diff + regenerate range** | Surgical edits vs full regen | Copilot tools in `dawToolExecutor.ts` |
| 3.5 | **Local LLM option** | Reduce API cost / offline | Aligns with PFM sidecar pattern |
| 3.6 | **Train MIDI Copilot on POP909** | Ghost notes that feel musical | `training/` pipeline already exists |

**Exit criteria:** User drops a reference MP3 → Melodex proposes arrangement + drum groove + chord plan → user accepts/edits via Copilot → exports.

---

### Phase 4 — Only if pursuing "FL alternative" (12+ months)

Explicitly defer per [`deferred-phase6.md`](deferred-phase6.md) until Phases 1–3 pass listen tests:

- Full audio recording + comping
- Native JUCE audio engine (replace Web Audio for live use)
- Patcher-style modular routing
- Collaboration / cloud projects
- Neural vocals / lyrics

These are FL's home turf. Building them early would stall Lane A.

---

## What to build vs what to skip

### Build (high ROI for beat-making)

| Feature | Lane | Effort | FL parity |
|---------|------|--------|-----------|
| Pattern step sequencer as primary drum UX | B | M | ~70% of Channel Rack for drums |
| Sample library + one-shots | B | M | Browser-lite |
| VST host (macOS) | B | L | Core gap closer |
| MIDI record | B | M | Essential |
| Volume/filter automation | B | L | Partial |
| MIDI + stem export | B | S | Interchange, not competition |
| Semantic "make drums punchier" | A | S | **Melodex-only** |

Effort key: **S** = small, **M** = medium, **L** = large.

### Skip or defer (low ROI vs FL)

| Feature | Why skip |
|---------|----------|
| Edison-level audio editor | Years of FL polish; use export + external DAW |
| Unlimited mixer routing / Patcher | Complexity explosion |
| 50 built-in synths | VST host solves this better |
| Mobile app | Different product |
| Full automation on every parameter | Start with 3–4 targets |
| Video / scoring | Out of beat-maker scope |

---

## Recommended priority stack (next 90 days)

```
Week 1–4   Pattern-first drums + sample drops + export polish
Week 5–8   Audio one-shot clips on timeline + MIDI export
Week 9–12  Plugin host spike (scan + load 1 VST on 1 track)
Parallel   Music IR wiring + Copilot tool improvements (Lane A)
```

If bandwidth allows only **three** items:

1. **Sample + pattern workflow** — beats feel real immediately
2. **VST sidecar (macOS)** — unlocks the entire sound ecosystem
3. **Music IR in Copilot loop** — strengthens the moat FL can't match

---

## Positioning after this roadmap

| Stage | User pitch | vs FL |
|-------|------------|-------|
| **Today** | "Describe a beat, get a multitrack MIDI project, edit with AI" | Idea tool, not finisher |
| **After Phase 1** | "Fastest way to sketch trap/lo-fi beats from a prompt" | Better for starts; FL better for finishes |
| **After Phase 2** | "AI beat studio — generate, load your plugins, record, automate, export" | Credible for bedroom producers who don't need Edison/Patcher |
| **After Phase 3** | "The Cursor of music production" | Different product category; FL remains the manual DAW king |

---

## Metrics to track (so we don't drift)

| Metric | Lane A | Lane B |
|--------|--------|--------|
| Prompt → audible multitrack | < 10 s | — |
| Semantic edit success rate | > 80% "did what I meant" | — |
| Time to exportable beat (no external DAW) | — | < 20 min |
| % users who export without reopening in FL | — | Target 40%+ after Phase 2 |
| Copilot actions per session | ↑ good | — |
| "I need FL for…" survey reasons | — | Track top 3 gaps quarterly |

---

## Bottom line

- **Stay in the AI-composer lane** as the product identity and primary investment.
- **Selectively close beat-making gaps** in this order: **sounds (samples/VST) → pattern workflow → record → automation → native audio**.
- **Do not** chase FL's full surface area (Edison, Patcher, mobile, video). Let Melodex be the **start and iterate** tool; optionally become the **finish** tool for a subset of producers after Phase 2.

---

## Appendix: Melodex vs FL Studio (current snapshot)

For a feature-level comparison as of August 2026, see the chat-derived baseline below.

| Area | Melodex Studio | FL Studio |
|------|------------------|-----------|
| **Song creation from text** | ✅ Core feature | ❌ |
| **Multitrack timeline** | ✅ Section + clip based | ✅ Playlist |
| **Piano roll** | ✅ Interactive | ✅ Industry-leading |
| **Drum programming** | ✅ Drum Machine + drum grid | ✅ Step sequencer + FPC |
| **Chord tools** | ✅ Chord Assistant | ⚠️ Via plugins / manual |
| **Mixer** | ✅ Faders, mute/solo, VU meters, per-track FX | ✅ Professional-grade |
| **Built-in FX** | 6 types (reverb, delay, comp, EQ, distortion, chorus) | Dozens + plugin chains |
| **Plugins (VST/AU)** | ❌ Deferred | ✅ |
| **Recording** | ❌ Stub | ✅ |
| **Automation** | ❌ | ✅ |
| **Undo/history** | ✅ Project snapshots (10) + undo | ✅ Deep undo + versions |
| **Project format** | `.musicproj` (ZIP, versioned) | `.flp` (proprietary) |
| **AI Copilot** | ✅ Gemini / Anthropic | ❌ Native |
| **Local ML** | ✅ Optional PFM sidecar | ❌ |
| **Collaboration** | ❌ Out of scope | ⚠️ Limited |
