import path from "node:path";
import { fileURLToPath } from "node:url";

import type { NextConfig } from "next";

const playgroundRoot = path.dirname(fileURLToPath(import.meta.url));
const repoRoot = path.resolve(playgroundRoot, "../..");

const nextConfig: NextConfig = {
  // Must match outputFileTracingRoot so Next can compile ../../src compose files
  // and include the repo SoundFont on Vercel.
  turbopack: {
    root: repoRoot,
    resolveAlias: {
      // Vercel resolves this relative to [project]/webapps/melodex-playground, not repo root.
      zod: "./node_modules/zod",
    },
  },
  outputFileTracingRoot: repoRoot,
  serverExternalPackages: ["tone", "spessasynth_lib", "spessasynth_core"],
};

export default nextConfig;
