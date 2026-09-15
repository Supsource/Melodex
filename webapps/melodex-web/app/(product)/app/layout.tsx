import { redirect } from "next/navigation";

import { ProductShell } from "@/components/product";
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
    <ProductShell
      user={{
        name: displayName,
        email: user.email,
        avatar: user.user_metadata?.avatar_url ?? user.user_metadata?.picture,
      }}
      planLabel={PLAN_LABELS[entitlement.planId]}
    >
      <main className="mx-auto w-full max-w-[1040px] flex-1 px-5 py-8 sm:px-8 sm:py-10">
        {children}
      </main>
    </ProductShell>
  );
}
