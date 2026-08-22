import type { Metadata } from "next";
import Link from "next/link";
import { Check } from "lucide-react";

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
    <main className="flex-1 px-6 py-8 sm:px-8 lg:px-10">
      <header className="mb-8">
        <h1 className="font-serif text-3xl tracking-tight text-mdx-fg">
          Pricing
        </h1>
        <p className="mt-2 text-sm text-mdx-fg-muted">
          Your current plan and upgrade options.
        </p>
      </header>

      <div className="grid gap-4 lg:grid-cols-3">
        {plans.map((plan) => (
          <div
            key={plan.name}
            className={`rounded-xl border p-6 ${
              plan.current
                ? "border-mdx-accent bg-mdx-bg-elevated"
                : "border-mdx-border bg-mdx-bg-elevated/60"
            }`}
          >
            {plan.current ? (
              <span className="mb-3 inline-block rounded-full bg-mdx-accent/15 px-2.5 py-0.5 text-xs font-medium text-mdx-accent">
                Current plan
              </span>
            ) : null}
            <h2 className="text-xl font-medium text-mdx-fg">{plan.name}</h2>
            <p className="mt-1 text-sm text-mdx-fg-muted">{plan.description}</p>
            <p className="mt-4 text-3xl font-medium tracking-tight text-mdx-fg">
              {plan.price}
              <span className="text-sm font-normal text-mdx-fg-muted">
                {" "}
                / mo
              </span>
            </p>
            <ul className="mt-5 space-y-2">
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
              <Button className="mt-6 w-full bg-mdx-accent text-mdx-bg hover:bg-mdx-fg">
                Upgrade to {plan.name}
              </Button>
            ) : null}
          </div>
        ))}
      </div>

      <p className="mt-8 text-sm text-mdx-fg-muted">
        Compare full plan details on the{" "}
        <Link href="/pricing" className="text-mdx-accent hover:text-mdx-fg">
          public pricing page
        </Link>
        .
      </p>
    </main>
  );
}
