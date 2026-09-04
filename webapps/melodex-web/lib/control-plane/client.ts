import { createClient } from "@/lib/supabase/server";

import { controlApiBaseUrl } from "./url";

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

  return fetch(`${controlApiBaseUrl()}${path}`, {
    ...init,
    headers,
    cache: "no-store",
  });
}
