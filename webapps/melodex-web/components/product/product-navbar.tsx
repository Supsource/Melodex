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
    <div className="flex min-h-svh bg-[#0a0a0a] text-[#ededed] [color-scheme:dark]">
      <aside className="sticky top-0 hidden h-svh w-60 shrink-0 flex-col border-r border-white/[0.06] bg-[#0d0d0d] md:flex">
        <div className="flex h-12 items-center px-4">
          <Link href="/app" className="flex items-center gap-2" aria-label="Melodex Studio">
            <Image
              src="/brand/icon.png"
              alt=""
              width={22}
              height={22}
              className="size-[22px] rounded-[22%] object-contain"
              priority
            />
            <span className="text-[13px] font-medium text-[#ededed]">Melodex</span>
          </Link>
        </div>

        <div className="px-3 pb-3">
          <div className="flex items-center gap-2 rounded-md border border-white/[0.08] bg-white/[0.03] px-2 py-1.5">
            {user.avatar ? (
              // eslint-disable-next-line @next/next/no-img-element
              <img src={user.avatar} alt="" className="size-5 rounded-full object-cover" />
            ) : (
              <div className="flex size-5 items-center justify-center rounded-full bg-white/10 text-[9px] font-medium text-[#ededed]">
                {initials}
              </div>
            )}
            <div className="min-w-0 flex-1">
              <p className="truncate text-[12px] font-medium text-[#ededed]">{user.name}</p>
              <p className="truncate text-[11px] text-[#8a8a8a]">{planLabel}</p>
            </div>
          </div>
        </div>

        <nav className="flex flex-1 flex-col gap-0.5 px-2">
          {navItems.map(({ label, href, icon: Icon }) => {
            const active = isActive(pathname, href);
            return (
              <Link
                key={href}
                href={href}
                className={cn(
                  "flex h-8 items-center gap-2 rounded-md px-2 text-[13px] transition-colors",
                  active
                    ? "bg-white/[0.08] text-[#ededed]"
                    : "text-[#8a8a8a] hover:bg-white/[0.04] hover:text-[#ededed]"
                )}
              >
                <Icon className="size-3.5 shrink-0" />
                {label}
              </Link>
            );
          })}
        </nav>

        <div className="relative border-t border-white/[0.06] p-2">
          <button
            type="button"
            onClick={() => setMenuOpen((open) => !open)}
            className="flex w-full items-center gap-2 rounded-md px-2 py-1.5 text-left hover:bg-white/[0.04]"
          >
            {user.avatar ? (
              // eslint-disable-next-line @next/next/no-img-element
              <img src={user.avatar} alt="" className="size-6 rounded-full object-cover" />
            ) : (
              <div className="flex size-6 items-center justify-center rounded-full bg-white/10 text-[10px] font-medium text-[#ededed]">
                {initials}
              </div>
            )}
            <div className="min-w-0 flex-1">
              <p className="truncate text-[12px] text-[#ededed]">{user.name}</p>
              <p className="truncate text-[11px] text-[#8a8a8a]">{user.email}</p>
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
              <div className="absolute bottom-[calc(100%+4px)] left-2 right-2 z-50 overflow-hidden rounded-lg border border-white/[0.08] bg-[#171717] py-1 shadow-xl">
                <Link
                  href="/app/account"
                  onClick={() => setMenuOpen(false)}
                  className="flex items-center gap-2 px-2.5 py-1.5 text-[13px] text-[#c6c6c6] hover:bg-white/[0.06] hover:text-[#ededed]"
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
                  className="flex w-full items-center gap-2 px-2.5 py-1.5 text-[13px] text-[#c6c6c6] hover:bg-white/[0.06] hover:text-[#ededed]"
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
        <div className="sticky top-0 z-40 flex h-12 items-center gap-2 border-b border-white/[0.06] bg-[#0a0a0a] px-3 md:hidden">
          <button
            type="button"
            aria-label="Open menu"
            onClick={() => setMobileOpen(true)}
            className="flex size-8 items-center justify-center rounded-md text-[#ededed] hover:bg-white/[0.06]"
          >
            <Menu className="size-4" />
          </button>
          <Link href="/app" className="flex items-center gap-2">
            <Image src="/brand/icon.png" alt="" width={20} height={20} className="size-5 rounded-[22%]" />
            <span className="text-[13px] font-medium text-[#ededed]">Melodex</span>
          </Link>
        </div>

        {children}
      </div>

      {mobileOpen ? (
        <div className="fixed inset-0 z-50 md:hidden">
          <button
            type="button"
            aria-label="Close menu"
            className="absolute inset-0 bg-black/60"
            onClick={() => setMobileOpen(false)}
          />
          <div className="relative flex h-full w-60 flex-col bg-[#0d0d0d]">
            <div className="flex h-12 items-center justify-between px-3">
              <span className="text-[13px] font-medium text-[#ededed]">Menu</span>
              <button
                type="button"
                aria-label="Close"
                onClick={() => setMobileOpen(false)}
                className="flex size-8 items-center justify-center rounded-md text-[#8a8a8a] hover:bg-white/[0.06]"
              >
                <X className="size-4" />
              </button>
            </div>
            <nav className="flex flex-col gap-0.5 px-2">
              {navItems.map(({ label, href, icon: Icon }) => (
                <Link
                  key={href}
                  href={href}
                  onClick={() => setMobileOpen(false)}
                  className={cn(
                    "flex h-8 items-center gap-2 rounded-md px-2 text-[13px]",
                    isActive(pathname, href)
                      ? "bg-white/[0.08] text-[#ededed]"
                      : "text-[#8a8a8a]"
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
              className="m-2 mt-auto flex items-center gap-2 rounded-md px-2 py-2 text-[13px] text-[#8a8a8a]"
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
