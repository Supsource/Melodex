import type { Metadata } from "next";
import Link from "next/link";
import { Check } from "lucide-react";

import { CheckoutButton } from "@/components/billing/checkout-button";
import { ManageBillingButton } from "@/components/billing/manage-billing-button";
import {
  ProductPageHeader,
  ProductPanel,
  productPrimaryButtonClass,
} from "@/components/product";
import { loadCurrentEntitlement } from "@/lib/billing/load-current";
import {
  PLAN_CATALOG,
  PLAN_IDS,
  PLAN_LABELS,
  planFeatureLines,
  type PaidPlanId,
} from "@/lib/billing/plans";
import { cn } from "@/lib/utils";

export const metadata: Metadata = {
  title: "Billing — Melodex Studio",
};

const PLAN_BLURBS: Record<(typeof PLAN_IDS)[number], string> = {
  free: "Full DAW. 2 AI Audio Generations, 5 MIDI Generations, and 20 AI MIDI Edits each month.",
  hobby: "Weekend sketches and first releases.",
  creator: "Ship finished records every month.",
  producer: "Professional rooms with a lot of output.",
};

export default async function ProductPricingPage({
  searchParams,
}: {
  searchParams: Promise<{ checkout?: string }>;
}) {
  const entitlement = await loadCurrentEntitlement();
  const params = await searchParams;
  const checkoutReturn = params.checkout === "return";

  return (
    <>
      <ProductPageHeader
        title="Billing"
        description="Melodex Studio is free forever. Upgrade only if you want more AI."
        action={<ManageBillingButton />}
      />

      {checkoutReturn ? (
        <ProductPanel className="mb-4">
          <p className="text-[13px] text-mdx-muted">
            We’re confirming your payment. Your plan will update once confirmation arrives.
            If it hasn’t updated yet, refresh this page in a moment.
          </p>
        </ProductPanel>
      ) : null}

      <ProductPanel className="mb-4">
        <p className="text-[12px] text-mdx-muted">Current plan</p>
        <p className="mt-1 text-[15px] font-medium text-mdx-ink">
          {PLAN_LABELS[entitlement.planId]}
        </p>
        <p className="mt-1 text-[12px] text-mdx-muted">
          Status: {entitlement.status}
          {entitlement.entitled ? " · Paid AI period" : " · Free AI allowance"}
        </p>
      </ProductPanel>

      <div className="grid gap-4 sm:grid-cols-2 2xl:grid-cols-4">
        {PLAN_IDS.map((planId) => {
          const plan = PLAN_CATALOG[planId];
          const isCurrent =
            planId === "free"
              ? entitlement.planId === "free"
              : entitlement.planId === planId && entitlement.entitled;
          const features = planFeatureLines(planId);
          return (
            <article
              key={planId}
              className={cn(
                "flex flex-col rounded-2xl bg-mdx-surface p-5 ring-1 ring-mdx-hairline",
                isCurrent && "bg-white ring-mdx-ink"
              )}
            >
              <div className="flex items-center justify-between gap-2">
                <h2 className="text-[14px] font-medium text-mdx-ink">
                  {PLAN_LABELS[planId]}
                </h2>
                {isCurrent ? (
                  <span className="text-[11px] text-mdx-accent">Current</span>
                ) : null}
              </div>
              <p className="mt-2 min-h-10 text-[12px] text-mdx-muted">{PLAN_BLURBS[planId]}</p>
              <p className="mt-4 text-2xl font-medium tracking-tight text-mdx-ink">
                ${plan.priceUsd}
                <span className="text-[13px] font-normal text-mdx-muted"> /mo</span>
              </p>
              <ul className="mb-5 flex-1 space-y-3">
                {features.map((feature) => (
                  <li
                    key={feature}
                    className="flex items-center gap-2 text-[12px] text-mdx-muted"
                  >
                    <Check className="size-3 shrink-0 text-mdx-accent" />
                    {feature}
                  </li>
                ))}
              </ul>
              {isCurrent ? (
                <p className="mt-5 text-[12px] text-mdx-muted">You&apos;re on this plan.</p>
              ) : planId === "free" ? (
                <p className="mt-5 text-[12px] text-mdx-muted">
                  Included with every account.
                </p>
              ) : (
                <div className="mt-5">
                  <CheckoutButton
                    planId={planId as PaidPlanId}
                    label={`Upgrade to ${PLAN_LABELS[planId]}`}
                    className={cn("w-full", productPrimaryButtonClass)}
                  />
                </div>
              )}
            </article>
          );
        })}
      </div>

      <p className="mt-6 text-[12px] text-mdx-muted">
        Full feature comparison on the{" "}
        <Link href="/pricing" className="text-mdx-accent hover:text-mdx-ink">
          public pricing page
        </Link>
        .
      </p>
    </>
  );
}
