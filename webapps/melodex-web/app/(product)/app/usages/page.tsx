import type { Metadata } from "next";

export const metadata: Metadata = {
  title: "Usages — Melodex Studio",
};

const usageStats = [
  { label: "AI generations", used: 0, limit: 50, unit: "this month" },
  { label: "Projects", used: 0, limit: 10, unit: "total" },
  { label: "Cloud storage", used: 0, limit: 2, unit: "GB" },
  { label: "Exports", used: 0, limit: 20, unit: "this month" },
];

export default function UsagesPage() {
  return (
    <main className="flex-1 px-6 py-8 sm:px-8 lg:px-10">
      <header className="mb-8">
        <h1 className="font-serif text-3xl tracking-tight text-mdx-fg">
          Usages
        </h1>
        <p className="mt-2 text-sm text-mdx-fg-muted">
          Track your plan limits and consumption for the current billing period.
        </p>
      </header>

      <div className="grid gap-4 sm:grid-cols-2">
        {usageStats.map((stat) => {
          const percent =
            stat.limit > 0 ? Math.min((stat.used / stat.limit) * 100, 100) : 0;

          return (
            <div
              key={stat.label}
              className="rounded-xl border border-mdx-border bg-mdx-bg-elevated p-6"
            >
              <div className="flex items-start justify-between gap-4">
                <div>
                  <h2 className="text-sm font-medium text-mdx-fg">
                    {stat.label}
                  </h2>
                  <p className="mt-1 text-xs text-mdx-fg-subtle">{stat.unit}</p>
                </div>
                <p className="text-sm text-mdx-fg-muted">
                  <span className="font-medium text-mdx-fg">{stat.used}</span>
                  {" / "}
                  {stat.limit}
                  {stat.label === "Cloud storage" ? " GB" : ""}
                </p>
              </div>
              <div className="mt-4 h-2 overflow-hidden rounded-full bg-mdx-bg-subtle">
                <div
                  className="h-full rounded-full bg-mdx-accent transition-all"
                  style={{ width: `${percent}%` }}
                />
              </div>
            </div>
          );
        })}
      </div>

      <p className="mt-8 text-sm text-mdx-fg-muted">
        Usage resets on the 1st of each month. Upgrade your plan in{" "}
        <a href="/app/pricing" className="text-mdx-accent hover:text-mdx-fg">
          Pricing
        </a>{" "}
        for higher limits.
      </p>
    </main>
  );
}
