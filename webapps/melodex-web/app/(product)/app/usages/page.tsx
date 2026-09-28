import type { Metadata } from "next";
import Link from "next/link";

import { ProductPageHeader, ProductPanel, ProductStatCard } from "@/components/product";
import { loadCurrentEntitlement } from "@/lib/billing/load-current";
import {
  PLAN_CATALOG,
  PLAN_LABELS,
  formatUsedAllowance,
  usageTypeLabel,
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
  let midiRemaining = entitlement.midiGenerationsRemaining ?? null;
  let editsRemaining = entitlement.editsRemaining ?? null;
  let events: UsageEvent[] = [];
  let historyAvailable = false;

  try {
    const [creditsRes, usageRes] = await Promise.all([
      controlFetch("/v1/me/credits"),
      controlFetch("/v1/me/usage"),
    ]);
    if (creditsRes.ok) {
      const credits = (await creditsRes.json()) as {
        generationAvailable?: number;
        midiAvailable?: number;
        editAvailable?: number;
      };
      if (typeof credits.generationAvailable === "number") {
        generationsRemaining = credits.generationAvailable;
      }
      if (typeof credits.midiAvailable === "number") {
        midiRemaining = credits.midiAvailable;
      }
      if (typeof credits.editAvailable === "number") {
        editsRemaining = credits.editAvailable;
      }
    }
    if (usageRes.ok) {
      const body = (await usageRes.json()) as { events?: UsageEvent[] };
      events = Array.isArray(body.events) ? body.events : [];
      historyAvailable = Array.isArray(body.events);
    }
  } catch {
    /* keep entitlement fallback */
  }

  const generationLimit = entitlement.generationLimit ?? catalog.generationLimit;
  const midiLimit = entitlement.midiGenerationLimit ?? catalog.midiGenerationLimit;
  const editLimit = entitlement.editLimit ?? catalog.editLimit;
  const used = (remaining: number | null, limit: number) =>
    typeof remaining === "number" ? Math.max(0, limit - remaining) : null;
  const rows = [
    { label: "Plan", value: PLAN_LABELS[entitlement.planId] },
    { label: "Status", value: entitlement.status },
    { label: "Studio", value: "Always included" },
    {
      label: usageTypeLabel("audio_generations"),
      value: formatUsedAllowance(used(generationsRemaining, generationLimit), generationLimit),
    },
    {
      label: usageTypeLabel("midi_generations"),
      value: formatUsedAllowance(used(midiRemaining, midiLimit), midiLimit),
    },
    {
      label: usageTypeLabel("midi_edits"),
      value: formatUsedAllowance(used(editsRemaining, editLimit), editLimit),
    },
    { label: "Period ends", value: period },
  ];

  return (
    <>
      <ProductPageHeader
        title="Usage"
        description="AI Audio Generations, MIDI Generations, and AI MIDI Edits for the current period. Unused usage does not roll over."
      />

      <div className="mb-6 grid gap-4 sm:grid-cols-3">
        {rows.slice(3, 6).map((row) => <ProductStatCard key={row.label} label={row.label} value={row.value} hint="Used this period" />)}
      </div>
      <ProductPanel>
        <dl className="divide-y divide-mdx-hairline">
          {rows.filter((_, index) => index < 3 || index === 6).map((row) => (
            <div
              key={row.label}
              className="flex items-center justify-between gap-4 py-3"
            >
              <dt className="text-[13px] text-mdx-muted">{row.label}</dt>
              <dd className="text-[13px] text-mdx-ink">{row.value}</dd>
            </div>
          ))}
        </dl>
      </ProductPanel>

      <ProductPanel className="mt-6">
        <h2 className="mb-4 text-base font-semibold">Recent activity</h2>
        <div className="overflow-hidden rounded-2xl ring-1 ring-mdx-hairline">
          <div className="grid grid-cols-[minmax(0,1fr)_3rem_minmax(0,1fr)] gap-3 border-b border-mdx-hairline bg-mdx-surface px-3 py-2 text-[11px] uppercase tracking-wide text-mdx-muted">
            <span>Meter</span>
            <span>Units</span>
            <span className="text-right">Date</span>
          </div>
          {events.length === 0 ? (
            <p className="px-3 py-8 text-center text-[13px] text-mdx-muted">
              {historyAvailable ? "No activity yet. Your AI usage will appear here after your first prompt." : "Usage history is temporarily unavailable. Please refresh to try again."}
            </p>
          ) : (
            <ul>
              {events.map((event) => (
                <li
                  key={event.id ?? `${event.kind}-${event.createdAt}`}
                  className="grid grid-cols-[minmax(0,1fr)_3rem_minmax(0,1fr)] gap-3 border-t border-mdx-hairline px-3 py-2 text-[13px] text-mdx-ink"
                >
                  <span>{usageTypeLabel(event.kind ?? "generation")}</span>
                  <span>{event.units ?? 1}</span>
                  <span className="text-right text-xs text-mdx-muted">
                    {event.createdAt ? new Date(event.createdAt).toLocaleString() : "—"}
                  </span>
                </li>
              ))}
            </ul>
          )}
        </div>
        <p className="mt-3 text-[12px] text-mdx-muted">
          Each prompt uses one AI Audio Generation, MIDI Generation, or AI MIDI Edit. The studio stays fully usable at
          zero AI.{" "}
          <Link href="/app/pricing" className="text-mdx-accent hover:text-mdx-ink">
            View plans
          </Link>
        </p>
      </ProductPanel>
    </>
  );
}
