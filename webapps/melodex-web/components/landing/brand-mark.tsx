import Image from "next/image";
import Link from "next/link";

import { cn } from "@/lib/utils";

export function BrandMark({
  href = "/",
  size = 28,
  wordmark = true,
  priority,
  className,
  wordClassName,
}: {
  href?: string | null;
  size?: number;
  wordmark?: boolean;
  priority?: boolean;
  className?: string;
  wordClassName?: string;
}) {
  const mark = (
    <span className={cn("inline-flex items-center gap-2.5", className)}>
      <Image
        src="/brand/icon.png"
        alt=""
        width={size}
        height={size}
        className="rounded-[22%]"
        priority={priority}
      />
      {wordmark ? (
        <span
          className={cn(
            "text-[15px] font-medium tracking-[-0.03em] text-mdx-ink",
            wordClassName
          )}
        >
          Melodex
        </span>
      ) : null}
    </span>
  );

  if (!href) {
    return mark;
  }

  return (
    <Link href={href} aria-label="Melodex Studio home" className="relative z-20">
      {mark}
    </Link>
  );
}
