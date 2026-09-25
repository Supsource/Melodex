import Link from "next/link";
import type { ComponentProps, ReactNode } from "react";

import { cn } from "@/lib/utils";

function isMelodexHref(href: string): boolean {
  if (href.startsWith("/") && !href.startsWith("//")) {
    return true;
  }
  try {
    const host = new URL(href).hostname.toLowerCase();
    return host === "melodexstudio.com" || host.endsWith(".melodexstudio.com");
  } catch {
    return false;
  }
}

function externalLinkProps(href: string): Pick<ComponentProps<typeof Link>, "target" | "rel"> {
  if (isMelodexHref(href)) {
    return {};
  }
  if (href.startsWith("http://") || href.startsWith("https://")) {
    return { target: "_blank", rel: "noopener noreferrer" };
  }
  return {};
}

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
      {...externalLinkProps(href)}
      className={cn(
        "inline-flex h-10 items-center justify-center rounded-full px-4 text-[14px] font-medium leading-none tracking-[-0.01em] transition-colors duration-150 hover:bg-mdx-accent hover:text-white",
        onDark
          ? "bg-white text-[#07080b]"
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
      {...externalLinkProps(href)}
      className={cn(
        "inline-flex h-10 items-center justify-center rounded-full border px-4 text-[14px] font-medium leading-none tracking-[-0.01em] transition-colors duration-150 hover:border-mdx-accent hover:bg-mdx-accent hover:text-white",
        onDark
          ? "border-white/15 text-white"
          : "border-mdx-hairline bg-transparent text-mdx-ink",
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
        "inline-flex items-center gap-1 text-[14px] text-mdx-link transition-opacity hover:opacity-80",
        className
      )}
    >
      {children}
      <span aria-hidden>→</span>
    </Link>
  );
}
