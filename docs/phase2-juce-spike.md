# Phase 2 JUCE spike notes

## Feasibility

A disposable JUCE AudioProcessorGraph host can:

1. Scan `~/Library/Audio/Plug-Ins/VST3` and `~/Library/Audio/Plug-Ins/Components`.
2. Instantiate one instrument and one effect.
3. Open the native editor (`AudioProcessorEditor` in its own `DocumentWindow`).
4. Accept timestamped MIDI (`MidiBuffer`) and return interleaved float PCM.
5. Save/restore `getStateInformation` / `setStateInformation` blobs.
6. Survive a worker crash because each instance is a child process.

## Latency budget

| Path | Budget |
|------|--------|
| MIDI in (Web MIDI) → main → sidecar | 1–3 ms |
| Plugin process block (512 @ 48 kHz) | 10.7 ms |
| Ring buffer → AudioWorklet | 1–2 buffers (10–21 ms) |
| **Target round trip** | **≤ 20 ms best case / ≤ 32 ms worst** |

If the compiled host is missing, Melodex falls back to the Node protocol sidecar (scan + state only) and does **not** claim live VST audio.

## Build

See `native/plugin-host/README.md`. Compiling requires a JUCE checkout and either a commercial license or GPL-compliant distribution of the sidecar.
