"use client";

import Link from "next/link";
import { useState } from "react";
import { ArrowRight, Check } from "lucide-react";

import { cn } from "@/lib/utils";

const tiers = [
  {
    name: "Hobby",
    blurb: "For weekend sketching, demos, and your first releases.",
    monthly: 15,
    annual: 12,
    cta: "Start with Hobby",
    featured: false,
    features: [
      "Up to 8 tracks per project",
      "Core AI composition tools",
      "16-bit / 44.1kHz WAV export",
      "2 GB royalty-free sample library",
      "Community support",
    ],
  },
  {
    name: "Creator",
    blurb: "For artists shipping finished records every month.",
    monthly: 35,
    annual: 28,
    cta: "Upgrade to Creator",
    featured: true,
    features: [
      "Unlimited tracks and projects",
      "Full AI arrangement & mixing suite",
      "24-bit / 96kHz WAV + stems export",
      "20 GB royalty-free sample library",
      "MIDI export to any DAW",
      "Priority email support",
    ],
  },
  {
    name: "Label",
    blurb: "For professional rooms, imprints, and scoring teams.",
    monthly: 80,
    annual: 64,
    cta: "Go Label",
    featured: false,
    features: [
      "Everything in Creator",
      "32-bit float lossless export",
      "Custom AI model fine-tuning",
      "Unlimited cloud project storage",
      "5 collaboration seats included",
      "Dedicated support & onboarding",
    ],
  },
];

export function PricingSection() {
  const [isAnnual, setIsAnnual] = useState(true);

  return (
    <section className="relative w-full bg-black py-24 font-sans text-white selection:bg-white selection:text-black sm:py-32">
      <div className="mx-auto max-w-6xl px-6 md:px-8">
        <div className="mb-16 flex flex-col items-center text-center">
          <h2 className="mb-4 max-w-2xl text-balance text-4xl font-medium tracking-tighter text-white sm:text-5xl md:text-6xl">
            Simple pricing. <br className="hidden sm:block" />
            <span className="text-zinc-600">Serious sound.</span>
          </h2>
          <p className="max-w-xl text-balance text-base text-zinc-400 sm:text-lg">
            Every plan includes the full Melodex Studio engine. Pick the tier
            that matches how much you create.
          </p>

          <div className="mt-10 flex items-center gap-3">
            <span
              className={cn(
                "text-sm font-medium",
                !isAnnual ? "text-white" : "text-zinc-500"
              )}
            >
              Monthly
            </span>
            <button
              onClick={() => setIsAnnual(!isAnnual)}
              className="relative flex h-6 w-11 cursor-pointer items-center rounded-full bg-white/[0.12] transition-colors hover:bg-white/[0.2]"
              aria-label="Toggle billing cycle"
            >
              <div
                className={cn(
                  "absolute h-4 w-4 rounded-full bg-white transition-transform duration-200 ease-in-out",
                  isAnnual ? "translate-x-6" : "translate-x-1"
                )}
              />
            </button>
            <span
              className={cn(
                "flex items-center gap-2 text-sm font-medium",
                isAnnual ? "text-white" : "text-zinc-500"
              )}
            >
              Annually
              <span className="rounded-full bg-white/[0.08] px-2 py-0.5 font-mono text-[10px] uppercase tracking-widest text-white">
                Save 20%
              </span>
            </span>
          </div>
        </div>

        <div className="grid w-full grid-cols-1 gap-4 lg:grid-cols-3">
          {tiers.map((tier) => (
            <div
              key={tier.name}
              id={tier.name.toLowerCase()}
              className={cn(
                "relative flex scroll-mt-24 flex-col rounded-xl border p-8 transition-colors",
                tier.featured
                  ? "border-white/[0.25] bg-black shadow-2xl"
                  : "border-white/[0.08] bg-[#050505] hover:border-white/[0.15]"
              )}
            >
              {tier.featured && (
                <>
                  <div className="absolute inset-x-0 top-0 h-[1px] w-full bg-white" />
                  <span className="absolute -top-3 left-1/2 -translate-x-1/2 rounded-full bg-white px-3 py-1 text-[10px] font-bold uppercase tracking-widest text-black">
                    Most Popular
                  </span>
                </>
              )}

              <div className="mb-6">
                <h3 className="text-lg font-medium text-white">{tier.name}</h3>
                <p className="mt-2 text-sm text-zinc-400">{tier.blurb}</p>
              </div>

              <div className="mb-8 flex items-baseline gap-1">
                <span className="text-4xl font-medium tracking-tighter">
                  ${isAnnual ? tier.annual : tier.monthly}
                </span>
                <span className="text-sm font-medium text-zinc-500">
                  / mo{isAnnual ? ", billed annually" : ""}
                </span>
              </div>

              <Link
                href="/login?next=/app/pricing"
                className={cn(
                  "mb-8 flex h-10 w-full items-center justify-center gap-2 rounded-md text-sm font-medium transition-all active:scale-[0.98]",
                  tier.featured
                    ? "bg-white text-black hover:bg-zinc-200"
                    : "border border-white/[0.12] bg-transparent hover:bg-white/[0.05]"
                )}
              >
                {tier.cta}
                {tier.featured && <ArrowRight className="h-4 w-4" />}
              </Link>

              <div className="mb-6 h-px w-full bg-white/[0.08]" />

              <ul className="flex flex-col gap-4 text-sm text-zinc-300">
                {tier.features.map((feature) => (
                  <li key={feature} className="flex items-start gap-3">
                    <Check
                      className={cn(
                        "mt-0.5 h-4 w-4 shrink-0",
                        tier.featured ? "text-white" : "text-zinc-500"
                      )}
                    />
                    <span>{feature}</span>
                  </li>
                ))}
              </ul>
            </div>
          ))}
        </div>

        <div className="mt-12 flex items-center justify-center gap-2 text-sm text-zinc-500">
          <span className="flex h-2 w-2 rounded-full bg-zinc-700" />
          All plans include a 14-day money-back guarantee. Cancel anytime.
          Annual prices shown here are marketing-only; checkout is monthly.
        </div>
      </div>
    </section>
  );
}
