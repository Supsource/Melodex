import { describe, expect, it } from "vitest";

import nextConfig from "../next.config";

describe("playground Next config", () => {
  it("aliases zod from the Next app directory (Vercel Root Directory)", () => {
    expect(nextConfig.turbopack?.resolveAlias?.zod).toBe("./node_modules/zod");
  });
});
