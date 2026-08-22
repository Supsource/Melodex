import type { Metadata } from "next";
import Link from "next/link";

import { ProductPageHeader, ProductPanel } from "@/components/product";

export const metadata: Metadata = {
  title: "Usage — Melodex Studio",
};

const usageStats = [
  {
    label: "AI generations",
    used: 0,
    limit: 50,
    unit: "this month",
    description: "Arrangement, melody, and mix suggestions",
  },
  {
    label: "Projects",
    used: 0,
    limit: 10,
    unit: "total",
    description: "Active composition sessions",
  },
  {
    label: "Cloud storage",
    used: 0,
    limit: 2,
    unit: "GB",
    description: "Projects, stems, and exports",
  },
  {
    label: "Exports",
    used: 0,
    limit: 20,
    unit: "this month",
    description: "WAV, stems, and MIDI downloads",
  },
];

export default function UsagesPage() {
  return (
    <>
      <ProductPageHeader
        eyebrow="Limits"
        title="Usage"
        description="Track consumption against your Hobby plan limits for the current billing period."
      />

      <div className="grid gap-4 sm:grid-cols-2">
        {usageStats.map((stat) => {
          const percent =
            stat.limit > 0 ? Math.min((stat.used / stat.limit) * 100, 100) : 0;

          return (
            <ProductPanel key={stat.label}>
              <div className="flex items-start justify-between gap-4">
                <div>
                  <h2 className="text-base font-medium text-mdx-fg">
                    {stat.label}
                  </h2>
                  <p className="mt-1 text-xs text-mdx-fg-muted">
                    {stat.description}
                  </p>
                </div>
                <p className="shrink-0 text-right text-sm">
                  <span className="text-2xl font-medium text-mdx-fg">
                    {stat.used}
                  </span>
                  <span className="text-mdx-fg-muted">
                    {" "}
                    / {stat.limit}
                    {stat.unit === "GB" ? " GB" : ""}
                  </span>
                </p>
              </div>
              <div className="mt-5 h-1.5 overflow-hidden rounded-full bg-mdx-bg-subtle">
                <div
                  className="h-full rounded-full bg-gradient-to-r from-mdx-accent-muted to-mdx-accent transition-all"
                  style={{ width: `${percent}%` }}
                />
              </div>
              <p className="mt-2 text-xs text-mdx-fg-subtle">{stat.unit}</p>
            </ProductPanel>
          );
        })}
      </div>

      <ProductPanel className="mt-6">
        <p className="text-sm text-mdx-fg-muted">
          Usage resets on the 1st of each month. Need more headroom?{" "}
          <Link href="/app/pricing" className="text-mdx-accent hover:text-mdx-fg">
            Upgrade your plan
          </Link>{" "}
          for higher limits on generations, storage, and exports.
        </p>
      </ProductPanel>
    </>
  );
}
