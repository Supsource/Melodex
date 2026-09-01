import type { User } from "@supabase/supabase-js";
import { createClient as createSupabaseClient } from "@supabase/supabase-js";

import { createClient as createCookieClient } from "@/lib/supabase/server";
import { getSupabaseAnonKey, getSupabaseUrl } from "@/lib/supabase/env";

export async function getUserFromRequest(request: Request): Promise<User | null> {
  const authorization = request.headers.get("authorization");
  if (authorization?.toLowerCase().startsWith("bearer ")) {
    const token = authorization.slice(7).trim();
    if (!token) {
      return null;
    }
    const supabase = createSupabaseClient(getSupabaseUrl(), getSupabaseAnonKey(), {
      auth: { persistSession: false, autoRefreshToken: false },
    });
    const { data, error } = await supabase.auth.getUser(token);
    if (error || !data.user) {
      return null;
    }
    return data.user;
  }

  const supabase = await createCookieClient();
  const { data } = await supabase.auth.getUser();
  return data.user ?? null;
}

export async function getCookieUser(): Promise<User | null> {
  const supabase = await createCookieClient();
  const { data } = await supabase.auth.getUser();
  return data.user ?? null;
}
