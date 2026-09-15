"use client";

import Image from "next/image";
import { useState } from "react";

import { DownloadCtas } from "@/components/landing/download-ctas";
import { ProductShot } from "@/components/landing/product-frame";
import { ProductWindow } from "@/components/landing/product-window";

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

function HeroAtmosphere() {
  return (
    <div className="pointer-events-none absolute inset-0 overflow-hidden" aria-hidden>
      <div className="absolute inset-0 bg-[radial-gradient(90%_70%_at_50%_-10%,rgba(46,182,255,0.28),transparent_58%)]" />
      <div className="absolute inset-0 bg-[radial-gradient(50%_45%_at_82%_8%,rgba(139,124,255,0.2),transparent_52%)]" />
      <div className="absolute inset-0 bg-[radial-gradient(40%_35%_at_12%_18%,rgba(46,182,255,0.12),transparent_50%)]" />
      <div className="mdx-grid-fade absolute inset-0 opacity-70" />
      <div className="absolute right-[6%] top-[18%] hidden h-64 w-px bg-gradient-to-b from-transparent via-white/25 to-transparent lg:block" />
      <div className="absolute right-[8%] top-[28%] hidden w-40 overflow-hidden rounded-sm lg:block">
        <div className="mb-2 h-2 w-28 rounded-sm bg-white/10" />
        <div className="mb-2 h-2 w-36 rounded-sm bg-mdx-violet/50" />
        <div className="mb-2 h-2 w-24 rounded-sm bg-mdx-cyan/40" />
        <div className="h-2 w-32 rounded-sm bg-white/8" />
      </div>
    </div>
  );
}

export function Hero() {
  const [surface, setSurface] = useState("studio");

  return (
    <section className="relative overflow-hidden pt-20 md:pt-28">
      <HeroAtmosphere />

      <div className="hero-copy mdx-rise relative z-10 mx-auto flex max-w-[860px] flex-col items-center px-5 text-center">
        <div className="hero-icon relative">
          <div className="absolute inset-0 rounded-[28%] bg-mdx-cyan/30 blur-2xl" />
          <Image
            src="/brand/icon.png"
            alt="Melodex Studio"
            width={112}
            height={112}
            priority
            className="relative size-20 rounded-[22%] md:size-28"
          />
        </div>

        <h1
          className="mdx-display mt-8 text-mdx-ink"
          style={{ fontSize: "clamp(2.75rem, 12vw, 6.4rem)" }}
        >
          Melodex
        </h1>
        <p className="mt-4 max-w-[34rem] text-[18px] leading-snug text-mdx-ink md:text-[22px]">
          Your studio for turning ideas into music you can edit.
        </p>
        <p className="mt-3 hidden max-w-lg text-[15px] leading-relaxed text-mdx-muted sm:block md:text-[16px]">
          Describe a song. Copilot writes into a real session — drums, bass,
          chords, and melody you can mute, swap, and finish.
        </p>
        <div className="mt-8 flex justify-center">
          <DownloadCtas
            secondaryHref="/product"
            secondaryLabel="Get started →"
          />
        </div>
      </div>

      <div className="hero-frame mdx-rise-delay relative z-10 mx-auto mt-12 max-w-[1400px] px-4 md:mt-16 md:px-8">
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
