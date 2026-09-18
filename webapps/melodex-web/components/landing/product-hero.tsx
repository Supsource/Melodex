"use client";

import { ArrowDown } from "lucide-react";
import { useEffect, useState } from "react";

import { StoreGhost, StorePill } from "@/components/landing/store";
import { detectDownloadOs } from "@/lib/desktop-release";

export function ProductHero() {
  const [downloadLabel, setDownloadLabel] = useState("Download");

  useEffect(() => {
    const os = detectDownloadOs(navigator.userAgent, navigator.platform);
    if (os === "mac") setDownloadLabel("Download for macOS");
    else if (os === "win") setDownloadLabel("Download for Windows");
  }, []);

  return (
    <section className="px-5 pt-28 md:px-8 md:pt-36">
      <div className="mx-auto max-w-[1180px]">
        <h1
          className="max-w-[16ch] font-serif text-mdx-ink"
          style={{
            fontSize: "clamp(2.8rem, 7vw, 5.2rem)",
            lineHeight: 1.02,
            letterSpacing: "-0.045em",
          }}
        >
          Turn ideas into music you can edit.
        </h1>
        <p className="mt-6 max-w-[34rem] text-[17px] leading-relaxed text-mdx-muted md:text-[18px]">
          Delegate the first draft so you can stay on taste, arrangement, and
          finish.
        </p>
        <div className="mt-8 flex flex-wrap items-center gap-3">
          <StorePill href="/download" className="h-11 gap-1.5 px-5 text-[15px]">
            {downloadLabel}
            <ArrowDown className="size-3.5" aria-hidden />
          </StorePill>
          <StoreGhost href="/app" className="h-11 px-5 text-[15px]">
            Open workspace →
          </StoreGhost>
        </div>
      </div>

    </section>
  );
}
