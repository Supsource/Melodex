"use client";

import Image from "next/image";
import Link, { useLinkStatus } from "next/link";
import { usePathname, useRouter } from "next/navigation";
import { useState } from "react";
import { ArrowUpRight, LoaderCircle, LogOut } from "lucide-react";
import { createClient } from "@/lib/supabase/client";
import { cn } from "@/lib/utils";

type ProductUser = { email?: string | null; name: string; avatar?: string | null };
const navItems = [
  { label: "Overview", href: "/app" },
  { label: "Usage", href: "/app/usages" },
  { label: "Billing", href: "/app/pricing" },
  { label: "Settings", href: "/app/account" },
];

function PendingHint() {
  const { pending } = useLinkStatus();
  return (
    <span className="inline-flex size-3 shrink-0" role="status">
      {pending && <><LoaderCircle className="size-3 motion-safe:animate-spin" aria-hidden="true" /><span className="sr-only">Loading page</span></>}
    </span>
  );
}

export function ProductShell({ user, planLabel, children }: {
  user: ProductUser;
  planLabel: string;
  children: React.ReactNode;
}) {
  const pathname = usePathname();
  const router = useRouter();
  const [signingOut, setSigningOut] = useState(false);
  const [error, setError] = useState("");

  async function handleLogout() {
    setSigningOut(true);
    setError("");
    try {
      const { error } = await createClient().auth.signOut();
      if (error) throw error;
      router.push("/");
      router.refresh();
    } catch {
      setError("Could not sign out. Please try again.");
      setSigningOut(false);
    }
  }

  return (
    <div className="mdx-product flex min-h-svh flex-col bg-mdx-canvas text-mdx-ink">
      <a href="#workspace-content" className="sr-only focus:not-sr-only focus:fixed focus:left-4 focus:top-4 focus:z-50 focus:bg-mdx-surface focus:p-3">Skip to content</a>
      <header className="border-b border-mdx-hairline bg-white">
        <div className="mx-auto flex h-[76px] max-w-[1200px] items-center justify-between gap-4 px-5 sm:px-8">
          <Link href="/app" className="flex items-center gap-3" aria-label="Melodex overview">
            <Image src="/brand/icon.png" alt="" width={26} height={26} priority />
            <span className="text-[17px] font-semibold tracking-tight">Melodex</span>
            <span className="ml-2 hidden border-l border-mdx-hairline pl-4 text-xs text-mdx-muted sm:block">Account</span>
          </Link>
          <div className="flex items-center gap-4">
            <Link href="/download" className="hidden items-center gap-2 text-xs text-mdx-muted hover:text-mdx-ink sm:flex">Download Studio<ArrowUpRight className="size-3.5" /></Link>
            <span className="h-4 border-l border-mdx-hairline" aria-hidden="true" />
            <Link href="/app/account" className="max-w-36 truncate text-xs" title={user.email ?? user.name}>{user.name}</Link>
            <button onClick={handleLogout} disabled={signingOut} aria-label={signingOut ? "Signing out" : "Sign out"} className="p-2 text-mdx-muted hover:text-mdx-ink disabled:opacity-50">
              {signingOut ? <LoaderCircle className="size-4 motion-safe:animate-spin" /> : <LogOut className="size-4" />}
            </button>
          </div>
        </div>
        <div className="mx-auto flex max-w-[1200px] items-center justify-between px-5 sm:px-8">
          <nav aria-label="Account navigation" className="-mx-5 flex gap-5 overflow-x-auto px-5 sm:mx-0 sm:gap-8 sm:px-0">
            {navItems.map(({ label, href }) => (
              <Link key={href} href={href} aria-current={pathname === href ? "page" : undefined} className={cn("-mb-px flex items-center gap-1 border-b-2 pb-4 pt-2 text-[13px] transition-colors sm:gap-2", pathname === href ? "border-mdx-accent text-mdx-ink" : "border-transparent text-mdx-muted hover:text-mdx-ink")}>
                {label}<PendingHint />
              </Link>
            ))}
          </nav>
          <span className="hidden font-mono text-[10px] uppercase tracking-widest text-mdx-muted sm:block">{planLabel} plan</span>
        </div>
        {error && <p role="alert" className="mx-auto max-w-[1200px] px-5 py-3 text-xs text-destructive sm:px-8">{error}</p>}
      </header>
      {children}
      <footer className="mx-auto flex w-full max-w-[1200px] items-center justify-between border-t border-mdx-hairline px-5 py-6 text-[11px] text-mdx-muted sm:px-8">
        <span>Melodex Studio</span>
        <div className="flex gap-5"><Link href="/contact" className="hover:text-mdx-ink">Support</Link><Link href="/changelogs" className="hover:text-mdx-ink">Changelog</Link></div>
      </footer>
    </div>
  );
}
export const ProductNavbar = ProductShell;
