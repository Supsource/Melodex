import type { Metadata } from "next";
import Link from "next/link";
import { Check } from "lucide-react";

import { ProductPageHeader, ProductPanel } from "@/components/product";
import { Button } from "@/components/ui/button";

export const metadata: Metadata = {
  title: "Pricing — Melodex Studio",
};

const plans = [
  {
    name: "Hobby",
    price: "$15",
    description: "Weekend sketches and first releases.",
    current: true,
    features: ["8 tracks / project", "Core AI tools", "2 GB samples"],
  },
  {
    name: "Creator",
    price: "$35",
    description: "Ship finished records every month.",
    current: false,
    features: ["Unlimited tracks", "Full AI suite", "20 GB samples"],
  },
  {
    name: "Label",
    price: "$80",
    description: "Professional rooms and teams.",
    current: false,
    features: ["32-bit export", "Custom AI tuning", "5 collab seats"],
  },
];

export default function ProductPricingPage() {
  return (
    <>
      <ProductPageHeader
        eyebrow="Billing"
        title="Your plan"
        description="Manage your subscription and compare upgrade options."
      />

      <div className="grid gap-4 lg:grid-cols-3">
        {plans.map((plan) => (
          <ProductPanel
            key={plan.name}
            className={
              plan.current
                ? "border-mdx-accent/40 bg-mdx-bg-elevated/70"
                : undefined
            }
          >
            {plan.current ? (
              <span className="mb-4 inline-flex rounded-full bg-mdx-accent/15 px-2.5 py-0.5 text-xs font-medium text-mdx-accent">
                Current plan
              </span>
            ) : (
              <span className="mb-4 inline-flex h-5" />
            )}
            <h2 className="text-xl font-medium text-mdx-fg">{plan.name}</h2>
            <p className="mt-1 text-sm text-mdx-fg-muted">{plan.description}</p>
            <p className="mt-5 text-4xl font-medium tracking-tight text-mdx-fg">
              {plan.price}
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
            {!plan.current ? (
              <Button className="mt-8 w-full bg-mdx-accent text-mdx-bg hover:bg-mdx-fg">
                Upgrade to {plan.name}
              </Button>
            ) : (
              <p className="mt-8 text-sm text-mdx-fg-subtle">
                You&apos;re on this plan.
              </p>
            )}
          </ProductPanel>
        ))}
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
