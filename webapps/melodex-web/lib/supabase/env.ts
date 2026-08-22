function getEnv(name: string): string | undefined {
  return process.env[name];
}

export function getSupabaseUrl(): string {
  const url =
    getEnv("NEXT_PUBLIC_SUPABASE_URL") ?? getEnv("VITE_SUPABASE_URL");

  if (!url) {
    throw new Error(
      "Missing Supabase URL. Set NEXT_PUBLIC_SUPABASE_URL in .env"
    );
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
