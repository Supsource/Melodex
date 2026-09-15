"use client";

import Link from "next/link";
import { useEffect, useState } from "react";
import type { User } from "@supabase/supabase-js";

import { createClient } from "@/lib/supabase/client";

export function AuthButton({ onDark = false }: { onDark?: boolean }) {
  const [user, setUser] = useState<User | null>(null);
  const [loading, setLoading] = useState(true);

  useEffect(() => {
    let subscription: { unsubscribe: () => void } | undefined;

    void (async () => {
      try {
        const supabase = createClient();
        const { data } = await supabase.auth.getUser();
        setUser(data.user);

        const { data: listener } = supabase.auth.onAuthStateChange(
          (_event, session) => {
            const next = session?.user ?? null;
            setUser((prev) => (prev?.id === next?.id ? prev : next));
          }
        );
        subscription = listener.subscription;
      } catch {
        // Supabase env not configured — show Sign in link.
      } finally {
        setLoading(false);
      }
    })();

    return () => subscription?.unsubscribe();
  }, []);

  if (loading) {
    return (
      <div
        className="h-4 w-12 animate-pulse rounded-sm bg-mdx-hairline"
        aria-hidden
      />
    );
  }

  if (user) {
    return (
      <Link
        href="/app"
        className={
          onDark
            ? "text-[13px] text-white/80 transition-colors hover:text-mdx-accent"
            : "text-[13px] text-[#1c2b33] transition-colors hover:text-mdx-accent"
        }
      >
        Workspace
      </Link>
    );
  }

  return (
    <Link
      href="/login"
      className={
        onDark
          ? "text-[13px] text-white/80 transition-colors hover:text-mdx-accent"
          : "text-[13px] text-[#1c2b33] transition-colors hover:text-mdx-accent"
      }
    >
      Sign in
    </Link>
  );
}
