import "server-only";

import { configureAirouterRuntime } from "../../../src/ai/airouter/config";
import { controlApiBaseUrl } from "./control-plane/url";

export function installPlaygroundAirouterTransport(accessToken: string): void {
  const baseUrl = `${controlApiBaseUrl().replace(/\/+$/, "")}/v1/ai`;

  configureAirouterRuntime({
    getBaseUrl: () => baseUrl,
    getKey: () => accessToken,
    isConfigured: () => Boolean(accessToken),
    fetchImpl: async (input, init) => {
      const headers = new Headers(init?.headers);
      headers.set("Authorization", `Bearer ${accessToken}`);
      return fetch(input, { ...init, headers });
    },
  });
}
