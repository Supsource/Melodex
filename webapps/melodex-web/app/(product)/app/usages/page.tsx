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

  const rows = [
    { label: "Plan", value: PLAN_LABELS[entitlement.planId] },
    { label: "Status", value: entitlement.status },
    { label: "Entitlement", value: entitlement.entitled ? "Active" : "Not entitled" },
    { label: "Period ends", value: period },
  ];

  return (
    <>
      <ProductPageHeader
        title="Usage"
        description="Plan period and included usage. Metering is not enabled yet."
      />

      <ProductPanel>
        <dl className="divide-y divide-white/[0.06]">
          {rows.map((row) => (
            <div
              key={row.label}
              className="flex items-center justify-between gap-4 py-3"
            >
              <dt className="text-[13px] text-[#8a8a8a]">{row.label}</dt>
              <dd className="text-[13px] text-[#ededed]">{row.value}</dd>
            </div>
          ))}
        </dl>
      </ProductPanel>

      <ProductPanel className="mt-4">
        <div className="overflow-hidden rounded-lg border border-white/[0.06]">
          <div className="grid grid-cols-3 border-b border-white/[0.06] bg-white/[0.03] px-3 py-2 text-[11px] uppercase tracking-wide text-[#6f6f6f]">
            <span>Event</span>
            <span>Tokens</span>
            <span className="text-right">Date</span>
          </div>
          <p className="px-3 py-8 text-center text-[13px] text-[#8a8a8a]">
            No usage events yet.
          </p>
        </div>
        <p className="mt-3 text-[12px] text-[#6f6f6f]">
          Generation, export, and storage quotas are not part of this billing release.{" "}
          <Link href="/app/pricing" className="text-[#b28735] hover:text-[#d4a84a]">
            View plans
          </Link>
        </p>
      </ProductPanel>
    </>
  );
}
