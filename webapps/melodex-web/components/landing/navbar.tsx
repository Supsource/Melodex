"use client";

import Link from "next/link";
import { useState } from "react";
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

function NavDropdown({
  label,
  href,
  items,
}: {
  label: string;
  href?: string;
  items: NavLink[];
}) {
  return (
    <li className="group relative">
      {href ? (
        <Link
          href={href}
          className="flex items-center gap-1 rounded-md px-3 py-2 text-sm text-mdx-fg-muted transition-colors duration-[var(--mdx-duration-fast)] hover:text-mdx-fg"
          aria-haspopup="true"
        >
          {label}
          <ChevronDown className="size-3.5 opacity-60 transition-transform duration-[var(--mdx-duration-base)] group-hover:rotate-180" />
        </Link>
      ) : (
        <button
          type="button"
          className="flex items-center gap-1 rounded-md px-3 py-2 text-sm text-mdx-fg-muted transition-colors duration-[var(--mdx-duration-fast)] hover:text-mdx-fg"
          aria-haspopup="true"
        >
          {label}
          <ChevronDown className="size-3.5 opacity-60 transition-transform duration-[var(--mdx-duration-base)] group-hover:rotate-180" />
        </button>
      )}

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
            className="flex-1 rounded-lg px-3 py-2.5 text-sm text-mdx-fg-muted transition-colors hover:bg-mdx-bg-subtle hover:text-mdx-fg"
          >
            {label}
          </Link>
        ) : (
          <span className="flex-1 px-3 py-2.5 text-sm text-mdx-fg-muted">
            {label}
          </span>
        )}
        <button
          type="button"
          onClick={() => setOpen((prev) => !prev)}
          className="flex size-9 items-center justify-center rounded-lg text-mdx-fg-muted transition-colors hover:bg-mdx-bg-subtle hover:text-mdx-fg"
          aria-expanded={open}
          aria-label={`${open ? "Collapse" : "Expand"} ${label}`}
        >
          <ChevronDown
            className={cn(
              "size-4 opacity-60 transition-transform duration-[var(--mdx-duration-base)]",
              open && "rotate-180"
            )}
          />
        </button>
      </div>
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
    <header className="fixed inset-x-0 top-0 z-50 isolate overflow-x-clip bg-transparent">
      <nav
        aria-label="Main"
        className="grid h-16 w-full min-w-0 grid-cols-[auto_minmax(0,1fr)_auto] items-center gap-2 px-4 sm:px-6 lg:grid-cols-[minmax(0,1fr)_auto_minmax(0,1fr)] lg:gap-0 lg:px-8"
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
                href={item.href}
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
          className="min-w-0 truncate text-center font-serif text-lg tracking-tight text-mdx-fg transition-opacity duration-[var(--mdx-duration-fast)] hover:opacity-80 sm:text-xl lg:text-left"
        >
          Melodex Studio
        </Link>

        {/* Right — auth */}
        <div className="flex min-w-9 justify-end sm:min-w-[7.25rem]">
          <AuthButton />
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
