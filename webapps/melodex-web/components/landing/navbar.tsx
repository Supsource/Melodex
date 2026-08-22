"use client";

import Link from "next/link";
import { useState } from "react";
import { ChevronDown, Menu, X } from "lucide-react";

import { cn } from "@/lib/utils";

type NavLink = {
  label: string;
  href: string;
  description?: string;
};

type NavItem =
  | { type: "link"; label: string; href: string }
  | { type: "dropdown"; label: string; items: NavLink[] };

const leftNav: NavItem[] = [
  { type: "link", label: "Product", href: "/product" },
  { type: "link", label: "Changelogs", href: "/changelogs" },
  {
    type: "dropdown",
    label: "Pricing",
    items: [
      { label: "Hobby", href: "/pricing#hobby", description: "$15 / month" },
      { label: "Creator", href: "/pricing#creator", description: "$35 / month" },
      { label: "Label", href: "/pricing#label", description: "$80 / month" },
      { label: "Compare all plans", href: "/pricing" },
    ],
  },
  {
    type: "dropdown",
    label: "Blogs",
    items: [
      { label: "Product updates", href: "/blog/updates" },
      { label: "Tutorials", href: "/blog/tutorials" },
      { label: "Case studies", href: "/blog/case-studies" },
      { label: "View all posts", href: "/blog" },
    ],
  },
  { type: "link", label: "About", href: "/about" },
];

function NavDropdown({ label, items }: { label: string; items: NavLink[] }) {
  return (
    <li className="group relative">
      <button
        type="button"
        className="flex items-center gap-1 rounded-md px-3 py-2 text-sm text-mdx-fg-muted transition-colors duration-[var(--mdx-duration-fast)] hover:text-mdx-fg"
        aria-haspopup="true"
      >
        {label}
        <ChevronDown className="size-3.5 opacity-60 transition-transform duration-[var(--mdx-duration-base)] group-hover:rotate-180" />
      </button>

      <div className="invisible absolute left-0 top-full z-50 pt-2 opacity-0 transition-all duration-[var(--mdx-duration-base)] group-hover:visible group-hover:opacity-100">
        <ul className="min-w-52 overflow-hidden rounded-xl border border-mdx-border bg-mdx-bg-elevated/95 p-1.5 shadow-2xl backdrop-blur-xl">
          {items.map((item) => (
            <li key={item.label}>
              <Link
                href={item.href}
                className="flex flex-col rounded-lg px-3 py-2.5 transition-colors duration-[var(--mdx-duration-fast)] hover:bg-mdx-bg-subtle"
              >
                <span className="text-sm font-medium text-mdx-fg">
                  {item.label}
                </span>
                {item.description ? (
                  <span className="text-xs text-mdx-fg-muted">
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
  items,
  onNavigate,
}: {
  label: string;
  items: NavLink[];
  onNavigate: () => void;
}) {
  const [open, setOpen] = useState(false);

  return (
    <li>
      <button
        type="button"
        onClick={() => setOpen((prev) => !prev)}
        className="flex w-full items-center justify-between rounded-lg px-3 py-2.5 text-sm text-mdx-fg-muted transition-colors hover:bg-mdx-bg-subtle hover:text-mdx-fg"
      >
        {label}
        <ChevronDown
          className={cn(
            "size-4 opacity-60 transition-transform duration-[var(--mdx-duration-base)]",
            open && "rotate-180"
          )}
        />
      </button>
      {open ? (
        <ul className="mt-1 space-y-0.5 border-l border-mdx-border pl-3">
          {items.map((item) => (
            <li key={item.label}>
              <Link
                href={item.href}
                onClick={onNavigate}
                className="block rounded-lg px-3 py-2 text-sm text-mdx-fg-muted transition-colors hover:text-mdx-fg"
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

  return (
    <header className="fixed inset-x-0 top-0 z-50">
      <nav
        aria-label="Main"
        className="grid h-16 w-full grid-cols-[1fr_auto_1fr] items-center px-4 sm:px-6 lg:px-8"
      >
        {/* Left nav — desktop */}
        <ul className="hidden items-center gap-0.5 lg:flex">
          {leftNav.map((item) =>
            item.type === "link" ? (
              <li key={item.label}>
                <Link
                  href={item.href}
                  className="rounded-md px-3 py-2 text-sm text-mdx-fg-muted transition-colors duration-[var(--mdx-duration-fast)] hover:text-mdx-fg"
                >
                  {item.label}
                </Link>
              </li>
            ) : (
              <NavDropdown
                key={item.label}
                label={item.label}
                items={item.items}
              />
            )
          )}
        </ul>

        {/* Mobile menu toggle */}
        <button
          type="button"
          className="flex size-9 items-center justify-center rounded-md text-mdx-fg-muted transition-colors hover:bg-mdx-bg-subtle hover:text-mdx-fg lg:hidden"
          onClick={() => setMobileOpen((prev) => !prev)}
          aria-expanded={mobileOpen}
          aria-label={mobileOpen ? "Close menu" : "Open menu"}
        >
          {mobileOpen ? <X className="size-5" /> : <Menu className="size-5" />}
        </button>

        {/* Center brand */}
        <Link
          href="/"
          className="font-serif text-lg tracking-tight text-mdx-fg transition-opacity duration-[var(--mdx-duration-fast)] hover:opacity-80 sm:text-xl"
        >
          Melodex Studio
        </Link>

        {/* Right — login */}
        <div className="flex justify-end">
          <Link
            href="/login"
            className="rounded-full border border-mdx-border-strong px-5 py-2 text-sm font-medium text-mdx-fg transition-colors duration-[var(--mdx-duration-base)] hover:border-mdx-accent hover:text-mdx-accent"
          >
            Login
          </Link>
        </div>
      </nav>

      {/* Mobile drawer */}
      {mobileOpen ? (
        <div className="border-t border-mdx-border/30 bg-mdx-bg/90 px-4 py-4 backdrop-blur-md sm:px-6 lg:hidden">
          <ul className="space-y-1">
            {leftNav.map((item) =>
              item.type === "link" ? (
                <li key={item.label}>
                  <Link
                    href={item.href}
                    onClick={() => setMobileOpen(false)}
                    className="block rounded-lg px-3 py-2.5 text-sm text-mdx-fg-muted transition-colors hover:bg-mdx-bg-subtle hover:text-mdx-fg"
                  >
                    {item.label}
                  </Link>
                </li>
              ) : (
                <MobileNavDropdown
                  key={item.label}
                  label={item.label}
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
