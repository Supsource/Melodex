"use client";

import { ArrowDown } from "lucide-react";
import { useEffect, useState } from "react";

import { ProductShot } from "@/components/landing/product-frame";
import { ProductWindow } from "@/components/landing/product-window";
import { StoreGhost, StorePill } from "@/components/landing/store";
import { detectDownloadOs } from "@/lib/desktop-release";

const tabs = [
  {
    id: "studio",
    label: "Melodex Studio",
    actionHref: "/download",
    actionLabel: "Get Melodex",
  },
  {
    id: "copilot",
    label: "Copilot",
    actionHref: "/product#copilot",
    actionLabel: "See Copilot",
  },
];

export function ProductHero() {
  const [surface, setSurface] = useState("studio");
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

      <div className="mx-auto mt-12 max-w-[1400px] md:mt-16">
        <ProductWindow tabs={tabs} active={surface} onChange={setSurface}>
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
        </ProductWindow>
      </div>
    </section>
  );
}
