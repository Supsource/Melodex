import type { Metadata } from "next";
import Link from "next/link";

import { ProductPageHeader, ProductPanel } from "@/components/product";
import { loadCurrentEntitlement } from "@/lib/billing/load-current";
import {
  PLAN_CATALOG,
  PLAN_LABELS,
  formatMeterFraction,
  formatTrackCap,
} from "@/lib/billing/plans";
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
  const catalog = PLAN_CATALOG[entitlement.planId];
  const period = entitlement.currentPeriodEnd
    ? new Date(entitlement.currentPeriodEnd).toLocaleDateString("en-US", {
        month: "long",
        day: "numeric",
        year: "numeric",
      })
    : "—";

  let generationsRemaining = entitlement.generationsRemaining ?? null;
  let editsRemaining = entitlement.editsRemaining ?? null;
  let events: UsageEvent[] = [];

  try {
    const [creditsRes, usageRes] = await Promise.all([
      controlFetch("/v1/me/credits"),
      controlFetch("/v1/me/usage"),
    ]);
    if (creditsRes.ok) {
      const credits = (await creditsRes.json()) as {
        generationAvailable?: number;
        editAvailable?: number;
      };
      if (typeof credits.generationAvailable === "number") {
        generationsRemaining = credits.generationAvailable;
      }
      if (typeof credits.editAvailable === "number") {
        editsRemaining = credits.editAvailable;
      }
    }
    if (usageRes.ok) {
      const body = (await usageRes.json()) as { events?: UsageEvent[] };
      events = Array.isArray(body.events) ? body.events : [];
    }
  } catch {
    /* keep entitlement fallback */
  }

  const generationLimit = entitlement.generationLimit ?? catalog.generationLimit;
  const editLimit = entitlement.editLimit ?? catalog.editLimit;
  const rows = [
    { label: "Plan", value: PLAN_LABELS[entitlement.planId] },
    { label: "Status", value: entitlement.status },
    { label: "Studio", value: "Always included" },
    {
      label: "Generations",
      value: formatMeterFraction(generationsRemaining, generationLimit),
    },
    {
      label: "Edits",
      value: formatMeterFraction(editsRemaining, editLimit),
    },
    { label: "Tracks", value: formatTrackCap(catalog.maxTracks) },
    { label: "Period ends", value: period },
  ];

  return (
    <>
      <ProductPageHeader
        title="Usage"
        description="Independent generation and edit meters for the current period. Unused usage does not roll over."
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
            <span>Meter</span>
            <span>Units</span>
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
                  <span className="capitalize">{event.kind ?? "generation"}</span>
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
          Each prompt uses one generation or one edit. The studio stays fully usable at
          zero AI.{" "}
          <Link href="/app/pricing" className="text-[#b28735] hover:text-[#d4a84a]">
            View plans
          </Link>
        </p>
      </ProductPanel>
    </>
  );
}
