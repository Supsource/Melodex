import { copyFileSync, existsSync, mkdirSync } from "node:fs";
import path from "node:path";
import { fileURLToPath } from "node:url";

const appDir = path.dirname(fileURLToPath(import.meta.url));
const destDir = path.join(appDir, "..", "public", "worklets");
const dest = path.join(destDir, "spessasynth_processor.js");

const candidates = [
  path.join(appDir, "..", "node_modules", "spessasynth_lib", "dist", "spessasynth_processor.min.js"),
  path.join(appDir, "..", "node_modules", "spessasynth_lib", "spessasynth_processor.min.js"),
  path.join(appDir, "..", "node_modules", "spessasynth_lib", "src", "synthesizer", "worklet_processor.js"),
  path.join(
    appDir,
    "..",
    "node_modules",
    "spessasynth_lib",
    "dist",
    "spessasynth_processor.js"
  ),
];

const source = candidates.find((file) => existsSync(file));
if (!source) {
  console.warn("[melodex-playground] spessasynth worklet not found. Playback will report a SoundFont error.");
  process.exit(0);
}

mkdirSync(destDir, { recursive: true });
copyFileSync(source, dest);
console.info(`[melodex-playground] Copied SoundFont worklet to ${path.relative(appDir + "/..", dest)}`);
