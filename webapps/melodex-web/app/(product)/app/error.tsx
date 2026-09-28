"use client";

import { AlertCircle } from "lucide-react";

import { productPrimaryButtonClass } from "@/components/product/product-ui";

export default function ProductError({
  reset,
}: {
  error: Error & { digest?: string };
  reset: () => void;
}) {
  return (
    <div role="alert" className="rounded-2xl bg-mdx-surface px-6 py-16 text-center ring-1 ring-mdx-hairline">
      <AlertCircle className="mx-auto mb-4 size-8 text-mdx-muted" />
      <h1 className="text-xl font-semibold text-mdx-ink">We couldn’t load this page</h1>
      <p className="mx-auto mb-6 mt-2 max-w-sm text-sm text-mdx-muted">
        Please try again. If the problem continues, come back in a moment.
      </p>
      <button type="button" onClick={reset} className={productPrimaryButtonClass}>
        Try again
      </button>
    </div>
  );
}
