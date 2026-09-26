import { MusicIllustration } from "@/components/illustrations/music-illustration";
import type { IllustrationKind } from "@/lib/illustrations";
import type { ReactNode } from "react";

import { cn } from "@/lib/utils";

export function ProductIllustration({
  kind,
  className,
}: {
  kind: IllustrationKind;
  className?: string;
}) {
  return (
    <div className={cn("overflow-hidden rounded-xl ring-1 ring-mdx-hairline", className)}>
      <MusicIllustration kind={kind} />
    </div>
  );
}

export function ProductTray({
  children,
  className,
}: {
  children: ReactNode;
  className?: string;
}) {
  return (
    <div
      className={cn(
        "rounded-2xl bg-mdx-surface p-2 ring-1 ring-mdx-hairline sm:p-3 md:p-4",
        className
      )}
    >
      {children}
    </div>
  );
}

export function ProductStage({
  atmosphere,
  children,
  className,
  contentClassName,
}: {
  atmosphere: "mist" | "dusk";
  children: ReactNode;
  className?: string;
  contentClassName?: string;
}) {
  return (
    <div
      className={cn(
        "relative overflow-hidden rounded-2xl bg-[#0c1018] ring-1 ring-mdx-hairline",
        className
      )}
    >
      <div
        aria-hidden="true"
        className={cn(
          "absolute inset-0",
          atmosphere === "dusk"
            ? "bg-[radial-gradient(ellipse_at_75%_20%,#57508080,transparent_65%),radial-gradient(ellipse_at_15%_80%,#176f7980,transparent_60%)]"
            : "bg-[radial-gradient(ellipse_at_50%_0%,#2eb6ff40,transparent_65%)]"
        )}
      />
      <div
        className={cn(
          "relative z-10 p-3 sm:p-4 md:p-5 lg:p-6",
          contentClassName
        )}
      >
        {children}
      </div>
    </div>
  );
}

/** @deprecated kept for existing imports */
export function ProductFrame({
  children,
  className,
}: {
  children: ReactNode;
  className?: string;
  title?: string;
}) {
  return (
    <div
      className={cn(
        "overflow-hidden rounded-xl bg-black shadow-mdx-hero ring-1 ring-white/10",
        className
      )}
    >
      {children}
    </div>
  );
}
