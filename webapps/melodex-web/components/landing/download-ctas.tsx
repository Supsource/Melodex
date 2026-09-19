"use client";

import { ArrowDown } from "lucide-react";
import type { ReactNode } from "react";

import { StoreGhost, StorePill } from "@/components/landing/store";

export function DownloadCtas({
  secondaryHref,
  secondaryLabel = "Get started →",
  tertiary,
}: {
  secondaryHref?: string;
  secondaryLabel?: string;
  tertiary?: ReactNode;
}) {
  return (
    <div className="flex flex-wrap items-center gap-3">
      <StorePill href="/download" className="h-11 gap-1.5 px-5 text-[15px]">
        Download for Mac or Windows
        <ArrowDown className="size-3.5" aria-hidden />
      </StorePill>
      {secondaryHref ? (
        <StoreGhost href={secondaryHref} className="h-11 px-5 text-[15px]">
          {secondaryLabel}
        </StoreGhost>
      ) : null}
      {tertiary}
    </div>
  );
}
