import { existsSync, readFileSync, readdirSync, statSync } from "node:fs";
import path from "node:path";
import { fileURLToPath } from "node:url";

const playgroundRoot = path.resolve(path.dirname(fileURLToPath(import.meta.url)), "..");
const serverDir = path.join(playgroundRoot, ".next/server/app/api/playground");

const needles = [
  "node_modules/tone",
  'from "tone"',
  "from 'tone'",
  "mixBrain",
  "synthPresetPack",
  "neuralRender",
  "audioEngine",
  "generationService",
  "projectComposer",
  "midiGenerator",
  "from 'electron'",
  'from "electron"',
];

function walk(dir, hits) {
  for (const entry of readdirSync(dir)) {
    const full = path.join(dir, entry);
    if (statSync(full).isDirectory()) {
      walk(full, hits);
      continue;
    }
    if (!/\.(js|json)$/.test(entry)) continue;
    const text = readFileSync(full, "utf8");
    for (const needle of needles) {
      if (text.includes(needle)) {
        hits.push(`${path.relative(playgroundRoot, full)} contains ${needle}`);
      }
    }
  }
}

if (!existsSync(serverDir)) {
  console.error("No production server output at .next/server/app/api/playground. Run npm run build first.");
  process.exit(1);
}

const hits = [];
walk(serverDir, hits);
if (hits.length > 0) {
  console.error("Forbidden modules in playground API server graph:");
  for (const hit of hits) {
    console.error(` - ${hit}`);
  }
  process.exit(1);
}

console.log("Playground API server graph has no Tone/Electron/Mix Brain/FFmpeg imports.");
