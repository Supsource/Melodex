"use client";

import Link from "next/link";
import { usePathname, useRouter } from "next/navigation";
import { useState } from "react";
import {
  BarChart3,
  ChevronDown,
  CreditCard,
  LayoutDashboard,
  LogOut,
  User,
} from "lucide-react";

import { createClient } from "@/lib/supabase/client";
import { cn } from "@/lib/utils";

type ProductUser = {
  email?: string | null;
  name: string;
  avatar?: string | null;
};

const navItems = [
  { label: "Dashboard", href: "/app", icon: LayoutDashboard },
  { label: "Account", href: "/app/account", icon: User },
  { label: "Pricing", href: "/app/pricing", icon: CreditCard },
  { label: "Usage", href: "/app/usages", icon: BarChart3 },
];

export function ProductNavbar({
  user,
  planLabel,
}: {
  user: ProductUser;
  planLabel: string;
}) {
  const pathname = usePathname();
  const router = useRouter();
  const [menuOpen, setMenuOpen] = useState(false);

  async function handleLogout() {
    const supabase = createClient();
    await supabase.auth.signOut();
    router.push("/");
    router.refresh();
  }

  const initials = user.name
    .split(" ")
    .map((part) => part[0])
    .join("")
    .slice(0, 2)
    .toUpperCase();

  return (
    <header className="sticky top-0 z-50 border-b border-mdx-border/60 bg-mdx-bg/80 backdrop-blur-xl">
      <div className="mx-auto flex h-14 max-w-7xl items-center gap-6 px-4 sm:px-6 lg:px-8">
        <Link
          href="/app"
          className="shrink-0 font-serif text-lg tracking-tight text-mdx-fg transition-opacity hover:opacity-80"
        >
          Melodex
        </Link>

        <nav className="hidden items-center gap-1 md:flex">
          {navItems.map(({ label, href, icon: Icon }) => {
            const active =
              href === "/app" ? pathname === "/app" : pathname.startsWith(href);

            return (
              <Link
                key={href}
                href={href}
                className={cn(
                  "flex items-center gap-2 rounded-lg px-3 py-2 text-sm font-medium transition-colors duration-[var(--mdx-duration-fast)]",
                  active
                    ? "bg-mdx-bg-subtle text-mdx-fg"
                    : "text-mdx-fg-muted hover:bg-mdx-bg-subtle/50 hover:text-mdx-fg"
                )}
              >
                <Icon className="size-3.5" />
                {label}
              </Link>
            );
          })}
        </nav>

        <div className="ml-auto flex items-center gap-3">
          <span className="hidden rounded-full border border-mdx-accent/30 bg-mdx-accent/10 px-2.5 py-0.5 text-xs font-medium text-mdx-accent sm:inline">
            {planLabel}
          </span>

          <div className="relative">
            <button
              type="button"
              onClick={() => setMenuOpen((open) => !open)}
              className="flex items-center gap-2 rounded-full border border-mdx-border py-1 pl-1 pr-2.5 transition-colors hover:border-mdx-border-strong"
            >
              {user.avatar ? (
                // eslint-disable-next-line @next/next/no-img-element
                <img
                  src={user.avatar}
                  alt=""
                  className="size-7 rounded-full object-cover"
                />
              ) : (
                <div className="flex size-7 items-center justify-center rounded-full bg-mdx-bg-subtle text-xs font-medium text-mdx-fg">
                  {initials}
                </div>
              )}
              <span className="hidden max-w-[8rem] truncate text-sm text-mdx-fg-muted sm:block">
                {user.name}
              </span>
              <ChevronDown className="size-3.5 text-mdx-fg-subtle" />
            </button>

            {menuOpen ? (
              <>
                <button
                  type="button"
                  aria-label="Close menu"
                  className="fixed inset-0 z-40"
                  onClick={() => setMenuOpen(false)}
                />
                <div className="absolute right-0 z-50 mt-2 w-52 overflow-hidden rounded-xl border border-mdx-border bg-mdx-bg-elevated py-1 shadow-2xl">
                  <div className="border-b border-mdx-border px-3 py-2.5">
                    <p className="truncate text-sm font-medium text-mdx-fg">
                      {user.name}
                    </p>
                    <p className="truncate text-xs text-mdx-fg-muted">
                      {user.email}
                    </p>
                  </div>
                  <Link
                    href="/app/account"
                    onClick={() => setMenuOpen(false)}
                    className="flex items-center gap-2 px-3 py-2 text-sm text-mdx-fg-muted transition-colors hover:bg-mdx-bg-subtle hover:text-mdx-fg"
                  >
                    <User className="size-3.5" />
                    Account
                  </Link>
                  <button
                    type="button"
                    onClick={() => {
                      setMenuOpen(false);
                      void handleLogout();
                    }}
                    className="flex w-full items-center gap-2 px-3 py-2 text-sm text-mdx-fg-muted transition-colors hover:bg-mdx-bg-subtle hover:text-mdx-fg"
                  >
                    <LogOut className="size-3.5" />
                    Log out
                  </button>
                </div>
              </>
            ) : null}
          </div>
        </div>
      </div>

      <nav className="flex gap-1 overflow-x-auto border-t border-mdx-border/40 px-4 py-2 md:hidden">
        {navItems.map(({ label, href }) => {
          const active =
            href === "/app" ? pathname === "/app" : pathname.startsWith(href);

          return (
            <Link
              key={href}
              href={href}
              className={cn(
                "shrink-0 rounded-full px-3 py-1.5 text-xs font-medium transition-colors",
                active
                  ? "bg-mdx-bg-subtle text-mdx-fg"
                  : "text-mdx-fg-muted"
              )}
            >
              {label}
            </Link>
          );
        })}
      </nav>
    </header>
  );
}
