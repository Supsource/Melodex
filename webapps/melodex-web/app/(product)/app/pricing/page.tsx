import type { Metadata } from "next";
import Link from "next/link";
import { Check } from "lucide-react";

import { CheckoutButton } from "@/components/billing/checkout-button";
import { ManageBillingButton } from "@/components/billing/manage-billing-button";
import { ProductPageHeader, ProductPanel } from "@/components/product";
import { loadCurrentEntitlement } from "@/lib/billing/load-current";
import { PLAN_LABELS, PLAN_PRICES_USD, type PaidPlanId } from "@/lib/billing/plans";

export const metadata: Metadata = {
  title: "Pricing — Melodex Studio",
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
        eyebrow="Billing"
        title="Your plan"
        description="Manage your subscription and compare upgrade options."
      />

      {checkoutReturn ? (
        <ProductPanel className="mb-6">
          <p className="text-sm text-mdx-fg-muted">
            Checkout finished. Subscription access updates after Dodo confirms the
            payment by webhook — this page does not grant access on return.
          </p>
        </ProductPanel>
      ) : null}

      <p className="mb-6 text-sm text-mdx-fg-muted">
        Current plan: <span className="text-mdx-fg">{PLAN_LABELS[entitlement.planId]}</span>
        {" · "}
        Status: {entitlement.status}
        {entitlement.entitled ? " · Entitled" : " · Not entitled"}
      </p>

      <div className="grid gap-4 lg:grid-cols-3">
        {plans.map((plan) => {
          const isCurrent = entitlement.planId === plan.id && entitlement.entitled;
          return (
            <ProductPanel
              key={plan.id}
              className={
                isCurrent ? "border-mdx-accent/40 bg-mdx-bg-elevated/70" : undefined
              }
            >
              {isCurrent ? (
                <span className="mb-4 inline-flex rounded-full bg-mdx-accent/15 px-2.5 py-0.5 text-xs font-medium text-mdx-accent">
                  Current plan
                </span>
              ) : (
                <span className="mb-4 inline-flex h-5" />
              )}
              <h2 className="text-xl font-medium text-mdx-fg">{PLAN_LABELS[plan.id]}</h2>
              <p className="mt-1 text-sm text-mdx-fg-muted">{plan.description}</p>
              <p className="mt-5 text-4xl font-medium tracking-tight text-mdx-fg">
                ${PLAN_PRICES_USD[plan.id]}
                <span className="text-sm font-normal text-mdx-fg-muted"> /mo</span>
              </p>
              <ul className="mt-6 space-y-2.5">
                {plan.features.map((feature) => (
                  <li
                    key={feature}
                    className="flex items-center gap-2 text-sm text-mdx-fg-muted"
                  >
                    <Check className="size-3.5 shrink-0 text-mdx-accent" />
                    {feature}
                  </li>
                ))}
              </ul>
              {isCurrent ? (
                <p className="mt-8 text-sm text-mdx-fg-subtle">You&apos;re on this plan.</p>
              ) : (
                <div className="mt-8">
                  <CheckoutButton
                    planId={plan.id}
                    label={`Upgrade to ${PLAN_LABELS[plan.id]}`}
                    className="w-full bg-mdx-accent text-mdx-bg hover:bg-mdx-fg"
                  />
                </div>
              )}
            </ProductPanel>
          );
        })}
      </div>

      <div className="mt-8 flex justify-center">
        <ManageBillingButton />
      </div>

      <p className="mt-8 text-center text-sm text-mdx-fg-muted">
        Full feature comparison on the{" "}
        <Link href="/pricing" className="text-mdx-accent hover:text-mdx-fg">
          public pricing page
        </Link>
        .
      </p>
    </>
  );
}
