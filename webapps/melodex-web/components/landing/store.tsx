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
        "inline-flex h-11 items-center justify-center rounded-full bg-[#b28735] px-[22px] text-[14px] leading-none tracking-[-0.14px] text-white transition-colors duration-150 hover:bg-[#946b24]",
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
        "inline-flex h-11 items-center justify-center rounded-full border-2 px-[22px] text-[14px] leading-none tracking-[-0.14px] transition-colors duration-200",
        onDark
          ? "border-white/20 text-white hover:bg-white/10"
          : "border-[rgba(10,19,23,0.12)] text-[#1c2b33]/70 hover:bg-[#1c2b33] hover:text-white",
        className
      )}
    >
      {children}
    </Link>
  );
}
