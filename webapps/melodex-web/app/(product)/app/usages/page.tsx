import type { Metadata } from "next";
import Link from "next/link";

import { ProductPageHeader, ProductPanel } from "@/components/product";
import { loadCurrentEntitlement } from "@/lib/billing/load-current";
import { PLAN_LABELS } from "@/lib/billing/plans";
import { controlFetch } from "@/lib/control-plane/client";

export const metadata: Metadata = {
  title: "Usage — Melodex Studio",
};

type UsageEvent = {
  id?: string;
  kind?: string;
  units?: number;
  createdAt?: string;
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

  let available: number | null = entitlement.creditsAvailable ?? null;
  let events: UsageEvent[] = [];
  const monthlyTotal =
    typeof entitlement.monthlyCredits === "number" && entitlement.monthlyCredits > 0
      ? entitlement.monthlyCredits
      : null;

  try {
    const [creditsRes, usageRes] = await Promise.all([
      controlFetch("/v1/me/credits"),
      controlFetch("/v1/me/usage"),
    ]);
    if (creditsRes.ok) {
      const credits = (await creditsRes.json()) as { available?: number };
      if (typeof credits.available === "number") {
        available = credits.available;
      }
    }
    if (usageRes.ok) {
      const body = (await usageRes.json()) as { events?: UsageEvent[] };
      events = Array.isArray(body.events) ? body.events : [];
    }
  } catch {
    /* keep entitlement fallback */
  }

  const remainingPercent =
    available !== null && monthlyTotal !== null
      ? Math.min(100, Math.max(0, (available / monthlyTotal) * 100))
      : null;
  const remainingPercentLabel =
    remainingPercent === null ? null : `${Number(remainingPercent.toFixed(1))}%`;
  const creditsValue =
    available === null
      ? "—"
      : remainingPercentLabel !== null && monthlyTotal !== null
        ? `${available} of ${monthlyTotal} (${remainingPercentLabel} remaining)`
        : String(available);

  const rows = [
    { label: "Plan", value: PLAN_LABELS[entitlement.planId] },
    { label: "Status", value: entitlement.status },
    { label: "Entitlement", value: entitlement.entitled ? "Active" : "Not entitled" },
    {
      label: "Credits",
      value: creditsValue,
    },
    { label: "Period ends", value: period },
  ];

  return (
    <>
      <ProductPageHeader
        title="Usage"
        description="Plan period, remaining credits, and recent billable generations."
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
            <span>Credits</span>
            <span className="text-right">Date</span>
          </div>
          {events.length === 0 ? (
            <p className="px-3 py-8 text-center text-[13px] text-[#8a8a8a]">
              No usage events yet.
            </p>
          ) : (
            <ul>
              {events.map((event) => (
                <li
                  key={event.id ?? `${event.kind}-${event.createdAt}`}
                  className="grid grid-cols-3 border-t border-white/[0.06] px-3 py-2 text-[13px] text-[#ededed]"
                >
                  <span>{event.kind ?? "generation"}</span>
                  <span>{event.units ?? 1}</span>
                  <span className="text-right text-[#8a8a8a]">
                    {event.createdAt ? new Date(event.createdAt).toLocaleString() : "—"}
                  </span>
                </li>
              ))}
            </ul>
          )}
        </div>
        <p className="mt-3 text-[12px] text-[#6f6f6f]">
          Credits are reserved and settled by the Melodex API. Local project files stay on your
          computer.{" "}
          <Link href="/app/pricing" className="text-[#b28735] hover:text-[#d4a84a]">
            View plans
          </Link>
        </p>
      </ProductPanel>
    </>
  );
}
