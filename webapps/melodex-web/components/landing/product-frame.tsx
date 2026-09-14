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
        "overflow-hidden rounded-[12px] bg-black shadow-mdx-hero ring-1 ring-black/10",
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
        "rounded-[16px] bg-[#e4e2db] p-2 sm:p-3 md:p-4",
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
        "relative overflow-hidden rounded-[16px]",
        className
      )}
    >
      <Image
        src={src}
        alt=""
        fill
        className="object-cover"
        sizes="(min-width: 1400px) 1400px, 100vw"
        priority={priority}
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
        "overflow-hidden rounded-[12px] bg-black shadow-mdx-hero ring-1 ring-black/10",
        className
      )}
    >
      {children}
    </div>
  );
}
