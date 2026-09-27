import type { Metadata } from "next";
import Link from "next/link";
import { ArrowUpRight, BarChart3, CreditCard, Download, Settings } from "lucide-react";

import {
  ProductPageHeader,
  ProductPanel,
  ProductStatCard,
  productPrimaryButtonClass,
} from "@/components/product";
import { loadCurrentEntitlement } from "@/lib/billing/load-current";
import { PLAN_CATALOG, PLAN_LABELS, formatUsedAllowance, usageTypeLabel } from "@/lib/billing/plans";
import { createClient } from "@/lib/supabase/server";

export const metadata: Metadata = {
  title: "Overview — Melodex Studio",
};

const shortcuts = [
  {
    href: "/download",
    label: "Download Studio",
    description: "Install Melodex on macOS or Windows.",
    icon: Download,
  },
  {
    href: "/app/pricing",
    label: "Billing",
    description: "Change plan, payment method, or invoices.",
    icon: CreditCard,
  },
  {
    href: "/app/usages",
    label: "Usage",
    description: "See your current period and included access.",
    icon: BarChart3,
  },
  {
    href: "/app/account",
    label: "Settings",
    description: "Profile, sign-in method, and membership.",
    icon: Settings,
  },
];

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
  const audioRemaining = formatUsedAllowance(audioUsed, audioLimit);
  const midiRemaining = formatUsedAllowance(midiUsed, midiLimit);
  const editRemaining = formatUsedAllowance(editUsed, editLimit);

  return (
    <>
      <ProductPageHeader
        title="Overview"
        description={`Welcome back, ${firstName}. This is your account for Melodex Studio — plan, billing, and access.`}
        action={
          <Link href="/download" className={productPrimaryButtonClass}>
            <Download className="size-3.5" />
            Download Studio
          </Link>
        }
      />

      <ProductPanel className="mb-4 bg-[linear-gradient(135deg,white,rgba(244,246,248,0.72))]">
        <div className="flex flex-col gap-4 sm:flex-row sm:items-start sm:justify-between">
          <div>
            <p className="text-[12px] font-medium text-mdx-muted">Studio access</p>
            <p className="mt-2 text-[22px] font-semibold text-mdx-ink">Unlocked</p>
            <p className="mt-2 max-w-xl text-[14px] leading-relaxed text-mdx-muted">
              Melodex Studio is free forever. Signed in as {user?.email ?? "your account"}.
              Use the same login in the desktop app. You pay only for AI.
            </p>
          </div>
          <Link
            href="/app/pricing"
            className="shrink-0 text-[13px] font-semibold text-mdx-accent hover:text-mdx-ink"
          >
            {entitlement.entitled ? "Manage plan" : "Upgrade AI"}
          </Link>
        </div>
      </ProductPanel>

      <div className="mb-4 grid gap-3 sm:grid-cols-2 lg:grid-cols-4">
        <ProductStatCard
          label="Plan"
          value={PLAN_LABELS[entitlement.planId]}
          hint={`${statusLabel(entitlement.status)} · Period ends ${periodEnd}`}
        />
        <ProductStatCard
          label={usageTypeLabel("audio_generations")}
          value={audioRemaining}
        />
        <ProductStatCard
          label={usageTypeLabel("midi_generations")}
          value={midiRemaining}
        />
        <ProductStatCard
          label={usageTypeLabel("midi_edits")}
          value={editRemaining}
        />
      </div>

      <ProductPanel>
        <h2 className="text-[16px] font-semibold text-mdx-ink">Account</h2>
        <ul className="mt-3 divide-y divide-mdx-hairline">
          {shortcuts.map(({ href, label, description, icon: Icon }) => (
            <li key={href}>
              <Link
                href={href}
                className="-mx-3 flex items-center gap-4 px-3 py-4 hover:bg-mdx-surface"
              >
                <span className="flex size-9 shrink-0 items-center justify-center rounded-full bg-mdx-surface text-mdx-muted">
                  <Icon className="size-4" />
                </span>
                <div className="min-w-0 flex-1">
                  <p className="text-[14px] font-semibold text-mdx-ink">{label}</p>
                  <p className="text-[13px] text-mdx-muted">{description}</p>
                </div>
                <ArrowUpRight className="size-4 shrink-0 text-mdx-muted" />
              </Link>
            </li>
          ))}
        </ul>
      </ProductPanel>
    </>
  );
}
