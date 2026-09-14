"use client";

import { ArrowDown } from "lucide-react";
import { useEffect, useState } from "react";

import {
  ProductShot,
  ProductStage,
} from "@/components/landing/product-frame";
import { StoreGhost, StorePill } from "@/components/landing/store";
import { detectDownloadOs } from "@/lib/desktop-release";
import { cn } from "@/lib/utils";

type HeroSurface = "studio" | "copilot";

export function ProductHero() {
  const [surface, setSurface] = useState<HeroSurface>("studio");
  const [downloadLabel, setDownloadLabel] = useState("Download");

  useEffect(() => {
    const os = detectDownloadOs(navigator.userAgent, navigator.platform);
    if (os === "mac") setDownloadLabel("Download for macOS");
    else if (os === "win") setDownloadLabel("Download for Windows");
  }, []);

  return (
    <section className="bg-mdx-canvas px-5 pt-28 md:px-8 md:pt-36">
      <div className="mx-auto max-w-[1180px]">
        <p className="text-[13px] font-medium tracking-[-0.02em] text-mdx-muted">
          1. Studio
        </p>
        <h1
          className="mt-5 font-serif text-mdx-ink"
          style={{
            fontSize: "clamp(3.2rem, 8vw, 6.2rem)",
            lineHeight: 0.98,
            letterSpacing: "-0.045em",
          }}
        >
          Turn ideas into music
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

      <div className="mx-auto mt-12 max-w-[1400px] md:mt-16">
        <ProductStage
          atmosphere="mist"
          className="min-h-[320px] md:min-h-[620px]"
          contentClassName="p-2 sm:p-3 md:p-4 lg:p-5"
        >
          <div className="overflow-hidden rounded-[12px] bg-[#111110] shadow-mdx-hero ring-1 ring-black/20">
            <div className="flex items-center justify-between gap-3 border-b border-white/8 px-3 py-2">
              <div className="flex items-center gap-1">
                <button
                  type="button"
                  onClick={() => setSurface("studio")}
                  className={cn(
                    "rounded-md px-3 py-1.5 text-[13px] transition-colors",
                    surface === "studio"
                      ? "bg-white/10 text-white"
                      : "text-white/45 hover:text-white/80"
                  )}
                >
                  Melodex Studio
                </button>
                <button
                  type="button"
                  onClick={() => setSurface("copilot")}
                  className={cn(
                    "rounded-md px-3 py-1.5 text-[13px] transition-colors",
                    surface === "copilot"
                      ? "bg-white/10 text-white"
                      : "text-white/45 hover:text-white/80"
                  )}
                >
                  Copilot
                </button>
              </div>
              <StoreGhost
                href={surface === "studio" ? "/download" : "/product#copilot"}
                onDark
                className="h-8 border-white/10 px-3 text-[12px]"
              >
                {surface === "studio" ? "Get Melodex" : "See Copilot"}
              </StoreGhost>
            </div>

            {surface === "studio" ? (
              <div className="relative bg-black">
                <ProductShot
                  src="/product/arrangement.png"
                  alt="Melodex Studio arrangement with copilot"
                  priority
                  className="rounded-none shadow-none ring-0"
                  imageClassName="aspect-[16/9] object-top"
                />
                <ProductShot
                  src="/product/piano-roll.png"
                  alt="Piano roll in Melodex Studio"
                  className="absolute bottom-2 right-2 w-[54%] shadow-mdx-hero sm:bottom-3 sm:right-3 md:w-[46%]"
                  imageClassName="aspect-[16/10] object-top"
                />
              </div>
            ) : (
              <ProductShot
                src="/product/copilot.png"
                alt="Copilot writing into a Melodex session"
                className="rounded-none shadow-none ring-0"
                imageClassName="aspect-[16/9] object-top"
              />
            )}
          </div>
        </ProductStage>
      </div>
    </section>
  );
}
