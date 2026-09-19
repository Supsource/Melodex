import { describe, expect, it } from "vitest";

import nextConfig from "../next.config";

describe("playground Next config", () => {
  it("aliases zod to this app's node_modules for Vercel turbopack.root", () => {
    expect(nextConfig.turbopack?.resolveAlias?.zod).toBe(
      "./webapps/melodex-playground/node_modules/zod"
    );
  });
});
