import { readFileSync, readdirSync, statSync } from "node:fs";
import path from "node:path";
import { fileURLToPath } from "node:url";

import { describe, expect, it } from "vitest";

const playgroundRoot = path.resolve(path.dirname(fileURLToPath(import.meta.url)), "..");

function walk(dir: string): string[] {
  const entries = readdirSync(dir);
  const files: string[] = [];
  for (const entry of entries) {
    const full = path.join(dir, entry);
    if (statSync(full).isDirectory()) {
      files.push(...walk(full));
    } else if (/\.(ts|tsx)$/.test(entry)) {
      files.push(full);
    }
  }
  return files;
}

describe("browser DAW boundary", () => {
  it("does not import Electron, renderer, or Tone from the DAW shell", () => {
    const files = [...walk(path.join(playgroundRoot, "daw")), ...walk(path.join(playgroundRoot, "store"))];
    expect(files.length).toBeGreaterThan(5);
    const hits: string[] = [];
    for (const file of files) {
      const source = readFileSync(file, "utf8");
      if (
        /from\s+['"]electron['"]/.test(source) ||
        /src\/renderer/.test(source) ||
        /from\s+['"]tone['"]/.test(source) ||
        /useAppStore/.test(source) ||
        /audioEngine/.test(source)
      ) {
        hits.push(path.relative(playgroundRoot, file));
      }
    }
    expect(hits, hits.join("\n")).toEqual([]);
  });
});
