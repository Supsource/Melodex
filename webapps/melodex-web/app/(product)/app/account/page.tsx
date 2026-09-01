import type { Metadata } from "next";

import { ManageBillingButton } from "@/components/billing/manage-billing-button";
import { ProductPageHeader, ProductPanel } from "@/components/product";
import { loadCurrentEntitlement } from "@/lib/billing/load-current";
import { PLAN_LABELS } from "@/lib/billing/plans";
import { createClient } from "@/lib/supabase/server";

export const metadata: Metadata = {
  title: "Account — Melodex Studio",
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
        eyebrow="Settings"
        title="Account"
        description="Your profile, sign-in method, and membership details."
      />

      <div className="grid gap-6 lg:grid-cols-3">
        <ProductPanel className="lg:col-span-1">
          <div className="flex flex-col items-center text-center">
            {avatar ? (
              // eslint-disable-next-line @next/next/no-img-element
              <img
                src={avatar}
                alt=""
                className="size-20 rounded-2xl border border-mdx-border object-cover"
              />
            ) : (
              <div className="flex size-20 items-center justify-center rounded-2xl border border-mdx-border bg-mdx-bg-subtle text-2xl font-medium text-mdx-fg">
                {(user?.email?.[0] ?? "U").toUpperCase()}
              </div>
            )}
            <h2 className="mt-4 text-xl font-medium text-mdx-fg">{fullName}</h2>
            <p className="mt-1 text-sm text-mdx-fg-muted">{user?.email}</p>
            <span className="mt-4 inline-flex rounded-full border border-mdx-accent/30 bg-mdx-accent/10 px-3 py-1 text-xs font-medium text-mdx-accent">
              {PLAN_LABELS[entitlement.planId]} plan
            </span>
            <p className="mt-2 text-xs text-mdx-fg-muted">
              {entitlement.status}
              {entitlement.entitled ? " · entitled" : " · not entitled"}
            </p>
            <div className="mt-4">
              <ManageBillingButton />
            </div>
          </div>
        </ProductPanel>

        <ProductPanel className="lg:col-span-2">
          <h2 className="text-lg font-medium text-mdx-fg">Profile details</h2>
          <p className="mt-1 text-sm text-mdx-fg-muted">
            Information linked to your Melodex Studio account.
          </p>
          <dl className="mt-6 divide-y divide-mdx-border">
            {fields.map((field) => (
              <div
                key={field.label}
                className="flex flex-col gap-1 py-4 sm:flex-row sm:items-center sm:justify-between"
              >
                <dt className="text-sm text-mdx-fg-muted">{field.label}</dt>
                <dd
                  className={`text-sm text-mdx-fg ${
                    field.mono ? "font-mono text-xs text-mdx-fg-subtle" : ""
                  } ${field.capitalize ? "capitalize" : ""}`}
                >
                  {field.value}
                </dd>
              </div>
            ))}
          </dl>
        </ProductPanel>
      </div>
    </>
  );
}
