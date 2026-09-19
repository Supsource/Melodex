# Melodex Studio Architecture

This document describes the runtime as traced from the production entry points on 2026-09-19. It distinguishes code that is active from code that is present but not on a production import path.

## Processes

### Electron main

- Entry: `electron/main.ts`.
- Owns application/window lifecycle, authentication handoff, menus, close guarding, export-window setup, and registration of IPC handlers.
- `src/main/ipcHandlers.ts` is the main renderer boundary. It owns the process-global `currentProject`, project dialogs, persistence calls, AI/planner calls, audio import/remix orchestration, library/content management, preferences, billing, and plugin-host calls.
- Main-process services own local filesystem access, secrets/keychain access, child processes, release capabilities, and network calls that must not run in the renderer.

### Preload

- Entry: `electron/preload.ts`.
- Exposes one `window.electron` bridge with domain-grouped methods for app, dialogs, AI, projects, export, audio, library/content, plugins, auth, preferences, and control-plane billing.
- Uses `contextIsolation: true` and `nodeIntegration: false`; Electron sandboxing is currently disabled.
- The bridge is narrow compared with raw Node access, but several path-taking methods are broader than their names imply and require main-process authorization.

### Renderer

- Entry: `src/renderer/main.tsx`; root component: `src/renderer/App.tsx`.
- React renders the DAW shell, timeline, mixer, editor, library, AI panel, settings, export UI, and project dialogs.
- `src/renderer/hooks/useAppStore.ts` is the current orchestration hub and owns project, playback mirror, AI, history mirror, persistence flags, selection, auth/entitlements, preferences, and several UI flags.
- `useTimelineStore` owns timeline/editor interaction state. `useLibraryStore`, `useToastStore`, `useMusicalDragStore`, and the audio-import store own smaller domains.

### Audio worklet and workers

- `src/renderer/audio/spessasynth-worklet.js` is bundled into a virtual worklet module by `vite.config.ts` together with `workletOutputFill.js`, `soundfontMidiTimeline.js`, and `spessasynth_core`.
- It owns sample-block rendering and its own time-ordered MIDI event queue.
- There is no general-purpose Web Worker for project generation or MIDI generation. Heavy synchronous generation still executes in the renderer when called from renderer paths.

### Export renderer

- Entry: `src/export/main.ts`, loaded into a hidden Electron `BrowserWindow` created by `src/services/exportService.ts`.
- Performs offline Web Audio rendering away from the visible renderer and reports job/stem progress through IPC.
- FFmpeg is invoked in the main process with job-directory path checks.

### Python and Node sidecars

- `src/sidecars/projectFoundation/generate.py`: development Project Foundation Model inference.
- `src/sidecars/midiCopilot/predict.py`: deterministic MIDI continuation reference implementation; the production TypeScript predictor is also present.
- `src/sidecars/pluginHost/host.mjs`: metadata-only plugin scanning/host protocol; it does not provide native audio processing.
- The build copies sidecars to `dist`, but packaging explicitly excludes `dist/sidecars/**`. Packaged release tests also assert that Python sidecars are not shipped. Packaged product paths therefore intentionally use cloud/fallback implementations or report these features unavailable.

## Authoritative Runtime Subsystems

| Domain | Current authority | Status of overlapping systems |
| --- | --- | --- |
| Project document | `MusicProject` in `src/common/types.ts`, normalized through common track/clip helpers | The graph document in `src/core/project-graph` is a derived adapter, not the source of truth. |
| Project mutation | `useAppStore.updateProject` plus `ProjectTransactionCoordinator` and pure functions in `src/services/projectMutation.ts` / `src/music-ops` | Zustand owns project data; the coordinator owns only monotonic revision/operation/transaction counters and identity comparison. Some multi-tool AI behavior still needs one aggregate transaction. |
| Undo/redo | Singleton `CommandHistory` in `src/services/projectHistory.ts` | `src/core/edit-history/branchHistory.ts` is not active in the product runtime. |
| Persistence | `.musicproj` ZIP implementation in `src/services/projectService.ts`, invoked by main IPC | Main also holds a second in-memory `currentProject` mirror. |
| Playback transport | Singleton `audioEngine` in `src/renderer/services/audioEngine.ts`, backed by one Tone transport | Old playback engines are in `src/_archive`; proposal and clip previews are modes inside the same live engine. |
| Audio graph | `audioEngine`, `audioGraph`, `instrumentManager`, `soundfontEngine`, mixer/master/effects modules | Multiple renderer/instrument implementations are active as voice backends, not independent transports. Ownership boundaries remain implicit. |
| Full-song generation | `core-music` bridge plus `projectComposer` fallback | `src/music` and selected `src/musicEngine` modules remain active dependencies, so migration is partial. |
| Surgical edits | `src/music-ops` proposal/compile/apply pipeline | This is the newest transactional path, but local commands and tool-use paths still mutate through older store APIs. |
| AI routing | Renderer `executePrompt`, main IPC planners/interpreters, and `ai/airouter` transport | Local command, planner proposal, legacy action-plan, tool-loop, and PFM paths coexist. |
| Timeline | `TimelinePanel`, pure timeline math, and `useTimelineStore` | Track and bar virtualization are active. Playhead visuals use direct RAF DOM writes. |
| Export | Hidden export renderer plus main-process writer/FFmpeg service | Separate from live playback, which is the correct ownership boundary. |

