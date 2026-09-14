"use client";

import { useRef, useState } from "react";

import { DownloadCtas } from "@/components/landing/download-ctas";
import { gsap, registerGsap, useGSAP } from "@/components/landing/gsap";
import {
  ProductShot,
  ProductStage,
} from "@/components/landing/product-frame";
import { ProductWindow } from "@/components/landing/product-window";
import { StoreGhost } from "@/components/landing/store";

registerGsap();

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

export function Hero() {
  const root = useRef<HTMLElement>(null);
  const [surface, setSurface] = useState("studio");

  useGSAP(
    () => {
      const mm = gsap.matchMedia();

      mm.add("(prefers-reduced-motion: no-preference)", () => {
        const tl = gsap.timeline({
          defaults: { ease: "power3.out", duration: 0.9 },
        });
        tl.from(".hero-copy", { y: 18, autoAlpha: 0 }).from(
          ".hero-frame",
          { y: 36, autoAlpha: 0, duration: 1.05 },
          "-=0.55"
        );
      });

      return () => mm.revert();
    },
    { scope: root }
  );

  return (
    <section
      ref={root}
      className="bg-mdx-canvas px-5 pt-28 md:px-8 md:pt-36"
    >
      <div className="hero-copy mx-auto max-w-[1180px]">
        <h1
          className="max-w-[18ch] font-serif text-mdx-ink"
          style={{
            fontSize: "clamp(2.8rem, 7vw, 5.4rem)",
            lineHeight: 1.02,
            letterSpacing: "-0.045em",
          }}
        >
          Melodex is your studio for turning ideas into music you can edit.
        </h1>
        <div className="mt-8">
          <DownloadCtas
            secondaryHref="/product"
            secondaryLabel="Get started →"
            tertiary={
              <StoreGhost href="/app" className="h-11 px-5 text-[15px]">
                Open workspace →
              </StoreGhost>
            }
          />
        </div>
      </div>

      <div className="hero-frame mx-auto mt-12 max-w-[1400px] md:mt-16">
        <ProductStage
          atmosphere="mist"
          priority
          className="min-h-[320px] md:min-h-[620px]"
          contentClassName="p-2 sm:p-3 md:p-4 lg:p-5"
        >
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
        </ProductStage>
      </div>
    </section>
  );
}
