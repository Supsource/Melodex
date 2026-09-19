import "server-only";

import { createClient } from "@/lib/supabase/server";

import { controlApiBaseUrl } from "./url";

import { PlaygroundError } from "@/lib/playground-errors";

export { bearerFromRequest, controlApiBaseUrl } from "./url";

export async function getSessionAccessToken(): Promise<string | null> {
  const supabase = await createClient();
  const { data } = await supabase.auth.getSession();
  return data.session?.access_token ?? null;
}

export async function controlFetch(
  path: string,
  init: RequestInit = {},
  accessToken?: string | null
): Promise<Response> {
  const token = accessToken ?? (await getSessionAccessToken());
  if (!token) {
    return new Response(JSON.stringify({ error: "Unauthorized" }), {
      status: 401,
      headers: { "Content-Type": "application/json" },
    });
  }

  const headers = new Headers(init.headers);
  headers.set("Authorization", `Bearer ${token}`);
  headers.set("Accept", "application/json");

  try {
    return await fetch(`${controlApiBaseUrl()}${path}`, {
      ...init,
      headers,
      cache: "no-store",
    });
  } catch {
    throw new PlaygroundError(
      "control_plane_unavailable",
      "Could not reach the Melodex API. Start the local API on port 18080 or check MELODEX_API_URL.",
      503
    );
  }
}
