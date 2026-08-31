"use client";

import Link from "next/link";
import { useRouter } from "next/navigation";
import { useEffect, useState } from "react";
import type { User } from "@supabase/supabase-js";
import { LogOut } from "lucide-react";

import { createClient } from "@/lib/supabase/client";

export function AuthButton() {
  const router = useRouter();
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

  async function handleSignOut() {
    try {
      const supabase = createClient();
      await supabase.auth.signOut();
    } catch {
      // Env not configured — still send user to marketing home.
    }
    router.push("/");
    router.refresh();
  }

  if (loading) {
    return (
      <div
        className="h-9 w-9 rounded-full border border-transparent sm:w-[7.25rem]"
        aria-hidden
      />
    );
  }

  if (user) {
    return (
      <div className="flex items-center justify-end gap-3">
        <Link
          href="/app"
          className="hidden max-w-[10rem] truncate text-sm text-mdx-fg-muted transition-colors hover:text-mdx-fg sm:block"
        >
          Workspace
        </Link>
        <button
          type="button"
          onClick={handleSignOut}
          className="inline-flex size-9 shrink-0 items-center justify-center rounded-full border border-mdx-border-strong text-mdx-fg transition-colors duration-[var(--mdx-duration-base)] hover:border-mdx-accent hover:text-mdx-accent sm:h-9 sm:w-auto sm:gap-2 sm:px-4"
        >
          <LogOut className="size-3.5" />
          <span className="sr-only sm:not-sr-only sm:inline">Sign out</span>
        </button>
      </div>
    );
  }

  return (
    <Link
      href="/login"
      className="rounded-full border border-mdx-border-strong px-5 py-2 text-sm font-medium text-mdx-fg transition-colors duration-[var(--mdx-duration-base)] hover:border-mdx-accent hover:text-mdx-accent"
    >
      Login
    </Link>
  );
}
