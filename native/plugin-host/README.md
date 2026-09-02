<p align="center">
  <img src="../../assets/images/icon.png" alt="Melodex Studio" width="220" />
</p>

# Melodex Plugin Host (JUCE)

Production binary for live VST3/AU audio. The Electron main process prefers this
binary when present at `extraResources/plugin-host/MelodexPluginHost`.

Until JUCE is installed and this target is compiled, Melodex uses
`src/sidecars/pluginHost/host.mjs` (scan/load/state only, `nativeAudio: false`).

## License

Choose **one** before distributing a compiled binary:

- JUCE commercial license, or
- GPL v3 for this sidecar only (do not statically link into the MIT Electron app).

## Build (macOS)

```
git clone https://github.com/juce-framework/JUCE.git
cmake -S . -B build -DJUCE_DIR=/path/to/JUCE
cmake --build build --config Release
```

Place the resulting `MelodexPluginHost` next to the packaged app resources.
