import { createRequire } from "node:module";
import path from "node:path";
import { fileURLToPath } from "node:url";

import type { NextConfig } from "next";

const require = createRequire(import.meta.url);
const playgroundRoot = path.dirname(fileURLToPath(import.meta.url));
const repoRoot = path.resolve(playgroundRoot, "../..");
const playgroundModules = path.join(playgroundRoot, "node_modules");

const nextConfig: NextConfig = {
  // Repo root so ../../src and the SoundFont are visible. Dev and production
  // use webpack (--webpack): Turbopack HMR panics with this root, and Vercel
  // aliases zod relative to the wrong folder.
  turbopack: {
    root: repoRoot,
    resolveAlias: {
      zod: "./node_modules/zod",
    },
  },
  outputFileTracingRoot: repoRoot,
  serverExternalPackages: ["tone", "spessasynth_lib", "spessasynth_core"],
  webpack: (config) => {
    config.resolve ??= {};
    config.resolve.modules = [
      playgroundModules,
      ...(Array.isArray(config.resolve.modules) ? config.resolve.modules : ["node_modules"]),
    ];
    config.resolve.alias = {
      ...(typeof config.resolve.alias === "object" && config.resolve.alias && !Array.isArray(config.resolve.alias)
        ? config.resolve.alias
        : {}),
      zod: path.dirname(require.resolve("zod/package.json")),
    };
    return config;
  },
};

export default nextConfig;
