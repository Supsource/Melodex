# Melodex Studio Engineering Audit

Status: initial whole-codebase audit and remediation backlog, 2026-09-19. Findings are based on entry-point/import tracing, direct source review, strict TypeScript, the full Vitest suite, and a production bundle. Runtime audio-device profiling and packaged-app exercises remain outstanding.

## Architecture

The live product has one `MusicProject`, one Tone transport, one `AudioEngine`, and one snapshot history implementation, but orchestration around them is not singular. A 3,308-line Zustand store coordinates project mutation, AI, persistence, audio reload, history, auth, selection, and UI. Full-song generation spans `core-music`, `music`, `musicEngine`, and `projectComposer`; surgical editing uses the newer `music-ops` pipeline. The project graph and branch history are not authoritative runtime systems.

The biggest architectural problem was the absence of a revisioned transaction coordinator across renderer project state and asynchronous side effects. Phase 1 now establishes the common project identity and commit rule. Audio schedule ownership, provider cancellation, and multi-tool AI atomicity remain subsequent phases.

## Phase 1 — Project Revision System

Implemented:

- A small synchronous `ProjectTransactionCoordinator` that owns monotonic revision, operation, and transaction counters but never stores project data.
- Project validity always compares both `projectId` and `revision`; `operationId` identifies work but does not establish validity.
- Zustand atomically stores `currentProject`, `projectRevision`, and `persistedRevision`.
- Normal mutations reject project-ID changes and advance the revision exactly once. No-op mutations do not advance it.
- `updateProject` commits synchronously against the latest store state, then launches revision-tagged side effects without awaiting audio, waveform, or autosave work.
- Prepared AI/import/relink results commit only when their captured project identity and revision remain current.
- Undo and redo restore content as new commits, thereby invalidating every older operation token.
- Save/autosave IPC now receives an immutable project snapshot and operation token. Save completion records a receipt and never adopts returned content.
- Save-As applies file location/name as a separate metadata-only transaction. It does not replace newer musical content.
- Dirty state is determined from current and persisted revision identity, so an older save receipt cannot clear newer edits.
- Waveform, audio-load, autosave, AI, adoption, import, relink, and export preparation paths now carry revision identity.

Deferred by design: bounded scheduling, audio operation handles/cancellation, patch history, complete AI cancellation, schema migration, renderer decomposition, and sandbox work.

## Top 20 Findings, Grouped by Root Cause

