import Link from "next/link";
import type { ReactNode } from "react";

import { cn } from "@/lib/utils";

export function StorePill({
  href,
  children,
  onDark,
  className,
}: {
  href: string;
  children: ReactNode;
  onDark?: boolean;
  className?: string;
}) {
  return (
    <Link
      href={href}
      className={cn(
        "inline-flex h-10 items-center justify-center rounded-full px-4 text-[14px] font-normal leading-none tracking-[-0.01em] transition-opacity duration-150 hover:opacity-80",
        onDark
          ? "bg-mdx-canvas text-mdx-ink"
          : "bg-mdx-ink text-mdx-canvas",
        className
      )}
    >
      {children}
    </Link>
  );
}

export function StoreGhost({
  href,
  children,
  onDark,
  className,
}: {
  href: string;
  children: ReactNode;
  onDark?: boolean;
  className?: string;
}) {
  return (
    <Link
      href={href}
      className={cn(
        "inline-flex h-10 items-center justify-center rounded-full border px-4 text-[14px] font-normal leading-none tracking-[-0.01em] transition-opacity duration-150 hover:opacity-80",
        onDark
          ? "border-white/20 text-white"
          : "border-transparent bg-[#eceae4] text-mdx-ink",
        className
      )}
    >
      {children}
    </Link>
  );
}

export function TextLink({
  href,
  children,
  className,
}: {
  href: string;
  children: ReactNode;
  className?: string;
}) {
  return (
    <Link
      href={href}
      className={cn(
        "inline-flex items-center gap-1 text-[13px] text-mdx-link transition-opacity hover:opacity-80",
        className
      )}
    >
      {children}
      <span aria-hidden>→</span>
    </Link>
  );
}
