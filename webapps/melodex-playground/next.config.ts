import { createRequire } from "node:module";
import path from "node:path";
import { fileURLToPath } from "node:url";

import type { NextConfig } from "next";

const require = createRequire(import.meta.url);
const playgroundRoot = path.dirname(fileURLToPath(import.meta.url));
const repoRoot = path.resolve(playgroundRoot, "../..");

/** Turbopack treats `/abs/path` as a server-relative `./abs/path`. Stay relative to turbopack.root. */
function aliasFromRepo(packageName: string): string {
  const packageRoot = path.dirname(require.resolve(`${packageName}/package.json`));
  const relative = path.relative(repoRoot, packageRoot).replaceAll("\\", "/");
  return relative.startsWith(".") ? relative : `./${relative}`;
}

const nextConfig: NextConfig = {
  // Must match outputFileTracingRoot so Next can compile ../../src compose files
  // and include the repo SoundFont on Vercel.
  turbopack: {
    root: repoRoot,
    resolveAlias: {
      // src/services/aiInterpreter.ts imports zod; Vercel has no repo-root node_modules.
      zod: aliasFromRepo("zod"),
    },
  },
  outputFileTracingRoot: repoRoot,
  serverExternalPackages: ["tone", "spessasynth_lib", "spessasynth_core"],
};

export default nextConfig;
