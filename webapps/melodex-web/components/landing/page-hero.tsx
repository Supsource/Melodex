import type { ReactNode } from "react";

import { cn } from "@/lib/utils";

export function PageHero({
  kicker,
  title,
  description,
  actions,
  align = "left",
}: {
  kicker?: string;
  title: string;
  description?: string;
  actions?: ReactNode;
  align?: "left" | "center";
}) {
  return (
    <section className="relative overflow-hidden px-5 pb-10 pt-28 md:px-6 md:pb-12 md:pt-36">
      <div
        className="pointer-events-none absolute inset-0 bg-[radial-gradient(80%_60%_at_50%_-10%,rgba(46,182,255,0.16),transparent_55%)]"
        aria-hidden
      />
      <div
        className={cn(
          "relative mx-auto max-w-[720px]",
          align === "center" && "text-center"
        )}
      >
        {kicker ? <p className="mdx-kicker">{kicker}</p> : null}
        <h1
          className={cn(
            "mdx-display text-mdx-ink",
            kicker && "mt-3"
          )}
          style={{ fontSize: "clamp(2.4rem, 6vw, 4rem)" }}
        >
          {title}
        </h1>
        {description ? (
          <p
            className={cn(
              "mt-5 max-w-lg text-[16px] leading-relaxed text-mdx-muted",
              align === "center" && "mx-auto"
            )}
          >
            {description}
          </p>
        ) : null}
        {actions ? (
          <div
            className={cn(
              "mt-7 flex flex-wrap items-center gap-3",
              align === "center" && "justify-center"
            )}
          >
            {actions}
          </div>
        ) : null}
      </div>
    </section>
  );
}
