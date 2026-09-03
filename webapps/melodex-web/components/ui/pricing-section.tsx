"use client";

import Link from "next/link";
import { ArrowRight, Check } from "lucide-react";

import { cn } from "@/lib/utils";

const tiers = [
  {
    name: "Hobby",
    blurb: "Make music, explore ideas, and learn what Melodex can do.",
    price: 15,
    cta: "Start with Hobby",
    featured: false,
    features: [
      "50 AI generations / month",
      "100 AI edits / month",
      "8 tracks per project",
      "500+ instruments",
      "500+ MIDI samples",
      "250+ audio samples",
      "100+ templates",
      "Full AI composition & editing",
      "Editable multitrack projects",
      "MIDI export",
      "WAV export",
      "Commercial use",
    ],
  },
  {
    name: "Creator",
    blurb: "For creators turning ideas into finished music every week.",
    price: 35,
    cta: "Upgrade to Creator",
    featured: true,
    features: [
      "Everything in Hobby, plus:",
      "250 AI generations / month",
      "500 AI edits / month",
      "Unlimited tracks",
      "Unlimited projects",
      "Full instrument & sample library",
      "Stems export",
      "Advanced AI arrangement & mixing",
      "Priority generation",
      "Priority support",
    ],
  },
  {
    name: "Label",
    blurb: "For professionals and teams producing music at scale.",
    price: 80,
    cta: "Go Label",
    featured: false,
    features: [
      "Everything in Creator, plus:",
      "1,000 AI generations / month",
      "2,000 AI edits / month",
      "Unlimited projects & tracks",
      "Unlimited AI music creation at professional scale",
      "Unlimited cloud project storage",
      "5 collaboration seats",
      "Advanced export & mastering",
      "Dedicated support",
      "Early access to new models & features",
    ],
  },
];

export function PricingSection() {
  return (
    <section className="relative w-full overflow-hidden bg-mdx-bg py-24 font-sans text-mdx-fg sm:py-32">
      {/* Brand accent wash — same language as Hero */}
      <div
        aria-hidden
        className="pointer-events-none absolute inset-0"
        style={{
          background:
            "radial-gradient(ellipse 70% 50% at 50% 0%, color-mix(in srgb, var(--mdx-accent) 8%, transparent), transparent 65%)",
        }}
      />

      <div className="relative mx-auto max-w-6xl px-6 md:px-8">
        <div className="mb-16 flex flex-col items-center text-center">
          <h2 className="mb-4 max-w-2xl text-balance text-4xl font-medium tracking-tighter text-mdx-fg sm:text-5xl md:text-6xl">
            Everything you need to{" "}
            <span className="font-serif italic font-normal tracking-tight text-mdx-accent">
              make music.
            </span>
          </h2>
          <p className="max-w-xl text-balance text-base text-mdx-fg-muted sm:text-lg">
            Every plan includes the full Melodex Studio experience. The
            difference is how much you can create.
          </p>
        </div>

        <div className="grid w-full grid-cols-1 gap-4 lg:grid-cols-3">
          {tiers.map((tier) => (
            <div
              key={tier.name}
              id={tier.name.toLowerCase()}
              className={cn(
                "relative flex scroll-mt-24 flex-col rounded-xl border p-8 transition-colors duration-[var(--mdx-duration-base)]",
                tier.featured
                  ? "border-mdx-accent/30 bg-mdx-bg-subtle shadow-[0_8px_40px_color-mix(in_srgb,var(--mdx-accent)_10%,transparent),0_1px_0_color-mix(in_srgb,var(--mdx-accent)_14%,transparent)_inset]"
                  : "border-mdx-border bg-mdx-bg-elevated hover:border-mdx-border-strong"
              )}
            >
              {tier.featured && (
                <>
                  <div className="absolute inset-x-0 top-0 h-px w-full bg-mdx-accent" />
                  <span className="absolute -top-3 left-1/2 -translate-x-1/2 rounded-full bg-mdx-accent px-3 py-1 text-[10px] font-bold uppercase tracking-widest text-mdx-bg">
                    Most Popular
                  </span>
                </>
              )}

              <div className="mb-6">
                <h3 className="text-lg font-medium text-mdx-fg">{tier.name}</h3>
                <p className="mt-2 text-sm leading-relaxed text-mdx-fg-muted">
                  {tier.blurb}
                </p>
              </div>

              <div className="mb-8 flex items-baseline gap-1.5">
                <span className="text-4xl font-medium tracking-tighter text-mdx-fg">
                  ${tier.price}
                </span>
                <span className="text-sm font-medium text-mdx-fg-muted">/ mo</span>
              </div>

              <Link
                href="/login?next=/app/pricing"
                className={cn(
                  "mb-8 inline-flex h-10 w-full items-center justify-center gap-2 rounded-full text-sm font-medium tracking-wide transition-colors duration-[var(--mdx-duration-base)] active:scale-[0.98]",
                  tier.featured
                    ? "bg-mdx-accent text-mdx-bg hover:bg-mdx-fg"
                    : "border border-mdx-border-strong bg-transparent text-mdx-fg hover:border-mdx-accent hover:text-mdx-accent"
                )}
              >
                {tier.cta}
                {tier.featured && <ArrowRight className="h-4 w-4" />}
              </Link>

              <div className="mb-6 h-px w-full bg-mdx-border" />

              <ul className="flex flex-col gap-4 text-sm text-mdx-fg-muted">
                {tier.features.map((feature) => (
                  <li key={feature} className="flex items-start gap-3">
                    <Check
                      className={cn(
                        "mt-0.5 h-4 w-4 shrink-0",
                        tier.featured ? "text-mdx-accent" : "text-mdx-fg-subtle"
                      )}
                    />
                    <span className="leading-snug text-mdx-fg-muted">{feature}</span>
                  </li>
                ))}
              </ul>
            </div>
          ))}
        </div>
      </div>
    </section>
  );
}