## Data Flow

### User input to playback

```text
User prompt / direct edit
  -> renderer command router or edit planner
  -> boundary validation / scope merge
  -> preview proposal or action plan
  -> pure project mutation/generation on a snapshot
  -> renderer project commit + undo snapshot
  -> timeline derives tracks/clips
  -> audio engine loads/reschedules the committed project
  -> Tone transport + SoundFont/worklet/synth voices
  -> master bus -> destination
```

Every renderer commit now receives a process-monotonic `{ projectId, revision }` identity. Synchronous mutations commit before side effects; prepared asynchronous results require the exact project identity and revision that started them. Save/autosave IPC carries immutable snapshots and operation tokens. The boundary is not yet complete inside every audio scheduling stage or Copilot multi-tool transaction.

### Save/load/migration/validation

```text
MusicProject in renderer
  -> preload project IPC
  -> main-process save handler
  -> normalization + partial structural validation
  -> ZIP: project.json, tracks/*.json, midi/*.json, mixer, audio, history
  -> .musicproj path

.musicproj path
  -> ZIP/JSON parse
  -> version check / legacy version normalization
  -> per-track validation + MIDI hydration
  -> audio extraction to a temporary directory
  -> missing-asset collection
  -> hydrated MusicProject
  -> renderer adoption + audio load
```

Migration is currently version normalization plus legacy ZIP-shape support, not a registry of explicit schema-to-schema migrations.

### Export

```text
Committed MusicProject + export options
  -> main IPC/export service
  -> hidden export renderer
  -> offline per-track/master Web Audio render
  -> WAV encoding
  -> optional main-process FFmpeg conversion/loudness pass
  -> file writes under the export job directory
  -> progress/completion IPC
```

There is currently no user-facing cancellation protocol for an active export job.

## State Ownership

### Project state

- Canonical live copy: `useAppStore.currentProject` in the renderer, atomically paired with `projectRevision` and `persistedRevision`.
- Main-process mirror: module-level `currentProject` in `ipcHandlers.ts`, updated by main-owned create/open/save/restore flows.
- Mutators: `updateProject`, `setCurrentProject`, AI commit paths, local DAW tools, import flows, undo/redo, and project adoption.
- Persistent form: `.musicproj` ZIP. Autosave is a sibling `~` file.
- Derived forms: normalized track/clip aliases, project graph, render schedule, timeline geometry, fingerprints, and AI context snapshots.
- Dirty state is derived from current versus persisted project identity/revision. Save completion records its persisted revision and never adopts returned project content.
- Risk: the main-process `currentProject` mirror still exists and can lag renderer mutations even though renderer save requests now carry immutable snapshots.

### Playback state

- Canonical device/transport state: private `AudioEngine.state` plus the Tone transport.
- Renderer mirror: `useAppStore.audioState`, populated by an engine subscription.
- Mutators: engine lifecycle methods only; store actions should request transitions rather than author playback state.
- Persistent: no. Project mixer/automation settings are persistent inputs.
- High-frequency playhead data is throttled into Zustand and also read directly from the engine for RAF-driven DOM updates.

### Timeline state

- Canonical musical positions: project bars, one-based for clip/section starts; playback offset is zero-based bars.
- UI state: `useTimelineStore` (zoom, scroll, viewport, selection focus, loop, editor state, proposal overlays).
- Persistent: grid choice and some layout values use local storage; musical content is in the project.
- Derived: pixels and visible ranges are derived from bars, meter, zoom, and viewport.

### AI state

- `useAppStore` owns the active flags, stage, chat messages, pending action plan, pending surgical edit, stream state, and last prompt/response.
- Module-level `copilotAnthropicMessages` owns tool-loop conversation state outside Zustand.
- Main owns provider access and streaming callbacks.
- Persistent: chat/AI session state is not part of `.musicproj`.
- Prompt execution is non-overlapping and prepared AI commits carry project operation tokens. There is still no AbortController spanning renderer, IPC, and provider, and Copilot tool loops do not yet form one atomic project transaction.

### Audio state and resources

