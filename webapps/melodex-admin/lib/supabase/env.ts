/** Safe for Edge middleware — returns undefined instead of throwing. */
export function getSupabaseEnv(): {
  url: string;
  anonKey: string;
} | null {
  const url =
    process.env.NEXT_PUBLIC_SUPABASE_URL ?? process.env.VITE_SUPABASE_URL;
  const anonKey =
    process.env.NEXT_PUBLIC_SUPABASE_ANON_KEY ??
    process.env.VITE_SUPABASE_ANON_KEY;

  if (!url || !anonKey) {
    return null;
  }

  return { url, anonKey };
}

function getEnv(name: string): string | undefined {
  return process.env[name];
}

export function getSupabaseUrl(): string {
  const url =
    getEnv("SUPABASE_URL") ??
    getEnv("NEXT_PUBLIC_SUPABASE_URL") ??
    getEnv("VITE_SUPABASE_URL");

  if (!url) {
    throw new Error("Missing Supabase URL. Set SUPABASE_URL in the server environment.");
  }

  return url;
}

export function getSupabaseAnonKey(): string {
  const key =
    getEnv("NEXT_PUBLIC_SUPABASE_ANON_KEY") ?? getEnv("VITE_SUPABASE_ANON_KEY");

  if (!key) {
    throw new Error(
      "Missing Supabase anon key. Set NEXT_PUBLIC_SUPABASE_ANON_KEY in .env"
    );
  }

  return key;
}
