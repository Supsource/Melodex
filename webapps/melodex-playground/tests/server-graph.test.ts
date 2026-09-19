import { describe, expect, it } from "vitest";

import { collectServerGenerationGraph, inspectNextServerApiGraph } from "../lib/server-graph";

describe("server generation graph", () => {
  it("does not import Tone, Electron, Mix Brain, or desktop apply paths", () => {
    const { files, violations } = collectServerGenerationGraph();
    expect(files.length).toBeGreaterThan(10);
    expect(violations, violations.join("\n")).toEqual([]);
    const joined = files.map((file) => file.replaceAll("\\", "/")).join("\n");
    expect(joined).not.toMatch(/\/tone(\/|$)/);
    expect(joined).not.toMatch(/mixBrain/);
    expect(joined).not.toMatch(/synthPresetPack/);
    expect(joined).not.toMatch(/audioEngine/);
    expect(joined).not.toMatch(/generationService/);
    expect(joined).not.toMatch(/midiGenerator/);
    expect(joined).not.toMatch(/projectComposer/);
    expect(joined).not.toMatch(/playback\/player/);
  });

  it("production API chunks omit Tone when a build is present", () => {
    const hits = inspectNextServerApiGraph();
    expect(hits, hits.join("\n")).toEqual([]);
  });
});