| # | Severity | File / function | Root cause and impact | Fix | Test coverage |
| --- | --- | --- | --- | --- | --- |
| 1 | Critical | `src/services/projectService.ts` / `saveProject` | The completed ZIP is written directly over the destination. A crash, disk-full error, or interrupted write can destroy the last valid project. | Write a same-directory temporary file, sync/close where supported, then atomically rename; preserve the original on failure. | Add failure-injection and replacement tests. |
| 2 | Critical | `src/renderer/hooks/useAppStore.ts` / `setCurrentProject`, `updateProject`, `saveCurrentProject` | Async project adoption has no revision/token. Older waveform/audio/save completions can load or commit stale state after a newer project/edit. | Add project revision IDs and a serialized commit/adoption coordinator; discard stale effects. | Add overlapping load/save/edit tests. |
| 3 | Critical | `src/renderer/services/audioEngine.ts` / `loadProject`, `scheduleProject` | `loadToken` is checked after voice construction but not across the full asynchronous scheduling lifecycle. An older load can clear/reschedule after a newer load. | Carry an operation token through every awaited stage and commit schedules only for the current token. | Add deferred overlapping-load test. |
| 4 | Critical | `src/renderer/hooks/useAppStore.ts` / `executePrompt`, `sendChatMessage` | No store-level request ID, cancellation owner, or initial busy guard. A stale/second AI turn can restore an old snapshot or overwrite newer work. | Introduce request-scoped abort/request IDs and compare project revision before every commit/rollback. | Add second-prompt-wins and edit-during-AI tests. |
| 5 | Critical | `src/main/ipcHandlers.ts` / `audioReadFile`, thumbnail/history/path handlers | Renderer-controlled paths can be resolved/read broadly, including absolute paths. Context isolation does not make an over-broad privileged API safe. | Authorize sender, validate schemas, and constrain paths to project assets/user-approved roots/job directories. | Add traversal/absolute-path rejection tests. |
| 6 | High | `src/services/projectService.ts` / `loadProject`, `validateTrackMidiData`, `hydrateCoreProject` | Validation is partial and relies on casts for clips, arrangements, patterns, effects, buses, automation, and sidechain. Malformed nested data can enter live state. | Define versioned Zod schemas at the file boundary and explicit migrations. | Add corrupt nested payload and migration fixtures. |
| 7 | High | `src/renderer/hooks/useAppStore.ts` / `toggleTrackMute`, `toggleTrackSolo`; `audioEngine.toggleTrack*` | `updateProject` already applies mixer state, then the engine performs a full project reschedule. This makes instant mixer operations expensive and glitch-prone. | Remove redundant reschedule; update gain/pan/mute/solo incrementally. | Extend mixer tests to assert zero schedule rebuilds. |
| 8 | High | `src/renderer/services/audioEngine.ts` / `init` | Concurrent initialization can pass the `initialized` check twice and register duplicate transport listeners/resources. Listeners are not removed on dispose. | Memoize an init promise and own/remove listener functions. | Add concurrent init/dispose/re-init lifecycle tests. |
| 9 | High | `src/renderer/hooks/useAppStore.ts` / `updateProject` | Concurrent callers read the same base project, await audio work, and can lose one another's edits. | Serialize commits or use optimistic revision comparison/retry for pure updaters. | Add concurrent independent edit test. |
| 10 | High | `src/services/projectHistory.ts` / snapshot history | Every edit JSON-clones full before/after projects and `getState` clones them again. Large projects incur repeated serialization, memory multiplication, and main-thread stalls. | Store structural patches or persistent snapshots; expose metadata without cloning project bodies. | Add 100-track/thousands-note history benchmark and undo integrity test. |
| 11 | High | `src/renderer/services/audioEngine.ts` / `scheduleProject` | The entire song is materialized onto Tone/SoundFont schedules for each schedule rebuild. This is not a lookahead window and scales with total song notes. | Introduce a cancellable scheduling window with loop/seek invalidation and bounded event ownership. | Add long-project scheduled-event bound test. |
| 12 | High | `src/renderer/hooks/useAppStore.ts` / `setCurrentProject` | Waveform file reads/decoding occur serially before `reloadAudio`, delaying playback readiness and allowing stale work. | Adopt project immediately, start audio load, and run cancellable waveform jobs off the critical path. | Add slow-waveform project-switch test. |
| 13 | High | `src/renderer/hooks/useAppStore.ts` / `isMixerOnlyProjectChange`, `projectsDifferForPersist` | Repeated `JSON.stringify` comparisons and whole-project scans run on the renderer for small edits. | Use typed mutation intents/revision flags and normalized entity references instead of inference by serialization. | Add mutation-cost benchmark. |
| 14 | High | `src/services/exportService.ts`, `src/export/main.ts` | Export has progress and cleanup but no cancellation protocol; edits can continue without a captured revision being made explicit to the user. | Snapshot/revision-stamp jobs and add cancel IPC through offline render and FFmpeg child ownership. | Add cancel/cleanup and edit-during-export tests. |
| 15 | High | `electron/main.ts`, `src/main/ipcHandlers.ts` | Electron sandboxing is disabled and IPC sender validation is inconsistent. Several handlers accept typed parameters without runtime parsing. | Enable sandbox after compatibility validation; centralize sender authorization and Zod IPC contracts. | Add preload surface/security tests and packaged smoke tests. |
| 16 | Medium | `src/renderer/App.tsx` | The 1,490-line root subscribes to dozens of store fields and owns editing, recording, layout, keyboard, project-close, and tool-panel behavior. Any subscribed change rerenders the root. | Extract controller hooks/surfaces and move high-frequency consumers below stable boundaries. | Add render-count tests for playhead/meter ticks. |
| 17 | Medium | `src/renderer/components/timeline/TrackLane.tsx` | Each visible lane subscribes to the full `pendingEdit`; proposal updates rerender every visible lane and recompute sets/filters. | Pre-index proposal clips once and pass stable lane-local data. | Add large-visible-lane render benchmark. |
| 18 | Medium | `src/services/projectComposer.ts`, `src/services/aiInterpreter.ts`, `useAppStore.ts` | Extensive unconditional trace logging serializes large action/project structures in production paths, adding latency and log noise. | Route structured diagnostics through a disabled-by-default logger with redaction and sampling. | Add production logger-off test. |
| 19 | Medium | `src/core-music`, `src/music`, `src/musicEngine`, `src/core`, `src/melodex-ai` | Partial migrations leave 389 non-archived files unreachable from product entries and several active cross-generation dependencies. Ownership is hard to reason about and bundle boundaries are poor. | Mark authorities, move tooling out of product source, delete only after import/test proof, and collapse adapters gradually. | Add import-boundary/dead-code checks. |
| 20 | Medium | tests/build configuration | Existing tests are broad but mostly pure logic. There is no real Electron product-flow stress test, audio-node/listener growth test, renderer render-count test, or packaged Windows/macOS runtime validation. | Add instrumented lifecycle, stress, and packaged smoke suites with measurable budgets. | New product-level suite required. |

## Remediation Implemented in This Slice

