"use client";

import Link from "@/components/admin/admin-link";
import { usePathname, useRouter } from "next/navigation";
import { useState, useTransition } from "react";
import {
  Activity,
  AudioLines,
  ChartNoAxesCombined,
  ChevronDown,
  CreditCard,
  LayoutDashboard,
  LogOut,
  Menu,
  PanelLeftClose,
  RefreshCw,
  Search,
  ShieldCheck,
  Sparkles,
  Users,
  X,
} from "lucide-react";
import { cn } from "@/lib/utils";

const groups = [
  {
    label: "Workspace",
    icon: LayoutDashboard,
    items: [{ href: "/dashboard", label: "Overview" }],
  },
  {
    label: "Audience",
    icon: Users,
    items: [
      { href: "/users", label: "All users" },
      { href: "/users/active", label: "Active now" },
      { href: "/users/paying", label: "Paying users" },
    ],
  },
  {
    label: "Product analytics",
    icon: ChartNoAxesCombined,
    items: [
      { href: "/product/usage", label: "Usage" },
      { href: "/product/funnel", label: "Conversion funnel" },
      { href: "/product/retention", label: "Retention" },
    ],
  },
  {
    label: "AI studio",
    icon: Sparkles,
    items: [
      { href: "/ai/usage", label: "AI usage" },
      { href: "/ai/errors", label: "AI errors" },
    ],
  },
  {
    label: "Revenue",
    icon: CreditCard,
    items: [{ href: "/revenue", label: "Payments" }],
  },
  {
    label: "Operations",
    icon: Activity,
    items: [
      { href: "/reliability/errors", label: "Errors" },
      { href: "/reliability/health", label: "System health" },
    ],
  },
];

