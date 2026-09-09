import Link from "next/link";
import { Check } from "lucide-react";

import { PageHero } from "@/components/landing/page-hero";
import { StoreGhost, StorePill } from "@/components/landing/store";
import { cn } from "@/lib/utils";

const tiers = [
  {
    name: "Hobby",
    blurb: "For trying things out and finishing your first few tracks.",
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
    blurb: "For people finishing music most weeks and sharing it.",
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
    blurb: "For pros and small teams with a lot of output.",
    price: 80,
    cta: "Go Label",
    featured: false,
    features: [
      "Everything in Creator, plus:",
      "1,000 AI generations / month",
      "2,000 AI edits / month",
      "Unlimited projects & tracks",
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
    <>
      <PageHero
        kicker="Pricing"
        title="One studio. Three ways to pay."
        description="You get Melodex Studio on every plan. The difference is how much you generate, how much you edit, and what you take out."
        actions={
          <>
            <StorePill href="/login?next=/app/pricing">Get started</StorePill>
            <StoreGhost href="/product">See the studio</StoreGhost>
          </>
        }
      />

      <section className="bg-mdx-canvas px-5 pb-16 md:px-6 md:pb-24">
        <div className="mx-auto grid w-full max-w-[1120px] grid-cols-1 items-stretch gap-3 lg:grid-cols-3">
          {tiers.map((tier) => (
            <div
              key={tier.name}
              id={tier.name.toLowerCase()}
              className={cn(
                "relative flex scroll-mt-28 flex-col rounded-[4px] p-6 md:p-7",
                tier.featured
                  ? "bg-mdx-ink text-mdx-canvas"
                  : "bg-mdx-surface text-mdx-ink"
              )}
            >
              <p
                className={cn(
                  "text-[12px] font-bold",
                  tier.featured ? "text-mdx-canvas/55" : "text-mdx-muted"
                )}
              >
                {tier.featured ? "Most popular" : "Plan"}
              </p>

              <h2
                className="mdx-display mt-3"
                style={{ fontSize: "clamp(1.6rem, 2vw, 2rem)", lineHeight: 1.2 }}
              >
                {tier.name}
              </h2>

              <p
                className={cn(
                  "mt-3 text-[13px] leading-relaxed",
                  tier.featured ? "text-mdx-canvas/65" : "text-mdx-muted"
                )}
              >
                {tier.blurb}
              </p>

              <div className="mt-7 flex items-baseline gap-1.5">
                <span className="text-[32px] tracking-[-0.04em]">
                  ${tier.price}
                </span>
                <span
                  className={cn(
                    "text-[13px]",
                    tier.featured ? "text-mdx-canvas/55" : "text-mdx-muted"
                  )}
                >
                  / mo
                </span>
              </div>

              <Link
                href="/login?next=/app/pricing"
                className={cn(
                  "mt-6 inline-flex h-8 w-full items-center justify-center rounded-full text-[13px]",
                  tier.featured
                    ? "bg-mdx-canvas text-mdx-ink hover:opacity-80"
                    : "bg-mdx-ink text-mdx-canvas hover:opacity-80"
                )}
              >
                {tier.cta}
              </Link>

              <div
                className={cn(
                  "my-6 h-px w-full",
                  tier.featured ? "bg-white/15" : "bg-mdx-hairline"
                )}
              />

              <ul
                className={cn(
                  "flex flex-col gap-2.5 text-[13px]",
                  tier.featured ? "text-mdx-canvas/70" : "text-mdx-muted"
                )}
              >
                {tier.features.map((feature) => (
                  <li key={feature} className="flex items-start gap-2.5">
                    <Check className="mt-0.5 h-3.5 w-3.5 shrink-0" />
                    <span className="leading-snug">{feature}</span>
                  </li>
                ))}
              </ul>
            </div>
          ))}
        </div>
      </section>
    </>
  );
}
