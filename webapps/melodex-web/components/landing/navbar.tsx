"use client";

import Image from "next/image";
import Link from "next/link";
import { usePathname } from "next/navigation";
import { useEffect, useState } from "react";
import { ChevronDown, Menu, X } from "lucide-react";

import { AuthButton } from "@/components/auth/auth-button";
import { cn } from "@/lib/utils";

type NavLink = {
  label: string;
  href: string;
  description?: string;
};

type NavItem =
  | { type: "link"; label: string; href: string }
  | { type: "dropdown"; label: string; href?: string; items: NavLink[] };

const leftNav: NavItem[] = [
  { type: "link", label: "Product", href: "/product" },
  { type: "link", label: "Changelogs", href: "/changelogs" },
  {
    type: "dropdown",
    label: "Pricing",
    href: "/pricing",
    items: [
      { label: "Hobby", href: "/pricing#hobby", description: "$15 / month" },
      { label: "Creator", href: "/pricing#creator", description: "$35 / month" },
      { label: "Label", href: "/pricing#label", description: "$80 / month" },
      { label: "Compare all plans", href: "/pricing" },
    ],
  },
  {
    type: "dropdown",
    label: "Blog",
    href: "/blog",
    items: [
      {
        label: "Tansen",
        href: "/blog/tansen",
        description: "Building a musical AI model for Melodex",
      },
      {
        label: "Traditional DAWs vs Melodex",
        href: "/blog/traditional-daws-vs-melodex-studio",
        description: "What changes when AI becomes part of production",
      },
    ],
  },
  { type: "link", label: "About", href: "/about" },
];

function isDarkHeroRoute(pathname: string) {
  return (
    pathname === "/" ||
    pathname === "/product" ||
    pathname === "/changelogs" ||
    pathname === "/pricing" ||
    pathname === "/blog" ||
    pathname === "/about" ||
    pathname.startsWith("/blog/")
  );
}

function NavDropdown({
  label,
  href,
  items,
  onDark,
}: {
  label: string;
  href?: string;
  items: NavLink[];
  onDark: boolean;
}) {
  const linkClass = cn(
    "flex items-center gap-1 rounded-full px-3 py-2 text-[16px] font-medium tracking-[-0.16px] transition-opacity hover:opacity-70",
    onDark ? "text-white" : "text-[#1c2b33]"
  );

  return (
    <li className="group relative">
      {href ? (
        <Link href={href} className={linkClass} aria-haspopup="true">
          {label}
          <ChevronDown className="size-3.5 opacity-50 transition-transform duration-200 group-hover:rotate-180" />
        </Link>
      ) : (
        <button type="button" className={linkClass} aria-haspopup="true">
          {label}
          <ChevronDown className="size-3.5 opacity-50 transition-transform duration-200 group-hover:rotate-180" />
        </button>
      )}

      <div className="invisible absolute left-0 top-full z-50 pt-2 opacity-0 transition-opacity duration-150 group-hover:visible group-hover:opacity-100 group-focus-within:visible group-focus-within:opacity-100">
        <ul className="min-w-56 overflow-hidden rounded-[20px] bg-white p-2 shadow-[0_12px_28px_rgba(0,0,0,0.2),0_2px_4px_rgba(0,0,0,0.1)]">
          {items.map((item) => (
            <li key={item.label}>
              <Link
                href={item.href}
                className="flex flex-col rounded-[12px] px-3 py-2.5 hover:bg-[#f1f4f7]"
              >
                <span className="text-[14px] font-medium text-[#1c2b33]">
                  {item.label}
                </span>
                {item.description ? (
                  <span className="text-[13px] text-[#5d6c7b]">
                    {item.description}
                  </span>
                ) : null}
              </Link>
            </li>
          ))}
        </ul>
      </div>
    </li>
  );
}

function MobileNavDropdown({
  label,
  href,
  items,
  onNavigate,
}: {
  label: string;
  href?: string;
  items: NavLink[];
  onNavigate: () => void;
}) {
  const [open, setOpen] = useState(false);

  return (
    <li>
      <div className="flex items-center gap-1">
        {href ? (
          <Link
            href={href}
            onClick={onNavigate}
            className="flex-1 rounded-[12px] px-3 py-2.5 text-[16px] font-medium text-[#1c2b33]"
          >
            {label}
          </Link>
        ) : (
          <span className="flex-1 px-3 py-2.5 text-[16px] font-medium text-[#1c2b33]">
            {label}
          </span>
        )}
        <button
          type="button"
          onClick={() => setOpen((prev) => !prev)}
          className="flex size-9 items-center justify-center rounded-full text-[#5d6c7b] hover:bg-[#f1f4f7]"
          aria-expanded={open}
          aria-label={`${open ? "Collapse" : "Expand"} ${label}`}
        >
          <ChevronDown
            className={cn(
              "size-4 opacity-60 transition-transform duration-200",
              open && "rotate-180"
            )}
          />
        </button>
      </div>
      {open ? (
        <ul className="mt-1 space-y-0.5 border-l border-[#dee3e9] pl-3">
          {items.map((item) => (
            <li key={item.label}>
              <Link
                href={item.href}
                onClick={onNavigate}
                className="block rounded-[12px] px-3 py-2 text-[15px] text-[#5d6c7b] hover:text-[#1c2b33]"
              >
                {item.label}
              </Link>
            </li>
          ))}
        </ul>
      ) : null}
    </li>
  );
}