export function AdminShell({
  email,
  children,
}: {
  email: string;
  children: React.ReactNode;
}) {
  const pathname = usePathname();
  const router = useRouter();
  const [collapsed, setCollapsed] = useState(true);
  const [mobileOpen, setMobileOpen] = useState(false);
  const [pending, startTransition] = useTransition();
  const current =
    groups
      .flatMap((group) => group.items)
      .find((item) => item.href === pathname)?.label ?? "User details";

  return (
    <div
      className="flex min-h-svh"
      onKeyDown={(event) => {
        if (event.key === "Escape") setMobileOpen(false);
      }}
    >
      <a
        href="#admin-content"
        className="sr-only focus:not-sr-only focus:fixed focus:left-4 focus:top-4 focus:z-[70] focus:rounded-lg focus:bg-white focus:p-3"
      >
        Skip to content
      </a>
      {mobileOpen && (
        <button
          className="fixed inset-0 z-40 bg-slate-900/30 lg:hidden"
          aria-label="Close navigation"
          onClick={() => setMobileOpen(false)}
        />
      )}
      <aside
        aria-label="Admin sidebar"
        className={cn(
          "fixed inset-y-0 left-0 z-50 flex w-64 shrink-0 flex-col border-r border-mdx-border bg-white transition-[width,transform] lg:sticky lg:top-0 lg:h-svh lg:translate-x-0",
          mobileOpen
            ? "visible translate-x-0"
            : "invisible -translate-x-full lg:visible",
          collapsed && "lg:w-[76px]",
        )}
      >
        <div className="flex h-20 items-center gap-3 px-[18px]">
          <Link
            href="/dashboard"
            aria-label="Melodex overview"
            className="flex size-10 shrink-0 items-center justify-center rounded-xl bg-neutral-900 text-white"
          >
            <AudioLines className="size-6" />
          </Link>
          <div className={cn("flex-1", collapsed && "lg:hidden")}>
            <p className="text-xl font-semibold tracking-tight">
              Melodex<span className="text-neutral-800">.</span>
            </p>
            <p className="text-[10px] font-semibold uppercase tracking-[.2em] text-mdx-fg-muted">
              Admin workspace
            </p>
          </div>
          <button
            aria-label="Close navigation"
            onClick={() => setMobileOpen(false)}
            className="p-1 lg:hidden"
          >
            <X className="size-5" />
          </button>
        </div>
        <nav
          aria-label="Main navigation"
          className="flex-1 space-y-2 overflow-y-auto px-3 py-2"
        >
          {groups.map(({ label, icon: Icon, items }) => {
            const activeGroup =
              items.some(
                (item) =>
                  pathname === item.href ||
                  (item.href !== "/users" &&
                    pathname.startsWith(`${item.href}/`)),
              ) ||
              (label === "Audience" && pathname.startsWith("/users/"));
            return (
              <div key={`${label}-${pathname}`}>
                {collapsed && (
                  <Link
                    href={items[0].href}
                    title={label}
                    aria-label={label}
                    aria-current={activeGroup ? "page" : undefined}
                    className={cn(
                      "mx-auto hidden size-11 items-center justify-center rounded-xl transition-colors lg:flex",
                      activeGroup
                        ? "bg-neutral-900 text-white"
                        : "text-neutral-600 hover:bg-neutral-100",
                    )}
                  >
                    <Icon className="size-[19px]" strokeWidth={1.7} />
                  </Link>
                )}
                <details
                  open={activeGroup || label === "Workspace"}
                  className={cn("group", collapsed && "lg:hidden")}
                >
                  <summary
                    title={collapsed ? label : undefined}
                    className={cn(
                      "flex items-center gap-3 rounded-lg px-3 py-2.5 text-xs font-semibold text-mdx-fg-muted hover:bg-neutral-50",
                      activeGroup && "text-neutral-800",
                    )}
                  >
                    <Icon className="size-[18px] shrink-0" />
                    <span className={cn("flex-1", collapsed && "lg:hidden")}>
                      {label}
                    </span>
                    <ChevronDown
                      className={cn(
                        "panel-chevron size-3.5",
                        collapsed && "lg:hidden",
                      )}
                    />
                  </summary>
                  <div
                    className={cn(
                      "ml-5 mt-1 space-y-1 border-l border-mdx-border pl-3",
                      collapsed && "lg:ml-0 lg:border-0 lg:pl-0",
                    )}
                  >
                    {items.map((item) => (
                      <Link
                        key={item.href}
                        href={item.href}
                        onClick={() => {
                          setMobileOpen(false);
                        }}
                        aria-current={
                          pathname === item.href ? "page" : undefined
                        }
                        title={item.label}
                        className={cn(
                          "block rounded-lg px-3 py-2 text-[13px] transition-colors",
                          pathname === item.href
                            ? "bg-neutral-100 font-semibold text-neutral-800"
                            : "text-mdx-fg-muted hover:bg-neutral-50 hover:text-mdx-fg",
                          collapsed && "lg:px-1 lg:text-center lg:text-[10px]",
                        )}
                      >
                        {item.label}
                      </Link>
                    ))}
                  </div>
                </details>
              </div>
            );
          })}
        </nav>
        <div className="border-t border-mdx-border p-4">
          <div
            className={cn(
              "mb-4 flex items-center gap-2 rounded-lg bg-neutral-50 px-3 py-2 text-xs text-mdx-fg-muted",
              collapsed && "lg:hidden",
            )}
          >
            <ShieldCheck className="size-4 text-neutral-800" />
            Admin access
          </div>
          <form
            action="/api/admin/logout"
            method="post"
            className="flex items-center gap-2"
          >
            <div
              className={cn(
                "flex size-9 shrink-0 items-center justify-center rounded-full bg-neutral-100 text-xs font-bold text-neutral-800",
                collapsed && "lg:hidden",
              )}
            >
              {email.slice(0, 2).toUpperCase()}
            </div>
            <div className={cn("min-w-0 flex-1", collapsed && "lg:hidden")}>
              <p className="text-xs font-semibold">Administrator</p>
              <p
                className="truncate text-[11px] text-mdx-fg-muted"
                title={email}
              >
                {email}
              </p>
            </div>
            <button
              type="submit"
              aria-label="Log out"
              title="Log out"
              className="rounded-lg p-2 text-mdx-fg-muted hover:bg-neutral-100"
            >
              <LogOut className="size-4" />
            </button>
          </form>
        </div>
      </aside>
      <div className="min-w-0 flex-1">
        <header className="sticky top-0 z-30 flex h-20 items-center gap-4 border-b border-mdx-border bg-white/95 px-5 backdrop-blur-md lg:px-8">
          <button
            type="button"
            aria-label="Open navigation"
            aria-expanded={mobileOpen}
            onClick={() => setMobileOpen(true)}
            className="rounded-lg p-2 hover:bg-neutral-50 lg:hidden"
          >
            <Menu className="size-5" />
          </button>
          <button
            type="button"
            aria-label={collapsed ? "Expand sidebar" : "Collapse sidebar"}
            aria-expanded={!collapsed}
            onClick={() => setCollapsed(!collapsed)}
            className="hidden rounded-lg p-2 text-mdx-fg-muted hover:bg-neutral-50 lg:block"
          >
            <PanelLeftClose
              className={cn("size-[18px]", collapsed && "rotate-180")}
            />
          </button>
          <p className="text-base font-medium">
            {current === "Overview" ? "Dashboard" : current}
          </p>
          <form
            action="/users"
            className="ml-auto hidden items-center gap-2 rounded-lg border border-mdx-border bg-neutral-50 px-3 py-2 md:flex"
          >
            <Search className="size-4 text-mdx-fg-muted" />
            <input
              name="q"
              aria-label="Search users"
              placeholder="Search users…"
              className="w-36 bg-transparent text-xs outline-none lg:w-44"
            />
          </form>
          <button
            type="button"
            disabled={pending}
            onClick={() => startTransition(() => router.refresh())}
            className="ml-auto flex items-center gap-2 rounded-lg border border-mdx-border bg-white px-3 py-2 text-xs font-medium hover:bg-neutral-50 disabled:opacity-50 md:ml-0"
          >
            <RefreshCw className={cn("size-3.5", pending && "animate-spin")} />
            <span>{pending ? "Refreshing…" : "Refresh"}</span>
          </button>
          <div className="hidden items-center gap-2 border-l border-mdx-border pl-4 sm:flex">
            <div className="flex size-8 items-center justify-center rounded-full bg-neutral-900 text-[10px] font-medium text-white">
              {email.slice(0, 2).toUpperCase()}
            </div>
            <div className="hidden xl:block">
              <p className="text-xs font-medium">Melodex</p>
              <p className="text-[10px] text-mdx-fg-muted">Administrator</p>
            </div>
          </div>
        </header>
        <main
          id="admin-content"
          className="mx-auto max-w-[1600px] px-4 py-7 sm:px-6 lg:px-8 lg:py-8"
        >
          {children}
        </main>
        <footer className="mx-auto flex max-w-[1600px] justify-between gap-4 px-6 pb-6 text-[11px] text-mdx-fg-muted">
          <span>Melodex · Admin workspace</span>
          <span>All times in UTC</span>
        </footer>
      </div>
    </div>
  );
}