| Severity | File / function | Root cause and impact | Fix | Test coverage |
| --- | --- | --- | --- | --- |
| Critical | `src/services/projectService.ts` / `atomicReplaceFile`, `saveProject` | Direct destination overwrite could destroy the last valid project. | Save to a uniquely created same-directory file, sync and close it, then rename it over the destination; clean up failed temporary files. Autosave recovery now validates before replacement. | Replacement round-trip and invalid-save-preserves-original tests. |
| Critical | `src/renderer/hooks/useAppStore.ts` / `setCurrentProject` | An older waveform decode/project adoption could reload stale audio after a newer project was selected. | A latest-operation lease guards every awaited waveform stage, cache commit, and audio reload. | Latest-owner and invalidation unit tests; existing project/audio suites. |
| Critical | `src/renderer/hooks/useAppStore.ts` / `executePrompt` | The busy flag was set after asynchronous preflight, allowing two prompts to enter concurrently. | A module-owned non-queuing operation lock now starts before preflight and releases on success or failure. | Deferred-preflight overlap and failure-release tests. |
| Critical | `src/main/ipcHandlers.ts` / `audioResolvePath`, `audioReadFile` | Renderer input could request arbitrary absolute files through a privileged bridge. | Relative resolution is root-contained; reads require a canonical path under Melodex documents, packaged/development assets, or owned extraction-job directories. | Absolute path, traversal, authorized-root, and owned-temp tests. |
| High | `src/renderer/services/audioEngine.ts` / `init`, `dispose` | Concurrent initialization could create duplicate resources/listeners, and transport listeners outlived disposal. | Initialization is single-flight, generation-guarded, and uses stable listeners removed during idempotent disposal. | Existing lifecycle tests plus full-suite regression pass. |
| High | `src/renderer/hooks/useAppStore.ts` / `toggleTrackMute`, `toggleTrackSolo` | Mixer changes synchronized parameters and then performed a redundant whole-project reschedule; the mute label was reversed. | Mixer actions now rely on the incremental update path only and report the actual resulting mute state. | Mixer architecture guard and existing mixer/playback tests. |
| High | `src/services/launchGenerationBaseline.ts` / `sparsifyGeneratedFx` | Generated FX tracks could emit dense, wasteful note streams that violated the launch product contract. | Generated FX notes are bounded and sampled across all non-empty clips so section coverage is retained. | Generation-routing regression: 36 notes became 12 across the same four clips. |
| Medium | `src/core-music/performance-brain/PerformanceBrain.ts` / ghost-note rendering | An internal `ghost` articulation escaped a public contract that only supports renderer-recognized articulations. | Ghost feel remains encoded in velocity/duration while the public articulation is `staccato`. | PerformanceBrain contract regression. |

These changes close specific failure modes; they do not yet provide the cross-process project revision/transaction coordinator identified as the central architectural issue.

## Critical Bugs

Findings 1 and the arbitrary-read portion of 5 are fixed. Phase 1 fixes renderer project revisioning, stale prepared commits, save adoption, and revision-aware dirty state. Fully tokenized audio scheduling and provider cancellation remain critical follow-up work.

## High Priority Bugs

- Autosave now serializes revisioned snapshots and surfaces failures, but its complete status/diagnostic model remains Phase 5 work.
- `stop()` launches asynchronous arrangement restoration for preview modes without an awaited lifecycle owner.
- Temporary project extraction directories are created on every load/history read and have no cleanup owner.
- The main process keeps a project mirror that can lag renderer-only edits until save.

## Medium Priority Bugs

- Several UI persistence catches are intentionally best-effort but indistinguishable from programming errors in diagnostics.
- `window.testMelodexAudio` and many production `console` traces are exposed unconditionally.
- History timestamps are regenerated whenever history UI state is read rather than recording transaction time.
- The production build cannot split `useAppStore` because the audio engine dynamically imports a module that is also statically imported throughout the renderer.

## Performance Problems

- Full project snapshot cloning/stringification for history and change detection.
- Entire-song schedule creation rather than a bounded lookahead window.
- Audio graph/schedule reload on most structural edits.
- Serial waveform decode on project adoption.
- A 2.86 MB renderer app chunk and 1.55 MB shared chunk before compression.
- High-volume generation and audio logging.
- A large global store and root component broaden render invalidation.

## Audio Problems

- Mixer-only store actions now use the live parameter path without an explicit reschedule; this still needs runtime schedule-count instrumentation.
- Async schedule commits are not fully tokenized.
- Initialization and transport-listener disposal are now idempotent; track/project load scheduling still needs end-to-end operation ownership.
- Stop/preview restoration contains fire-and-forget reloads.
- Whole-song event counts scale without an enforced bound.
- Ownership spans `AudioEngine`, `instrumentManager`, `soundfontEngine`, mixer graph, master bus, effects, and backend voices without one diagnostics registry.

## State Problems

