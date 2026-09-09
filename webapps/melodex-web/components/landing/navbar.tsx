"use client";

import Link from "next/link";
import { useEffect, useState } from "react";
import { Menu, X } from "lucide-react";

import { AuthButton } from "@/components/auth/auth-button";
import { StoreGhost, StorePill } from "@/components/landing/store";
import { cn } from "@/lib/utils";

const navItems = [
  { name: "Product", href: "/product" },
  { name: "Pricing", href: "/pricing" },
  { name: "Changelog", href: "/changelogs" },
  { name: "Blog", href: "/blog" },
  { name: "About", href: "/about" },
];

export function Navbar() {
  const [open, setOpen] = useState(false);
  const [scrolled, setScrolled] = useState(false);

  useEffect(() => {
    const onScroll = () => setScrolled(window.scrollY > 8);
    onScroll();
    window.addEventListener("scroll", onScroll, { passive: true });
    return () => window.removeEventListener("scroll", onScroll);
  }, []);

  useEffect(() => {
    if (!open) return;
    const onKey = (event: KeyboardEvent) => {
      if (event.key === "Escape") setOpen(false);
    };
    window.addEventListener("keydown", onKey);
    return () => window.removeEventListener("keydown", onKey);
  }, [open]);

  return (
    <header
      className={cn(
        "fixed inset-x-0 top-0 z-50 bg-mdx-canvas/85 backdrop-blur-md",
        scrolled && "border-b border-mdx-hairline"
      )}
    >
      <div className="mx-auto flex h-12 max-w-[1180px] items-center justify-between px-5 md:h-14 md:px-8">
        <Link
          href="/"
          className="relative z-20 flex items-center gap-2"
          aria-label="Melodex Studio home"
        >
          {/* eslint-disable-next-line @next/next/no-img-element */}
          <img
            src="/brand/icon.png"
            alt=""
            width={22}
            height={22}
            className="size-[22px] object-contain"
          />
          <span className="text-[14px] tracking-[-0.02em] text-mdx-ink">
            Melodex
          </span>
        </Link>

        <nav className="absolute left-1/2 hidden -translate-x-1/2 items-center gap-7 md:flex">
          {navItems.map((item) => (
            <Link
              key={item.href}
              href={item.href}
              className="text-[13px] text-mdx-ink/80 transition-opacity hover:opacity-60"
            >
              {item.name}
            </Link>
          ))}
        </nav>

        <div className="hidden items-center gap-3 md:flex">
          <AuthButton />
          <StoreGhost href="/pricing" className="h-8 px-3.5 text-[13px]">
            Pricing
          </StoreGhost>
          <StorePill href="/download" className="h-8 px-3.5 text-[13px]">
            Download
          </StorePill>
        </div>

        <button
          type="button"
          className="relative z-20 flex size-8 items-center justify-center text-mdx-ink md:hidden"
          aria-label={open ? "Close menu" : "Open menu"}
          aria-expanded={open}
          onClick={() => setOpen((value) => !value)}
        >
          {open ? <X className="size-5" /> : <Menu className="size-5" />}
        </button>
      </div>

      {open ? (
        <div className="border-t border-mdx-hairline bg-mdx-canvas px-5 py-4 md:hidden">
          <nav className="flex flex-col gap-3">
            {navItems.map((item) => (
              <Link
                key={item.href}
                href={item.href}
                onClick={() => setOpen(false)}
                className="py-1 text-[15px] text-mdx-ink"
              >
                {item.name}
              </Link>
            ))}
          </nav>
          <div className="mt-5 flex items-center gap-3">
            <AuthButton />
            <StoreGhost href="/pricing">Pricing</StoreGhost>
            <StorePill href="/download">Download</StorePill>
          </div>
        </div>
      ) : null}
    </header>
  );
}
