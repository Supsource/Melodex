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
        // Supabase env not configured — show Login link.
      } finally {
        setLoading(false);
      }
    })();

    return () => subscription?.unsubscribe();
  }, []);

  if (loading) {
    return (
      <div
        className={
          onDark
            ? "h-9 w-[4.5rem] animate-pulse rounded-full bg-white/20 sm:h-10 sm:w-[5.25rem]"
            : "h-9 w-[4.5rem] animate-pulse rounded-full bg-[#dee3e9] sm:h-10 sm:w-[5.25rem]"
        }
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
            ? "text-[14px] font-medium text-white transition-opacity hover:opacity-70"
            : "text-[14px] font-medium text-[#1c2b33] transition-opacity hover:opacity-70"
        }
      >
        Workspace
      </Link>
    );
  }

  return (
    <Link
      href="/login"
      className="inline-flex h-9 items-center rounded-full bg-[#b28735] px-4 text-[13px] tracking-[-0.14px] text-white hover:bg-[#946b24] sm:h-10 sm:px-5 sm:text-[14px]"
    >
      Login
    </Link>
  );
}
