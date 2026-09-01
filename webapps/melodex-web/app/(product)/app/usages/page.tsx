import type { Metadata } from "next";
import Link from "next/link";

import { ProductPageHeader, ProductPanel } from "@/components/product";
import { loadCurrentEntitlement } from "@/lib/billing/load-current";
import { PLAN_LABELS } from "@/lib/billing/plans";

export const metadata: Metadata = {
  title: "Usage — Melodex Studio",
};

export default async function UsagesPage() {
  const entitlement = await loadCurrentEntitlement();
  const period = entitlement.currentPeriodEnd
    ? new Date(entitlement.currentPeriodEnd).toLocaleDateString("en-US", {
        month: "long",
        day: "numeric",
        year: "numeric",
      })
    : "—";

  return (
    <>
      <ProductPageHeader
        eyebrow="Billing"
        title="Usage"
        description="Your current plan and billing period. Usage metering is not enabled yet."
      />

      <div className="grid gap-4 sm:grid-cols-2">
        <ProductPanel>
          <h2 className="text-base font-medium text-mdx-fg">Plan</h2>
          <p className="mt-3 text-2xl font-medium text-mdx-fg">
            {PLAN_LABELS[entitlement.planId]}
          </p>
          <p className="mt-2 text-sm text-mdx-fg-muted">Status: {entitlement.status}</p>
        </ProductPanel>
        <ProductPanel>
          <h2 className="text-base font-medium text-mdx-fg">Entitlement</h2>
          <p className="mt-3 text-2xl font-medium text-mdx-fg">
            {entitlement.entitled ? "Active" : "Not entitled"}
          </p>
          <p className="mt-2 text-sm text-mdx-fg-muted">Period ends: {period}</p>
        </ProductPanel>
      </div>

      <ProductPanel className="mt-6">
        <p className="text-sm text-mdx-fg-muted">
          Generation, export, and storage quotas are not part of this billing release.{" "}
          <Link href="/app/pricing" className="text-mdx-accent hover:text-mdx-fg">
            View plans
          </Link>
          .
        </p>
      </ProductPanel>
    </>
  );
}
