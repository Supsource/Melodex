import path from "node:path";

import type { NextConfig } from "next";

const repoRoot = path.resolve(process.cwd(), "../..");

const nextConfig: NextConfig = {
  // Must match outputFileTracingRoot so Next can compile ../../src compose files
  // and include the repo SoundFont on Vercel.
  turbopack: {
    root: repoRoot,
  },
  outputFileTracingRoot: repoRoot,
  serverExternalPackages: ["tone", "spessasynth_lib", "spessasynth_core"],
};

export default nextConfig;
