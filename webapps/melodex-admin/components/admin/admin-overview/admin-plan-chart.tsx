"use client";

import { PieChart, Pie, Cell, ResponsiveContainer, Tooltip } from "recharts";

import { ProductPanel } from "@/components/ui/page-chrome";
import { PLAN_COLORS } from "@/lib/admin/types";

const LABELS: Record<string, string> = {
  free: "Free",
  hobby: "Hobby",
  creator: "Creator",
  label: "Producer",
  producer: "Producer",
};

export function AdminPlanChart({
  distribution,
}: {
  distribution: Record<string, number>;
}) {
  const data = Object.entries(distribution)
    .map(([plan, count]) => ({
      name: LABELS[plan] ?? plan,
      value: count,
      plan,
    }))
    .filter((d) => d.value > 0);

  if (!data.length) {
    return (
      <ProductPanel>
        <h2 className="text-lg font-medium text-mdx-fg">Plan distribution</h2>
        <div className="mt-8 flex h-48 items-center justify-center text-sm text-mdx-fg-muted">
          No users yet
        </div>
      </ProductPanel>
    );
  }

  return (
    <ProductPanel>
      <h2 className="text-lg font-medium text-mdx-fg">Plan distribution</h2>
      <div className="mt-4 flex items-center gap-6">
        <div className="h-40 w-40 shrink-0">
          <ResponsiveContainer width="100%" height="100%">
            <PieChart>
              <Pie
                data={data}
                cx="50%"
                cy="50%"
                innerRadius={40}
                outerRadius={70}
                dataKey="value"
                strokeWidth={0}
              >
                {data.map((entry) => (
                  <Cell
                    key={entry.plan}
                    fill={PLAN_COLORS[entry.plan] ?? "#5c5954"}
                  />
                ))}
              </Pie>
              <Tooltip
                contentStyle={{
                  backgroundColor: "var(--mdx-bg-elevated)",
                  border: "1px solid var(--mdx-border)",
                  borderRadius: "0.75rem",
                  fontSize: "0.75rem",
                  color: "var(--mdx-fg)",
                }}
              />
            </PieChart>
          </ResponsiveContainer>
        </div>
        <div className="space-y-2">
          {data.map((entry) => (
            <div key={entry.plan} className="flex items-center gap-2">
              <div
                className="size-2.5 rounded-full"
                style={{
                  backgroundColor: PLAN_COLORS[entry.plan] ?? "#5c5954",
                }}
              />
              <span className="text-sm text-mdx-fg-muted">{entry.name}</span>
              <span className="ml-auto font-mono text-sm text-mdx-fg">
                {entry.value}
              </span>
            </div>
          ))}
        </div>
      </div>
    </ProductPanel>
  );
}
