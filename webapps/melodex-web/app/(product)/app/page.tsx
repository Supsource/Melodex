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
import { PLAN_CATALOG, PLAN_LABELS, formatMeterFraction } from "@/lib/billing/plans";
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
  const genRemaining = formatMeterFraction(
    entitlement.generationsRemaining,
    entitlement.generationLimit ?? catalog.generationLimit
  );
  const editRemaining = formatMeterFraction(
    entitlement.editsRemaining,
    entitlement.editLimit ?? catalog.editLimit
  );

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

      <ProductPanel className="mb-4">
        <div className="flex flex-col gap-4 sm:flex-row sm:items-start sm:justify-between">
          <div>
            <p className="text-[12px] text-[#8a8a8a]">Studio access</p>
            <p className="mt-1 text-[15px] font-medium text-[#ededed]">Unlocked</p>
            <p className="mt-1 max-w-md text-[12px] text-[#8a8a8a]">
              Melodex Studio is free forever. Signed in as {user?.email ?? "your account"}.
              Use the same login in the desktop app. You pay only for AI.
            </p>
          </div>
          <Link
            href="/app/pricing"
            className="shrink-0 text-[13px] text-[#b28735] hover:text-[#d4a84a]"
          >
            {entitlement.entitled ? "Manage plan" : "Upgrade AI"}
          </Link>
        </div>
      </ProductPanel>

      <div className="mb-4 grid gap-3 sm:grid-cols-3">
        <ProductStatCard
          label="Plan"
          value={PLAN_LABELS[entitlement.planId]}
          hint={statusLabel(entitlement.status)}
        />
        <ProductStatCard
          label="AI this period"
          value={genRemaining}
          hint={`Edits ${editRemaining}`}
        />
        <ProductStatCard
          label="Period ends"
          value={periodEnd}
          hint={
            entitlement.cancelAtPeriodEnd
              ? "Paid access continues until this date"
              : entitlement.entitled
                ? "Renews automatically"
                : "UTC calendar month on Free"
          }
        />
      </div>

      <ProductPanel>
        <h2 className="text-[13px] font-medium text-[#ededed]">Account</h2>
        <ul className="mt-1">
          {shortcuts.map(({ href, label, description, icon: Icon }) => (
            <li key={href}>
              <Link
                href={href}
                className="-mx-2 flex items-center gap-3 rounded-md px-2 py-2.5 hover:bg-white/[0.04]"
              >
                <Icon className="size-3.5 shrink-0 text-[#8a8a8a]" />
                <div className="min-w-0 flex-1">
                  <p className="text-[13px] text-[#ededed]">{label}</p>
                  <p className="text-[12px] text-[#8a8a8a]">{description}</p>
                </div>
                <ArrowUpRight className="size-3.5 shrink-0 text-[#6f6f6f]" />
              </Link>
            </li>
          ))}
        </ul>
      </ProductPanel>
    </>
  );
}
