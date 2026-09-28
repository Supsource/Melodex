import type { Metadata } from "next";
import Link from "next/link";
import Image from "next/image";
import { ArrowUpRight, Download } from "lucide-react";

import {
  ProductPageHeader,
  productPrimaryButtonClass,
} from "@/components/product";
import { loadCurrentEntitlement } from "@/lib/billing/load-current";
import { PLAN_CATALOG, PLAN_LABELS, formatUsedAllowance, usageTypeLabel } from "@/lib/billing/plans";
import { createClient } from "@/lib/supabase/server";

export const metadata: Metadata = {
  title: "Overview — Melodex Studio",
};

function statusLabel(status: string) {
  switch (status) {
    case "active":
      return "Active";
    case "canceling":
      return "Cancels at period end";
    case "past_due":
      return "Past due";
    case "expired":
      return "Expired";
    case "cancelled":
      return "Cancelled";
    default:
      return "No subscription";
  }
}

export default async function DashboardPage() {
  const supabase = await createClient();
  const {
    data: { user },
  } = await supabase.auth.getUser();

  const displayName =
    user?.user_metadata?.full_name ??
    user?.user_metadata?.name ??
    user?.email?.split("@")[0] ??
    "there";

  const entitlement = await loadCurrentEntitlement();
  const firstName = displayName.split(" ")[0];
  const periodEnd = entitlement.currentPeriodEnd
    ? new Date(entitlement.currentPeriodEnd).toLocaleDateString("en-US", {
        month: "short",
        day: "numeric",
        year: "numeric",
      })
    : "—";
  const catalog = PLAN_CATALOG[entitlement.planId];
  const audioLimit = entitlement.generationLimit ?? catalog.generationLimit;
  const audioUsed = typeof entitlement.generationsRemaining === "number"
    ? Math.max(0, audioLimit - entitlement.generationsRemaining)
    : entitlement.generationsUsed;
  const midiLimit = entitlement.midiGenerationLimit ?? catalog.midiGenerationLimit;
  const midiUsed = typeof entitlement.midiGenerationsRemaining === "number"
    ? Math.max(0, midiLimit - entitlement.midiGenerationsRemaining)
    : entitlement.midiGenerationsUsed;
  const editLimit = entitlement.editLimit ?? catalog.editLimit;
  const editUsed = typeof entitlement.editsRemaining === "number"
    ? Math.max(0, editLimit - entitlement.editsRemaining)
    : entitlement.editsUsed;
  const meters = [
    { label: usageTypeLabel("audio_generations"), used: audioUsed, limit: audioLimit },
    { label: usageTypeLabel("midi_generations"), used: midiUsed, limit: midiLimit },
    { label: usageTypeLabel("midi_edits"), used: editUsed, limit: editLimit },
  ];

  return (
    <>
      <ProductPageHeader
        title={`Hello, ${firstName}.`}
        description="Your Melodex account."
      />
      <div className="grid gap-12 lg:grid-cols-[1fr_300px] lg:gap-16">
        <section aria-labelledby="allowance-heading">
          <div className="flex items-baseline justify-between gap-4 border-b border-mdx-hairline pb-4">
            <h2 id="allowance-heading" className="text-sm font-medium">AI allowance</h2>
            <Link href="/app/usages" className="flex items-center gap-2 text-xs text-mdx-muted hover:text-mdx-ink">View activity<ArrowUpRight className="size-3.5" /></Link>
          </div>
          <div>
            {meters.map(({ label, used, limit }) => (
              <div key={label} className="border-b border-mdx-hairline py-7">
                <div className="mb-5 flex flex-wrap items-baseline justify-between gap-3">
                  <h3 className="text-[13px] text-mdx-muted">{label}</h3>
                  <span className="font-mono text-sm tabular-nums">{formatUsedAllowance(used, limit)}</span>
                </div>
                <div className="usage-track" aria-hidden="true"><span style={{ width: `${typeof used === "number" && limit > 0 ? Math.min(100, Math.max(0, used / limit * 100)) : 0}%` }} /></div>
              </div>
            ))}
          </div>
          <p className="mt-4 text-xs text-mdx-muted">Unused allowance does not roll over. Studio access is always included.</p>
        </section>
        <section aria-labelledby="plan-heading" className="border-t border-mdx-hairline pt-4">
          <h2 id="plan-heading" className="text-sm font-medium">Your plan</h2>
          <p className="mb-1 mt-7 text-[38px] font-medium tracking-tight">{PLAN_LABELS[entitlement.planId]}</p>
          <p className="text-xs text-mdx-muted">{statusLabel(entitlement.status)}</p>
          <dl className="mb-7 mt-8 space-y-4 text-xs">
            <div className="flex justify-between gap-4"><dt className="text-mdx-muted">Period ends</dt><dd>{periodEnd}</dd></div>
            <div className="flex justify-between gap-4"><dt className="text-mdx-muted">Desktop studio</dt><dd>Included</dd></div>
          </dl>
          <Link href="/app/pricing" className="flex items-center justify-between border-t border-mdx-hairline py-4 text-xs">{entitlement.entitled ? "Manage subscription" : "Explore AI plans"}<ArrowUpRight className="size-4" /></Link>
        </section>
      </div>
      <section className="mt-14 grid items-center gap-8 border-t border-mdx-hairline pt-8 sm:grid-cols-2 lg:gap-16" aria-labelledby="desktop-heading">
        <div className="studio-shot overflow-hidden rounded-md">
          <Image src="/product/arrangement.png" alt="Melodex Studio showing a multitrack arrangement and MIDI piano roll" width={2940} height={1809} className="h-auto w-full" />
        </div>
        <div>
          <p className="mb-3 font-mono text-[10px] uppercase tracking-[0.14em] text-mdx-muted">Desktop / macOS & Windows</p>
          <h2 id="desktop-heading" className="text-2xl font-medium tracking-tight">Open your studio.</h2>
          <p className="mb-6 mt-3 max-w-sm text-[13px] leading-relaxed text-mdx-muted">Arrange tracks, edit MIDI, and work with the AI copilot. Sign in with the same account to use your allowance.</p>
          <Link href="/download" className={productPrimaryButtonClass}><Download className="size-3.5" />Download Melodex</Link>
        </div>
      </section>
    </>
  );
}
