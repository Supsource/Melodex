"use client";

import Link from "next/link";
import { usePathname, useRouter } from "next/navigation";
import {
  BarChart3,
  CreditCard,
  LayoutDashboard,
  LogOut,
  User,
} from "lucide-react";

import { createClient } from "@/lib/supabase/client";
import { cn } from "@/lib/utils";

const navItems = [
  { label: "Dashboard", href: "/app", icon: LayoutDashboard },
  { label: "Account", href: "/app/account", icon: User },
  { label: "Pricing", href: "/app/pricing", icon: CreditCard },
  { label: "Usages", href: "/app/usages", icon: BarChart3 },
];

export function ProductSidebar() {
  const pathname = usePathname();
  const router = useRouter();

  async function handleLogout() {
    const supabase = createClient();
    await supabase.auth.signOut();
    router.push("/login");
    router.refresh();
  }

  return (
    <aside className="flex h-full w-60 shrink-0 flex-col border-r border-mdx-border bg-mdx-bg-elevated">
      <div className="border-b border-mdx-border px-5 py-5">
        <Link
          href="/app"
          className="font-serif text-lg tracking-tight text-mdx-fg transition-opacity hover:opacity-80"
        >
          Melodex Studio
        </Link>
        <p className="mt-1 text-xs text-mdx-fg-subtle">Workspace</p>
      </div>

      <nav className="flex-1 space-y-1 p-3">
        {navItems.map(({ label, href, icon: Icon }) => {
          const active =
            href === "/app" ? pathname === "/app" : pathname.startsWith(href);

          return (
            <Link
              key={href}
              href={href}
              className={cn(
                "flex items-center gap-3 rounded-lg px-3 py-2.5 text-sm font-medium transition-colors duration-[var(--mdx-duration-fast)]",
                active
                  ? "bg-mdx-bg-subtle text-mdx-fg"
                  : "text-mdx-fg-muted hover:bg-mdx-bg-subtle/60 hover:text-mdx-fg"
              )}
            >
              <Icon className="size-4 shrink-0" />
              {label}
            </Link>
          );
        })}
      </nav>

      <div className="border-t border-mdx-border p-3">
        <button
          type="button"
          onClick={handleLogout}
          className="flex w-full items-center gap-3 rounded-lg px-3 py-2.5 text-sm font-medium text-mdx-fg-muted transition-colors duration-[var(--mdx-duration-fast)] hover:bg-mdx-bg-subtle hover:text-mdx-fg"
        >
          <LogOut className="size-4 shrink-0" />
          Logout
        </button>
      </div>
    </aside>
  );
}
