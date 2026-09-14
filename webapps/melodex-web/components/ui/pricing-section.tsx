import Link from "next/link";
import { Check } from "lucide-react";

import { PageHero } from "@/components/landing/page-hero";
import { StoreGhost, StorePill } from "@/components/landing/store";
import {
  PLAN_CATALOG,
  PLAN_IDS,
  formatTrackCap,
  type PlanId,
} from "@/lib/billing/plans";
import { cn } from "@/lib/utils";

const TIER_COPY: Record<
  PlanId,
  { blurb: string; cta: string; href: string; featured: boolean; extras: string[] }
> = {
  free: {
    blurb: "The full studio, with enough AI to try it for real.",
    cta: "Get the studio",
    href: "/download",
    featured: false,
    extras: ["UTC calendar month, no rollover", "WAV & MIDI export", "Commercial use"],
  },
  hobby: {
    blurb: "For trying things out and finishing your first few tracks.",
    cta: "Start with Hobby",
    href: "/login?next=/app/pricing",
    featured: false,
    extras: ["Full instrument & sample library", "WAV & MIDI export", "Commercial use"],
  },
  creator: {
    blurb: "For people finishing music most weeks and sharing it.",
    cta: "Upgrade to Creator",
    href: "/login?next=/app/pricing",
    featured: true,
    extras: ["Stems export", "Priority generation", "Priority support"],
  },
  label: {
    blurb: "For pros with a lot of output.",
    cta: "Go Label",
    href: "/login?next=/app/pricing",
    featured: false,
    extras: ["Advanced export & mastering", "Dedicated support", "Early access to new models"],
  },
};

function tierFeatures(planId: PlanId): string[] {
  const plan = PLAN_CATALOG[planId];
  return [
    `${plan.generationLimit.toLocaleString("en-US")} AI generations / month`,
    `${plan.editLimit.toLocaleString("en-US")} AI edits / month`,
    formatTrackCap(plan.maxTracks),
    "Full DAW forever",
    "Unlimited projects",
    ...TIER_COPY[planId].extras,
  ];
}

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
            Full DAW. Free forever. Pay only for AI.
          </h1>
          <p className="mx-auto mt-5 max-w-lg text-[18px] leading-[1.44] text-white/70">
            Melodex Studio is always yours. Generations and edits are separate
            monthly meters. Unused usage does not roll over.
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
        <div className="mx-auto grid w-full max-w-[1440px] grid-cols-1 items-stretch gap-6 md:grid-cols-2 xl:grid-cols-4">
          {PLAN_IDS.map((planId) => {
            const plan = PLAN_CATALOG[planId];
            const copy = TIER_COPY[planId];
            return (
              <div
                key={plan.id}
                id={plan.id}
                className={cn(
                  "relative flex scroll-mt-28 flex-col rounded-[24px] p-8 md:p-10",
                  copy.featured
                    ? "bg-black text-white shadow-[0_24px_60px_rgba(0,0,0,0.28)]"
                    : "bg-white text-[#1c2b33]"
                )}
              >
                {copy.featured ? (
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
                    copy.featured ? "text-white" : "text-[#1c2b33]"
                  )}
                  style={{ fontSize: "clamp(1.75rem, 2.2vw, 2.25rem)", lineHeight: 1.2 }}
                >
                  {plan.label}
                </h2>

                <p
                  className={cn(
                    "mt-3 text-[14px] leading-relaxed",
                    copy.featured ? "text-white/65" : "text-[#5d6c7b]"
                  )}
                >
                  {copy.blurb}
                </p>

                <div className="mt-8 flex items-baseline gap-1.5">
                  <span
                    className={cn(
                      "text-4xl font-medium tracking-tight",
                      copy.featured ? "text-white" : "text-[#1c2b33]"
                    )}
                  >
                    ${plan.priceUsd}
                  </span>
                  <span
                    className={cn(
                      "text-sm font-medium",
                      copy.featured ? "text-white/55" : "text-[#5d6c7b]"
                    )}
                  >
                    / mo
                  </span>
                </div>

                <Link
                  href={copy.href}
                  className={cn(
                    "mt-8 inline-flex h-11 w-full items-center justify-center rounded-full text-[14px] tracking-[-0.14px]",
                    copy.featured
                      ? "bg-[#b28735] text-white hover:bg-[#946b24]"
                      : "border-2 border-[rgba(10,19,23,0.12)] text-[#1c2b33] hover:bg-[#1c2b33] hover:text-white"
                  )}
                >
                  {copy.cta}
                </Link>

                <div
                  className={cn(
                    "my-8 h-px w-full",
                    copy.featured ? "bg-white/15" : "bg-[#dee3e9]"
                  )}
                />

                <ul
                  className={cn(
                    "flex flex-col gap-3 text-[14px]",
                    copy.featured ? "text-white/70" : "text-[#5d6c7b]"
                  )}
                >
                  {tierFeatures(planId).map((feature) => (
                    <li key={feature} className="flex items-start gap-3">
                      <Check className="mt-0.5 h-4 w-4 shrink-0 text-[#b28735]" />
                      <span className="leading-snug">{feature}</span>
                    </li>
                  ))}
                </ul>
              </div>
            );
          })}
        </div>
      </section>
    </>
  );
}
