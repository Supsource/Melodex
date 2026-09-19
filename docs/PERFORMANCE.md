# Melodex Studio Performance Baseline

Measured on 2026-09-19 in the repository development environment. These are baseline engineering measurements, not claims about end-user audio latency.

## Baseline

| Measurement | Result | Method |
| --- | ---: | --- |
| Strict TypeScript | Pass | `npm run typecheck` |
| Full Vitest suite | 10.47 s | `npm test -- --reporter=verbose` |
| Test results | 1,093 pass, 2 fail, 9 skipped | Vitest summary |
| Production build wall time | 10.06 s | `/usr/bin/time -p npm run build` |
| Main bundle | 704.00 kB | Vite production output |
| Preload bundle | 102.25 kB | Vite production output |
| Renderer app JS | 2,858.38 kB | Vite production output, before compression |
| Renderer shared JS | 1,554.33 kB | `desktopRelease` chunk, before compression |
| Export renderer JS | 672.21 kB | Vite production output, before compression |
| Renderer CSS | 154.06 kB | Vite production output, before compression |
| Production-reachable modules | renderer 331; main 164; export 46; preload 11 | TypeScript AST import traversal |
| Non-archived source files unreachable from product entries | 389 | TypeScript AST import traversal; scripts/tests may still use them |

## Baseline Failures

1. `tests/performanceBrain.test.ts`: generated articulation `ghost` is outside the asserted public contract.
2. `tests/generationRouting.test.ts`: a rock FX track generated 36 notes where the product test requires fewer than 20.

The suite also emits very large trace output during generation tests, demonstrating that production-path logging serializes substantial project/action data.

## First Remediation Slice

| Measurement | Before | After | Interpretation |
| --- | ---: | ---: | --- |
| Full test result | 1,093 pass, 2 fail, 9 skipped | 1,107 pass, 0 fail, 9 skipped | Both baseline product regressions and the new lifecycle/security regressions pass. |
| Full Vitest duration | 10.47 s | 10.70 s (11.31 s wall) | No performance claim; the suite gained tests and run-to-run noise is material. |
| Production build wall time | 10.06 s | 9.41 s | Observational only; no build optimization was attempted. |
| Main bundle | 704.00 kB | 705.90 kB | Path authorization and atomic persistence added a small amount of main code. |
| Renderer app JS | 2,858.38 kB | 2,862.04 kB | Operation ownership and FX sparsification added a small amount of renderer code. |
| Renderer shared JS | 1,554.33 kB | 1,554.36 kB | Effectively unchanged. |
| Generated launch FX notes in failing fixture | 36 over 4 clips | 12 over 4 clips | Note work is bounded while every section remains represented. |
| Whole-project schedule calls per store mute/solo action | 1 redundant call | 0 redundant calls | Verified structurally at the store/engine API boundary; hardware latency is not yet measured. |

Strict TypeScript and the production build pass after the changes. The existing Vite circular-import/chunk-splitting warning remains.

## Phase 1 Revision System Verification

| Measurement | Result | Method |
| --- | ---: | --- |
| Full Vitest duration | 11.11 s (11.54 s wall) | `npm test -- --reporter=dot --silent=passed-only` |
| Test results | 1,115 pass, 0 fail, 9 skipped | 160 passing files, 1 skipped |
| Production build wall time | 9.52 s | `/usr/bin/time -p npm run build` |
| Main bundle | 707.19 kB | Vite production output |
| Preload bundle | 104.06 kB | Vite production output |
| Renderer app JS | 2,871.78 kB | Vite production output, before compression |
| Renderer shared JS | 1,554.36 kB | Vite production output, before compression |
| Required concurrency regressions | 5/5 pass | A→B→A stale completion, save/edit race, independent mutations, no-op revision, immutable identity |

This phase targeted correctness rather than latency. The small bundle increases are recorded, but no runtime performance improvement is claimed. Project edits now become visible before audio/waveform/autosave effects complete; UI-frame and hardware-audio latency still require dedicated instrumentation.

## Build Finding

Vite reports that `useAppStore.ts` is dynamically imported from `audioEngine.ts` while also being statically imported by the renderer. This prevents the dynamic import from creating a separate chunk and is evidence of circular ownership between state orchestration and audio.

## Existing Performance Design That Should Be Preserved

- Timeline track and bar visibility ranges are virtualized.
- The main timeline playhead and clip-local playheads use shared RAF reads and direct DOM transforms instead of React state every frame.
- Export uses a hidden renderer/offline audio path rather than blocking the visible UI.
- Mixer parameter application has an incremental path; callers currently undermine it with redundant rescheduling.

## Measurements Still Required

- Play/pause/seek/mute/solo end-to-end latency on audio hardware.
- Audio callback underruns/glitches during project edits.
- Schedule creation time and active-event count at 1k, 10k, and 100k notes.
- Project mutation/history time and heap growth at 50 and 100 tracks.
- Repeated play/stop, project load, instrument switch, and export memory slopes.
- React commit counts while playing, scrolling, zooming, dragging, and metering.
- `.musicproj` save/load throughput and peak memory for projects with embedded audio.
- SoundFont cold/warm load time and cache footprint.
- Packaged app startup, asset resolution, export, and project round-trip on macOS arm64 and Windows x64.

## Targets

- Direct UI/mixer interactions: under one 16.7 ms frame where practical.
- Play/pause/seek: immediate state feedback; no redundant graph/schedule rebuild.
- Timeline: 60 FPS target with bounded visible work.
- Project save/load/export/generation: asynchronous, cancellable where meaningful, and never performed as renderer-blocking filesystem work.
- Scheduling: bounded by the lookahead window, not total song length.
- Memory/listeners/nodes/events: return to a stable baseline after repeated lifecycle loops.

No end-user latency, FPS, audio-glitch, heap-growth, or packaged-runtime target is marked achieved by this slice; those require the repeatable instrumentation listed above.
