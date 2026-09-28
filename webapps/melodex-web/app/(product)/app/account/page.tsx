import type { Metadata } from "next";

import { ManageBillingButton } from "@/components/billing/manage-billing-button";
import { ProductPageHeader, ProductPanel } from "@/components/product";
import { loadCurrentEntitlement } from "@/lib/billing/load-current";
import { PLAN_LABELS } from "@/lib/billing/plans";
import { createClient } from "@/lib/supabase/server";

export const metadata: Metadata = {
  title: "Settings — Melodex Studio",
};

export default async function AccountPage() {
  const supabase = await createClient();
  const {
    data: { user },
  } = await supabase.auth.getUser();
  const entitlement = await loadCurrentEntitlement();

  const fullName =
    user?.user_metadata?.full_name ?? user?.user_metadata?.name ?? "—";
  const avatar = user?.user_metadata?.avatar_url ?? user?.user_metadata?.picture;

  const fields = [
    { label: "Name", value: fullName },
    { label: "Email", value: user?.email ?? "—" },
    { label: "User ID", value: user?.id ?? "—", mono: true },
    {
      label: "Sign-in method",
      value: user?.app_metadata?.provider ?? "email",
      capitalize: true,
    },
    {
      label: "Member since",
      value: user?.created_at
        ? new Date(user.created_at).toLocaleDateString("en-US", {
            month: "long",
            day: "numeric",
            year: "numeric",
          })
        : "—",
    },
  ];

  return (
    <>
      <ProductPageHeader
        title="Settings"
        description="Profile, sign-in, and membership details."
      />

      <ProductPanel className="mb-6">
        <div className="mb-6 flex items-center gap-4 rounded-md bg-mdx-surface p-5">
          {avatar ? (
            // eslint-disable-next-line @next/next/no-img-element
            <img src={avatar} alt="" className="size-9 rounded-full object-cover" />
          ) : (
            <div className="flex size-9 items-center justify-center rounded-full bg-mdx-ink text-sm font-medium text-white">
              {(user?.email?.[0] ?? "U").toUpperCase()}
            </div>
          )}
          <div>
            <p className="text-[13px] font-medium text-mdx-ink">{fullName}</p>
            <p className="text-[12px] text-mdx-muted">{user?.email}</p>
          </div>
        </div>
        <dl className="divide-y divide-mdx-hairline">
          {fields.map((field) => (
            <div
              key={field.label}
              className="flex flex-col gap-1 py-3 sm:flex-row sm:items-center sm:justify-between"
            >
              <dt className="text-[13px] text-mdx-muted">{field.label}</dt>
              <dd
                className={`break-all text-[13px] text-mdx-ink ${
                  field.mono ? "font-mono text-[12px] text-mdx-muted" : ""
                } ${field.capitalize ? "capitalize" : ""}`}
              >
                {field.value}
              </dd>
            </div>
          ))}
        </dl>
      </ProductPanel>

      <ProductPanel>
        <div className="flex flex-col gap-3 sm:flex-row sm:items-center sm:justify-between">
          <div>
            <p className="text-[13px] font-medium text-mdx-ink">Plan</p>
            <p className="mt-1 text-[12px] text-mdx-muted">
              {PLAN_LABELS[entitlement.planId]} · {entitlement.status}
              {entitlement.entitled ? " · paid AI period" : " · Free AI allowance"}
            </p>
          </div>
          <ManageBillingButton />
        </div>
      </ProductPanel>
    </>
  );
}
