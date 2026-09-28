import type { Metadata } from "next";
import { redirect } from "next/navigation";

import { ProductShell } from "@/components/product";
import { loadCurrentEntitlement } from "@/lib/billing/load-current";
import { PLAN_LABELS } from "@/lib/billing/plans";
import { createClient } from "@/lib/supabase/server";

export const metadata: Metadata = {
  alternates: { canonical: null },
  robots: {
    index: false,
    follow: false,
    googleBot: { index: false, follow: false },
  },
};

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
      <main id="workspace-content" tabIndex={-1} className="mx-auto w-full max-w-[1200px] flex-1 px-5 py-8 outline-none sm:px-8 sm:py-12">
        {children}
      </main>
    </ProductShell>
  );
}
