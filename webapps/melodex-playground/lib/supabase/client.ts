import { createBrowserClient } from "@supabase/ssr";

import { authCookieOptionsForHost } from "@/lib/auth/cookie-options";

const supabaseUrl = process.env.NEXT_PUBLIC_SUPABASE_URL;
const supabaseAnonKey = process.env.NEXT_PUBLIC_SUPABASE_ANON_KEY;

export function createClient() {
  if (!supabaseUrl || !supabaseAnonKey) {
    throw new Error(
      "Missing Supabase env vars. Set NEXT_PUBLIC_SUPABASE_URL and NEXT_PUBLIC_SUPABASE_ANON_KEY in .env"
    );
  }

  const cookieOptions =
    typeof window === "undefined"
      ? undefined
      : authCookieOptionsForHost(window.location.host, window.location.protocol === "https:");

  return cookieOptions
    ? createBrowserClient(supabaseUrl, supabaseAnonKey, { cookieOptions })
    : createBrowserClient(supabaseUrl, supabaseAnonKey);
}
