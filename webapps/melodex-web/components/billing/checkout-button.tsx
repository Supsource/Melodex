"use client";

import { useState } from "react";

import { Button } from "@/components/ui/button";
import type { PaidPlanId } from "@/lib/billing/plans";

export function CheckoutButton({
  planId,
  label,
  className,
}: {
  planId: PaidPlanId;
  label: string;
  className?: string;
}) {
  const [loading, setLoading] = useState(false);
  const [error, setError] = useState<string | null>(null);

  async function startCheckout() {
    setLoading(true);
    setError(null);
    const response = await fetch("/api/billing/checkout", {
      method: "POST",
      headers: { "content-type": "application/json" },
      body: JSON.stringify({ planId }),
    });
    const data = (await response.json()) as { checkoutUrl?: string; error?: string };
    if (!response.ok || !data.checkoutUrl) {
      setLoading(false);
      setError(data.error ?? "Checkout failed");
      return;
    }
    window.location.assign(data.checkoutUrl);
  }

  return (
    <div className="space-y-2">
      <Button className={className} type="button" disabled={loading} onClick={() => void startCheckout()}>
        {loading ? "Redirecting…" : label}
      </Button>
      {error ? <p className="text-xs text-destructive">{error}</p> : null}
    </div>
  );
}