- `AudioEngine` owns the single transport, scheduled Tone event IDs, per-track voices, audio players, native buffer cache, preview modes, transport clock anchor, playhead RAF, metronome, and analysers.
- `instrumentManager` and `soundfontEngine` own backend-specific instruments/worklet resources and SoundFont schedule state.
- Master/mixer/effect modules own graph nodes behind singleton/factory APIs.
- Persistent: only settings and track routing parameters; nodes and schedules are ephemeral.
- Risk: initialization is now single-flight and transport listeners are explicitly removed, but asynchronous project loads are token-checked only during part of the scheduling lifecycle. Engine-to-store dynamic imports still create circular ownership.

### History

- `projectHistory` owns at most 30 full before/after project snapshots and a cursor.
- Zustand stores a derived history list/canUndo/canRedo mirror.
- Entries are transaction-sized when callers use one snapshot command; AI tool loops can still create intermediate entries before a final aggregate entry.
- History is reset on project adoption/load and is not restored from disk. ZIP history is a separate save-snapshot feature.

## Async Operations and Overlap

| Operation | Owner | Can currently overlap? | Cancellation / stale handling |
| --- | --- | --- | --- |
| AI prompt/planner/tool loop | Renderer + main | Rejected while another renderer prompt is active | Prepared commits require the captured project identity/revision; no end-to-end provider abort yet. |
| New/open/load project | Main then renderer | Yes with save/generation/audio load | Each adoption advances the global revision, including A → B → A; stale waveform/import/relink completion is rejected. |
| Save/autosave | Renderer timer + main | Yes with edits | Immutable revisioned snapshots cross IPC. Save receipts never adopt content; autosaves are serialized and coalesce to the latest pending snapshot. |
| MIDI/full-song generation | Renderer for fallback; Python/cloud for PFM | Yes if prompt guard is bypassed | No general abort. PFM process/service has localized lifecycle handling. |
| Audio project load | Renderer audio engine | Yes | `loadToken` rejects stale voice construction, but scheduling itself is not fully token-guarded. |
| SoundFont load | Instrument/soundfont engines | Yes during project changes | Caches exist; cancellation/ownership varies by backend. |
| Export | Main + hidden renderer | Effectively one UI job, not globally serialized | Timeout/cleanup exists; no cancellation API. |
| Audio import/remix | Main services + renderer notifications | Yes with project changes | Progress exists; no project revision or cancel contract. |
| Stem separation/transcription | Main child/service paths | Yes | Service-specific process handling; no unified job owner. |
| Waveform generation | Renderer `setCurrentProject` | Yes per audio track and project load | No adoption token; delays audio reload and can publish stale cache entries. |

## Product Invariants

1. Only a validated, normalized project revision may be committed to the renderer store or persisted.
2. Project commits are serialized and revisioned; stale async results are discarded.
3. Save writes are atomic and never replace the last valid project until the new archive is complete.
4. One logical user/AI action creates one undo entry.
5. Mixer-only changes update live graph parameters and never rebuild MIDI schedules or instruments.
6. Only the singleton audio engine controls the singleton transport.
7. `init`, `play`, `pause`, `stop`, `seek`, `loadProject`, and `dispose` are idempotent under repeated and overlapping calls.
8. Every audio node, listener, timer, scheduled event, child process, and temporary extraction directory has an explicit owner and terminal cleanup path.
9. A stale AI, import, save, waveform, or audio-load result cannot overwrite a newer project revision.
10. Renderer high-frequency state uses direct clock/DOM paths; structural project state changes remain low frequency.
11. IPC inputs are parsed as untrusted data, authorized against the sender and allowed paths, and rejected with structured errors.
12. Unaffected tracks, clips, sections, IDs, and note data remain stable across surgical edits.

## Active, Legacy, and Dead Code

- `src/_archive/**`: excluded by TypeScript and production entry-point traversal; legacy only.
- `src/core-music/**`: active authoritative generation engine for the launch baseline and MIDI generation bridge.
- `src/music/**`: partially active. Instrument registry, patterns, harmonic utilities, orchestration selection, and several generation helpers are still used.
- `src/musicEngine/**`: partially active. Action validation, track references, deterministic variation/groove helpers, and selected style code are used; 21 files are not reachable from production entries.
- `src/core/project-graph/**`: derived read model used by common clip lookup; not authoritative project state.
- `src/core/edit-history/branchHistory.ts` and most migration façade code: not active in production entry traversal.
- `src/music-ops/**`: active surgical-edit pipeline and the clearest future transaction boundary.
- `src/melodex-ai/**`: 54 files are reachable from the renderer; 282 are tooling, corpus, dataset, or otherwise unreachable from production entries.

The production import traversal found 331 renderer-reachable modules, 164 main-reachable modules, 46 export-reachable modules, and 11 preload-reachable modules. It found 389 non-archived source files unreachable from all four entries. “Unreachable” here means absent from the static/dynamic source import graph; tests and scripts may still use those files.
