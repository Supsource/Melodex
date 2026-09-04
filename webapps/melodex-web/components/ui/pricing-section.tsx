import Link from "next/link";
import { Check } from "lucide-react";

import { StoreGhost, StorePill } from "@/components/landing/store";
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
    <>
      <section className="bg-black px-6 pb-10 pt-32 text-center md:px-10 md:pb-12 md:pt-40">
        <div className="mx-auto max-w-[720px]">
          <p className="text-[14px] font-medium tracking-[-0.14px] text-white/55">
            Pricing
          </p>
          <h1
            className="mt-3 font-medium tracking-tight text-white"
            style={{
              fontSize: "clamp(2.5rem, 7vw, 4rem)",
              lineHeight: 1.16,
            }}
          >
            The full studio. Three ways to create.
          </h1>
          <p className="mx-auto mt-5 max-w-lg text-[18px] leading-[1.44] text-white/70">
            Every plan includes Melodex Studio. The difference is how much you
            can generate, edit, and ship.
          </p>
          <div className="mt-8 flex flex-wrap items-center justify-center gap-3">
            <StorePill href="/login?next=/app/pricing" onDark>
              Get started
            </StorePill>
            <StoreGhost href="/product" onDark>
              See the studio
            </StoreGhost>
          </div>
        </div>
      </section>

      <section className="bg-[#f1f4f7] px-6 py-16 md:px-10 md:py-24">
        <div className="mx-auto grid w-full max-w-[1440px] grid-cols-1 items-stretch gap-6 lg:grid-cols-3">
          {tiers.map((tier) => (
            <div
              key={tier.name}
              id={tier.name.toLowerCase()}
              className={cn(
                "relative flex scroll-mt-28 flex-col rounded-[24px] p-8 md:p-10",
                tier.featured
                  ? "bg-black text-white shadow-[0_24px_60px_rgba(0,0,0,0.28)]"
                  : "bg-white text-[#1c2b33]"
              )}
            >
              {tier.featured ? (
                <p className="text-[14px] font-medium tracking-[-0.14px] text-[#b28735]">
                  Most popular
                </p>
              ) : (
                <p className="text-[14px] font-medium tracking-[-0.14px] text-[#5d6c7b]">
                  Plan
                </p>
              )}

              <h2
                className={cn(
                  "mt-3 font-medium tracking-tight",
                  tier.featured ? "text-white" : "text-[#1c2b33]"
                )}
                style={{ fontSize: "clamp(1.75rem, 2.2vw, 2.25rem)", lineHeight: 1.2 }}
              >
                {tier.name}
              </h2>

              <p
                className={cn(
                  "mt-3 text-[14px] leading-relaxed",
                  tier.featured ? "text-white/65" : "text-[#5d6c7b]"
                )}
              >
                {tier.blurb}
              </p>

              <div className="mt-8 flex items-baseline gap-1.5">
                <span
                  className={cn(
                    "text-4xl font-medium tracking-tight",
                    tier.featured ? "text-white" : "text-[#1c2b33]"
                  )}
                >
                  ${tier.price}
                </span>
                <span
                  className={cn(
                    "text-sm font-medium",
                    tier.featured ? "text-white/55" : "text-[#5d6c7b]"
                  )}
                >
                  / mo
                </span>
              </div>

              <Link
                href="/login?next=/app/pricing"
                className={cn(
                  "mt-8 inline-flex h-11 w-full items-center justify-center rounded-full text-[14px] tracking-[-0.14px]",
                  tier.featured
                    ? "bg-[#b28735] text-white hover:bg-[#946b24]"
                    : "border-2 border-[rgba(10,19,23,0.12)] text-[#1c2b33] hover:bg-[#1c2b33] hover:text-white"
                )}
              >
                {tier.cta}
              </Link>

              <div
                className={cn(
                  "my-8 h-px w-full",
                  tier.featured ? "bg-white/15" : "bg-[#dee3e9]"
                )}
              />

              <ul
                className={cn(
                  "flex flex-col gap-3 text-[14px]",
                  tier.featured ? "text-white/70" : "text-[#5d6c7b]"
                )}
              >
                {tier.features.map((feature) => (
                  <li key={feature} className="flex items-start gap-3">
                    <Check
                      className={cn(
                        "mt-0.5 h-4 w-4 shrink-0",
                        tier.featured ? "text-[#b28735]" : "text-[#b28735]"
                      )}
                    />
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
