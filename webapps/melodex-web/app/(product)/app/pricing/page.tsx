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
import { PLAN_LABELS, PLAN_PRICES_USD, type PaidPlanId } from "@/lib/billing/plans";
import { cn } from "@/lib/utils";

export const metadata: Metadata = {
  title: "Billing — Melodex Studio",
};

const plans: Array<{
  id: PaidPlanId;
  description: string;
  features: string[];
}> = [
  {
    id: "hobby",
    description: "Weekend sketches and first releases.",
    features: ["8 tracks / project", "Core AI tools", "2 GB samples"],
  },
  {
    id: "creator",
    description: "Ship finished records every month.",
    features: ["Unlimited tracks", "Full AI suite", "20 GB samples"],
  },
  {
    id: "label",
    description: "Professional rooms and teams.",
    features: ["32-bit export", "Custom AI tuning", "5 collab seats"],
  },
];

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
        description="Manage your subscription and compare plans."
        action={<ManageBillingButton />}
      />

      {checkoutReturn ? (
        <ProductPanel className="mb-4">
          <p className="text-[13px] text-[#8a8a8a]">
            Checkout finished. Subscription access updates after Dodo confirms the
            payment by webhook — this page does not grant access on return.
          </p>
        </ProductPanel>
      ) : null}

      <ProductPanel className="mb-4">
        <p className="text-[12px] text-[#8a8a8a]">Current plan</p>
        <p className="mt-1 text-[15px] font-medium text-[#ededed]">
          {PLAN_LABELS[entitlement.planId]}
        </p>
        <p className="mt-1 text-[12px] text-[#8a8a8a]">
          Status: {entitlement.status}
          {entitlement.entitled ? " · Entitled" : " · Not entitled"}
        </p>
      </ProductPanel>

      <div className="grid gap-3 lg:grid-cols-3">
        {plans.map((plan) => {
          const isCurrent = entitlement.planId === plan.id && entitlement.entitled;
          return (
            <ProductPanel
              key={plan.id}
              className={isCurrent ? "border-[#b28735]/40" : undefined}
            >
              <div className="flex items-center justify-between gap-2">
                <h2 className="text-[14px] font-medium text-[#ededed]">
                  {PLAN_LABELS[plan.id]}
                </h2>
                {isCurrent ? (
                  <span className="text-[11px] text-[#b28735]">Current</span>
                ) : null}
              </div>
              <p className="mt-1 text-[12px] text-[#8a8a8a]">{plan.description}</p>
              <p className="mt-4 text-2xl font-medium tracking-tight text-[#ededed]">
                ${PLAN_PRICES_USD[plan.id]}
                <span className="text-[13px] font-normal text-[#8a8a8a]"> /mo</span>
              </p>
              <ul className="mt-4 space-y-1.5">
                {plan.features.map((feature) => (
                  <li
                    key={feature}
                    className="flex items-center gap-2 text-[12px] text-[#8a8a8a]"
                  >
                    <Check className="size-3 shrink-0 text-[#b28735]" />
                    {feature}
                  </li>
                ))}
              </ul>
              {isCurrent ? (
                <p className="mt-5 text-[12px] text-[#6f6f6f]">You&apos;re on this plan.</p>
              ) : (
                <div className="mt-5">
                  <CheckoutButton
                    planId={plan.id}
                    label={`Upgrade to ${PLAN_LABELS[plan.id]}`}
                    className={cn("w-full", productPrimaryButtonClass)}
                  />
                </div>
              )}
            </ProductPanel>
          );
        })}
      </div>

      <p className="mt-6 text-[12px] text-[#8a8a8a]">
        Full feature comparison on the{" "}
        <Link href="/pricing" className="text-[#b28735] hover:text-[#d4a84a]">
          public pricing page
        </Link>
        .
      </p>
    </>
  );
}
