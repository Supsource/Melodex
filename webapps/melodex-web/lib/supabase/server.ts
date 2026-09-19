import { createServerClient } from "@supabase/ssr";
import { cookies, headers } from "next/headers";

import { authCookieOptionsForHost, mergeAuthCookieOptions, requestIsSecure } from "@/lib/auth/cookie-options";
import { getSupabaseAnonKey, getSupabaseUrl } from "./env";

export async function createClient() {
  const cookieStore = await cookies();
  const headerStore = await headers();
  const extra = authCookieOptionsForHost(headerStore.get("host") ?? "", requestIsSecure(headerStore));

  return createServerClient(getSupabaseUrl(), getSupabaseAnonKey(), {
    cookies: {
      getAll() {
        return cookieStore.getAll();
      },
      setAll(cookiesToSet) {
        try {
          cookiesToSet.forEach(({ name, value, options }) => {
            cookieStore.set(name, value, mergeAuthCookieOptions(options, extra));
          });
        } catch {
          // setAll can fail in Server Components; middleware handles refresh.
        }
      },
    },
  });
}
