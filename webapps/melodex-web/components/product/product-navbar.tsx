"use client";

import Image from "next/image";
import Link from "next/link";
import { usePathname, useRouter } from "next/navigation";
import { useState } from "react";
import {
  BarChart3,
  CreditCard,
  LayoutDashboard,
  LogOut,
  Menu,
  Settings,
  X,
} from "lucide-react";

import { createClient } from "@/lib/supabase/client";
import { cn } from "@/lib/utils";

type ProductUser = {
  email?: string | null;
  name: string;
  avatar?: string | null;
};

const navItems = [
  { label: "Overview", href: "/app", icon: LayoutDashboard },
  { label: "Settings", href: "/app/account", icon: Settings },
  { label: "Billing", href: "/app/pricing", icon: CreditCard },
  { label: "Usage", href: "/app/usages", icon: BarChart3 },
];

function isActive(pathname: string, href: string) {
  return href === "/app" ? pathname === "/app" : pathname.startsWith(href);
}

export function ProductShell({
  user,
  planLabel,
  children,
}: {
  user: ProductUser;
  planLabel: string;
  children: React.ReactNode;
}) {
  const pathname = usePathname();
  const router = useRouter();
  const [menuOpen, setMenuOpen] = useState(false);
  const [mobileOpen, setMobileOpen] = useState(false);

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
    <div className="flex min-h-svh bg-mdx-canvas text-mdx-ink">
      <aside className="sticky top-0 hidden h-svh w-64 shrink-0 flex-col border-r border-mdx-hairline bg-white md:flex">
        <div className="flex h-16 items-center px-5">
          <Link href="/app" className="flex items-center gap-2" aria-label="Melodex Studio">
            <Image
              src="/brand/icon.png"
              alt=""
              width={22}
              height={22}
              className="size-[22px] rounded-[22%] object-contain"
              priority
            />
            <span className="text-[15px] font-semibold text-mdx-ink">Melodex</span>
          </Link>
        </div>

        <div className="px-4 pb-5">
          <div className="flex items-center gap-3 border border-mdx-hairline bg-mdx-surface px-3 py-3">
            {user.avatar ? (
              // eslint-disable-next-line @next/next/no-img-element
              <img src={user.avatar} alt="" className="size-5 rounded-full object-cover" />
            ) : (
              <div className="flex size-8 items-center justify-center rounded-full bg-mdx-ink text-[11px] font-semibold text-white">
                {initials}
              </div>
            )}
            <div className="min-w-0 flex-1">
              <p className="truncate text-[13px] font-semibold text-mdx-ink">{user.name}</p>
              <p className="truncate text-[12px] text-mdx-muted">{planLabel}</p>
            </div>
          </div>
        </div>

        <nav className="flex flex-1 flex-col gap-1 px-3">
          {navItems.map(({ label, href, icon: Icon }) => {
            const active = isActive(pathname, href);
            return (
              <Link
                key={href}
                href={href}
                className={cn(
                  "flex h-10 items-center gap-3 px-3 text-[14px] font-medium transition-colors",
                  active
                    ? "bg-mdx-ink text-white"
                    : "text-mdx-muted hover:bg-mdx-surface hover:text-mdx-ink"
                )}
              >
                <Icon className="size-3.5 shrink-0" />
                {label}
              </Link>
            );
          })}
        </nav>

        <div className="relative border-t border-mdx-hairline p-3">
          <button
            type="button"
            onClick={() => setMenuOpen((open) => !open)}
            className="flex w-full items-center gap-3 px-2 py-2 text-left hover:bg-mdx-surface"
          >
            {user.avatar ? (
              // eslint-disable-next-line @next/next/no-img-element
              <img src={user.avatar} alt="" className="size-6 rounded-full object-cover" />
            ) : (
              <div className="flex size-8 items-center justify-center rounded-full bg-mdx-ink text-[11px] font-semibold text-white">
                {initials}
              </div>
            )}
            <div className="min-w-0 flex-1">
              <p className="truncate text-[13px] font-medium text-mdx-ink">{user.name}</p>
              <p className="truncate text-[12px] text-mdx-muted">{user.email}</p>
            </div>
          </button>

          {menuOpen ? (
            <>
              <button
                type="button"
                aria-label="Close menu"
                className="fixed inset-0 z-40"
                onClick={() => setMenuOpen(false)}
              />
              <div className="absolute bottom-[calc(100%+6px)] left-3 right-3 z-50 overflow-hidden border border-mdx-hairline bg-white py-1 shadow-mdx-float">
                <Link
                  href="/app/account"
                  onClick={() => setMenuOpen(false)}
                  className="flex items-center gap-2 px-3 py-2 text-[13px] text-mdx-muted hover:bg-mdx-surface hover:text-mdx-ink"
                >
                  <Settings className="size-3.5" />
                  Settings
                </Link>
                <button
                  type="button"
                  onClick={() => {
                    setMenuOpen(false);
                    void handleLogout();
                  }}
                  className="flex w-full items-center gap-2 px-3 py-2 text-[13px] text-mdx-muted hover:bg-mdx-surface hover:text-mdx-ink"
                >
                  <LogOut className="size-3.5" />
                  Log out
                </button>
              </div>
            </>
          ) : null}
        </div>
      </aside>

      <div className="flex min-w-0 flex-1 flex-col">
        <div className="sticky top-0 z-40 flex h-14 items-center gap-2 border-b border-mdx-hairline bg-white px-3 md:hidden">
          <button
            type="button"
            aria-label="Open menu"
            onClick={() => setMobileOpen(true)}
            className="flex size-9 items-center justify-center text-mdx-ink hover:bg-mdx-surface"
          >
            <Menu className="size-4" />
          </button>
          <Link href="/app" className="flex items-center gap-2">
            <Image src="/brand/icon.png" alt="" width={20} height={20} className="size-5 rounded-[22%]" />
            <span className="text-[14px] font-semibold text-mdx-ink">Melodex</span>
          </Link>
        </div>

        {children}
      </div>

      {mobileOpen ? (
        <div className="fixed inset-0 z-50 md:hidden">
          <button
            type="button"
            aria-label="Close menu"
            className="absolute inset-0 bg-mdx-ink/30"
            onClick={() => setMobileOpen(false)}
          />
          <div className="relative flex h-full w-64 flex-col bg-white">
            <div className="flex h-14 items-center justify-between border-b border-mdx-hairline px-3">
              <span className="text-[14px] font-semibold text-mdx-ink">Menu</span>
              <button
                type="button"
                aria-label="Close"
                onClick={() => setMobileOpen(false)}
                className="flex size-9 items-center justify-center text-mdx-muted hover:bg-mdx-surface"
              >
                <X className="size-4" />
              </button>
            </div>
            <nav className="flex flex-col gap-1 px-3 py-3">
              {navItems.map(({ label, href, icon: Icon }) => (
                <Link
                  key={href}
                  href={href}
                  onClick={() => setMobileOpen(false)}
                  className={cn(
                    "flex h-10 items-center gap-3 px-3 text-[14px] font-medium",
                    isActive(pathname, href)
                      ? "bg-mdx-ink text-white"
                      : "text-mdx-muted"
                  )}
                >
                  <Icon className="size-3.5" />
                  {label}
                </Link>
              ))}
            </nav>
            <button
              type="button"
              onClick={() => {
                setMobileOpen(false);
                void handleLogout();
              }}
              className="m-3 mt-auto flex items-center gap-2 px-3 py-2 text-[13px] text-mdx-muted"
            >
              <LogOut className="size-3.5" />
              Log out
            </button>
          </div>
        </div>
      ) : null}
    </div>
  );
}

export const ProductNavbar = ProductShell;
