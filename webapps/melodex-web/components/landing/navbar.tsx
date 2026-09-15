"use client";

import Link from "next/link";
import { useEffect, useState } from "react";
import { Menu, X } from "lucide-react";

import { AuthButton } from "@/components/auth/auth-button";
import { BrandMark } from "@/components/landing/brand-mark";
import { StorePill } from "@/components/landing/store";
import { cn } from "@/lib/utils";

const navItems = [
  { name: "Product", link: "/product" },
  { name: "Download", link: "/download" },
  { name: "Pricing", link: "/pricing" },
  { name: "Changelog", link: "/changelogs" },
  { name: "Blog", link: "/blog" },
  { name: "About", link: "/about" },
];

export function Navbar() {
  const [scrolled, setScrolled] = useState(false);
  const [open, setOpen] = useState(false);

  useEffect(() => {
    const onScroll = () => setScrolled(window.scrollY > 8);
    onScroll();
    window.addEventListener("scroll", onScroll, { passive: true });
    return () => window.removeEventListener("scroll", onScroll);
  }, []);

  useEffect(() => {
    document.body.style.overflow = open ? "hidden" : "";
    return () => {
      document.body.style.overflow = "";
    };
  }, [open]);

  return (
    <header
      className={cn(
        "fixed inset-x-0 top-0 z-50 transition-colors duration-300",
        scrolled || open
          ? "border-b border-mdx-hairline bg-mdx-canvas/80 backdrop-blur-xl"
          : "border-b border-transparent bg-transparent"
      )}
    >
      <div className="mx-auto flex h-14 max-w-[1280px] items-center justify-between px-4 md:h-16 md:px-6">
        <BrandMark priority size={28} />

        <nav className="absolute left-1/2 hidden -translate-x-1/2 items-center gap-1 lg:flex">
          {navItems.map((item) => (
            <Link
              key={item.link}
              href={item.link}
              className="rounded-full px-3 py-1.5 text-[13px] text-mdx-muted transition-colors hover:text-mdx-ink"
            >
              {item.name}
            </Link>
          ))}
        </nav>

        <div className="hidden items-center gap-3 lg:flex">
          <AuthButton />
          <StorePill href="/download" className="h-8 px-3.5 text-[13px]">
            Download
          </StorePill>
        </div>

        <button
          type="button"
          className="inline-flex size-9 items-center justify-center rounded-full text-mdx-ink lg:hidden"
          aria-label={open ? "Close navigation" : "Open navigation"}
          onClick={() => setOpen((value) => !value)}
        >
          {open ? <X className="size-5" /> : <Menu className="size-5" />}
        </button>
      </div>

      {open ? (
        <div className="border-t border-mdx-hairline bg-mdx-canvas px-5 py-6 lg:hidden">
          <nav className="flex flex-col gap-1">
            {navItems.map((item) => (
              <Link
                key={item.link}
                href={item.link}
                onClick={() => setOpen(false)}
                className="rounded-lg px-1 py-2.5 text-[16px] font-medium text-mdx-ink"
              >
                {item.name}
              </Link>
            ))}
          </nav>
          <div className="mt-6 flex flex-col gap-3">
            <AuthButton />
            <StorePill href="/download" className="h-10 w-full text-[14px]">
              Download
            </StorePill>
          </div>
        </div>
      ) : null}
    </header>
  );
}
