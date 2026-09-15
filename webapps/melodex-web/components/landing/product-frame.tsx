import Image from "next/image";
import type { ReactNode } from "react";

import { cn } from "@/lib/utils";

export function ProductShot({
  src,
  alt,
  priority,
  className,
  imageClassName,
}: {
  src: string;
  alt: string;
  priority?: boolean;
  className?: string;
  imageClassName?: string;
}) {
  return (
    <div
      className={cn(
        "overflow-hidden rounded-xl bg-black shadow-mdx-hero ring-1 ring-white/10",
        className
      )}
    >
      <Image
        src={src}
        alt={alt}
        width={2940}
        height={1809}
        className={cn(
          "h-auto w-full object-cover object-top",
          imageClassName
        )}
        sizes="(min-width: 1400px) 1400px, 100vw"
        loading={priority ? "eager" : "lazy"}
        fetchPriority={priority ? "high" : undefined}
      />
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
        "rounded-2xl bg-white/[0.04] p-2 ring-1 ring-mdx-hairline sm:p-3 md:p-4",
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
  priority,
}: {
  atmosphere: "mist" | "dusk";
  children: ReactNode;
  className?: string;
  contentClassName?: string;
  priority?: boolean;
}) {
  const src =
    atmosphere === "dusk"
      ? "/marketing/dusk-atmosphere.png"
      : "/marketing/hero-atmosphere.png";

  return (
    <div
      className={cn(
        "relative overflow-hidden rounded-2xl bg-[#0c1018] ring-1 ring-mdx-hairline",
        className
      )}
    >
      <Image
        src={src}
        alt=""
        fill
        className="object-cover opacity-35"
        sizes="(min-width: 1400px) 1400px, 100vw"
        priority={priority}
      />
      <div className="absolute inset-0 bg-[radial-gradient(70%_80%_at_50%_0%,rgba(46,182,255,0.16),transparent_60%)]" />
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
