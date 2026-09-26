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
import { paidPlanCheckoutPath } from "@/lib/billing/start-checkout";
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
    href: paidPlanCheckoutPath("hobby"),
    featured: false,
    extras: ["Full instrument & sample library", "WAV & MIDI export", "Commercial use"],
  },
  creator: {
    blurb: "For people finishing music most weeks and sharing it.",
    cta: "Upgrade to Creator",
    href: paidPlanCheckoutPath("creator"),
    featured: true,
    extras: ["Stems export", "Priority generation", "Priority support"],
  },
  producer: {
    blurb: "For professionals producing music regularly.",
    cta: "Go Producer",
    href: paidPlanCheckoutPath("producer"),
    featured: false,
    extras: ["Advanced export & mastering", "Dedicated support", "Early access to new models"],
  },
};

function tierFeatures(planId: PlanId): string[] {
  const plan = PLAN_CATALOG[planId];
  const features = [
    `${plan.generationLimit.toLocaleString("en-US")} AI song generations / month`,
    `${plan.midiGenerationLimit.toLocaleString("en-US")} MIDI generations / month`,
    `${plan.editLimit.toLocaleString("en-US")} AI MIDI edits / month`,
    formatTrackCap(plan.maxTracks),
    "Full DAW forever",
    "Unlimited projects",
    ...TIER_COPY[planId].extras,
  ];
  if (planId === "free") {
    return ["No card details required", ...features];
  }
  return features;
}

export function PricingSection({ checkoutFailed = false }: { checkoutFailed?: boolean }) {
  return (
    <>
      <PageHero
        kicker="Pricing"
        title="Full DAW. Free forever. Pay only for AI."
        description="Melodex Studio is always yours. AI song generations, MIDI generations, and AI MIDI edits are separate monthly allowances."
        actions={
          <>
            <StorePill href="/login?next=/app/pricing">Get started</StorePill>
            <StoreGhost href="/product">See the studio</StoreGhost>
          </>
        }
      />

      <section className="bg-mdx-canvas px-5 pb-16 md:px-6 md:pb-24">
        {checkoutFailed ? (
          <p className="mx-auto mb-6 w-full max-w-[1120px] rounded-2xl bg-mdx-surface px-4 py-3 text-[13px] text-mdx-ink ring-1 ring-mdx-hairline">
            Checkout could not be started. Try the plan again in a moment.
          </p>
        ) : null}
        <div className="mx-auto grid w-full max-w-[1120px] grid-cols-1 items-stretch gap-3 md:grid-cols-2 xl:grid-cols-4">
          {PLAN_IDS.map((planId) => {
            const plan = PLAN_CATALOG[planId];
            const copy = TIER_COPY[planId];
            return (
              <div
                key={plan.id}
                id={plan.id}
                className={cn(
                  "relative flex scroll-mt-28 flex-col rounded-2xl p-6 md:p-7 ring-1",
                  copy.featured
                    ? "bg-mdx-ink text-mdx-canvas ring-mdx-ink"
                    : "bg-mdx-surface text-mdx-ink ring-mdx-hairline"
                )}
              >
                <p
                  className={cn(
                    "text-[12px] font-bold",
                    copy.featured ? "text-mdx-canvas/55" : "text-mdx-muted"
                  )}
                >
                  {copy.featured ? "Most popular" : "Plan"}
                </p>

                <h2
                  className="mdx-display mt-3"
                  style={{ fontSize: "clamp(1.6rem, 2vw, 2rem)", lineHeight: 1.2 }}
                >
                  {plan.label}
                </h2>

                <p
                  className={cn(
                    "mt-3 text-[13px] leading-relaxed",
                    copy.featured ? "text-mdx-canvas/65" : "text-mdx-muted"
                  )}
                >
                  {copy.blurb}
                </p>

                <div className="mt-7 flex items-baseline gap-1.5">
                  <span className="text-[32px] tracking-[-0.04em]">
                    ${plan.priceUsd}
                  </span>
                  <span
                    className={cn(
                      "text-[13px]",
                      copy.featured ? "text-mdx-canvas/55" : "text-mdx-muted"
                    )}
                  >
                    / mo
                  </span>
                </div>

                <Link
                  href={copy.href}
                  className={cn(
                    "mt-6 inline-flex h-8 w-full items-center justify-center rounded-full text-[13px] transition-colors hover:bg-mdx-accent hover:text-white",
                    copy.featured
                      ? "bg-mdx-canvas text-mdx-ink"
                      : "bg-mdx-ink text-mdx-canvas"
                  )}
                >
                  {copy.cta}
                </Link>

                <div
                  className={cn(
                    "my-6 h-px w-full",
                    copy.featured ? "bg-white/15" : "bg-mdx-hairline"
                  )}
                />

                <ul
                  className={cn(
                    "flex flex-col gap-2.5 text-[13px]",
                    copy.featured ? "text-mdx-canvas/70" : "text-mdx-muted"
                  )}
                >
                  {tierFeatures(planId).map((feature) => (
                    <li key={feature} className="flex items-start gap-2.5">
                      <Check className="mt-0.5 h-3.5 w-3.5 shrink-0" />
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
