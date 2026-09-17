"use client";

import { ArrowDown } from "lucide-react";
import { useEffect, useState, type ReactNode } from "react";

import { StoreGhost, StorePill } from "@/components/landing/store";
import { detectDownloadOs } from "@/lib/desktop-release";

export function DownloadCtas({
  secondaryHref = "/product",
  secondaryLabel = "Get started →",
  tertiary,
}: {
  secondaryHref?: string;
  secondaryLabel?: string;
  tertiary?: ReactNode;
}) {
  const [downloadLabel, setDownloadLabel] = useState("Download");

  useEffect(() => {
    const id = window.setTimeout(() => {
      const os = detectDownloadOs(navigator.userAgent, navigator.platform);
      if (os === "mac") setDownloadLabel("Download for macOS");
      else if (os === "win") setDownloadLabel("Download for Windows");
    }, 0);

    return () => window.clearTimeout(id);
  }, []);

  return (
    <div className="flex flex-wrap items-center gap-3">
      <StorePill href="/download" className="h-11 gap-1.5 px-5 text-[15px]">
        {downloadLabel}
        <ArrowDown className="size-3.5" aria-hidden />
      </StorePill>
      <StoreGhost href={secondaryHref} className="h-11 px-5 text-[15px]">
        {secondaryLabel}
      </StoreGhost>
      {tertiary}
    </div>
  );
}
