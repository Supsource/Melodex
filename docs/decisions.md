# Architecture decisions

## ADR-001 — JUCE plugin host (Phase 2)

**Status:** Accepted (2026-08-23)

**Decision:** Melodex hosts third-party VST3/AU plugins via an isolated native sidecar. The production host is a **JUCE** command-line worker (GPL v3 or JUCE commercial license — pick one before shipping a binary). A Node JSON-lines sidecar implements the same protocol so scan/load/state/UI can land before the JUCE binary is compiled.

**Why JUCE over Carla:** Melodex already owns process isolation, `.musicproj` persistence, and the Web Audio engine. JUCE gives a first-party AudioProcessorGraph, AU+VST3 on macOS, native editor windows, and crash-isolated workers without pulling in Carla’s Python/Qt runtime. Carla remains a valid prototype, not the ship path.

**Process boundary**

- Scanner process: one long-lived worker, no audio graph.
- Plugin worker: one process per loaded plugin instance (instrument or effect). A plugin crash kills only that worker.
- Main process talks JSON-lines over stdin/stdout (control). Audio uses a lock-free ring buffer / Unix-domain socket of interleaved float32 PCM at the engine block size (512 frames target).

**Licensing**

- Shipping a JUCE host requires either JUCE commercial or GPL v3 for the sidecar binary. The Electron app stays MIT; the sidecar is a separate artifact.
- Do not statically link GPL JUCE into the Electron main binary.

**Crash policy**

- Heartbeat every 500 ms. Missed heartbeats → unload slot, mark the insert missing, keep the rest of the mix running.
- Never share the renderer AudioContext thread with plugin code.

**macOS packaging**

- Sidecar lives in `extraResources/plugin-host/`. Hardened runtime + `com.apple.security.cs.disable-library-validation` (or per-plugin library validation exceptions) is required to load unsigned VSTs. Notarize the host binary separately.

**Audio-bridge gate**

- Interactive target: round-trip MIDI→plugin→Web Audio ≤ 20 ms at 48 kHz / 512 frames on Apple Silicon.
- Selected bridge: **shared-memory ring buffer** into an AudioWorklet that pulls PCM. IPC of audio buffers is a fallback only (too much jitter).
- If the compiled JUCE worker is absent, the Node sidecar still scans/loads metadata and the renderer uses a built-in instrument placeholder so MIDI record/automation can be developed. Real VST audio is disabled until the JUCE binary is present.

**Out of scope for Phase 2:** Windows/Linux hosts, in-canvas plugin UI, arbitrary mixer routing, Patcher-style graphs.
