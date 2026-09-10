"use client";

import { ArrowDown } from "lucide-react";
import { useRef } from "react";

import { gsap, registerGsap, useGSAP } from "@/components/landing/gsap";
import {
  ProductShot,
  ProductStage,
} from "@/components/landing/product-frame";
import { StoreGhost, StorePill } from "@/components/landing/store";

registerGsap();

export function Hero() {
  const root = useRef<HTMLElement>(null);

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
    <section ref={root} className="bg-mdx-canvas px-4 pt-24 md:px-6 md:pt-28 lg:px-8">
      <div className="mx-auto max-w-[1400px]">
        <div className="hero-copy max-w-[740px]">
          <h1
            className="mdx-display text-mdx-ink"
            style={{
              fontSize: "clamp(2.5rem, 6.2vw, 4.5rem)",
              letterSpacing: "-0.038em",
            }}
          >
            Melodex is your studio for turning ideas into music you can edit.
          </h1>
          <div className="mt-8 flex flex-wrap items-center gap-3">
            <StorePill href="/download" className="h-11 gap-1.5 px-5 text-[15px]">
              Download
              <ArrowDown className="size-3.5" aria-hidden />
            </StorePill>
            <StoreGhost href="/product" className="h-11 px-5 text-[15px]">
              See how it works →
            </StoreGhost>
          </div>
        </div>

        <div className="hero-frame mt-12 md:mt-16">
          <ProductStage
            atmosphere="mist"
            className="min-h-[320px] md:min-h-[560px]"
            contentClassName="p-2 sm:p-3 md:p-4 lg:p-5"
          >
            <div className="relative">
              <ProductShot
                src="/product/arrangement.png"
                alt="Melodex Studio arrangement with copilot"
                priority
                className="w-full"
              />
              <ProductShot
                src="/product/piano-roll.png"
                alt="Piano roll in Melodex Studio"
                className="absolute bottom-1 right-1 w-[58%] sm:bottom-2 sm:right-2 md:w-[52%]"
                imageClassName="aspect-[16/10] object-cover object-top"
              />
            </div>
          </ProductStage>
        </div>
      </div>
    </section>
  );
}
