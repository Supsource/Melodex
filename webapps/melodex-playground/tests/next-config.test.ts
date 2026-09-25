import { readFileSync } from "node:fs";
import { describe, expect, it } from "vitest";

import nextConfig from "../next.config";

describe("playground Next config", () => {
  it("runs local next dev on webpack so Turbopack HMR cannot panic", () => {
    const pkg = JSON.parse(readFileSync(new URL("../package.json", import.meta.url), "utf8")) as {
      scripts: { dev: string };
    };
    expect(pkg.scripts.dev).toContain("--webpack");
  });
  it("aliases zod from the Next app directory for Turbopack dev", () => {
    expect(nextConfig.turbopack?.resolveAlias?.zod).toBe("./node_modules/zod");
  });

  it("points webpack at this app's node_modules for Vercel production builds", () => {
    const config = { resolve: { modules: ["node_modules"], alias: {} as Record<string, string> } };
    const next = nextConfig.webpack?.(config, {
      dir: ".",
      dev: false,
      isServer: true,
      buildId: "test",
      config: nextConfig,
      defaultLoaders: { babel: {} },
      totalPages: 1,
      webpack: {},
    } as never);
    expect(next.resolve?.modules?.[0]).toMatch(/melodex-playground[/\\]node_modules$/);
    expect(String(next.resolve?.alias?.zod)).toMatch(/melodex-playground[/\\]node_modules[/\\]zod$/);
  });
});
