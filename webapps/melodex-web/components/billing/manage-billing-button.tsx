"use client";

import { useState } from "react";

import { Button } from "@/components/ui/button";

export function ManageBillingButton() {
  const [loading, setLoading] = useState(false);
  const [error, setError] = useState<string | null>(null);

  async function openPortal() {
    setLoading(true);
    setError(null);
    const response = await fetch("/api/billing/portal", { method: "POST" });
    const data = (await response.json()) as { portalUrl?: string; error?: string };
    if (!response.ok || !data.portalUrl) {
      setLoading(false);
      setError(data.error ?? "Billing portal unavailable");
      return;
    }
    window.location.assign(data.portalUrl);
  }

  return (
    <div className="space-y-2">
      <Button
        type="button"
        variant="outline"
        disabled={loading}
        onClick={() => void openPortal()}
        className="h-9 rounded-md border-mdx-hairline bg-white px-4 text-[13px] font-semibold text-mdx-ink hover:bg-mdx-surface"
      >
        {loading ? "Opening…" : "Manage billing"}
      </Button>
      {error ? <p className="text-xs text-destructive">{error}</p> : null}
    </div>
  );
}