- Renderer, persistence, waveform, AI-preparation, import/relink, and audio-load entry points now share project identity/revision. The main-process mirror and internal audio scheduling stages still require consolidation.
- `useAppStore` combines unrelated domains and async effects.
- Timeline selection is split between app and timeline stores.
- Derived history project bodies are copied into Zustand-facing state.

## AI Problems

- Surgical `music-ops` proposals validate and fingerprint before commit, but other AI paths do not share the same transaction protocol.
- No end-to-end request ID, timeout policy, abort signal, or stale-response gate.
- Copilot tool calls may commit multiple store/history changes before the final aggregate history entry.
- Older response rollback can restore an older snapshot over newer user work.

## Electron Problems

- Sandbox disabled.
- Runtime IPC validation is incomplete.
- Path-taking bridge methods exceed least privilege.
- Some synchronous filesystem discovery remains in main-process request paths.
- Actual signed/notarized macOS and Windows packaged runtime tests have not been run in this audit environment.

## Persistence Problems

- Atomic replacement is implemented; Windows packaged behavior and disk-failure injection still require platform validation.
- Partial nested validation and casts.
- Version handling is normalization rather than an explicit migration registry.
- Temporary extraction directories leak.
- Autosave restore now validates before atomic replacement.

## UX / Product Problems

- “Preparing playback” can include avoidable full reload/reschedule work.
- Save completion can reload audio and reset selection through project adoption.
- Export cannot be cancelled.
- Some failures only update a status line or console and do not offer a recovery action.
- Production trace noise can obscure actionable errors.

## Technical Debt

- Mixed generation eras and directory names.
- Giant store/component/service files.
- 187 unsafe-cast/non-null-suppression matches in active plus archived TypeScript search; active hotspots include instrument creation and generation bridges.
- Boundary schemas are hand-written and incomplete despite Zod already being a dependency.

## Dead / Duplicate Code

- 389 non-archived source files were not reachable from main, preload, renderer, or export entry points in the static/dynamic import traversal.
- The majority (282) are under `src/melodex-ai` and appear to be corpus/dataset/tooling code.
- 21 `musicEngine`, 20 `music`, 18 `core-music`, and 6 `core` files are unreachable from product entries.
- No deletion is recommended until script/test entry points are separately catalogued and ownership is recorded.

## Tests Added

- Atomic replacement round-trip and preservation of the prior valid project when a save payload is rejected.
- Latest-operation ownership, invalidation, prompt exclusion during deferred preflight, and lock release after failure.
- A → B → A adoption rejects completion from the original A revision.
- Save revision N completing after edit N+1 records N as persisted without adopting content or clearing dirty state.
- Two independent synchronous mutations both survive and advance exactly two revisions.
- No-op mutations preserve the revision; normal mutations cannot change project identity.
- IPC path traversal/arbitrary-path rejection and authorized asset/job-directory acceptance.
- Mixer mutation architecture guard preventing reintroduction of the whole-project mute/solo reschedule path.
- Existing generation-routing and PerformanceBrain product regressions now pass without weakening assertions.

The full result is 160 passing test files, 1 skipped; 1,115 passing tests, 9 skipped, and no failures.

## Benchmarks

See `PERFORMANCE.md`.

## Prioritized Remediation Plan

1. Serialize/tokenize the full audio lifecycle and attach explicit schedule ownership to the Phase 1 project revision.
2. Complete autosave status/diagnostics and main-process project-mirror ownership.
3. Make mixer changes truly incremental and eliminate store/audio circular access.
4. Put every AI path behind one request/transaction coordinator with cancellation and stale-result rejection.
5. Harden IPC sender, schemas, and file capabilities; then evaluate enabling Electron sandbox.
6. Replace whole-project history snapshots/comparisons with patch/revision-based transactions.
7. Add bounded lookahead scheduling and lifecycle diagnostics before optimizing individual instruments.
8. Split the app store/root controller and preserve existing timeline virtualization/direct playhead path.
9. Move expensive generation/waveform work off the renderer critical path based on measurements.
10. Consolidate active generation authorities and remove proven-dead code in small batches.
11. Add Electron/product stress flows and packaged runtime validation.

## Remaining Risks

- Real audio hardware behavior, crackle/glitch rate, and SoundFont memory growth are not measurable in headless Vitest.
- `AudioEngine.loadProject` receives project revision identity, but every internal schedule/voice stage does not yet expose or cancel an explicit operation handle.
- Copilot multi-tool execution can still create intermediate mutations rather than one all-or-nothing project transaction.
- Bundle success is not packaged-runtime success. Asset/worklet/sidecar paths need installed-app exercises on macOS and Windows.
- Save atomicity has not yet been failure-injected at the OS/filesystem level, and Windows replacement semantics require packaged validation.
- The source-level mixer architecture guard prevents a known regression but is not a substitute for an instrumented schedule-counter product test.
