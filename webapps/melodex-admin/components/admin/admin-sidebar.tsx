"use client";

import Link from "next/link";
import { usePathname } from "next/navigation";

import { cn } from "@/lib/utils";

const groups = [
  {
    label: "Overview",
    items: [{ href: "/dashboard", label: "Overview" }],
  },
  {
    label: "Users",
    items: [
      { href: "/users", label: "All users" },
      { href: "/users/active", label: "Active in 2 minutes" },
      { href: "/users/paying", label: "Paying users" },
    ],
  },
  {
    label: "Product",
    items: [
      { href: "/product/usage", label: "Usage" },
      { href: "/product/funnel", label: "Funnel" },
      { href: "/product/retention", label: "Retention" },
    ],
  },
  {
    label: "AI",
    items: [
      { href: "/ai/usage", label: "AI usage" },
      { href: "/ai/errors", label: "AI errors" },
    ],
  },
  {
    label: "Revenue",
    items: [{ href: "/revenue", label: "Payments" }],
  },
  {
    label: "Reliability",
    items: [
      { href: "/reliability/errors", label: "Errors" },
      { href: "/reliability/health", label: "System health" },
    ],
  },
];

export function AdminSidebar({ email }: { email: string }) {
  const pathname = usePathname();

  return (
    <aside className="sticky top-0 flex h-svh w-56 shrink-0 flex-col border-r border-mdx-border bg-mdx-bg-elevated">
      <div className="border-b border-mdx-border px-4 py-4">
        <Link href="/dashboard" className="font-serif text-lg tracking-tight text-mdx-fg">
          Melodex
        </Link>
        <p className="mt-1 text-[11px] uppercase tracking-[0.14em] text-mdx-fg-subtle">Admin</p>
      </div>
      <nav className="flex-1 overflow-y-auto px-2 py-3">
        {groups.map((group) => (
          <div key={group.label} className="mb-4">
            <p className="px-2 pb-1 text-[11px] uppercase tracking-[0.14em] text-mdx-fg-subtle">{group.label}</p>
            {group.items.map((item) => {
              const active = item.href === "/users" ? pathname === "/users" : pathname === item.href || pathname.startsWith(`${item.href}/`);
              return (
                <Link
                  key={item.href}
                  href={item.href}
                  className={cn(
                    "block rounded-md px-2 py-1.5 text-sm",
                    active ? "bg-mdx-bg-subtle text-mdx-fg" : "text-mdx-fg-muted hover:bg-mdx-bg-subtle/70 hover:text-mdx-fg"
                  )}
                >
                  {item.label}
                </Link>
              );
            })}
          </div>
        ))}
      </nav>
      <form action="/api/admin/logout" method="post" className="border-t border-mdx-border p-3">
        <p className="truncate px-1 text-xs text-mdx-fg-muted">{email}</p>
        <button type="submit" className="mt-2 w-full rounded-md px-2 py-1.5 text-left text-sm text-mdx-fg-muted hover:bg-mdx-bg-subtle hover:text-mdx-fg">
          Log out
        </button>
      </form>
    </aside>
  );
}
