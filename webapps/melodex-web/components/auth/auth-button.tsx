"use client";

import Link from "next/link";
import { useRouter } from "next/navigation";
import { useEffect, useState } from "react";
import type { User } from "@supabase/supabase-js";
import { LogOut } from "lucide-react";

import { createClient } from "@/lib/supabase/client";

export function AuthButton({ onDark = false }: { onDark?: boolean }) {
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
      <div className="flex items-center justify-end gap-3">
        <Link
          href="/app"
          className={
            onDark
              ? "hidden max-w-[10rem] truncate text-[14px] font-medium text-white transition-opacity hover:opacity-70 sm:block"
              : "hidden max-w-[10rem] truncate text-[14px] font-medium text-[#1c2b33] transition-opacity hover:opacity-70 sm:block"
          }
        >
          Workspace
        </Link>
        <button
          type="button"
          onClick={handleSignOut}
          className={
            onDark
              ? "inline-flex size-9 shrink-0 items-center justify-center rounded-full border-2 border-white/30 text-white hover:bg-white hover:text-[#1c2b33] sm:h-10 sm:w-auto sm:gap-2 sm:px-4 sm:text-[14px]"
              : "inline-flex size-9 shrink-0 items-center justify-center rounded-full border-2 border-[rgba(10,19,23,0.12)] text-[#1c2b33] hover:bg-[#1c2b33] hover:text-white sm:h-10 sm:w-auto sm:gap-2 sm:px-4 sm:text-[14px]"
          }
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
      className="inline-flex h-9 items-center rounded-full bg-[#b28735] px-4 text-[13px] tracking-[-0.14px] text-white hover:bg-[#946b24] sm:h-10 sm:px-5 sm:text-[14px]"
    >
      Login
    </Link>
  );
}
