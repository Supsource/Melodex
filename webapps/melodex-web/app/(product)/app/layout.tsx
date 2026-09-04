import { redirect } from "next/navigation";

import { ProductNavbar } from "@/components/product";
import { loadCurrentEntitlement } from "@/lib/billing/load-current";
import { PLAN_LABELS } from "@/lib/billing/plans";
import { createClient } from "@/lib/supabase/server";

export default async function ProductLayout({
  children,
}: {
  children: React.ReactNode;
}) {
  const supabase = await createClient();
  const {
    data: { user },
  } = await supabase.auth.getUser();

  if (!user) {
    redirect("/login?next=/app");
  }

  const entitlement = await loadCurrentEntitlement();

  const displayName =
    user.user_metadata?.full_name ??
    user.user_metadata?.name ??
    user.email?.split("@")[0] ??
    "Producer";

  return (
    <div className="relative min-h-svh bg-mdx-bg text-mdx-fg [color-scheme:dark]">
      <div
        aria-hidden
        className="pointer-events-none fixed inset-0 opacity-40"
        style={{
          backgroundImage:
            "radial-gradient(circle at 1px 1px, var(--mdx-border) 1px, transparent 0)",
          backgroundSize: "28px 28px",
        }}
      />
      <div
        aria-hidden
        className="pointer-events-none fixed inset-0"
        style={{
          background:
            "radial-gradient(ellipse 70% 50% at 50% -10%, color-mix(in srgb, var(--mdx-accent) 8%, transparent), transparent 60%)",
        }}
      />

      <div className="relative flex min-h-svh flex-col">
        <ProductNavbar
          user={{
            name: displayName,
            email: user.email,
            avatar:
              user.user_metadata?.avatar_url ?? user.user_metadata?.picture,
          }}
          planLabel={PLAN_LABELS[entitlement.planId]}
        />
        <div className="mx-auto w-full max-w-7xl flex-1 px-4 py-8 sm:px-6 lg:px-8 lg:py-10">
          {children}
        </div>
      </div>
    </div>
  );
}