export function Navbar() {
  const [mobileOpen, setMobileOpen] = useState(false);
  const [pastHero, setPastHero] = useState(false);
  const pathname = usePathname();
  const darkHero = isDarkHeroRoute(pathname);
  const onDark = darkHero && !pastHero && !mobileOpen;

  useEffect(() => {
    setPastHero(false);
    setMobileOpen(false);
  }, [pathname]);

  useEffect(() => {
    if (!darkHero) {
      setPastHero(false);
      return;
    }

    const threshold =
      pathname === "/product" ||
      pathname === "/changelogs" ||
      pathname === "/about"
        ? 1.6
        : 0.55;
    const onScroll = () => {
      setPastHero(window.scrollY > window.innerHeight * threshold);
    };
    onScroll();
    window.addEventListener("scroll", onScroll, { passive: true });
    return () => window.removeEventListener("scroll", onScroll);
  }, [darkHero, pathname]);

  return (
    <header className="fixed inset-x-0 top-0 z-50 bg-transparent">
      <nav
        aria-label="Main"
        className="mx-auto flex h-14 w-full max-w-[1440px] items-center justify-between gap-4 px-4 sm:h-16 sm:px-6 lg:px-10"
      >
        <Link href="/" className="shrink-0" aria-label="Melodex Studio home">
          <Image
            src="/brand/icon.png"
            alt="Melodex Studio"
            width={64}
            height={36}
            className="h-8 w-auto sm:h-9"
            priority
          />
        </Link>

        <ul className="hidden items-center gap-0.5 lg:flex">
          {leftNav.map((item) =>
            item.type === "link" ? (
              <li key={item.label}>
                <Link
                  href={item.href}
                  aria-current={pathname === item.href ? "page" : undefined}
                  className={cn(
                    "rounded-full px-3 py-2 text-[16px] font-medium tracking-[-0.16px] transition-opacity hover:opacity-70",
                    onDark ? "text-white" : "text-[#1c2b33]"
                  )}
                >
                  {item.label}
                </Link>
              </li>
            ) : (
              <NavDropdown
                key={item.label}
                label={item.label}
                href={item.href}
                items={item.items}
                onDark={onDark}
              />
            )
          )}
        </ul>

        <div className="flex items-center gap-2">
          <AuthButton onDark={onDark} />
          <button
            type="button"
            className={cn(
              "flex size-9 items-center justify-center rounded-full lg:hidden",
              onDark
                ? "text-white hover:bg-white/10"
                : "text-[#1c2b33] hover:bg-black/5"
            )}
            onClick={() => setMobileOpen((prev) => !prev)}
            aria-expanded={mobileOpen}
            aria-label={mobileOpen ? "Close menu" : "Open menu"}
          >
            {mobileOpen ? <X className="size-5" /> : <Menu className="size-5" />}
          </button>
        </div>
      </nav>

      {mobileOpen ? (
        <div className="max-h-[min(28rem,calc(100dvh-3.5rem))] overflow-y-auto border-t border-black/5 bg-white/95 px-4 py-4 backdrop-blur-md sm:px-6 lg:hidden">
          <ul className="space-y-1">
            {leftNav.map((item) =>
              item.type === "link" ? (
                <li key={item.label}>
                  <Link
                    href={item.href}
                    onClick={() => setMobileOpen(false)}
                    className="block rounded-[12px] px-3 py-2.5 text-[16px] font-medium text-[#1c2b33] hover:bg-[#f1f4f7]"
                  >
                    {item.label}
                  </Link>
                </li>
              ) : (
                <MobileNavDropdown
                  key={item.label}
                  label={item.label}
                  href={item.href}
                  items={item.items}
                  onNavigate={() => setMobileOpen(false)}
                />
              )
            )}
          </ul>
        </div>
      ) : null}
    </header>
  );
}
